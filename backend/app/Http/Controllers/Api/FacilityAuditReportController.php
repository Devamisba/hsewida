<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FacilityAuditReport;
use App\Models\Notification;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Support\ActivityLogger;

class FacilityAuditReportController extends Controller
{
    private function normalizeCategory(?string $raw): string
    {
        $val = strtolower(trim((string) ($raw ?: 'all')));
        return match ($val) {
            '', 'all' => 'all',
            'emergency' => 'emergency_door',
            'mirror' => 'safety_mirror',
            'assembly' => 'assembly_point',
            default => $val,
        };
    }

    private function normalizeZone(?string $raw): string
    {
        $val = strtoupper(trim((string) ($raw ?: 'ALL')));
        return $val === '' ? 'ALL' : $val;
    }

    private function normalizeFilterScope(array $input): array
    {
        $rawCheck = strtoupper(trim((string) ($input['check_status'] ?? 'ALL')));
        if ($rawCheck === 'CHECKED_MONTH') $rawCheck = 'CHECKED';
        if ($rawCheck === 'UNCHECKED_MONTH') $rawCheck = 'UNCHECKED';
        $checkStatus = in_array($rawCheck, ['CHECKED', 'UNCHECKED', 'PENDING', 'VERIFIED'], true) ? $rawCheck : 'ALL';

        $rawResult = ucfirst(strtolower(trim((string) ($input['result_status'] ?? 'ALL'))));
        $resultStatus = in_array($rawResult, ['Pass', 'Fail'], true) ? $rawResult : 'ALL';

        $rawTipe = strtoupper(trim((string) ($input['tipe_item'] ?? 'ALL')));
        $tipeItem = in_array($rawTipe, ['CONSUMABLE', 'KONDISI'], true) ? $rawTipe : 'ALL';

        $rawStatusK3 = strtoupper(trim((string) ($input['status_k3'] ?? 'ALL')));
        $statusK3 = $rawStatusK3 !== '' && $rawStatusK3 !== 'ALL' ? $rawStatusK3 : 'ALL';

        $rawRange = strtolower(trim((string) ($input['date_range'] ?? 'all')));
        $dateRange = in_array($rawRange, ['today', 'last_7_days', 'this_month'], true) ? $rawRange : 'all';

        $search = trim((string) ($input['search'] ?? ''));

        return [
            'check_status' => $checkStatus,
            'result_status' => $resultStatus,
            'tipe_item' => $tipeItem,
            'status_k3' => $statusK3,
            'date_range' => $dateRange,
            'search' => $search,
        ];
    }

    private function buildFilterKey(array $scope): string
    {
        if (
            ($scope['check_status'] ?? 'ALL') === 'ALL' &&
            ($scope['result_status'] ?? 'ALL') === 'ALL' &&
            ($scope['tipe_item'] ?? 'ALL') === 'ALL' &&
            ($scope['status_k3'] ?? 'ALL') === 'ALL' &&
            ($scope['date_range'] ?? 'all') === 'all' &&
            ($scope['search'] ?? '') === ''
        ) {
            return 'ALL';
        }
        return md5(json_encode($scope));
    }

