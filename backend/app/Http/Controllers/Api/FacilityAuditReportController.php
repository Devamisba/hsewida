<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FacilityAuditReport;
use App\Models\Notification;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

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

    private function serializeReport(FacilityAuditReport $report, bool $includeSnapshot = false): array
    {
        $data = $report->toArray();
        if (!$includeSnapshot) {
            unset($data['snapshot_data']);
        }
        $data['category_label'] = $this->formatCategoryLabel($report->category);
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
        $month = trim((string) $request->input('month', now()->format('Y-m')));
        $category = $this->normalizeCategory($request->input('category', 'all'));
        $zone = $this->normalizeZone($request->input('area_zone', 'ALL'));

        $report = FacilityAuditReport::where('report_month', $month)
            ->where('category', $category)
            ->where('area_zone', $zone)
            ->orderByDesc('id')
            ->first();

        return response()->json([
            'success' => true,
            'data' => $report ? $this->serializeReport($report, $report->status === 'APPROVED') : null,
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
        ]);

        $user = $request->user();
        $month = trim($validated['report_month']);
        $category = $this->normalizeCategory($validated['category'] ?? 'all');
        $zone = $this->normalizeZone($validated['area_zone'] ?? 'ALL');

        $existingPending = FacilityAuditReport::where('report_month', $month)
            ->where('category', $category)
            ->where('area_zone', $zone)
            ->whereIn('status', ['PENDING_SAFETY_OFFICER', 'PENDING_HSE_HEAD'])
            ->first();

        if ($existingPending) {
            return response()->json([
                'success' => false,
                'message' => 'Pengajuan laporan untuk periode, kategori, dan zona ini masih dalam antrean persetujuan.',
            ], 422);
        }

        // Ambil snapshot server-side dari MonitoringController agar data tidak bisa dimanipulasi klien
        $internalReq = Request::create('/api/v1/monitoring/inspections', 'GET', [
            'category' => $category,
            'area_zone' => $zone,
            'month' => $month,
            'per_page' => 0,
            'active_only' => 1,
        ]);
        $internalReq->setUserResolver(fn () => $user);

        $monRes = app(MonitoringController::class)->getAllInspections($internalReq);
        $monPayload = $monRes->getData(true);
        $items = array_values(array_filter(
            $monPayload['data']['items'] ?? [],
            fn ($item) => ($item['status_aktif'] ?? true) !== false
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

        $report = DB::transaction(function () use ($month, $category, $zone, $items, $summaryStats, $user, $validated) {
            return FacilityAuditReport::create([
                'report_month' => $month,
                'category' => $category,
                'area_zone' => $zone,
                'status' => 'PENDING_SAFETY_OFFICER',
                'snapshot_data' => $items,
                'summary_stats' => $summaryStats,
                'submitted_by' => $user->id,
                'submitted_by_name' => $user->name,
                'submitted_at' => now(),
                'submit_notes' => isset($validated['notes']) ? trim($validated['notes']) : null,
            ]);
        });

        $catLabel = $this->formatCategoryLabel($category);
        $this->notifyHolders(
            'monitoring.reports.approve_safety_officer',
            $report->id,
            "Laporan Audit K3 ({$catLabel} - {$zone}, periode {$month}) telah diajukan oleh {$user->name} dan menunggu persetujuan Safety Officer."
        );

        return response()->json([
            'success' => true,
            'message' => 'Laporan Audit K3 berhasil diajukan ke Safety Officer untuk persetujuan Tahap 1.',
            'data' => $this->serializeReport($report, false),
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
            'notes' => 'nullable|string|max:1000',
        ]);
        $user = $request->user();
        $notes = isset($validated['notes']) ? trim($validated['notes']) : null;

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
                    'safety_officer_approved_at' => now(),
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
                    'section_head_approved_at' => now(),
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

        return response()->json([
            'success' => true,
            'message' => $result['message'],
            'data' => $this->serializeReport($report, $report->status === 'APPROVED'),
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
                'rejected_at' => now(),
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
        if ($report->submitted_by) {
            Notification::create([
                'user_id' => $report->submitted_by,
                'type' => 'audit_report_rejected',
                'reference_id' => $report->id,
                'message' => "Laporan Audit K3 ({$catLabel} - {$report->area_zone}, periode {$report->report_month}) dikembalikan oleh {$user->name}: {$reason}",
                'is_read' => false,
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Laporan dikembalikan ke pengaju untuk direvisi.',
            'data' => $this->serializeReport($report, false),
        ]);
    }
}
