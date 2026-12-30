<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Carbon\Carbon;
use App\Models\WorkPermit;
use App\Models\PermitWorker;
use App\Models\Vendor;
use App\Models\SafetyFacility;
use App\Models\FacilityInspection;
use App\Models\ActivityLog;
use App\Models\Role;
use App\Models\User;
use App\Services\WorkPermitService;
use Illuminate\Support\Facades\Schema;

class DashboardController extends Controller
{
    /**
     * Dashboard for Vendor / Contractor (Role: pemohon).
     */
    public function contractorDashboard(Request $request)
    {
        WorkPermitService::syncExpiredPermits();
        $user = $request->user();
        $today = Carbon::today('Asia/Jakarta')->toDateString();
        $threeDaysLater = Carbon::today('Asia/Jakarta')->addDays(3)->toDateString();
        $period = strtolower($request->query('period', 'monthly'));

        $isVendor = in_array(strtolower(optional($user->role)->code ?? ''), ['pemohon', 'vendor', 'kontraktor', 'contractor']);

        $basePermitQuery = function() use ($user, $isVendor) {
            $q = WorkPermit::query();
            if ($isVendor && $user) {
                $q->where(function($sub) use ($user) {
                    $sub->where('user_id', $user->id);
                    if (!empty($user->vendor_id)) {
                        $sub->orWhere('vendor_id', $user->vendor_id);
                    }
                });
            }
            return $q;
        };

        $pendingCount = $basePermitQuery()
            ->whereIn('status', [
                'Menunggu PIC Widatra',
                'Menunggu PIC Vendor', 
                'Menunggu HSE', 
                'Menunggu Dept Head HRD&GA',
                'Menunggu Head Dept HRD&GA', 
                'Menunggu Head Division HRD&GA',
                'Menunggu GA Dept Head', 
                'Menunggu GA Div Head'
            ])
            ->count();

        $activeToday = $basePermitQuery()
            ->with('location')
            ->where('status', 'Disetujui')
            ->where('start_date', '<=', $today)
            ->where('end_date', '>=', $today)
            ->orderBy('created_at', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        $expiringSoonCount = $basePermitQuery()
            ->where('status', 'Disetujui')
            ->where('end_date', '<=', $threeDaysLater)
            ->where('end_date', '>=', $today)
            ->count();

        // Hitung Safe Man-Hours kumulatif dari seluruh izin kerja (Disetujui / Selesai)
        // Rumus K3: Total Pekerja x Jam Kerja/Hari x Hari Selamat Terlaksana
        $safePermits = $basePermitQuery()
            ->with('workers')
            ->whereIn('status', ['Disetujui', 'Selesai'])
            ->get();

        $safeManHours = WorkPermitService::calculateSafeManHours($safePermits);

        // Antrean izin kerja yang membutuhkan persetujuan sesuai hak akses reviewer user
        $pendingReview = collect();
        if ($user) {
            $roleCode = strtolower(optional($user->role)->code ?? '');
            $reviewStatuses = [];
            if ($roleCode === 'admin') {
                $reviewStatuses = [
                    'Menunggu PIC Widatra',
                    'Menunggu PIC Vendor',
                    'Menunggu HSE',
                    'Menunggu Dept Head HRD&GA',
                    'Menunggu Head Dept HRD&GA',
                    'Menunggu Head Division HRD&GA',
                    'Menunggu GA Dept Head',
                    'Menunggu GA Div Head',
                ];
            } else {
                if ($user->hasAnyPermission(['review.pic.view', 'review.pic.approve'])) {
                    array_push($reviewStatuses, 'Menunggu PIC Widatra', 'Menunggu PIC Vendor');
                }
                if ($user->hasAnyPermission(['review.hse.view', 'review.hse.approve'])) {
                    $reviewStatuses[] = 'Menunggu HSE';
                }
                if ($user->hasAnyPermission(['review.ga_dept.view', 'review.ga_dept.approve'])) {
                    array_push($reviewStatuses, 'Menunggu Dept Head HRD&GA', 'Menunggu Head Dept HRD&GA', 'Menunggu GA Dept Head');
                }
                if ($user->hasAnyPermission(['review.ga_div.view', 'review.ga_div.approve'])) {
                    array_push($reviewStatuses, 'Menunggu Head Division HRD&GA', 'Menunggu GA Div Head');
                }
            }

            if (!empty($reviewStatuses)) {
                $pendingReview = WorkPermit::with(['location', 'vendor'])
                    ->whereIn('status', array_values(array_unique($reviewStatuses)))
                    ->orderBy('created_at', 'desc')
                    ->orderBy('id', 'desc')
                    ->get();

                if (!$isVendor) {
                    $pendingCount = $pendingReview->count();
                }
            }
        }

        $activityChart = $this->buildPermitActivityChart($basePermitQuery, $period);
        $chartData = $activityChart['chartData'];
        $periodSubtitle = $activityChart['periodSubtitle'];

        return response()->json([
            'success' => true,
            'data' => [
                'pendingCount' => $pendingCount,
                'activeCount' => $activeToday->count(),
                'activeToday' => $activeToday->map(fn($p) => [
                    'id' => $p->permit_number,
                    'permit_id' => $p->id,
                    'permit_number' => $p->permit_number,
                    'jobName' => $p->job_title,
                    'location' => $p->location ? $p->location->name : '-',
                    'shift' => $p->daily_start_time . ' - ' . $p->daily_end_time,
                ]),
                'expiringSoonCount' => $expiringSoonCount,
                'safeManHours' => $safeManHours,
                'pendingReview' => $pendingReview->map(fn($p) => [
                    'id' => $p->permit_number,
                    'permit_id' => $p->id,
                    'kontraktor' => $p->vendor ? $p->vendor->company_name : $p->pic_name,
                    'jenis' => $p->job_title,
                    'lokasi' => $p->location ? $p->location->name : '-',
                    'mulai' => $p->start_date ? $p->start_date->format('Y-m-d') : '-',
                    'status' => $p->status,
                ]),
                'chartData' => $chartData,
                'period' => $period,
                'periodSubtitle' => $periodSubtitle,
                'monitoring' => $this->hasMonitoringModuleAccess($user) ? $this->getMonitoringSummary() : null,
            ],
        ]);
    }

    /**
     * Dashboard for HSE Officer (Role: hse).
     */
    public function hseDashboard(Request $request)
    {
        WorkPermitService::syncExpiredPermits();
        $today = Carbon::today('Asia/Jakarta')->toDateString();

        $pendingReview = WorkPermit::with(['location', 'vendor'])
            ->where('status', 'Menunggu HSE')
            ->orderBy('created_at', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        $activePermits = WorkPermit::with('permitTypes')
            ->where('status', 'Disetujui')
            ->where('start_date', '<=', $today)
            ->where('end_date', '>=', $today)
            ->get();

        $activeTotal = $activePermits->count();

        $activeHighRisk = WorkPermit::with(['location', 'permitTypes'])
            ->where('status', 'Disetujui')
            ->where('risk_level', 'Tinggi')
            ->where('start_date', '<=', $today)
            ->where('end_date', '>=', $today)
            ->orderBy('created_at', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        $activeVendorsCount = WorkPermit::where('status', 'Disetujui')
            ->where('start_date', '<=', $today)
            ->where('end_date', '>=', $today)
            ->whereNotNull('vendor_id')
            ->distinct('vendor_id')
            ->count('vendor_id');

        // Hitung distribusi profil risiko & jenis pekerjaan riil dari izin kerja yang sedang aktif hari ini
        $categoryCounts = [];
        foreach ($activePermits as $permit) {
            if ($permit->permitTypes && $permit->permitTypes->isNotEmpty()) {
                foreach ($permit->permitTypes as $pt) {
                    $label = trim($pt->name) ?: 'Pekerjaan Umum';
                    $categoryCounts[$label] = ($categoryCounts[$label] ?? 0) + 1;
                }
            } else {
                $riskLabel = trim((string) $permit->risk_level);
                $label = $riskLabel ? "Risiko {$riskLabel}" : 'Pekerjaan Umum';
                $categoryCounts[$label] = ($categoryCounts[$label] ?? 0) + 1;
            }
        }

        arsort($categoryCounts);
        $palette = ['#ef4444', '#f59e0b', '#6366f1', '#10b981', '#0ea5e9', '#ec4899'];
        $pieData = [];
        $idx = 0;
        foreach ($categoryCounts as $name => $count) {
            $pieData[] = [
                'name' => $name,
                'value' => $count,
                'color' => $palette[$idx % count($palette)],
            ];
            $idx++;
        }

        // 2. Monitoring & Inspeksi K3 Metrics (Only when user has Monitoring module access)
        $monitoringData = $this->hasMonitoringModuleAccess($request->user())
            ? $this->getMonitoringSummary()
            : null;

        return response()->json([
            'success' => true,
            'data' => [
                'pendingReviewCount' => $pendingReview->count(),
                'pendingReview' => $pendingReview->map(fn($p) => [
                    'id' => $p->permit_number,
                    'kontraktor' => $p->vendor ? $p->vendor->company_name : $p->pic_name,
                    'jenis' => $p->job_title,
                    'lokasi' => $p->location ? $p->location->name : '-',
                    'mulai' => $p->start_date ? $p->start_date->format('Y-m-d') : '-',
                    'risiko' => $p->risk_level,
                ]),
                'activeTotal' => $activeTotal,
                'activeHighRiskCount' => $activeHighRisk->count(),
                'activeHighRisk' => $activeHighRisk->map(fn($p) => [
                    'id' => $p->permit_number,
                    'permit_id' => $p->id,
                    'raw_id' => $p->id,
                    'jenis' => $p->job_title,
                    'lokasi' => $p->location ? $p->location->name : '-',
                    'permitTypes' => $p->permitTypes->pluck('name'),
                ]),
                'activeVendorsCount' => $activeVendorsCount,
                'pieData' => $pieData,

                // Monitoring & Inspeksi K3 Summary
                'monitoring' => $monitoringData,
            ],
        ]);
    }

    /**
     * Dashboard for HRD & GA (Role: ga_dept_head, ga_div_head).
     */
    public function gaDashboard(Request $request)
    {
        WorkPermitService::syncExpiredPermits();
        $today = Carbon::today('Asia/Jakarta')->toDateString();
        $user = $request->user();
        $roleCode = strtolower(($user && $user->role) ? $user->role->code : '');
        if ($roleCode === 'admin') {
            $targetStatuses = [
                'Menunggu PIC Widatra',
                'Menunggu PIC Vendor',
                'Menunggu HSE',
                'Menunggu Dept Head HRD&GA',
                'Menunggu Head Dept HRD&GA',
                'Menunggu Head Division HRD&GA',
                'Menunggu GA Dept Head',
                'Menunggu GA Div Head',
            ];
        } elseif ($roleCode === 'ga_div_head') {
            $targetStatuses = ['Menunggu Head Division HRD&GA', 'Menunggu GA Div Head'];
        } else {
            $targetStatuses = ['Menunggu Dept Head HRD&GA', 'Menunggu Head Dept HRD&GA', 'Menunggu GA Dept Head'];
        }

        $pendingValidation = WorkPermit::with(['vendor', 'workers'])
            ->whereIn('status', $targetStatuses)
            ->orderBy('created_at', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        $activePermits = WorkPermit::with(['vendor', 'workers', 'location'])
            ->where('status', 'Disetujui')
            ->where('start_date', '<=', $today)
            ->where('end_date', '>=', $today)
            ->orderBy('created_at', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        $activeWorkers = PermitWorker::whereHas('workPermit', function ($q) use ($today) {
            $q->where('status', 'Disetujui')
              ->where('start_date', '<=', $today)
              ->where('end_date', '>=', $today);
        })->with('workPermit.vendor')->get();

        // Kelompokkan izin kerja dan pekerja per vendor yang berkegiatan hari ini
        $vendorsGrouped = [];
        foreach ($activePermits as $permit) {
            $vendorId = $permit->vendor_id ? (string) $permit->vendor_id : ('pic_' . md5($permit->pic_name ?? 'unknown'));
            $vendorName = $permit->vendor ? $permit->vendor->company_name : ($permit->pic_name ?: 'Vendor Eksternal');

            if (!isset($vendorsGrouped[$vendorId])) {
                $vendorsGrouped[$vendorId] = [
                    'vendor_id' => $vendorId,
                    'vendor_name' => $vendorName,
                    'total_pekerja' => 0,
                    'pekerjaan' => [],
                    'permits' => [],
                    'workers' => [],
                    'status' => 'IN AREA',
                ];
            }

            $workerCount = $permit->workers->count() > 0 ? $permit->workers->count() : ($permit->total_workers ?: 0);
            $vendorsGrouped[$vendorId]['total_pekerja'] += $workerCount;

            if ($permit->job_title && !in_array($permit->job_title, $vendorsGrouped[$vendorId]['pekerjaan'])) {
                $vendorsGrouped[$vendorId]['pekerjaan'][] = $permit->job_title;
            }
            if ($permit->permit_number && !in_array($permit->permit_number, $vendorsGrouped[$vendorId]['permits'])) {
                $vendorsGrouped[$vendorId]['permits'][] = $permit->permit_number;
            }

            foreach ($permit->workers as $w) {
                $vendorsGrouped[$vendorId]['workers'][] = [
                    'nama' => $w->worker_name,
                    'jabatan' => $w->position ?: 'Pekerja',
                    'status' => 'In Area',
                ];
            }
        }

        $activeVendorsList = array_values(array_map(function ($item) {
            return [
                'vendor_id' => $item['vendor_id'],
                'nama' => $item['vendor_name'],
                'total_pekerja' => $item['total_pekerja'],
                'pekerjaan' => implode(', ', $item['pekerjaan']),
                'permits' => $item['permits'],
                'workers' => $item['workers'],
                'status' => $item['status'],
            ];
        }, $vendorsGrouped));

        $period = strtolower((string) $request->query('period', 'monthly'));
        $activityChart = $this->buildPermitActivityChart(fn() => WorkPermit::query(), $period);

        $recentActivityLogs = [];
        $rbacSummary = null;
        if ($roleCode === 'admin') {
            try {
                if (Schema::hasTable('activity_logs')) {
                    $recentActivityLogs = ActivityLog::orderByDesc('id')->limit(8)->get();
                }
                $roles = Role::withCount('users')->orderBy('id')->get();
                $rbacSummary = [
                    'activeUsers' => User::count(),
                    'inactiveUsers' => User::onlyTrashed()->count(),
                    'totalRoles' => $roles->count(),
                    'roles' => $roles->map(fn ($r) => [
                        'id' => $r->id,
                        'code' => $r->code,
                        'name' => $r->name,
                        'users_count' => (int) $r->users_count,
                    ])->values(),
                ];
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::warning('Admin dashboard summary fallback: ' . $e->getMessage());
            }
        }

        return response()->json([
            'success' => true,
            'data' => [
                'pendingValidationCount' => $pendingValidation->count(),
                'pendingValidation' => $pendingValidation->map(fn($p) => [
                    'id' => $p->permit_number,
                    'kontraktor' => $p->vendor ? $p->vendor->company_name : $p->pic_name,
                    'jenis' => $p->job_title,
                    'pekerja' => $p->total_workers,
                    'mulai' => $p->start_date->format('Y-m-d'),
                    'statusHSE' => 'Disetujui HSE',
                ]),
                'activeVendorsCount' => count($activeVendorsList),
                'activeVendors' => $activeVendorsList,
                'activeToday' => $activePermits->map(fn($p) => [
                    'id' => $p->permit_number,
                    'permit_id' => $p->id,
                    'permit_number' => $p->permit_number,
                    'jobName' => $p->job_title,
                    'location' => $p->location ? $p->location->name : '-',
                    'shift' => $p->daily_start_time . ' - ' . $p->daily_end_time,
                ]),
                'chartData' => $activityChart['chartData'],
                'period' => $period,
                'periodSubtitle' => $activityChart['periodSubtitle'],
                'activeWorkersCount' => $activeWorkers->count(),
                'registeredVendorsCount' => Vendor::count(),
                'activeWorkers' => $activeWorkers->map(fn($w) => [
                    'nama' => $w->worker_name,
                    'jabatan' => $w->position,
                    'kontraktor' => $w->workPermit->vendor ? $w->workPermit->vendor->company_name : '-',
                    'status' => 'In Area',
                ]),
                'monitoring' => $this->hasMonitoringModuleAccess($user) ? $this->getMonitoringSummary() : null,
                'recentActivityLogs' => $recentActivityLogs,
                'rbacSummary' => $rbacSummary,
            ],
        ]);
    }

    /**
     * Build real-time permit submission activity trend chart data.
     */
    private function buildPermitActivityChart(callable $queryFactory, string $period): array
    {
        $buckets = [];
        $periodSubtitle = 'Tren izin kerja 6 bulan terakhir';

        $jakartaToday = Carbon::today('Asia/Jakarta');
        $jakartaNow = Carbon::now('Asia/Jakarta');

        if ($period === 'daily') {
            $periodSubtitle = 'Tren izin kerja 7 hari terakhir';
            for ($i = 6; $i >= 0; $i--) {
                $d = $jakartaToday->copy()->subDays($i);
                $buckets[] = [
                    'name' => $d->locale('id')->isoFormat('ddd, DD/MM'),
                    'start' => $d->copy()->startOfDay(),
                    'end' => $d->copy()->endOfDay(),
                ];
            }
        } elseif ($period === 'weekly') {
            $periodSubtitle = 'Tren izin kerja 4 minggu terakhir';
            for ($i = 3; $i >= 0; $i--) {
                $start = $jakartaToday->copy()->subWeeks($i)->startOfWeek();
                $buckets[] = [
                    'name' => 'Mgg ' . (4 - $i) . ' (' . $start->format('d/m') . ')',
                    'start' => $start,
                    'end' => $jakartaToday->copy()->subWeeks($i)->endOfWeek(),
                ];
            }
        } elseif ($period === 'yearly') {
            $periodSubtitle = 'Tren izin kerja 5 tahun terakhir';
            $currentYear = (int) $jakartaNow->format('Y');
            for ($i = 4; $i >= 0; $i--) {
                $y = $currentYear - $i;
                $buckets[] = [
                    'name' => (string) $y,
                    'start' => Carbon::create($y, 1, 1, 0, 0, 0, 'Asia/Jakarta'),
                    'end' => Carbon::create($y, 12, 31, 23, 59, 59, 'Asia/Jakarta'),
                ];
            }
        } else {
            $indoMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
            for ($i = 5; $i >= 0; $i--) {
                $m = $jakartaNow->copy()->subMonths($i);
                $monthIndex = (int) $m->format('n') - 1;
                $buckets[] = [
                    'name' => $indoMonths[$monthIndex] ?? $m->format('M'),
                    'start' => $m->copy()->startOfMonth(),
                    'end' => $m->copy()->endOfMonth(),
                ];
            }
        }

        $chartData = [];
        foreach ($buckets as $bucket) {
            $range = [$bucket['start'], $bucket['end']];
            $chartData[] = [
                'name' => $bucket['name'],
                'pengajuan' => $queryFactory()->whereBetween('created_at', $range)->count(),
                'disetujui' => $queryFactory()->whereBetween('created_at', $range)->whereIn('status', ['Disetujui', 'Selesai'])->count(),
                'ditolak' => $queryFactory()->whereBetween('created_at', $range)->where('status', 'Ditolak')->count(),
            ];
        }

        return [
            'chartData' => $chartData,
            'periodSubtitle' => $periodSubtitle,
        ];
    }

    /**
     * Check whether the user has access to any Monitoring K3 module permission.
     */
    private function hasMonitoringModuleAccess($user): bool
    {
        if (!$user) {
            return false;
        }
        $user->loadMissing('role.permissions');
        $role = $user->role;
        if (!$role) {
            return false;
        }
        if (strtolower((string) $role->code) === 'admin') {
            return true;
        }
        return $role->permissions->contains(function ($perm) {
            return is_string($perm->code) && str_starts_with($perm->code, 'monitoring.');
        });
    }

    /**
     * Get real-time monitoring and inspection summary for K3 facilities.
     */
    private function getMonitoringSummary(): array
    {
        $jakartaNow = Carbon::now('Asia/Jakarta');
        $jakartaToday = $jakartaNow->copy()->startOfDay();
        $today = $jakartaNow->toDateString();
        $monitoringData = [
            'totalFacilities' => 0,
            'aparCount' => 0,
            'hydrantCount' => 0,
            'p3kCount' => 0,
            'emergencyDoorCount' => 0,
            'safetyMirrorCount' => 0,
            'assemblyPointCount' => 0,
            'otherCount' => 0,
            'checkedThisMonth' => 0,
            'uncheckedThisMonth' => 0,
            'inspectionPercentage' => 0,
            'daysLeftInMonth' => max(0, (int) $jakartaNow->diffInDays($jakartaNow->copy()->endOfMonth())),
            'expiredCount' => 0,
            'refillQueueCount' => 0,
            'findingsCount' => 0,
            'attentionCount' => 0,
            'attentionItems' => [],
        ];

        try {
            $currentMonthStart = $jakartaNow->copy()->startOfMonth();
            $currentMonthEnd = $jakartaNow->copy()->endOfMonth();

            $facilities = SafetyFacility::with([
                'facilityLocation:id,name',
                'location:id,name',
                'consumableCycle:id,facility_id,expired_at,threshold_warning_hari',
                'latestInspection',
            ])
                ->where('status_aktif', true)
                ->get();

            $totalFacilities = $facilities->count();
            $aparCount = $facilities->where('category', 'apar')->count();
            $hydrantCount = $facilities->where('category', 'hydrant')->count();
            $p3kCount = $facilities->where('category', 'p3k')->count();
            $emergencyDoorCount = $facilities->where('category', 'emergency_door')->count();
            $safetyMirrorCount = $facilities->where('category', 'safety_mirror')->count();
            $assemblyPointCount = $facilities->where('category', 'assembly_point')->count();
            $otherCount = $emergencyDoorCount + $safetyMirrorCount + $assemblyPointCount;

            // Checked this month
            $checkedThisMonth = SafetyFacility::where('status_aktif', true)
                ->whereHas('inspections', function ($q) use ($currentMonthStart, $currentMonthEnd) {
                    $q->whereBetween('inspection_date', [$currentMonthStart, $currentMonthEnd]);
                })->count();
            $uncheckedThisMonth = max(0, $totalFacilities - $checkedThisMonth);
            $inspectionPercentage = $totalFacilities > 0 ? round(($checkedThisMonth / $totalFacilities) * 100, 1) : 0;

            $expiredCount = 0;
            $refillQueueCount = 0;
            $findingsCount = 0;
            $attentionItems = [];

            foreach ($facilities as $fac) {
                $specs = is_array($fac->specifications) ? $fac->specifications : [];
                $latestInsp = $fac->latestInspection;
                $cycle = $fac->consumableCycle;

                $isExpired = $fac->tipe_item === 'CONSUMABLE'
                    && $cycle
                    && $cycle->expired_at
                    && Carbon::parse($cycle->expired_at)->startOfDay()->lt($jakartaToday);

                $isRefill = $fac->needsRefillQueue($latestInsp);

                $facStatusUpper = strtoupper((string) $fac->status);
                $isUnitDamaged = in_array($facStatusUpper, ['RUSAK', 'CRITICAL', 'PERLU_PERHATIAN', 'NEEDS ATTENTION'], true);
                $isLatestInspFail = $latestInsp && strtolower((string) $latestInsp->result_status) === 'fail';
                // Untuk P3K, checklist merah masuk ke antrean Refill (bukan Temuan Rusak)
                $isFinding = ($fac->category !== 'p3k') && ($isUnitDamaged || $isLatestInspFail);

                if ($isExpired) {
                    $expiredCount++;
                }
                if ($isRefill) {
                    $refillQueueCount++;
                }
                if ($isFinding) {
                    $findingsCount++;
                }

                if ($isExpired || $isRefill || $isFinding) {
                    $issueLabels = [];
                    if ($isExpired) {
                        $issueLabels[] = 'Kadaluarsa';
                    }
                    if ($isRefill) {
                        $daysRem = $fac->days_until_expired;
                        if ($daysRem !== null && $daysRem >= 0 && $daysRem <= 365) {
                            $issueLabels[] = "Isi Ulang (H-1 Thn • {$daysRem} hr)";
                        } else {
                            $issueLabels[] = 'Antrean Isi Ulang';
                        }
                    }
                    if ($isFinding) {
                        if ($isUnitDamaged) {
                            $issueLabels[] = 'Unit Rusak';
                        } elseif ($isLatestInspFail) {
                            $issueLabels[] = 'Temuan Inspeksi';
                        }
                    }

                    $noteParts = [];
                    if ($isExpired && $cycle?->expired_at) {
                        $noteParts[] = 'Exp: ' . Carbon::parse($cycle->expired_at, 'Asia/Jakarta')->format('d/m/Y');
                    }
                    if (($isFinding || $fac->category === 'p3k') && $isLatestInspFail) {
                        $failedItems = $fac->extractFailedChecklistItems($latestInsp);
                        if (!empty($failedItems)) {
                            $failedNames = array_map(fn ($c) => $c['label'] . (!empty($c['jawaban']) ? " ({$c['jawaban']})" : ''), $failedItems);
                            $prefix = $fac->category === 'p3k' ? 'Perlu refill: ' : 'Gagal cek: ';
                            $noteParts[] = $prefix . implode(', ', array_slice($failedNames, 0, 4));
                        } elseif (!empty($latestInsp->notes)) {
                            $noteParts[] = trim((string) $latestInsp->notes);
                        }
                    }

                    $locationName = $fac->facilityLocation?->name
                        ?: ($fac->location?->name ?: ($specs['lokasi_detail'] ?? '-'));

                    $attentionItems[] = [
                        'id' => $fac->id,
                        'code' => $fac->code,
                        'name' => $fac->nama_item ?: $fac->code,
                        'category' => $fac->category,
                        'area_zone' => $fac->area_zone ?: '-',
                        'location_name' => $locationName,
                        'is_expired' => $isExpired,
                        'is_refill' => $isRefill,
                        'is_finding' => $isFinding,
                        'issue_labels' => $issueLabels,
                        'note' => implode(' • ', $noteParts),
                        'inspected_at' => $latestInsp?->inspection_date
                            ? Carbon::parse($latestInsp->inspection_date)->format('Y-m-d')
                            : ($fac->last_inspected_at ? Carbon::parse($fac->last_inspected_at)->format('Y-m-d') : null),
                    ];
                }
            }

            $monitoringData = [
                'totalFacilities' => $totalFacilities,
                'aparCount' => $aparCount,
                'hydrantCount' => $hydrantCount,
                'p3kCount' => $p3kCount,
                'emergencyDoorCount' => $emergencyDoorCount,
                'safetyMirrorCount' => $safetyMirrorCount,
                'assemblyPointCount' => $assemblyPointCount,
                'otherCount' => $otherCount,
                'checkedThisMonth' => $checkedThisMonth,
                'uncheckedThisMonth' => $uncheckedThisMonth,
                'inspectionPercentage' => $inspectionPercentage,
                'daysLeftInMonth' => max(0, (int) $jakartaNow->diffInDays($jakartaNow->copy()->endOfMonth())),
                'expiredCount' => $expiredCount,
                'refillQueueCount' => $refillQueueCount,
                'findingsCount' => $findingsCount,
                'attentionCount' => count($attentionItems),
                'attentionItems' => $attentionItems,
            ];
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Dashboard monitoring query fallback: ' . $e->getMessage());
        }

        return $monitoringData;
    }
}