    private function buildFilterSummary(?array $scope): string
    {
        if (!$scope) return '';
        $parts = [];
        $checkLabels = [
            'CHECKED' => 'Status Cek: Sudah Dicek',
            'UNCHECKED' => 'Status Cek: Belum Dicek',
            'VERIFIED' => 'Status Cek: Terverifikasi Safety Officer',
            'PENDING' => 'Status Cek: Menunggu Safety Officer',
        ];
        if (!empty($scope['check_status']) && isset($checkLabels[$scope['check_status']])) {
            $parts[] = $checkLabels[$scope['check_status']];
        }
        if (($scope['result_status'] ?? 'ALL') === 'Pass') $parts[] = 'Hasil: Baik / Lolos';
        if (($scope['result_status'] ?? 'ALL') === 'Fail') $parts[] = 'Hasil: Ada Temuan';
        if (($scope['tipe_item'] ?? 'ALL') === 'CONSUMABLE') $parts[] = 'Tipe: Consumable';
        if (($scope['tipe_item'] ?? 'ALL') === 'KONDISI') $parts[] = 'Tipe: Kondisi Fisik';
        if (!empty($scope['status_k3']) && $scope['status_k3'] !== 'ALL') {
            $parts[] = 'Status K3: ' . $scope['status_k3'];
        }
        $rangeLabels = [
            'today' => 'Waktu: Hari Ini',
            'last_7_days' => 'Waktu: 7 Hari Terakhir',
            'this_month' => 'Waktu: Bulan Ini',
        ];
        if (!empty($scope['date_range']) && isset($rangeLabels[$scope['date_range']])) {
            $parts[] = $rangeLabels[$scope['date_range']];
        }
        if (!empty($scope['search'])) {
            $parts[] = 'Cari: "' . $scope['search'] . '"';
        }
        return implode(' • ', $parts);
    }

    private function matchesAdditionalMonitoringFilters(array $item, array $scope): bool
    {
        $fac = is_array($item['facility'] ?? null) ? $item['facility'] : [];
        $tipe = strtoupper((string) ($fac['tipe_item'] ?? $item['tipe_item'] ?? ''));

        if (($scope['tipe_item'] ?? 'ALL') !== 'ALL' && $tipe !== $scope['tipe_item']) {
            return false;
        }

        $sf = $scope['status_k3'] ?? 'ALL';
        if ($sf !== 'ALL') {
            $days = $fac['days_until_expired'] ?? null;
            $calc = strtoupper((string) ($fac['calculated_status'] ?? $item['calculated_status'] ?? $fac['status'] ?? ''));
            $isOverdue = !empty($fac['is_overdue']);

            if ($sf === 'AMAN') {
                if ($tipe === 'CONSUMABLE') {
                    if ($days !== null && $days <= 365) return false;
                } elseif (!in_array($calc, ['AMAN', 'GOOD', 'BAIK'], true)) {
                    return false;
                }
            } elseif ($sf === 'H_1TAHUN') {
                if ($tipe !== 'CONSUMABLE' || $days === null || $days <= 180 || $days > 365) return false;
            } elseif ($sf === 'H_6BULAN' || $sf === 'H_5BULAN') {
                if ($tipe !== 'CONSUMABLE' || $days === null || $days <= 90 || $days > 180) return false;
            } elseif (in_array($sf, ['H_3BULAN', 'MENDEKATI_KADALUARSA', 'H_1BULAN'], true)) {
                if ($tipe !== 'CONSUMABLE' || $days === null || $days < 0 || $days > 90) return false;
            } elseif ($sf === 'KADALUARSA') {
                if ($tipe !== 'CONSUMABLE' || $days === null || $days >= 0) return false;
            } elseif ($sf === 'BAIK') {
                if (!in_array($calc, ['BAIK', 'GOOD'], true)) return false;
            } elseif ($sf === 'PERLU_PERHATIAN') {
                if (!in_array($calc, ['PERLU_PERHATIAN', 'NEEDS ATTENTION'], true)) return false;
            } elseif ($sf === 'RUSAK') {
                if (!in_array($calc, ['RUSAK', 'CRITICAL', 'PERLU_PERHATIAN', 'NEEDS ATTENTION'], true)) return false;
            } elseif ($sf === 'JADWAL_TERLEWAT') {
                if ($calc !== 'JADWAL_TERLEWAT' && !$isOverdue) return false;
            }
        }

        return true;
    }

    private function formatCategoryLabel(string $category): string
    {
        return match ($category) {
            'apar' => 'APAR',
            'p3k' => 'P3K',
            'hydrant' => 'Hydrant',
            'safety_mirror' => 'Safety Mirror',
            'emergency_door' => 'Emergency Door',
            'assembly_point' => 'Assembly Point',
            default => 'Semua Unit',
        };
    }

    private function formatReportCode(FacilityAuditReport $report): string
    {
        $monthDigits = preg_replace('/[^0-9]/', '', (string) ($report->report_month ?? ''));
        if (strlen($monthDigits) === 6) {
            $monthCode = substr($monthDigits, 4, 2) . substr($monthDigits, 0, 4);
        } else {
            $monthCode = '000000';
        }
        return 'AUD-' . $monthCode . '-' . str_pad((string) $report->id, 4, '0', STR_PAD_LEFT);
    }

    private function serializeReport(FacilityAuditReport $report, bool $includeSnapshot = false): array
    {
        $data = $report->toArray();
        if (!$includeSnapshot) {
            unset($data['snapshot_data']);
        }
        $data['report_code'] = $this->formatReportCode($report);
        $data['category_label'] = $this->formatCategoryLabel($report->category);
        $data['filter_summary'] = $this->buildFilterSummary($report->filter_scope);
        $data['submitted_by_safety_officer'] =
            (($report->filter_scope['submitted_by_role'] ?? '') === 'safety_officer') ||
            ($report->submitted_by && $report->safety_officer_id && (int) $report->submitted_by === (int) $report->safety_officer_id);
        return $data;
    }

    private function notifyHolders(string $permissionCode, int $referenceId, string $message): void
    {
        $recipients = User::with('role.permissions')->get()->filter(
            fn (User $u) => $u->role && $u->role->code !== 'admin' && $u->hasPermission($permissionCode)
        );
        foreach ($recipients as $recipient) {
            Notification::create([
                'user_id' => $recipient->id,
                'type' => 'audit_report_approval',
                'reference_id' => $referenceId,
                'message' => $message,
                'is_read' => false,
            ]);
        }
    }

    /**
     * List pengajuan & riwayat approval Laporan Audit K3.
     */
    public function index(Request $request)
    {
        $query = FacilityAuditReport::query();

        if ($request->filled('month')) {
            $query->where('report_month', trim((string) $request->input('month')));
        }
        if ($request->filled('category') && strtolower((string) $request->input('category')) !== 'all') {
            $query->where('category', $this->normalizeCategory($request->input('category')));
        }
        if ($request->filled('area_zone') && strtoupper((string) $request->input('area_zone')) !== 'ALL') {
            $query->where('area_zone', $this->normalizeZone($request->input('area_zone')));
        }
        if ($request->filled('status') && strtoupper((string) $request->input('status')) !== 'ALL') {
            $query->where('status', strtoupper(trim((string) $request->input('status'))));
        }

        $reports = $query->orderByDesc('id')->limit(100)->get();

        return response()->json([
            'success' => true,
            'data' => [
                'items' => $reports->map(fn ($r) => $this->serializeReport($r, false))->values(),
                'counts' => [
                    'pending_safety_officer' => FacilityAuditReport::where('status', 'PENDING_SAFETY_OFFICER')->count(),
                    'pending_hse_head' => FacilityAuditReport::where('status', 'PENDING_HSE_HEAD')->count(),
                    'approved' => FacilityAuditReport::where('status', 'APPROVED')->count(),
                    'rejected' => FacilityAuditReport::where('status', 'REJECTED')->count(),
                ],
            ],
        ]);
    }

    /**
     * Lookup status laporan terbaru untuk filter (month, category, area_zone) aktif.
     */
    public function lookup(Request $request)
    {
        $month = trim((string) $request->input('month', now('Asia/Jakarta')->format('Y-m')));
        $category = $this->normalizeCategory($request->input('category', 'all'));
        $zone = $this->normalizeZone($request->input('area_zone', 'ALL'));
        $filterScope = $this->normalizeFilterScope($request->all());
        $filterKey = $this->buildFilterKey($filterScope);

        $report = FacilityAuditReport::where('report_month', $month)
            ->where('category', $category)
            ->where('area_zone', $zone)
            ->where(function ($q) use ($filterKey) {
                $q->where('filter_key', $filterKey);
                if ($filterKey === 'ALL') {
                    $q->orWhereNull('filter_key');
                }
            })
            ->orderByDesc('id')
            ->first();

        return response()->json([
            'success' => true,
            'data' => $report ? $this->serializeReport($report, true) : null,
        ]);
    }

    /**
     * Detail lengkap laporan (termasuk snapshot_data untuk generate PDF resmi).
     */
    public function show($id)
    {
        $report = FacilityAuditReport::findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $this->serializeReport($report, true),
        ]);
    }

    /**
     * Tahap Pembuatan / Pengajuan oleh Inspektor / Safety Unit Head (bukan approval).
     */
    public function submit(Request $request)
    {
        $validated = $request->validate([
            'report_month' => ['required', 'regex:/^\d{4}-\d{2}$/'],
            'category' => 'nullable|string|max:50',
            'area_zone' => 'nullable|string|max:100',
            'notes' => 'nullable|string|max:1000',
            'check_status' => 'nullable|string|max:50',
            'result_status' => 'nullable|string|max:50',
            'tipe_item' => 'nullable|string|max:50',
            'status_k3' => 'nullable|string|max:50',
            'date_range' => 'nullable|string|max:50',
            'search' => 'nullable|string|max:200',
        ]);

        $user = $request->user();
        $roleCode = strtolower((string) ($user->role?->code ?? ''));
        if ($roleCode === 'hse_section_head') {
            return response()->json([
                'success' => false,
                'message' => 'HSE Section Head tidak memerlukan pengajuan laporan; silakan langsung unduh PDF.',
            ], 403);
        }

        $isSafetyOfficerSubmit = $roleCode !== 'admin' && $user->hasPermission('monitoring.reports.approve_safety_officer');
        $submittedNotes = trim((string) ($validated['notes'] ?? ''));
        if (($roleCode === 'inspektor' || $isSafetyOfficerSubmit) && $submittedNotes === '') {
            return response()->json([
                'success' => false,
                'message' => $isSafetyOfficerSubmit
                    ? 'Catatan Pengajuan Laporan wajib diisi oleh Safety Officer.'
                    : 'Catatan Pengajuan Laporan wajib diisi oleh Inspektor.',
            ], 422);
        }
        $month = trim($validated['report_month']);
        $category = $this->normalizeCategory($validated['category'] ?? 'all');
        $zone = $this->normalizeZone($validated['area_zone'] ?? 'ALL');
        $filterScope = $this->normalizeFilterScope($validated);
        $filterKey = $this->buildFilterKey($filterScope);

        $existingPending = FacilityAuditReport::where('report_month', $month)
            ->where('category', $category)
            ->where('area_zone', $zone)
            ->where(function ($q) use ($filterKey) {
                $q->where('filter_key', $filterKey);
                if ($filterKey === 'ALL') {
                    $q->orWhereNull('filter_key');
                }
            })
            ->whereIn('status', ['PENDING_SAFETY_OFFICER', 'PENDING_HSE_HEAD'])
            ->first();

        if ($existingPending) {
            return response()->json([
                'success' => false,
                'message' => 'Pengajuan laporan untuk periode dan filter ini masih dalam antrean persetujuan.',
                'existing_report_id' => $existingPending->id,
            ], 422);
        }

        // Ambil snapshot server-side dari MonitoringController persis sesuai filter aktif
        $internalReq = Request::create('/api/v1/monitoring/inspections', 'GET', [
            'category' => $category,
            'area_zone' => $zone,
            'month' => $month,
            'check_status' => $filterScope['check_status'],
            'result_status' => $filterScope['result_status'],
            'date_range' => $filterScope['date_range'],
            'search' => $filterScope['search'],
            'per_page' => 0,
            'active_only' => 1,
        ]);
        $internalReq->setUserResolver(fn () => $user);

        $monRes = app(MonitoringController::class)->getAllInspections($internalReq);
        $monPayload = $monRes->getData(true);
        $items = array_values(array_filter(
            $monPayload['data']['items'] ?? [],
            fn ($item) => ($item['status_aktif'] ?? true) !== false
                && $this->matchesAdditionalMonitoringFilters($item, $filterScope)
        ));

        if (count($items) === 0) {
            return response()->json([
                'success' => false,
                'message' => 'Tidak ada unit fasilitas K3 aktif pada filter yang dipilih untuk diajukan.',
            ], 422);
        }

        $checkedCount = count(array_filter($items, fn ($r) => !empty($r['has_inspection'])));
        $failCount = count(array_filter($items, fn ($r) => !empty($r['has_inspection']) && strtolower((string) ($r['result_status'] ?? '')) === 'fail'));
        $summaryStats = [
            'total_units' => count($items),
            'checked' => $checkedCount,
            'unchecked' => max(0, count($items) - $checkedCount),
            'passed' => max(0, $checkedCount - $failCount),
            'findings' => $failCount,
        ];

        $storedFilterScope = $filterKey === 'ALL' ? [] : $filterScope;
        if ($isSafetyOfficerSubmit) {
            $storedFilterScope['submitted_by_role'] = 'safety_officer';
        }

        $report = DB::transaction(function () use (
            $month,
            $category,
            $zone,
            $filterKey,
            $storedFilterScope,
            $items,
            $summaryStats,
            $user,
            $validated,
            $isSafetyOfficerSubmit
        ) {
            $notes = isset($validated['notes']) ? trim($validated['notes']) : null;
            $payload = [
                'report_month' => $month,
                'category' => $category,
                'area_zone' => $zone,
                'filter_key' => $filterKey,
                'filter_scope' => !empty($storedFilterScope) ? $storedFilterScope : null,
                'status' => $isSafetyOfficerSubmit ? 'PENDING_HSE_HEAD' : 'PENDING_SAFETY_OFFICER',
                'snapshot_data' => $items,
                'summary_stats' => $summaryStats,
                'submitted_by' => $user->id,
                'submitted_by_name' => $user->name,
                'submitted_at' => now('Asia/Jakarta'),
                'submit_notes' => $notes,
            ];

            if ($isSafetyOfficerSubmit) {
                $payload['safety_officer_id'] = $user->id;
                $payload['safety_officer_name'] = $user->name;
                $payload['safety_officer_approved_at'] = now('Asia/Jakarta');
                $payload['safety_officer_notes'] = $notes;
            }

            return FacilityAuditReport::create($payload);
        });

        $catLabel = $this->formatCategoryLabel($category);
        $reportCode = $this->formatReportCode($report);
        if ($isSafetyOfficerSubmit) {
            $this->notifyHolders(
                'monitoring.reports.approve_section_head',
                $report->id,
                "Laporan Audit K3 ({$catLabel} - {$zone}, periode {$month}) telah diajukan oleh Safety Officer ({$user->name}) dan menunggu persetujuan final HSE Section Head."
            );

            ActivityLogger::record(
                $user,
                'audit_report',
                'submit',
                $reportCode,
                "Mengajukan Laporan PDF {$reportCode} ({$catLabel} - {$zone}, periode {$month}) langsung ke HSE Section Head.",
                ['target_type' => 'facility_audit_report', 'target_id' => $report->id]
            );

            return response()->json([
                'success' => true,
                'message' => 'Laporan Audit K3 berhasil diajukan ke HSE Section Head untuk persetujuan final.',
                'data' => $this->serializeReport($report, true),
            ], 201);
        }

        $this->notifyHolders(
            'monitoring.reports.approve_safety_officer',
            $report->id,
            "Laporan Audit K3 ({$catLabel} - {$zone}, periode {$month}) telah diajukan oleh {$user->name} dan menunggu persetujuan Safety Officer."
        );

        ActivityLogger::record(
            $user,
            'audit_report',
            'submit',
            $reportCode,
            "Mengajukan Laporan PDF {$reportCode} ({$catLabel} - {$zone}, periode {$month}) ke Safety Officer.",
            ['target_type' => 'facility_audit_report', 'target_id' => $report->id]
        );

        return response()->json([
            'success' => true,
            'message' => 'Laporan Audit K3 berhasil diajukan ke Safety Officer untuk persetujuan Tahap 1.',
            'data' => $this->serializeReport($report, true),
        ], 201);
    }

    /**
     * Approval berjenjang:
     * - PENDING_SAFETY_OFFICER -> disetujui Safety Officer (monitoring.reports.approve_safety_officer) -> PENDING_HSE_HEAD
     * - PENDING_HSE_HEAD       -> disetujui Final HSE Section Head (monitoring.reports.approve_section_head) -> APPROVED
     */
    public function approve(Request $request, $id)
    {
        $validated = $request->validate([
            'notes' => 'required|string|max:1000',
        ], [
            'notes.required' => 'Catatan persetujuan wajib diisi.',
        ]);
        $user = $request->user();
        $notes = trim((string) $validated['notes']);
        if ($notes === '') {
            return response()->json([
                'success' => false,
                'message' => 'Catatan persetujuan wajib diisi.',
            ], 422);
        }

        $result = DB::transaction(function () use ($id, $user, $notes) {
            $report = FacilityAuditReport::lockForUpdate()->findOrFail($id);

            if ($report->status === 'PENDING_SAFETY_OFFICER') {
                if (!$user->hasPermission('monitoring.reports.approve_safety_officer')) {
                    return ['error' => 'Akses ditolak: Tahap ini memerlukan wewenang Safety Officer.', 'code' => 403];
                }

                $report->update([
                    'status' => 'PENDING_HSE_HEAD',
                    'safety_officer_id' => $user->id,
                    'safety_officer_name' => $user->name,
                    'safety_officer_approved_at' => now('Asia/Jakarta'),
                    'safety_officer_notes' => $notes,
                ]);

                return [
                    'report' => $report->fresh(),
                    'stage' => 'safety_officer',
                    'message' => 'Laporan disetujui Safety Officer dan diteruskan ke HSE Section Head untuk persetujuan akhir.',
                ];
            }

            if ($report->status === 'PENDING_HSE_HEAD') {
                if (!$user->hasPermission('monitoring.reports.approve_section_head')) {
                    return ['error' => 'Akses ditolak: Tahap persetujuan akhir memerlukan wewenang HSE Section Head.', 'code' => 403];
                }

                $report->update([
                    'status' => 'APPROVED',
                    'section_head_id' => $user->id,
                    'section_head_name' => $user->name,
                    'section_head_approved_at' => now('Asia/Jakarta'),
                    'section_head_notes' => $notes,
                ]);

                return [
                    'report' => $report->fresh(),
                    'stage' => 'section_head',
                    'message' => 'Laporan Audit K3 telah disetujui penuh oleh HSE Section Head dan siap dicetak (PDF).',
                ];
            }

            return [
                'error' => "Laporan tidak sedang menunggu persetujuan (Status saat ini: {$report->status}).",
                'code' => 422,
            ];
        });

        if (isset($result['error'])) {
            return response()->json([
                'success' => false,
                'message' => $result['error'],
            ], $result['code']);
        }

        $report = $result['report'];
        $catLabel = $this->formatCategoryLabel($report->category);
        $reportCode = $this->formatReportCode($report);

        if ($result['stage'] === 'safety_officer') {
            $this->notifyHolders(
                'monitoring.reports.approve_section_head',
                $report->id,
                "Laporan Audit K3 ({$catLabel} - {$report->area_zone}, periode {$report->report_month}) telah diketahui Safety Officer ({$user->name}) dan menunggu persetujuan final HSE Section Head."
            );
        } elseif ($report->submitted_by) {
            Notification::create([
                'user_id' => $report->submitted_by,
                'type' => 'audit_report_approved',
                'reference_id' => $report->id,
                'message' => "Laporan Audit K3 ({$catLabel} - {$report->area_zone}, periode {$report->report_month}) telah disetujui HSE Section Head ({$user->name}) dan siap diunduh (PDF).",
                'is_read' => false,
            ]);
        }

        ActivityLogger::record(
            $user,
            'audit_report',
            'approve',
            $reportCode,
            $result['stage'] === 'safety_officer'
                ? "Menyetujui Tahap 1 Laporan PDF {$reportCode} ({$catLabel} - {$report->area_zone}) dan meneruskan ke HSE Section Head."
                : "Menyetujui Final Laporan PDF {$reportCode} ({$catLabel} - {$report->area_zone}).",
            ['target_type' => 'facility_audit_report', 'target_id' => $report->id]
        );

        return response()->json([
            'success' => true,
            'message' => $result['message'],
            'data' => $this->serializeReport($report, true),
        ]);
    }

    /**
     * Tolak / kembalikan laporan untuk revisi oleh Safety Officer atau HSE Section Head.
     */
    public function reject(Request $request, $id)
    {
        $validated = $request->validate([
            'reject_reason' => 'required|string|max:1000',
        ], [
            'reject_reason.required' => 'Alasan penolakan atau catatan revisi wajib diisi.',
        ]);

        $user = $request->user();
        $reason = trim($validated['reject_reason']);

        $result = DB::transaction(function () use ($id, $user, $reason) {
            $report = FacilityAuditReport::lockForUpdate()->findOrFail($id);

            if ($report->status === 'PENDING_SAFETY_OFFICER') {
                if (!$user->hasPermission('monitoring.reports.approve_safety_officer')) {
                    return ['error' => 'Akses ditolak: Tahap ini memerlukan wewenang Safety Officer.', 'code' => 403];
                }
            } elseif ($report->status === 'PENDING_HSE_HEAD') {
                if (!$user->hasPermission('monitoring.reports.approve_section_head')) {
                    return ['error' => 'Akses ditolak: Tahap ini memerlukan wewenang HSE Section Head.', 'code' => 403];
                }
            } else {
                return [
                    'error' => "Laporan tidak dapat ditolak pada status saat ini ({$report->status}).",
                    'code' => 422,
                ];
            }

            $prevStage = $report->status;
            $report->update([
                'status' => 'REJECTED',
                'rejected_by' => $user->id,
                'rejected_by_name' => $user->name,
                'rejected_stage' => $prevStage,
                'rejected_at' => now('Asia/Jakarta'),
                'reject_reason' => $reason,
            ]);

            return ['report' => $report->fresh()];
        });

        if (isset($result['error'])) {
            return response()->json([
                'success' => false,
                'message' => $result['error'],
            ], $result['code']);
        }

        $report = $result['report'];
        $catLabel = $this->formatCategoryLabel($report->category);
        $reportCode = $this->formatReportCode($report);
        if ($report->submitted_by) {
            Notification::create([
                'user_id' => $report->submitted_by,
                'type' => 'audit_report_rejected',
                'reference_id' => $report->id,
                'message' => "Laporan Audit K3 ({$catLabel} - {$report->area_zone}, periode {$report->report_month}) ditolak oleh {$user->name}: {$reason}",
                'is_read' => false,
            ]);
        }

        ActivityLogger::record(
            $user,
            'audit_report',
            'reject',
            $reportCode,
            "Menolak Laporan PDF {$reportCode} ({$catLabel} - {$report->area_zone}). Alasan: {$reason}",
            ['target_type' => 'facility_audit_report', 'target_id' => $report->id, 'metadata' => ['reason' => $reason]]
        );

        return response()->json([
            'success' => true,
            'message' => 'Laporan Audit K3 telah ditolak.',
            'data' => $this->serializeReport($report, true),
        ]);
    }
}
