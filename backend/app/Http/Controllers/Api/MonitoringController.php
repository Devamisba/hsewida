<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\SafetyFacility;
use App\Models\FacilityConsumableCycle;
use App\Models\FacilityConditionSchedule;
use App\Models\FacilityRefillHistory;
use App\Models\FacilityRelocationHistory;
use App\Models\FacilityInspection;
use App\Models\FacilityAlert;
use App\Models\InspectionCapa;
use App\Models\WorkPermit;
use App\Models\AreaZone;
use App\Models\FacilityLocation;
use App\Models\Location;
use App\Services\WorkPermitService;
use App\Support\ActivityLogger;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class MonitoringController extends Controller
{
    /**
     * Get safety facilities with branching data (Consumable vs Kondisi).
     */
    public function getFacilities(Request $request)
    {
        $query = SafetyFacility::with([
            'location',
            'facilityLocation',
            'consumableCycle',
            'conditionSchedule',
            'inspections' => function ($q) {
                $q->latest()->limit(10)->with('inspector:id,name');
            },
            'refillHistories' => function ($q) {
                $q->latest()->limit(1)->with('user:id,name');
            }
        ])->where('status_aktif', true);

        if ($request->filled('category')) {
            $query->where('category', $request->category);
        }

        if ($request->filled('tipe_item')) {
            $query->where('tipe_item', strtoupper($request->tipe_item));
        }

        if ($request->filled('area_zone') && $request->area_zone !== 'all') {
            $query->where('area_zone', $request->area_zone);
        }

        if ($request->filled('search')) {
            $s = $request->search;
            $query->where(function ($q) use ($s) {
                $q->where('code', 'like', "%{$s}%")
                  ->orWhere('nama_item', 'like', "%{$s}%")
                  ->orWhere('qr_code_id', 'like', "%{$s}%")
                  ->orWhereHas('facilityLocation', function ($lq) use ($s) {
                      $lq->where('name', 'like', "%{$s}%");
                  })
                  ->orWhereHas('location', function ($lq) use ($s) {
                      $lq->where('name', 'like', "%{$s}%");
                  });
            });
        }

        $facilities = $query->orderBy('code')->get();

        // Monthly tracking info
        $selectedMonth = $request->input('month', now('Asia/Jakarta')->format('Y-m'));
        try {
            $parsedDate = Carbon::createFromFormat('Y-m', $selectedMonth, 'Asia/Jakarta');
            $targetYear = $parsedDate->year;
            $targetMonth = $parsedDate->month;
        } catch (\Exception $e) {
            $targetYear = (int) now('Asia/Jakarta')->year;
            $targetMonth = (int) now('Asia/Jakarta')->month;
            $selectedMonth = now('Asia/Jakarta')->format('Y-m');
        }

        $inspectedIds = FacilityInspection::where(function($q) use ($targetYear, $targetMonth) {
            $q->whereYear('inspection_date', $targetYear)->whereMonth('inspection_date', $targetMonth)
              ->orWhere(function($sq) use ($targetYear, $targetMonth) {
                  $sq->whereNull('inspection_date')
                     ->whereYear('created_at', $targetYear)
                     ->whereMonth('created_at', $targetMonth);
              });
        })->pluck('facility_id')->unique()->toArray();
        $inspectedSet = array_flip($inspectedIds);

        foreach ($facilities as $facility) {
            $facility->is_checked_this_month = isset($inspectedSet[$facility->id]);
            $facility->needs_refill_queue = $facility->needsRefillQueue($facility->inspections->first());
        }

        // Optional post-filter by calculated_status
        if ($request->filled('status_filter')) {
            $statusFilter = strtoupper($request->status_filter);
            $facilities = $facilities->filter(function ($item) use ($statusFilter) {
                return $item->calculated_status === $statusFilter;
            })->values();
        }

        // Optional post-filter by monthly check status (CHECKED or UNCHECKED)
        if ($request->filled('check_month_status')) {
            $cms = strtoupper($request->check_month_status);
            if ($cms === 'CHECKED' || $cms === 'CHECKED_MONTH') {
                $facilities = $facilities->filter(fn($f) => isset($inspectedSet[$f->id]))->values();
            } elseif ($cms === 'UNCHECKED' || $cms === 'UNCHECKED_MONTH') {
                $facilities = $facilities->filter(fn($f) => !isset($inspectedSet[$f->id]))->values();
            }
        }

        $totalInList = $facilities->count();
        $checkedInList = $facilities->filter(fn($f) => isset($inspectedSet[$f->id]))->count();
        $uncheckedInList = max(0, $totalInList - $checkedInList);

        return response()->json([
            'success' => true,
            'data' => $facilities,
            'monthly_tracker' => [
                'selected_month' => $selectedMonth,
                'target_year' => $targetYear,
                'target_month' => $targetMonth,
                'days_left' => max(0, (int) now('Asia/Jakarta')->endOfMonth()->diffInDays(now('Asia/Jakarta'))),
                'total' => $totalInList,
                'checked' => $checkedInList,
                'unchecked' => $uncheckedInList,
                'percentage' => $totalInList > 0 ? round(($checkedInList / $totalInList) * 100, 1) : 0,
            ],
        ]);
    }

    /**
     * Lookup facility by QR Code ID (For mobile inspector scanning).
     */
    public function getFacilityByQrId($qrCodeId)
    {
        $facility = SafetyFacility::with([
            'location',
            'facilityLocation',
            'consumableCycle',
            'conditionSchedule',
            'inspections' => function ($q) {
                $q->latest()->limit(5)->with('inspector:id,name');
            },
            'refillHistories' => function ($q) {
                $q->latest()->limit(5)->with('user:id,name');
            }
        ])->where(function ($query) use ($qrCodeId) {
            $clean = strtoupper(trim($qrCodeId));
            $query->where('qr_code_id', $clean)
                  ->orWhere('code', $clean)
                  ->orWhere('qr_code_id', 'QR-APAR-' . $clean);
          })->first();

        if (!$facility) {
            return response()->json([
                'success' => false,
                'message' => 'Fasilitas K3 dengan kode QR ini tidak ditemukan dalam database.',
            ], 404);
        }

        // Return checklist template questions along with facility data
        $template = ($facility->tipe_item === 'CONSUMABLE')
            ? [
                ['id' => 'segel_utuh', 'pertanyaan' => 'Segel / pin pengaman masih utuh & terpasang?', 'tipe' => 'boolean'],
                ['id' => 'fisik_tabung', 'pertanyaan' => 'Fisik tabung / kemasan tidak rusak, penyok, atau korosi?', 'tipe' => 'boolean'],
                ['id' => 'label_terbaca', 'pertanyaan' => 'Label identitas & tanggal kadaluarsa terbaca jelas?', 'tipe' => 'boolean'],
                ['id' => 'indikator_tekanan', 'pertanyaan' => 'Tekanan jarum indikator pada zona hijau (Normal)?', 'tipe' => 'pressure'],
                ['id' => 'aksesibilitas', 'pertanyaan' => 'Aksesibilitas bebas rintangan / tidak terhalang barang?', 'tipe' => 'boolean'],
            ]
            : [
                ['id' => 'kondisi_komponen', 'pertanyaan' => 'Kondisi fisik komponen (retak, getas, korosi, penyok)?', 'tipe' => 'skor'],
                ['id' => 'fungsi_mekanis', 'pertanyaan' => 'Fungsi mekanis (dapat dibuka / dioperasikan normal)?', 'tipe' => 'skor'],
                ['id' => 'kebocoran', 'pertanyaan' => 'Kebocoran / rembesan air atau fluida?', 'tipe' => 'skor'],
                ['id' => 'kelengkapan_aksesoris', 'pertanyaan' => 'Kelengkapan aksesoris (nozzle, kunci, selang, bracket)?', 'tipe' => 'skor'],
                ['id' => 'kebersihan_area', 'pertanyaan' => 'Kebersihan & area sekitar bebas obstruksi / penghalang?', 'tipe' => 'skor'],
            ];

        return response()->json([
            'success' => true,
            'data' => [
                'facility' => $facility,
                'checklist_template' => $template,
            ],
        ]);
    }

    /**
     * Get inspection history for a specific safety facility.
     */
    public function getFacilityInspections($id)
    {
        $facility = SafetyFacility::with(['location', 'facilityLocation', 'consumableCycle', 'conditionSchedule'])->findOrFail($id);
        $inspections = FacilityInspection::where('facility_id', $facility->id)
            ->with('inspector:id,name')
            ->latest()
            ->get();

        return response()->json([
            'success' => true,
            'data' => [
                'facility' => $facility,
                'inspections' => $inspections,
            ]
        ]);
    }

    /**
     * Get all facility inspection statuses with multi-criteria filtering (Modul Inspeksi).
     * Encompasses the full facility fleet so inspectors know which are Checked vs Unchecked.
     */
    public function getAllInspections(Request $request)
    {
        $category = $request->input('category', 'all');
        $areaZone = $request->input('area_zone', 'ALL');
        $checkStatus = $request->input('check_status', 'ALL'); // ALL, UNCHECKED, CHECKED, PENDING, VERIFIED
        $verificationStatus = $request->input('verification_status', 'ALL');
        $resultStatus = $request->input('result_status', 'ALL');
        $dateRange = $request->input('date_range', 'all');
        $search = trim($request->input('search', ''));
        $sortBy = $request->input('sort_by', 'code_asc'); // code_asc, unchecked_first, checked_first, latest

        // Selected month handling for monthly schedule & real-time tracker
        $selectedMonth = $request->input('month', now('Asia/Jakarta')->format('Y-m'));
        try {
            $parsedDate = Carbon::createFromFormat('Y-m', $selectedMonth, 'Asia/Jakarta');
            $targetYear = $parsedDate->year;
            $targetMonth = $parsedDate->month;
        } catch (\Exception $e) {
            $targetYear = (int) now('Asia/Jakarta')->year;
            $targetMonth = (int) now('Asia/Jakarta')->month;
            $selectedMonth = now('Asia/Jakarta')->format('Y-m');
        }

        $selectedMonthStart = Carbon::create($targetYear, $targetMonth, 1, 0, 0, 0, 'Asia/Jakarta')->startOfMonth();
        $jakartaNow = Carbon::now('Asia/Jakarta');
        $currentMonthStart = $jakartaNow->copy()->startOfMonth();
        if ($selectedMonthStart->lt($currentMonthStart)) {
            $daysLeftInMonth = 0;
        } elseif ($selectedMonthStart->gt($currentMonthStart)) {
            $daysLeftInMonth = $selectedMonthStart->daysInMonth;
        } else {
            $daysLeftInMonth = max(0, (int) $jakartaNow->copy()->diffInDays($jakartaNow->copy()->endOfMonth()));
        }

        $applyMonthScope = function ($q) use ($targetYear, $targetMonth) {
            $q->where(function ($mq) use ($targetYear, $targetMonth) {
                $mq->where(function ($dq) use ($targetYear, $targetMonth) {
                    $dq->whereYear('inspection_date', $targetYear)
                       ->whereMonth('inspection_date', $targetMonth);
                })->orWhere(function ($cq) use ($targetYear, $targetMonth) {
                    $cq->whereNull('inspection_date')
                       ->whereYear('created_at', $targetYear)
                       ->whereMonth('created_at', $targetMonth);
                });
            });
        };

        $monthInspectionsQuery = FacilityInspection::query();
        $applyMonthScope($monthInspectionsQuery);

        $latestInspectionIdsInMonth = (clone $monthInspectionsQuery)
            ->selectRaw('MAX(id) as latest_id')
            ->groupBy('facility_id')
            ->pluck('latest_id')
            ->map(fn($id) => (int) $id)
            ->filter()
            ->values()
            ->toArray();

        $checkedFacilityIdsThisMonth = (clone $monthInspectionsQuery)
            ->distinct()
            ->pluck('facility_id')
            ->map(fn($id) => (int) $id)
            ->values()
            ->toArray();
        $checkedFacilitySet = array_flip($checkedFacilityIdsThisMonth);

        $applyLatestInMonthScope = function ($q) use ($latestInspectionIdsInMonth) {
            if (empty($latestInspectionIdsInMonth)) {
                $q->whereRaw('1 = 0');
            } else {
                $q->whereIn('facility_inspections.id', $latestInspectionIdsInMonth);
            }
        };

        $applyVerifiedScope = function ($q) use ($applyLatestInMonthScope) {
            $applyLatestInMonthScope($q);
            $q->where(function ($vq) {
                $vq->where('verification_status', 'VERIFIED')
                   ->orWhere('inspection_stage', 'PIC_VERIFIED');
            });
        };

        $applyPendingScope = function ($q) use ($applyLatestInMonthScope) {
            $applyLatestInMonthScope($q);
            $q->where(function ($sq) {
                $sq->whereNull('verification_status')
                   ->orWhereNotIn('verification_status', ['VERIFIED', 'REVISE', 'REFILL_REQUESTED']);
            })->where(function ($sq) {
                $sq->whereNull('inspection_stage')
                   ->orWhere('inspection_stage', '!=', 'PIC_VERIFIED');
            });
        };

        $query = SafetyFacility::with([
            'location',
            'facilityLocation',
            'consumableCycle',
            'conditionSchedule',
        ]);

        if ($request->boolean('active_only', false)) {
            $query->where('status_aktif', true);
        }

        // 1. Filter Category (apar, hydrant, emergency_door, p3k, safety_mirror, assembly_point, all)
        if ($category && $category !== 'all' && $category !== 'ALL') {
            $query->where('category', strtolower($category));
        }

        // 2. Filter Area Zone (UMUM, FACTORY 1, FACTORY 2 & WORKSHOP, WARE HOUSE)
        if ($areaZone && $areaZone !== 'ALL' && $areaZone !== 'all') {
            $query->where('area_zone', strtoupper($areaZone));
        }

        // 3. Search Keyword
        if ($search !== '') {
            $query->where(function ($q) use ($search, $applyLatestInMonthScope) {
                $q->where('code', 'like', "%{$search}%")
                  ->orWhere('nama_item', 'like', "%{$search}%")
                  ->orWhere('qr_code_id', 'like', "%{$search}%")
                  ->orWhere('area_zone', 'like', "%{$search}%")
                  ->orWhereHas('facilityLocation', function ($lq) use ($search) {
                      $lq->where('name', 'like', "%{$search}%");
                  })
                  ->orWhereHas('location', function ($lq) use ($search) {
                      $lq->where('name', 'like', "%{$search}%");
                  })
                  ->orWhereHas('inspections', function ($iq) use ($search, $applyLatestInMonthScope) {
                      $applyLatestInMonthScope($iq);
                      $iq->where(function ($sq) use ($search) {
                          $sq->where('inspector_name', 'like', "%{$search}%")
                             ->orWhere('pic_name', 'like', "%{$search}%")
                             ->orWhere('notes', 'like', "%{$search}%")
                             ->orWhere('verification_notes', 'like', "%{$search}%");
                      });
                  });
            });
        }

        // 4. Filter Date Range on inspection in selected month cycle
        if ($dateRange !== 'all') {
            $query->whereHas('inspections', function ($iq) use ($dateRange, $applyLatestInMonthScope, $targetYear, $targetMonth) {
                $applyLatestInMonthScope($iq);
                if ($dateRange === 'today') {
                    $iq->whereDate('created_at', Carbon::today('Asia/Jakarta'));
                } elseif ($dateRange === 'last_7_days') {
                    $iq->whereDate('created_at', '>=', Carbon::today('Asia/Jakarta')->subDays(7));
                } elseif ($dateRange === 'this_month') {
                    $iq->whereYear('created_at', $targetYear)
                       ->whereMonth('created_at', $targetMonth);
                }
            });
        }

        // 5. Filter Check Status (UNCHECKED vs CHECKED vs PENDING vs VERIFIED in selected month)
        if ($checkStatus === 'UNCHECKED' || $checkStatus === 'UNCHECKED_MONTH') {
            if (!empty($checkedFacilityIdsThisMonth)) {
                $query->whereNotIn('safety_facilities.id', $checkedFacilityIdsThisMonth);
            }
        } elseif ($checkStatus === 'CHECKED' || $checkStatus === 'CHECKED_MONTH') {
            if (empty($checkedFacilityIdsThisMonth)) {
                $query->whereRaw('1 = 0');
            } else {
                $query->whereIn('safety_facilities.id', $checkedFacilityIdsThisMonth);
            }
        } elseif ($checkStatus === 'PENDING') {
            $query->whereHas('inspections', $applyPendingScope);
        } elseif ($checkStatus === 'VERIFIED') {
            $query->whereHas('inspections', $applyVerifiedScope);
        }

        // 6. Filter verification_status (if passed specifically, scoped to selected month)
        if ($verificationStatus && $verificationStatus !== 'ALL') {
            $vst = strtoupper($verificationStatus);
            if (in_array($vst, ['VERIFIED', 'TERVERIFIKASI'])) {
                $query->whereHas('inspections', $applyVerifiedScope);
            } elseif (in_array($vst, ['PENDING', 'WAITING', 'MENUNGGU', 'MENUNGGU_VERIFIKASI'])) {
                $query->whereHas('inspections', $applyPendingScope);
            } elseif ($vst === 'REFILL_REQUESTED' || $vst === 'REVISE') {
                $query->whereHas('inspections', function ($q) use ($vst, $applyLatestInMonthScope) {
                    $applyLatestInMonthScope($q);
                    $q->where('verification_status', $vst);
                });
            }
        }

        $damagedFacilityStatuses = ['RUSAK', 'CRITICAL', 'PERLU_PERHATIAN', 'PERLU_PERBAIKAN', 'NEEDS ATTENTION'];

        // 7. Filter result_status (Pass vs Fail, scoped to selected month + active damaged facilities on Fail)
        if ($resultStatus && $resultStatus !== 'ALL') {
            if ($resultStatus === 'Fail') {
                $query->where(function ($sub) use ($applyLatestInMonthScope, $damagedFacilityStatuses) {
                    $sub->whereHas('inspections', function ($q) use ($applyLatestInMonthScope) {
                        $applyLatestInMonthScope($q);
                        $q->where('result_status', 'Fail');
                    })->orWhere(function ($dq) use ($damagedFacilityStatuses, $applyLatestInMonthScope) {
                        $dq->whereIn(DB::raw('UPPER(COALESCE(status, ""))'), $damagedFacilityStatuses)
                           ->whereDoesntHave('inspections', function ($q) use ($applyLatestInMonthScope) {
                               $applyLatestInMonthScope($q);
                               $q->where('result_status', 'Pass');
                           });
                    });
                });
            } else {
                $query->whereHas('inspections', function ($q) use ($resultStatus, $applyLatestInMonthScope) {
                    $applyLatestInMonthScope($q);
                    $q->where('result_status', $resultStatus);
                });
            }
        }

        // Calculate KPI summary on base query (category + zone) scoped to selected month
        $baseQuery = SafetyFacility::where('status_aktif', true);
        if ($category && $category !== 'all' && $category !== 'ALL') {
            $baseQuery->where('category', strtolower($category));
        }
        if ($areaZone && $areaZone !== 'ALL' && $areaZone !== 'all') {
            $baseQuery->where('area_zone', strtoupper($areaZone));
        }

        $totalFacilities = (clone $baseQuery)->count();

        // Real-time monthly tracker counts for selected month
        $checkedThisMonth = empty($checkedFacilityIdsThisMonth)
            ? 0
            : (clone $baseQuery)->whereIn('id', $checkedFacilityIdsThisMonth)->count();
        $uncheckedThisMonth = max(0, $totalFacilities - $checkedThisMonth);

        $verifiedCount = (clone $baseQuery)->whereHas('inspections', $applyVerifiedScope)->count();
        $pendingCount = (clone $baseQuery)->whereHas('inspections', $applyPendingScope)->count();

        $findingsCount = (clone $baseQuery)->where(function ($sub) use ($applyLatestInMonthScope, $damagedFacilityStatuses) {
            $sub->whereHas('inspections', function ($q) use ($applyLatestInMonthScope) {
                $applyLatestInMonthScope($q);
                $q->where('result_status', 'Fail');
            })->orWhere(function ($dq) use ($damagedFacilityStatuses, $applyLatestInMonthScope) {
                $dq->whereIn(DB::raw('UPPER(COALESCE(status, ""))'), $damagedFacilityStatuses)
                   ->whereDoesntHave('inspections', function ($q) use ($applyLatestInMonthScope) {
                       $applyLatestInMonthScope($q);
                       $q->where('result_status', 'Pass');
                   });
            });
        })->count();
        $passedCount = (clone $baseQuery)->whereHas('inspections', function ($q) use ($applyLatestInMonthScope) {
            $applyLatestInMonthScope($q);
            $q->where('result_status', 'Pass');
        })->count();

        // Zone counts for active category
        $zoneBase = SafetyFacility::where('status_aktif', true);
        if ($category && $category !== 'all' && $category !== 'ALL') {
            $zoneBase->where('category', strtolower($category));
        }

        $zoneCounts = [
            'ALL' => (clone $zoneBase)->count(),
        ];
        $groupedZoneCounts = (clone $zoneBase)
            ->selectRaw('UPPER(COALESCE(area_zone, "")) as zone_key, COUNT(*) as total')
            ->groupBy('zone_key')
            ->pluck('total', 'zone_key');
        foreach ($groupedZoneCounts as $zKey => $zTotal) {
            if ($zKey !== '') {
                $zoneCounts[$zKey] = (int) $zTotal;
            }
        }

        // Category counts (Fleet wide)
        $categoryCounts = [
            'all' => SafetyFacility::where('status_aktif', true)->count(),
            'apar' => SafetyFacility::where('status_aktif', true)->where('category', 'apar')->count(),
            'hydrant' => SafetyFacility::where('status_aktif', true)->where('category', 'hydrant')->count(),
            'emergency_door' => SafetyFacility::where('status_aktif', true)->where('category', 'emergency_door')->count(),
            'p3k' => SafetyFacility::where('status_aktif', true)->where('category', 'p3k')->count(),
            'safety_mirror' => SafetyFacility::where('status_aktif', true)->where('category', 'safety_mirror')->count(),
            'assembly_point' => SafetyFacility::where('status_aktif', true)->where('category', 'assembly_point')->count(),
        ];

        // Apply Sorting (MySQL strict-mode safe, scoped to selected month)
        if ($sortBy === 'unchecked_first') {
            if (!empty($checkedFacilityIdsThisMonth)) {
                $checkedPlaceholders = implode(',', $checkedFacilityIdsThisMonth);
                $query->orderByRaw("CASE WHEN safety_facilities.id IN ({$checkedPlaceholders}) THEN 1 ELSE 0 END ASC");
            }
            $query->orderBy('safety_facilities.code', 'asc');
        } elseif ($sortBy === 'checked_first') {
            if (!empty($checkedFacilityIdsThisMonth)) {
                $checkedPlaceholders = implode(',', $checkedFacilityIdsThisMonth);
                $query->orderByRaw("CASE WHEN safety_facilities.id IN ({$checkedPlaceholders}) THEN 0 ELSE 1 END ASC");
            }
            $query->orderBy('safety_facilities.code', 'asc');
        } elseif ($sortBy === 'latest') {
            if (!empty($latestInspectionIdsInMonth)) {
                $latestPlaceholders = implode(',', $latestInspectionIdsInMonth);
                $query->orderByRaw(
                    "(SELECT MAX(fi_sort.created_at) FROM facility_inspections fi_sort WHERE fi_sort.facility_id = safety_facilities.id AND fi_sort.id IN ({$latestPlaceholders})) IS NULL ASC"
                )->orderByRaw(
                    "(SELECT MAX(fi_sort.created_at) FROM facility_inspections fi_sort WHERE fi_sort.facility_id = safety_facilities.id AND fi_sort.id IN ({$latestPlaceholders})) DESC"
                );
            }
            $query->orderBy('safety_facilities.code', 'asc');
        } else {
            // Default: strict alphabetical / natural code sorting
            $query->orderBy('code', 'asc');
        }

        // Pagination
        $perPage = (int) $request->input('per_page', 15);
        $page = max(1, (int) $request->input('page', 1));

        $totalFiltered = (clone $query)->count();
        if ($perPage > 0) {
            $facilities = $query->skip(($page - 1) * $perPage)->take($perPage)->get();
        } else {
            $facilities = $query->get();
        }

        // Load latest inspection within selected cycle month per facility
        $monthInspectionsMap = !empty($latestInspectionIdsInMonth)
            ? FacilityInspection::with('inspector:id,name')
                ->whereIn('id', $latestInspectionIdsInMonth)
                ->get()
                ->keyBy('facility_id')
            : collect();

        // Transform into uniform inspection view items (scoped to selected month)
        $items = $facilities->map(function ($fac) use ($checkedFacilitySet, $monthInspectionsMap) {
            $latest = $monthInspectionsMap->get($fac->id);
            $hasInspection = !is_null($latest);

            // Determine unified check status
            $checkStatus = 'UNCHECKED';
            $checkStatusLabel = 'Belum Dicek';
            if ($hasInspection) {
                if ($latest->verification_status === 'VERIFIED' || $latest->inspection_stage === 'PIC_VERIFIED') {
                    $checkStatus = 'VERIFIED';
                    $checkStatusLabel = 'Terverifikasi Safety Officer';
                } elseif ($latest->verification_status === 'REVISE') {
                    $checkStatus = 'REVISE';
                    $checkStatusLabel = 'Perlu Revisi';
                } elseif ($latest->verification_status === 'REFILL_REQUESTED') {
                    $checkStatus = 'REFILL_REQUESTED';
                    $checkStatusLabel = 'Perlu Refill';
                } else {
                    $checkStatus = 'PENDING';
                    $checkStatusLabel = 'Menunggu Safety Officer';
                }
            }

            $specs = $fac->specifications ?? [];
            $isPlantValid = $hasInspection ? ($specs['is_plant_geofence_valid'] ?? true) : false;
            $isFacilityValid = $hasInspection ? ($specs['is_facility_geofence_valid'] ?? true) : false;
            $isCameraRealtime = $hasInspection ? ($specs['is_camera_realtime'] ?? true) : false;
            $gpsCoordinates = $hasInspection ? ($specs['gps_coordinates'] ?? '-7.604512, 112.729188') : null;
            $gpsAccuracy = $hasInspection ? ($specs['gps_accuracy'] ?? '±3m') : null;
            $picPlantValid = ($checkStatus === 'VERIFIED') ? ($specs['pic_plant_geofence_valid'] ?? true) : false;

            return [
                'facility_id' => $fac->id,
                'facility_code' => $fac->code,
                'facility_name' => $fac->nama_item,
                'category' => $fac->category,
                'area_zone' => $fac->area_zone,
                'status_aktif' => (bool) $fac->status_aktif,
                'area_name' => $fac->location?->name ?? null,
                'location_name' => $fac->facilityLocation?->name ?? ($fac->location?->name ?? 'Pabrik Widatra'),
                'calculated_status' => $fac->calculated_status,
                'has_inspection' => $hasInspection,
                'check_status' => $checkStatus,
                'check_status_label' => $checkStatusLabel,
                // Latest inspection details (if inspected)
                'inspection_id' => $latest?->id,
                'inspection_date' => $latest?->created_at ? $latest->created_at->format('Y-m-d H:i:s') : $latest?->inspection_date,
                'inspector_name' => $latest?->inspector_name ?? ($latest?->inspector?->name ?? null),
                'pic_name' => $latest?->pic_name ?? null,
                'tipe_checklist' => $latest?->tipe_checklist,
                'checklist_results' => $latest?->checklist_results ?? [],
                'result_status' => $latest?->result_status,
                'inspection_stage' => $latest?->inspection_stage,
                'verification_status' => $latest?->verification_status,
                'verification_notes' => $latest?->verification_notes,
                'verified_at' => $latest?->verified_at ? ($latest->verified_at instanceof \Carbon\Carbon ? $latest->verified_at->format('Y-m-d H:i:s') : Carbon::parse($latest->verified_at)->format('Y-m-d H:i:s')) : null,
                'notes' => $latest?->notes,
                'foto_bukti' => $latest?->foto_bukti ?? [],
                // Geofence & Realtime Camera Validation
                'is_plant_geofence_valid' => $isPlantValid,
                'is_facility_geofence_valid' => $isFacilityValid,
                'is_camera_realtime' => $isCameraRealtime,
                'gps_coordinates' => $gpsCoordinates,
                'gps_accuracy' => $gpsAccuracy,
                'pic_plant_geofence_valid' => $picPlantValid,
                'is_checked_this_month' => isset($checkedFacilitySet[$fac->id]),
                'facility' => $fac,
            ];
        });

        return response()->json([
            'success' => true,
            'data' => [
                'items' => $items,
                'inspections' => $items, // backward-compatible alias
                'pagination' => [
                    'total' => $totalFiltered,
                    'per_page' => $perPage,
                    'current_page' => $page,
                    'last_page' => $perPage > 0 ? (int) ceil($totalFiltered / $perPage) : 1,
                ],
                'summary' => [
                    'total' => $totalFacilities,
                    'total_facilities' => $totalFacilities,
                    'checked' => $checkedThisMonth,
                    'unchecked' => $uncheckedThisMonth,
                    'checked_this_month' => $checkedThisMonth,
                    'unchecked_this_month' => $uncheckedThisMonth,
                    'percentage_this_month' => $totalFacilities > 0 ? round(($checkedThisMonth / $totalFacilities) * 100, 1) : 0,
                    'selected_month' => $selectedMonth,
                    'days_left_in_month' => $daysLeftInMonth,
                    'all_time_checked' => $checkedThisMonth,
                    'all_time_unchecked' => $uncheckedThisMonth,
                    'verified' => $verifiedCount,
                    'pending_verification' => $pendingCount,
                    'findings' => $findingsCount,
                    'passed' => $passedCount,
                ],
                'category_counts' => $categoryCounts,
                'zone_counts' => $zoneCounts,
            ],
        ]);
    }

    /**
     * Store a new safety facility asset with branching logic.
     */
    public function storeFacility(Request $request)
    {
        $validated = $request->validate([
            'code' => 'required|string|unique:safety_facilities,code|max:50',
            'nama_item' => 'nullable|string|max:150',
            'name' => 'nullable|string|max:150',
            'category' => 'required|in:apar,hydrant,emergency_door,p3k,safety_mirror,assembly_point',
            'tipe_item' => 'required|in:CONSUMABLE,KONDISI',
            'facility_location_id' => 'nullable|integer|exists:facility_locations,id',
            'location' => 'nullable',
            'area_zone' => 'nullable|string|max:100',
            'specifications' => 'nullable|array',
            // Consumable specific
            'expired_at' => 'required_if:tipe_item,CONSUMABLE|nullable|date',
            'threshold_warning_hari' => 'nullable|integer|min:1',
            // Kondisi specific
            'interval_pemeriksaan_hari' => 'nullable|integer|min:1',
        ]);

        $facilityLocationId = $this->resolveFacilityLocationId(
            $validated['facility_location_id'] ?? ($validated['location'] ?? null)
        );
        if (!$facilityLocationId) {
            return response()->json([
                'success' => false,
                'message' => 'Lokasi fasilitas K3 wajib dipilih atau diisi.',
            ], 422);
        }

        // Auto-generate unique QR Code ID
        $prefix = strtoupper($validated['category']);
        $cleanCode = strtoupper(str_replace([' ', '-', '/'], '', $validated['code']));
        $qrCodeId = 'QR-' . $cleanCode;
        if (SafetyFacility::where('qr_code_id', $qrCodeId)->exists()) {
            $qrCodeId .= '-' . strtoupper(substr(md5(uniqid()), 0, 4));
        }

        $namaItem = trim((string)($validated['nama_item'] ?? ($validated['name'] ?? ''))) ?: "{$prefix} {$validated['code']}";
        $areaZone = strtoupper(trim($validated['area_zone'] ?? 'UMUM')) ?: 'UMUM';

        $facility = SafetyFacility::create([
            'code' => $validated['code'],
            'nama_item' => $namaItem,
            'category' => $validated['category'],
            'tipe_item' => $validated['tipe_item'],
            'qr_code_id' => $qrCodeId,
            'tanggal_daftar' => now()->toDateString(),
            'facility_location_id' => $facilityLocationId,
            'area_zone' => $areaZone,
            'specifications' => $validated['specifications'] ?? null,
            'status' => 'Good',
            'status_aktif' => true,
        ]);

        if ($validated['tipe_item'] === 'CONSUMABLE') {
            FacilityConsumableCycle::create([
                'facility_id' => $facility->id,
                'expired_at' => $validated['expired_at'],
                'threshold_warning_hari' => $validated['threshold_warning_hari'] ?? 30,
                'last_refilled_at' => now()->toDateString(),
            ]);
        } else {
            FacilityConditionSchedule::create([
                'facility_id' => $facility->id,
                'interval_pemeriksaan_hari' => $validated['interval_pemeriksaan_hari'] ?? 30,
                'terakhir_diperiksa' => now()->toDateString(),
                'status_kondisi_terakhir' => 'BAIK',
            ]);
        }

        ActivityLogger::record(
            $request->user(),
            'facility',
            'create',
            $facility->code,
            "Menambahkan fasilitas K3 baru {$facility->code} ({$facility->nama_item}) di zona {$facility->area_zone}.",
            ['target_type' => 'safety_facility', 'target_id' => $facility->id]
        );

        return response()->json([
            'success' => true,
            'message' => 'Fasilitas K3 berhasil didaftarkan.',
            'data' => $facility->load(['location', 'facilityLocation', 'consumableCycle', 'conditionSchedule']),
        ], 201);
    }

    /**
     * Import multiple safety facilities from an Excel / JSON batch.
     * Supports all categories: APAR, Hydrant, P3K, Emergency Door, Safety Mirror, Assembly Point.
     */
    public function importFacilities(Request $request)
    {
        $request->validate([
            'facilities' => 'required|array|min:1',
            'facilities.*.code' => 'required|string|max:50',
            'facilities.*.category' => 'required|string',
        ]);

        $facilitiesData = $request->input('facilities');
        $validZones = AreaZone::pluck('name')
            ->map(fn ($name) => strtoupper(trim((string) $name)))
            ->filter()
            ->values()
            ->toArray();
        if (empty($validZones)) {
            $validZones = ['UMUM', 'FACTORY 1', 'FACTORY 2 & WORKSHOP', 'WARE HOUSE', 'LAB QC'];
        }
        $importedCount = 0;
        $updatedCount = 0;
        $errors = [];

        foreach ($facilitiesData as $index => $row) {
            $rowNum = $index + 1;
            try {
                $code = strtoupper(trim($row['code'] ?? ''));
                if (!$code) {
                    $errors[] = "Baris {$rowNum}: Kode fasilitas tidak boleh kosong.";
                    continue;
                }

                $rawCategory = strtolower(trim($row['category'] ?? 'apar'));
                $categoryMap = [
                    'apar' => 'apar',
                    'hydrant' => 'hydrant',
                    'emergency_door' => 'emergency_door',
                    'pintu_darurat' => 'emergency_door',
                    'pintu emergency' => 'emergency_door',
                    'pintu' => 'emergency_door',
                    'emergency' => 'emergency_door',
                    'p3k' => 'p3k',
                    'first_aid' => 'p3k',
                    'safety_mirror' => 'safety_mirror',
                    'safety mirror' => 'safety_mirror',
                    'cermin' => 'safety_mirror',
                    'mirror' => 'safety_mirror',
                    'assembly_point' => 'assembly_point',
                    'assembly point' => 'assembly_point',
                    'titik_kumpul' => 'assembly_point',
                    'titik kumpul' => 'assembly_point',
                    'assembly' => 'assembly_point',
                ];
                $category = $categoryMap[$rawCategory] ?? 'apar';

                // Determine tipe_item (CONSUMABLE for apar & p3k, KONDISI for others)
                $tipeItem = strtoupper(trim($row['tipe_item'] ?? ''));
                if (!in_array($tipeItem, ['CONSUMABLE', 'KONDISI'])) {
                    $tipeItem = in_array($category, ['apar', 'p3k']) ? 'CONSUMABLE' : 'KONDISI';
                }

                // Resolve Facility Location (Master Data Lokasi Fasilitas K3)
                $locationName = trim($row['location_name'] ?? ($row['lokasi'] ?? ($row['location'] ?? 'Area Pabrik PT Widatra')));
                $facilityLocationId = $this->resolveFacilityLocationId($locationName);

                // Area Zone (mengacu pada Master Data Zona Kawasan)
                $rawZone = strtoupper(trim($row['area_zone'] ?? ($row['zone'] ?? 'UMUM')));
                $areaZone = in_array($rawZone, $validZones, true) ? $rawZone : 'UMUM';

                // Name / Nama Item
                $namaItem = trim($row['nama_item'] ?? ($row['name'] ?? ''));
                if (!$namaItem) {
                    $categoryLabels = [
                        'apar' => 'APAR',
                        'hydrant' => 'Hydrant',
                        'emergency_door' => 'Pintu Emergency',
                        'p3k' => 'Kotak P3K',
                        'safety_mirror' => 'Safety Mirror',
                        'assembly_point' => 'Assembly Point',
                    ];
                    $lbl = $categoryLabels[$category] ?? strtoupper($category);
                    $namaItem = "{$lbl} {$code}";
                }

                // QR Code ID
                $cleanCode = preg_replace('/[^A-Za-z0-9]/', '', $code);
                $qrCodeId = 'QR-' . $cleanCode;

                // Specifications
                $specifications = [];
                if (!empty($row['specifications']) && is_array($row['specifications'])) {
                    $specifications = $row['specifications'];
                } else {
                    if (!empty($row['media_tipe'])) $specifications['media_tipe'] = trim($row['media_tipe']);
                    if (!empty($row['kapasitas_berat'])) $specifications['kapasitas_berat'] = trim($row['kapasitas_berat']);
                    if (!empty($row['tekanan_standar'])) $specifications['tekanan_standar'] = trim($row['tekanan_standar']);
                    if (!empty($row['merk'])) $specifications['merk'] = trim($row['merk']);
                    if (!empty($row['no_seri'])) $specifications['no_seri'] = trim($row['no_seri']);
                }

                // Check existing
                $existing = SafetyFacility::where('code', $code)->first();
                if ($existing) {
                    $existing->update([
                        'nama_item' => $namaItem,
                        'category' => $category,
                        'tipe_item' => $tipeItem,
                        'facility_location_id' => $facilityLocationId ?: $existing->facility_location_id,
                        'area_zone' => $areaZone,
                        'specifications' => array_merge($existing->specifications ?? [], $specifications),
                        'latitude' => !empty($row['latitude']) ? (float)$row['latitude'] : $existing->latitude,
                        'longitude' => !empty($row['longitude']) ? (float)$row['longitude'] : $existing->longitude,
                        'status_aktif' => true,
                    ]);
                    $facility = $existing;
                    $updatedCount++;
                } else {
                    // Check qr_code_id collision
                    if (SafetyFacility::where('qr_code_id', $qrCodeId)->exists()) {
                        $qrCodeId .= '-' . strtoupper(substr(md5(uniqid()), 0, 4));
                    }

                    $facility = SafetyFacility::create([
                        'code' => $code,
                        'nama_item' => $namaItem,
                        'category' => $category,
                        'tipe_item' => $tipeItem,
                        'qr_code_id' => $qrCodeId,
                        'tanggal_daftar' => now()->toDateString(),
                        'facility_location_id' => $facilityLocationId,
                        'area_zone' => $areaZone,
                        'latitude' => !empty($row['latitude']) ? (float)$row['latitude'] : null,
                        'longitude' => !empty($row['longitude']) ? (float)$row['longitude'] : null,
                        'specifications' => !empty($specifications) ? $specifications : null,
                        'status' => 'Good',
                        'status_aktif' => true,
                    ]);
                    $importedCount++;
                }

                // Branching Consumable vs Kondisi
                if ($tipeItem === 'CONSUMABLE') {
                    $expiredAt = null;
                    if (!empty($row['expired_at'])) {
                        try {
                            $expiredAt = Carbon::parse($row['expired_at'])->toDateString();
                        } catch (\Exception $e) {
                            $expiredAt = now()->addYear()->toDateString();
                        }
                    } else {
                        $expiredAt = now()->addYear()->toDateString();
                    }

                    $thresholdWarning = !empty($row['threshold_warning_hari']) ? (int)$row['threshold_warning_hari'] : 90;

                    FacilityConsumableCycle::updateOrCreate(
                        ['facility_id' => $facility->id],
                        [
                            'expired_at' => $expiredAt,
                            'threshold_warning_hari' => $thresholdWarning,
                            'last_refilled_at' => !empty($row['last_refilled_at']) ? Carbon::parse($row['last_refilled_at'])->toDateString() : now()->toDateString(),
                            'media_tipe' => $specifications['media_tipe'] ?? 'POWDER',
                            'kapasitas_berat' => $specifications['kapasitas_berat'] ?? '6 KG',
                        ]
                    );
                } else {
                    $interval = !empty($row['interval_pemeriksaan_hari']) ? (int)$row['interval_pemeriksaan_hari'] : 30;
                    FacilityConditionSchedule::updateOrCreate(
                        ['facility_id' => $facility->id],
                        [
                            'interval_pemeriksaan_hari' => $interval,
                            'terakhir_diperiksa' => !empty($row['terakhir_diperiksa']) ? Carbon::parse($row['terakhir_diperiksa'])->toDateString() : now()->toDateString(),
                            'status_kondisi_terakhir' => 'BAIK',
                        ]
                    );
                }

            } catch (\Exception $e) {
                $errors[] = "Baris {$rowNum} (Kode: " . ($row['code'] ?? 'Unknown') . "): " . $e->getMessage();
            }
        }

        return response()->json([
            'success' => true,
            'message' => "Proses import selesai. Berhasil ditambahkan: {$importedCount}, diperbarui: {$updatedCount}" . (count($errors) > 0 ? ", gagal: " . count($errors) : ""),
            'data' => [
                'imported_count' => $importedCount,
                'updated_count' => $updatedCount,
                'total_processed' => $importedCount + $updatedCount,
                'error_count' => count($errors),
                'errors' => $errors,
            ],
        ]);
    }

    /**
     * Update an existing safety facility asset (CRUD Update).
     */
    public function updateFacility(Request $request, $id)
    {
        $facility = SafetyFacility::with(['location', 'facilityLocation'])->findOrFail($id);

        $validated = $request->validate([
            'code' => 'sometimes|required|string|max:50|unique:safety_facilities,code,' . $facility->id,
            'nama_item' => 'nullable|string|max:150',
            'name' => 'nullable|string|max:150',
            'category' => 'sometimes|required|in:apar,hydrant,emergency_door,p3k,safety_mirror,assembly_point',
            'tipe_item' => 'sometimes|required|in:CONSUMABLE,KONDISI',
            'facility_location_id' => 'nullable|integer|exists:facility_locations,id',
            'location' => 'nullable',
            'area_zone' => 'nullable|string|max:100',
            'latitude' => 'nullable|numeric|between:-90,90',
            'longitude' => 'nullable|numeric|between:-180,180',
            'specifications' => 'nullable|array',
            'status' => 'nullable|in:Good,Needs Attention,Critical',
            'relocation_reason' => 'nullable|string|max:255',
            // Consumable specific
            'expired_at' => 'nullable|date',
            'threshold_warning_hari' => 'nullable|integer|min:1',
            // Kondisi specific
            'interval_pemeriksaan_hari' => 'nullable|integer|min:1',
        ]);

        $beforeSnapshot = $this->captureFacilityLocationSnapshot($facility);

        DB::transaction(function () use ($request, $facility, $validated, $beforeSnapshot) {
            if (!empty($validated['facility_location_id'])) {
                $facility->facility_location_id = (int)$validated['facility_location_id'];
            } elseif (array_key_exists('location', $validated) && !empty($validated['location'])) {
                $resolvedLocId = $this->resolveFacilityLocationId($validated['location']);
                if ($resolvedLocId) {
                    $facility->facility_location_id = $resolvedLocId;
                }
            }

            if (isset($validated['code'])) {
                $facility->code = trim($validated['code']);
            }
            if (isset($validated['nama_item'])) {
                $facility->nama_item = trim($validated['nama_item']);
            } elseif (isset($validated['name'])) {
                $facility->nama_item = trim($validated['name']);
            }
            if (isset($validated['category'])) {
                $facility->category = $validated['category'];
            }
            if (isset($validated['tipe_item'])) {
                $facility->tipe_item = $validated['tipe_item'];
            }
            if (isset($validated['area_zone'])) {
                $facility->area_zone = $validated['area_zone'];
            }
            if (isset($validated['latitude'])) {
                $facility->latitude = (float)$validated['latitude'];
            }
            if (isset($validated['longitude'])) {
                $facility->longitude = (float)$validated['longitude'];
            }
            if (isset($validated['status'])) {
                $facility->status = $validated['status'];
            }

            $specs = $facility->specifications ?? [];
            if (isset($validated['specifications']) && is_array($validated['specifications'])) {
                $specs = array_merge($specs, $validated['specifications']);
            }
            if (isset($validated['latitude'])) {
                $specs['latitude'] = (float)$validated['latitude'];
            }
            if (isset($validated['longitude'])) {
                $specs['longitude'] = (float)$validated['longitude'];
            }
            if (isset($validated['area_zone'])) {
                $specs['area_zone'] = $validated['area_zone'];
            }
            $facility->specifications = $specs;
            $facility->save();
            $facility->load(['location', 'facilityLocation']);

            $this->recordRelocationIfChanged(
                $facility,
                $beforeSnapshot,
                $request,
                $validated['relocation_reason'] ?? null
            );

            if ($facility->tipe_item === 'CONSUMABLE') {
                $cycle = FacilityConsumableCycle::firstOrNew(['facility_id' => $facility->id]);
                if (isset($validated['expired_at'])) {
                    $cycle->expired_at = $validated['expired_at'];
                }
                if (isset($validated['threshold_warning_hari'])) {
                    $cycle->threshold_warning_hari = (int)$validated['threshold_warning_hari'];
                }
                if (!$cycle->last_refilled_at) {
                    $cycle->last_refilled_at = now()->toDateString();
                }
                if ($cycle->exists || !empty($cycle->expired_at)) {
                    $cycle->save();
                }
            } else {
                $sched = FacilityConditionSchedule::firstOrNew(['facility_id' => $facility->id]);
                if (isset($validated['interval_pemeriksaan_hari'])) {
                    $sched->interval_pemeriksaan_hari = (int)$validated['interval_pemeriksaan_hari'];
                }
                if (!$sched->terakhir_diperiksa) {
                    $sched->terakhir_diperiksa = now()->toDateString();
                }
                if (!$sched->status_kondisi_terakhir) {
                    $sched->status_kondisi_terakhir = 'BAIK';
                }
                $sched->save();
            }
        });

        $freshFacility = $facility->fresh(['location', 'facilityLocation', 'consumableCycle', 'conditionSchedule', 'inspections']);
        $afterLoc = $freshFacility?->facilityLocation?->name ?: ($freshFacility?->location?->name ?: '-');
        $locNote = ($beforeSnapshot['location_name'] ?? '-') !== $afterLoc
            ? " Lokasi: {$beforeSnapshot['location_name']} → {$afterLoc}."
            : '';

        ActivityLogger::record(
            $request->user(),
            'facility',
            'update',
            $facility->code,
            "Memperbarui data fasilitas K3 {$facility->code} ({$facility->nama_item}).{$locNote}",
            ['target_type' => 'safety_facility', 'target_id' => $facility->id]
        );

        return response()->json([
            'success' => true,
            'message' => "Data fasilitas {$facility->code} berhasil diperbarui.",
            'data' => $freshFacility,
        ]);
    }

    /**
     * Delete / deactivate a safety facility asset (CRUD Delete).
     */
    public function deleteFacility(Request $request, $id)
    {
        $facility = SafetyFacility::findOrFail($id);
        $code = $facility->code;

        // Soft delete & set status_aktif to false
        $facility->status_aktif = false;
        $facility->save();
        $facility->delete();

        ActivityLogger::record(
            $request->user(),
            'facility',
            'delete',
            $code,
            "Menghapus / menonaktifkan fasilitas K3 {$code} ({$facility->nama_item}).",
            ['target_type' => 'safety_facility', 'target_id' => $facility->id]
        );

        return response()->json([
            'success' => true,
            'message' => "Fasilitas {$code} berhasil dihapus / dinonaktifkan.",
        ]);
    }

    /**
     * Update GPS coordinates and zone for a specific facility (Master Spasial Fasilitas).
     */
    public function updateFacilityCoordinates(Request $request, $id)
    {
        $facility = SafetyFacility::with(['location', 'facilityLocation'])->findOrFail($id);

        $validated = $request->validate([
            'latitude' => 'required|numeric|between:-90,90',
            'longitude' => 'required|numeric|between:-180,180',
            'area_zone' => 'nullable|string|max:100',
            'relocation_reason' => 'nullable|string|max:255',
        ]);

        $beforeSnapshot = $this->captureFacilityLocationSnapshot($facility);

        DB::transaction(function () use ($request, $facility, $validated, $beforeSnapshot) {
            $lat = (float)$validated['latitude'];
            $lng = (float)$validated['longitude'];

            $specs = $facility->specifications ?? [];
            $specs['latitude'] = $lat;
            $specs['longitude'] = $lng;

            $facility->latitude = $lat;
            $facility->longitude = $lng;

            if (!empty($validated['area_zone'])) {
                $facility->area_zone = $validated['area_zone'];
                $specs['area_zone'] = $validated['area_zone'];
            }

            $facility->specifications = $specs;
            $facility->save();

            $this->recordRelocationIfChanged(
                $facility,
                $beforeSnapshot,
                $request,
                $validated['relocation_reason'] ?? null
            );
        });

        ActivityLogger::record(
            $request->user(),
            'facility',
            'relocate',
            $facility->code,
            "Memperbarui titik GPS GIS fasilitas {$facility->code} ({$facility->nama_item}) di zona {$facility->area_zone}.",
            ['target_type' => 'safety_facility', 'target_id' => $facility->id]
        );

        return response()->json([
            'success' => true,
            'message' => "Titik koordinat GPS fasilitas {$facility->code} berhasil disimpan.",
            'data' => $facility->fresh(['location', 'facilityLocation', 'consumableCycle', 'conditionSchedule']),
        ]);
    }

    /**
     * Get relocation histories across all safety facilities (or for a specific facility_id).
     */
    public function getRelocationHistories(Request $request)
    {
        $query = FacilityRelocationHistory::with([
            'facility' => function ($q) {
                $q->withTrashed()->with(['location:id,name', 'facilityLocation:id,name']);
            },
            'user:id,name',
        ]);

        if ($request->filled('facility_id')) {
            $query->where('facility_id', (int)$request->input('facility_id'));
        }

        if ($request->filled('category') && $request->input('category') !== 'all') {
            $cat = strtolower(trim((string)$request->input('category')));
            $query->whereHas('facility', function ($fq) use ($cat) {
                $fq->withTrashed()->where('category', $cat);
            });
        }

        if ($request->filled('search')) {
            $search = trim((string)$request->input('search'));
            $query->where(function ($q) use ($search) {
                $q->where('from_location_name', 'like', "%{$search}%")
                  ->orWhere('to_location_name', 'like', "%{$search}%")
                  ->orWhere('from_area_zone', 'like', "%{$search}%")
                  ->orWhere('to_area_zone', 'like', "%{$search}%")
                  ->orWhere('reason', 'like', "%{$search}%")
                  ->orWhere('moved_by_name', 'like', "%{$search}%")
                  ->orWhereHas('facility', function ($fq) use ($search) {
                      $fq->withTrashed()
                         ->where('code', 'like', "%{$search}%")
                         ->orWhere('nama_item', 'like', "%{$search}%");
                  });
            });
        }

        $histories = $query->orderByDesc('moved_at')
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $histories,
        ]);
    }

    private function resolveFacilityLocationId(mixed $input): ?int
    {
        if ($input === null || $input === '') {
            return null;
        }
        if (is_numeric($input)) {
            $found = FacilityLocation::find((int)$input);
            return $found?->id;
        }
        $name = trim((string)$input);
        if ($name === '') {
            return null;
        }
        $existing = FacilityLocation::whereRaw('LOWER(name) = ?', [mb_strtolower($name)])->first();
        if ($existing) {
            return $existing->id;
        }
        return FacilityLocation::create([
            'name' => mb_substr($name, 0, 150),
            'is_active' => true,
        ])->id;
    }

    private function captureFacilityLocationSnapshot(SafetyFacility $facility): array
    {
        $specs = is_array($facility->specifications) ? $facility->specifications : [];
        return [
            'location_name' => $facility->facilityLocation?->name ?? $facility->location?->name,
            'area_zone' => $facility->area_zone ?: ($specs['area_zone'] ?? null),
            'latitude' => $facility->latitude ?? (isset($specs['latitude']) ? (float)$specs['latitude'] : null),
            'longitude' => $facility->longitude ?? (isset($specs['longitude']) ? (float)$specs['longitude'] : null),
        ];
    }

    private function recordRelocationIfChanged(
        SafetyFacility $facility,
        array $before,
        Request $request,
        ?string $reason = null
    ): void {
        $afterLoc = $facility->facilityLocation?->name ?? $facility->location?->name;
        $afterZone = $facility->area_zone;
        $afterLat = $facility->latitude;
        $afterLng = $facility->longitude;

        $locChanged = trim((string)($before['location_name'] ?? '')) !== trim((string)($afterLoc ?? ''));
        $zoneChanged = strtoupper(trim((string)($before['area_zone'] ?? ''))) !== strtoupper(trim((string)($afterZone ?? '')));

        $latChanged = ($before['latitude'] !== null && $afterLat !== null)
            ? abs((float)$before['latitude'] - (float)$afterLat) > 0.00001
            : $before['latitude'] !== $afterLat;
        $lngChanged = ($before['longitude'] !== null && $afterLng !== null)
            ? abs((float)$before['longitude'] - (float)$afterLng) > 0.00001
            : $before['longitude'] !== $afterLng;

        if (!$locChanged && !$zoneChanged && !$latChanged && !$lngChanged) {
            return;
        }

        $user = $request->user();
        FacilityRelocationHistory::create([
            'facility_id' => $facility->id,
            'user_id' => $user?->id,
            'moved_by_name' => $user?->name ?? 'System',
            'from_location_name' => $before['location_name'],
            'to_location_name' => $afterLoc,
            'from_area_zone' => $before['area_zone'],
            'to_area_zone' => $afterZone,
            'from_latitude' => $before['latitude'],
            'from_longitude' => $before['longitude'],
            'to_latitude' => $afterLat,
            'to_longitude' => $afterLng,
            'reason' => filled($reason) ? trim($reason) : null,
            'moved_at' => now(),
        ]);
    }

    /**
     * Submit an inspection checklist according to dual-mode branching logic.
     */
    public function storeInspection(Request $request)
    {
        $validated = $request->validate([
            'facility_id' => 'required|exists:safety_facilities,id',
            'checklist_results' => 'required|array',
            'tipe_checklist' => 'nullable|in:CONSUMABLE_CHECK,KONDISI_CHECK',
            'notes' => 'nullable|string',
            'foto_bukti' => 'nullable|array',

            // Optional CAPA fields
            'finding_description' => 'nullable|string',
            'severity' => 'nullable|in:Minor,Mayor,Kritis',
            'action_plan' => 'nullable|string',
            'pic_name' => 'nullable|string',
            'due_date' => 'nullable|date',
        ]);

        $user = $request->user();
        $facility = SafetyFacility::with(['consumableCycle', 'conditionSchedule'])->findOrFail($validated['facility_id']);

        $checklistType = $validated['tipe_checklist'] ?? ($facility->tipe_item === 'CONSUMABLE' ? 'CONSUMABLE_CHECK' : 'KONDISI_CHECK');
        $answers = $validated['checklist_results'];
        $hasilStatus = 'BAIK';
        $resultStatus = 'Pass';

        if ($checklistType === 'CONSUMABLE_CHECK') {
            // Jalur A: Consumable check
            $hasIssue = false;
            foreach ($answers as $ans) {
                if (isset($ans['passed']) && $ans['passed'] === false) {
                    $hasIssue = true;
                }
                if (isset($ans['jawaban']) && in_array(strtolower($ans['jawaban']), ['tidak', 'rendah', 'tinggi', 'false', 'expired', 'putus', 'rusak', 'macet', 'terhalang', 'kurang', 'habis', 'kosong'])) {
                    $hasIssue = true;
                }
            }

            $currentExpiryStatus = $facility->calculated_status; // AMAN, MENDEKATI_KADALUARSA, KADALUARSA
            if ($currentExpiryStatus === 'KADALUARSA') {
                $hasilStatus = 'KADALUARSA';
                $resultStatus = 'Fail';
            } elseif ($hasIssue) {
                $hasilStatus = 'RUSAK';
                $resultStatus = 'Fail';
            } elseif ($currentExpiryStatus === 'MENDEKATI_KADALUARSA') {
                $hasilStatus = 'MENDEKATI_KADALUARSA';
                $resultStatus = 'Pass';
            } else {
                $hasilStatus = 'AMAN';
                $resultStatus = 'Pass';
            }

            $facility->status = ($resultStatus === 'Pass') ? 'Good' : 'Critical';

            // Khusus P3K yang mengalami kekurangan/kerusakan checklist -> masukkan ke antrean refill.
            // Untuk APAR: checklist fisik yang gagal masuk ke status RUSAK, sedangkan refill hanya terpicu H-1 Tahun.
            $specs = $facility->specifications ?? [];
            if ($facility->category === 'p3k' && $hasIssue) {
                $specs['is_refill_queue'] = true;
            } elseif ($facility->category === 'apar' && ($facility->days_until_expired === null || $facility->days_until_expired > 365)) {
                $specs['is_refill_queue'] = false;
            }
            $facility->specifications = $specs;
        } else {
            // Jalur B: Kondisi check (MAX Score: OK=0, Minor=1, Kritis=2)
            $maxScore = 0;
            foreach ($answers as $ans) {
                if (isset($ans['passed']) && $ans['passed'] === false) {
                    $maxScore = max($maxScore, 2);
                }
                $val = strtolower($ans['jawaban'] ?? $ans['score'] ?? 'ok');
                if (in_array($val, ['kritis', 'rusak', '2', 'tidak', 'false', 'macet', 'drop', 'mati', 'pudar', 'kotor', 'buram', 'goyang', 'retak', 'terhalang', 'terkunci'])) {
                    $maxScore = max($maxScore, 2);
                } elseif (in_array($val, ['minor', 'perhatian', '1', 'bergeser'])) {
                    $maxScore = max($maxScore, 1);
                }
            }

            if ($maxScore >= 1) {
                $hasilStatus = 'RUSAK';
                $resultStatus = 'Fail';
                $facility->status = 'Critical';
            } else {
                $hasilStatus = 'BAIK';
                $resultStatus = 'Pass';
                $facility->status = 'Good';
            }

            // Update schedule condition
            if ($facility->conditionSchedule) {
                $facility->conditionSchedule->update([
                    'terakhir_diperiksa' => now('Asia/Jakarta')->toDateString(),
                    'status_kondisi_terakhir' => $hasilStatus,
                ]);
            }
        }

        $facility->last_inspected_at = now('Asia/Jakarta')->toDateString();
        $facility->save();

        $inspection = FacilityInspection::create([
            'facility_id' => $facility->id,
            'inspector_id' => $user->id,
            'inspection_date' => now('Asia/Jakarta')->toDateString(),
            'tipe_checklist' => $checklistType,
            'checklist_results' => $answers,
            'result_status' => $resultStatus,
            'notes' => $validated['notes'] ?? null,
            'foto_bukti' => $validated['foto_bukti'] ?? null,
        ]);

        // Auto create alert if result requires attention
        if (in_array($hasilStatus, ['RUSAK', 'PERLU_PERHATIAN', 'KADALUARSA', 'MENDEKATI_KADALUARSA'])) {
            $alertType = match ($hasilStatus) {
                'KADALUARSA' => 'KADALUARSA',
                'MENDEKATI_KADALUARSA' => 'H-30',
                default => 'RUSAK',
            };

            FacilityAlert::create([
                'facility_id' => $facility->id,
                'jenis_alert' => $alertType,
                'message' => "Inspeksi unit {$facility->code} ({$facility->nama_item}) di {$facility->location?->name}: Status {$hasilStatus}. {$validated['notes']}",
                'is_read' => false,
            ]);
        }

        // Create CAPA if fail and finding provided
        $capa = null;
        if ($resultStatus === 'Fail' && !empty($validated['finding_description'])) {
            $capa = InspectionCapa::create([
                'inspection_id' => $inspection->id,
                'finding_description' => $validated['finding_description'],
                'severity' => $validated['severity'] ?? ($hasilStatus === 'RUSAK' ? 'Kritis' : 'Mayor'),
                'action_plan' => $validated['action_plan'] ?? 'Perbaikan / pergantian fasilitas segera',
                'pic_name' => $validated['pic_name'] ?? 'Tim HSE',
                'due_date' => $validated['due_date'] ?? now('Asia/Jakarta')->addDays(7)->toDateString(),
                'status' => 'Open',
            ]);
        }

        ActivityLogger::record(
            $user,
            'inspection',
            'inspect',
            $facility->code,
            "Melakukan inspeksi unit {$facility->code} ({$facility->nama_item}) dengan hasil: {$resultStatus} ({$hasilStatus}).",
            ['target_type' => 'facility_inspection', 'target_id' => $inspection->id]
        );

        return response()->json([
            'success' => true,
            'message' => 'Inspeksi fasilitas berhasil disimpan.',
            'data' => [
                'inspection' => $inspection,
                'hasil_status' => $hasilStatus,
                'facility' => $facility->fresh(['location', 'facilityLocation', 'consumableCycle', 'conditionSchedule']),
                'capa' => $capa,
            ],
        ], 201);
    }

    /**
     * Record refill / replacement for consumable items.
     */
    public function recordRefill(Request $request, $id)
    {
        $facility = SafetyFacility::with('consumableCycle')->findOrFail($id);

        if ($facility->tipe_item !== 'CONSUMABLE') {
            return response()->json([
                'success' => false,
                'message' => 'Hanya item tipe CONSUMABLE yang memiliki alur refill/penggantian kadaluarsa.',
            ], 422);
        }

        $validated = $request->validate([
            'new_expired_at' => 'required|date|after:today',
            'vendor_name' => 'nullable|string|max:150',
            'seal_number' => 'nullable|string|max:100',
            'notes' => 'nullable|string',
        ]);

        $cycle = $facility->consumableCycle;
        $oldExp = $cycle ? $cycle->expired_at : null;

        if ($cycle) {
            $cycle->update([
                'expired_at' => $validated['new_expired_at'],
                'last_refilled_at' => now('Asia/Jakarta')->toDateString(),
            ]);
        } else {
            $cycle = FacilityConsumableCycle::create([
                'facility_id' => $facility->id,
                'expired_at' => $validated['new_expired_at'],
                'threshold_warning_hari' => 30,
                'last_refilled_at' => now('Asia/Jakarta')->toDateString(),
            ]);
        }

        // Log to history
        $history = FacilityRefillHistory::create([
            'facility_id' => $facility->id,
            'user_id' => $request->user()->id,
            'refill_date' => now('Asia/Jakarta')->toDateString(),
            'old_expired_at' => $oldExp,
            'new_expired_at' => $validated['new_expired_at'],
            'vendor_name' => $validated['vendor_name'] ?? 'Vendor Rekanan',
            'seal_number' => $validated['seal_number'] ?? null,
            'notes' => $validated['notes'] ?? ($facility->category === 'p3k' ? 'Restock / pengisian ulang item kotak P3K' : 'Pengisian / pergantian media tabung baru'),
        ]);

        $specs = $facility->specifications ?? [];
        $specs['is_refill_queue'] = false;
        $specs['inspection_status_label'] = $facility->category === 'p3k' 
            ? "Refill & Restock P3K Selesai (" . now('Asia/Jakarta')->format('d/m/y') . ")"
            : "Refill Media Selesai (" . now('Asia/Jakarta')->format('d/m/y') . ")";
        $facility->specifications = $specs;

        // Jika inspeksi terakhir unit P3K sempat Fail sebelum refill/restock, pulihkan ke Pass setelah refill selesai.
        // Untuk APAR: checklist fisik merah tetap berstatus RUSAK hingga ditindaklanjuti perbaikan/CAPA.
        $latestInsp = $facility->latestInspection;
        $hasUnresolvedAparDamage = $facility->category === 'apar'
            && $latestInsp
            && strtolower((string) $latestInsp->result_status) === 'fail';

        $facility->status = $hasUnresolvedAparDamage ? 'Critical' : 'Good';
        $facility->last_inspected_at = now('Asia/Jakarta')->toDateString();
        $facility->save();

        if ($facility->category === 'p3k') {
            $openFailInspections = FacilityInspection::where('facility_id', $facility->id)
                ->where('result_status', 'Fail')
                ->get();

            foreach ($openFailInspections as $failInsp) {
                $failInsp->update([
                    'result_status' => 'Pass',
                    'verification_status' => 'VERIFIED',
                    'verification_notes' => trim(($failInsp->verification_notes ? $failInsp->verification_notes . ' | ' : '') . 'Dipulihkan setelah refill/restock P3K selesai.'),
                ]);
            }
        }

        ActivityLogger::record(
            $request->user(),
            'facility',
            'refill',
            $facility->code,
            "Mencatat refill/restock unit {$facility->code} ({$facility->nama_item}) dengan masa berlaku baru s/d {$validated['new_expired_at']}.",
            ['target_type' => 'safety_facility', 'target_id' => $facility->id]
        );

        return response()->json([
            'success' => true,
            'message' => "Refill/penggantian unit {$facility->code} berhasil dicatat. Status kembali AMAN.",
            'data' => [
                'facility' => $facility->fresh(['location', 'facilityLocation', 'consumableCycle', 'refillHistories']),
                'history' => $history,
            ],
        ]);
    }

    /**
     * Get summary metrics for HSE alerts.
     */
    public function getAlertsSummary()
    {
        $facilities = SafetyFacility::with(['consumableCycle', 'conditionSchedule'])->where('status_aktif', true)->get();

        $consumable = [
            'total' => 0,
            'aman' => 0,          // > 365 hari (> 1 Tahun)
            'h_1tahun' => 0,      // 181 - 365 hari (6-12 Bulan)
            'h_6bulan' => 0,      // 91 - 180 hari (3-6 Bulan)
            'h_3bulan' => 0,      // 0 - 90 hari (< 3 Bulan)
            'h_5bulan' => 0,      // backward-compat alias for h_6bulan
            'h_1bulan' => 0,      // backward-compat alias for h_3bulan
            'h30' => 0,           // alias for backwards compatibility
            'kadaluarsa' => 0,    // < 0 hari
        ];

        $kondisi = [
            'total' => 0,
            'baik' => 0,
            'perlu_perhatian' => 0,
            'perhatian' => 0,
            'rusak' => 0,
            'jadwal_terlewat' => 0,
            'terlewat' => 0,
        ];

        foreach ($facilities as $f) {
            if ($f->tipe_item === 'CONSUMABLE') {
                $consumable['total']++;
                $days = $f->days_until_expired;

                if ($days === null) {
                    $consumable['aman']++;
                } elseif ($days < 0) {
                    $consumable['kadaluarsa']++;
                } elseif ($days <= 90) {
                    $consumable['h_3bulan']++;
                    $consumable['h_1bulan']++; // backward-compat
                    $consumable['h30']++;      // backward-compat
                } elseif ($days <= 180) {
                    $consumable['h_6bulan']++;
                    $consumable['h_5bulan']++; // backward-compat
                } elseif ($days <= 365) {
                    $consumable['h_1tahun']++;
                } else {
                    $consumable['aman']++;
                }
            } else {
                $kondisi['total']++;
                $st = $f->calculated_status;
                if ($st === 'BAIK') {
                    $kondisi['baik']++;
                } elseif ($st === 'RUSAK' || $st === 'PERLU_PERHATIAN') {
                    $kondisi['rusak']++;
                } elseif ($st === 'JADWAL_TERLEWAT') {
                    $kondisi['jadwal_terlewat']++;
                    $kondisi['terlewat']++;
                }
            }
        }

        $unreadAlertsCount = FacilityAlert::where('is_read', false)->count();

        return response()->json([
            'success' => true,
            'data' => [
                'consumable' => $consumable,
                'kondisi' => $kondisi,
                'unread_alerts_count' => $unreadAlertsCount,
            ],
        ]);
    }

    /**
     * Create a CAPA item linked to an inspection.
     */
    public function storeCapa(Request $request)
    {
        $validated = $request->validate([
            'inspection_id' => 'required|integer|exists:facility_inspections,id',
            'finding_description' => 'required|string|max:1000',
            'severity' => 'nullable|string|max:50',
            'action_plan' => 'nullable|string|max:1000',
            'pic_name' => 'nullable|string|max:150',
            'due_date' => 'nullable|date',
        ]);

        $capa = InspectionCapa::create([
            'inspection_id' => $validated['inspection_id'],
            'finding_description' => $validated['finding_description'],
            'severity' => $validated['severity'] ?? 'Mayor',
            'action_plan' => $validated['action_plan'] ?? 'Perbaikan / pergantian fasilitas segera',
            'pic_name' => $validated['pic_name'] ?? 'Tim HSE',
            'due_date' => $validated['due_date'] ?? now()->addDays(7)->toDateString(),
            'status' => 'Open',
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Tiket CAPA berhasil dibuat.',
            'data' => $capa->load('inspection.facility'),
        ], 201);
    }

    /**
     * Close a CAPA item with proof photo.
     */
    public function closeCapa(Request $request, $id)
    {
        $capa = InspectionCapa::findOrFail($id);

        $request->validate([
            'capa_photo' => 'nullable|file|mimes:jpeg,png,jpg|max:2048', // Max 2MB
            'note' => 'nullable|string',
        ]);

        if ($request->hasFile('capa_photo')) {
            $file = $request->file('capa_photo');
            $fileName = time() . '_capa_' . $file->getClientOriginalName();
            $path = $file->storeAs('capa_evidence', $fileName, 'public');
            $capa->capa_photo = '/storage/' . $path;
        }

        $capa->status = 'Closed';
        $capa->save();

        // Pulihkan kondisi fasilitas menjadi Good/BAIK saat perbaikan CAPA ditutup
        $inspection = $capa->inspection;
        if ($inspection) {
            if (strtolower((string) $inspection->result_status) === 'fail') {
                $inspection->update([
                    'result_status' => 'Pass',
                    'verification_status' => 'VERIFIED',
                    'verification_notes' => trim(($inspection->verification_notes ? $inspection->verification_notes . ' | ' : '') . 'Temuan CAPA telah diperbaiki & ditutup.'),
                ]);
            }
            $facility = $inspection->facility;
            if ($facility) {
                $specs = is_array($facility->specifications) ? $facility->specifications : [];
                $specs['is_refill_queue'] = false;
                $facility->specifications = $specs;
                $facility->status = 'Good';
                $facility->save();

                if ($facility->conditionSchedule) {
                    $facility->conditionSchedule->update([
                        'status_kondisi_terakhir' => 'BAIK',
                    ]);
                }
            }
        }

        ActivityLogger::record(
            $request->user(),
            'facility',
            'close_capa',
            $capa->inspection?->facility?->code ?: "CAPA #{$capa->id}",
            "Menutup temuan CAPA #{$capa->id} (" . ($capa->inspection?->facility?->code ?: 'Fasilitas K3') . ") dan memulihkan status menjadi Aman/Baik.",
            ['target_type' => 'inspection_capa', 'target_id' => $capa->id]
        );

        return response()->json([
            'success' => true,
            'message' => 'Temuan CAPA berhasil ditutup dan diverifikasi.',
            'data' => $capa,
        ]);
    }

    /**
     * Safety Performance Index (SPI) & Safe Man-Hours Metrics.
     */
    public function getSpiMetrics()
    {
        WorkPermitService::syncExpiredPermits();

        $yearStart = Carbon::now('Asia/Jakarta')->startOfYear();
        $todayCarbon = Carbon::today('Asia/Jakarta');

        $approvedPermits = WorkPermit::with('workers')
            ->whereIn('status', ['Disetujui', 'Selesai'])
            ->get();

        $calculatedHours = WorkPermitService::calculateSafeManHours($approvedPermits, $yearStart);
        $openCapas = InspectionCapa::where('status', 'Open')->count();

        $earliestYtdStart = $approvedPermits
            ->filter(fn($p) => $p->start_date && Carbon::parse($p->end_date ?? $p->start_date)->gte($yearStart))
            ->min('start_date');

        $safeDays = 0;
        if ($earliestYtdStart) {
            $firstDay = Carbon::parse($earliestYtdStart)->startOfDay();
            $effectiveFirst = $firstDay->lt($yearStart) ? $yearStart : $firstDay;
            if ($effectiveFirst->lte($todayCarbon)) {
                $safeDays = $effectiveFirst->diffInDays($todayCarbon) + 1;
            }
        }

        $totalActiveFacilities = SafetyFacility::where('status_aktif', true)->count();
        $indoMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        $chartData = [];

        for ($i = 5; $i >= 0; $i--) {
            $m = Carbon::now('Asia/Jakarta')->subMonths($i);
            $mStart = $m->copy()->startOfMonth();
            $mEnd = $m->copy()->endOfMonth();
            $monthIndex = (int) $m->format('n') - 1;
            $label = $indoMonths[$monthIndex] ?? $m->format('M');

            $inspectedFacilities = FacilityInspection::whereBetween('inspection_date', [$mStart->toDateString(), $mEnd->toDateString()])
                ->distinct('facility_id')
                ->count('facility_id');

            $failedInspections = FacilityInspection::whereBetween('inspection_date', [$mStart->toDateString(), $mEnd->toDateString()])
                ->where('result_status', 'Fail')
                ->count();

            $compliance = $totalActiveFacilities > 0
                ? round(min(100, ($inspectedFacilities / $totalActiveFacilities) * 100), 1)
                : 0;

            $chartData[] = [
                'name' => $label,
                'compliance' => $compliance,
                'temuan' => $failedInspections,
            ];
        }

        return response()->json([
            'success' => true,
            'data' => [
                'safeWorkHours' => $calculatedHours,
                'nearMissReports' => 0,
                'incidents' => 0,
                'openFindings' => $openCapas,
                'safeDays' => $safeDays,
                'chartData' => $chartData,
            ],
        ]);
    }

    /**
     * Get APAR detail by scan code (code or QR code ID).
     */
    public function getAparByScanCode($code)
    {
        $cleanCode = strtoupper(trim($code));
        $facility = SafetyFacility::withCount('inspections')
            ->with([
                'location',
                'facilityLocation',
                'consumableCycle',
                'conditionSchedule',
                'inspections' => function ($q) {
                    $q->latest()->with('inspector:id,name');
                },
                'refillHistories' => function ($q) {
                    $q->latest()->limit(5);
                }
            ])->where(function ($query) use ($cleanCode) {
                $query->where('code', $cleanCode)
                      ->orWhere('qr_code_id', $cleanCode)
                      ->orWhere('qr_code_id', 'QR-APAR-' . $cleanCode)
                      ->orWhere('qr_code_id', 'QR-' . $cleanCode);
            })
            ->first();

        if (!$facility) {
            return response()->json([
                'success' => false,
                'message' => "Fasilitas keselamatan dengan kode '$code' tidak ditemukan dalam sistem.",
            ], 404);
        }

        $latestInspection = $facility->inspections->first();
        $specs = $facility->specifications ?? [];

        $totalApar = SafetyFacility::where('category', 'apar')->where('status_aktif', true)->count();
        $monitoredCount = SafetyFacility::where('category', 'apar')
            ->where('status_aktif', true)
            ->where(function ($q) {
                $jakartaNow = now('Asia/Jakarta');
                $q->whereMonth('last_inspected_at', $jakartaNow->month)
                  ->whereYear('last_inspected_at', $jakartaNow->year);
            })->count();
        $unmonitoredCount = max(0, $totalApar - $monitoredCount);

        return response()->json([
            'success' => true,
            'data' => [
                'facility' => $facility,
                'latest_inspection' => $latestInspection,
                'latest_inspector_name' => $latestInspection?->inspector_name ?? ($specs['last_inspector_name'] ?? null),
                'latest_pic_name' => $latestInspection?->pic_name ?? ($specs['last_pic_name'] ?? null),
                'inspection_stage' => $latestInspection?->inspection_stage ?? ($specs['inspection_stage'] ?? 'INITIAL'),
                'inspection_status_label' => $specs['inspection_status_label'] ?? null,
                'is_refill_queue' => $facility->needsRefillQueue($latestInspection),
                'total_inspections' => $facility->inspections_count ?? count($facility->inspections ?? []),
                'stats' => [
                    'total_apar' => $totalApar,
                    'monitored_count' => $monitoredCount,
                    'unmonitored_count' => $unmonitoredCount,
                ],
            ],
        ]);
    }

    /**
     * FORM 1: Submit Petugas Tim HSE Inspection.
     */
    public function submitPetugasInspection(Request $request, $code)
    {
        $authUser = $request->user('sanctum');
        if ($authUser && !$authUser->hasPermission('monitoring.inspections.create')) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak: Role Anda tidak memiliki izin melakukan inspeksi K3 (hanya View Only).',
            ], 403);
        }

        $cleanCode = strtoupper(trim($code));
        $facility = SafetyFacility::where('code', $cleanCode)
            ->orWhere('qr_code_id', $cleanCode)
            ->orWhere('qr_code_id', 'QR-APAR-' . $cleanCode)
            ->orWhere('qr_code_id', 'QR-' . $cleanCode)
            ->first();

        if (!$facility && is_numeric($code)) {
            $facility = SafetyFacility::find($code);
        }

        if (!$facility) {
            return response()->json([
                'success' => false,
                'message' => "Fasilitas K3 dengan kode/ID '{$cleanCode}' tidak ditemukan dalam sistem.",
            ], 404);
        }

        try {
            $validated = $request->validate([
                'inspector_name' => 'required|string|max:150', // Native text input
                'notes' => 'required|string|min:3',           // Mandatory catatan
                'tbg' => 'nullable|boolean',                  // Param 1 (legacy support)
                'slg' => 'nullable|boolean',                  // Param 2 (legacy support)
                'nozz' => 'nullable|boolean',                 // Param 3 (legacy support)
                'sgl' => 'nullable|boolean',                  // Param 4 (legacy support)
                'lev' => 'nullable|boolean',                  // Param 5 (legacy support)
                'checklist_results' => 'nullable|array',      // Dynamic checklist results
                'foto_bukti' => 'required|string|min:20',     // Wajib foto kamera realtime
                'latitude' => 'nullable|numeric',
                'longitude' => 'nullable|numeric',
                'accuracy' => 'nullable|numeric',
                'is_plant_geofence_valid' => 'nullable|boolean',
                'is_facility_geofence_valid' => 'nullable|boolean',
                'is_camera_realtime' => 'nullable|boolean',
            ], [
                'foto_bukti.required' => 'Foto Bukti Fisik Lapangan wajib diambil melalui kamera realtime.',
                'foto_bukti.min' => 'Foto Bukti Fisik Lapangan tidak valid.',
            ]);

            $rawCategory = strtolower(trim($facility->category ?? 'apar'));
            $categoryMap = [
                'apar' => 'apar',
                'hydrant' => 'hydrant',
                'p3k' => 'p3k',
                'assembly_point' => 'assembly_point',
                'titik_kumpul' => 'assembly_point',
                'safety_mirror' => 'safety_mirror',
                'emergency_door' => 'emergency_door',
                'pintu_darurat' => 'emergency_door',
            ];
            $category = $categoryMap[$rawCategory] ?? 'apar';

            // Resolve checklist results: check client array, then DB templates, then legacy fallback
            $clientChecklist = $request->input('checklist_results');
            if (is_array($clientChecklist) && count($clientChecklist) > 0) {
                $checklistResults = $clientChecklist;
            } else {
                $dbTemplates = \App\Models\FacilityChecklistTemplate::where('facility_category', $category)
                    ->where('is_active', true)
                    ->orderBy('sort_order')
                    ->get();

                if ($dbTemplates->isNotEmpty()) {
                    $checklistResults = [];
                    $tbgPassed = $validated['tbg'] ?? true;
                    $slgPassed = $validated['slg'] ?? true;
                    $nozzPassed = $validated['nozz'] ?? true;
                    $sglPassed = $validated['sgl'] ?? true;
                    $levPassed = $validated['lev'] ?? true;
                    $legacyMap = [0 => $tbgPassed, 1 => $slgPassed, 2 => $nozzPassed, 3 => $sglPassed, 4 => $levPassed];

                    foreach ($dbTemplates as $idx => $tpl) {
                        $isPass = $legacyMap[$idx] ?? true;
                        $checklistResults[] = [
                            'id' => $tpl->param_code,
                            'code' => $tpl->badge_code ?: strtoupper(substr($tpl->param_code, 0, 3)),
                            'label' => $tpl->title,
                            'passed' => $isPass,
                            'jawaban' => $isPass ? $tpl->pass_label : $tpl->fail_label,
                            'damage_description' => null,
                        ];
                    }
                } else {
                    $paramConfigs = [
                        'apar' => [
                            'tbg' => ['code' => 'Tbg', 'label' => 'Kondisi Tabung', 'pass' => 'Baik', 'fail' => 'Karat / Rusak'],
                            'slg' => ['code' => 'Slg', 'label' => 'Selang (Hose)', 'pass' => 'Baik / Fleksibel', 'fail' => 'Retak / Tersumbat'],
                            'nozz' => ['code' => 'Nozz', 'label' => 'Nozzle (Corong)', 'pass' => 'Bersih / Utuh', 'fail' => 'Pecah / Buntu'],
                            'sgl' => ['code' => 'Sgl', 'label' => 'Segel & Pin', 'pass' => 'Utuh Terkunci', 'fail' => 'Putus / Hilang'],
                            'lev' => ['code' => 'Lev', 'label' => 'Lever & Tekanan', 'pass' => 'Normal (Zona Hijau)', 'fail' => 'Kurang / Macet'],
                        ],
                        'hydrant' => [
                            'tbg' => ['code' => 'Box', 'label' => 'Box / Pilar Hydrant', 'pass' => 'Bersih & Terbuka', 'fail' => 'Karat / Terhalang'],
                            'slg' => ['code' => 'Slg', 'label' => 'Selang Pemadam (Hose)', 'pass' => 'Rapi & Fleksibel', 'fail' => 'Bocor / Keras'],
                            'nozz' => ['code' => 'Nozz', 'label' => 'Nozzle & Coupling', 'pass' => 'Kopling Utuh & Lancar', 'fail' => 'Pecah / Macet'],
                            'sgl' => ['code' => 'Vlv', 'label' => 'Kran Utama (Valve)', 'pass' => 'Lancar & Tidak Bocor', 'fail' => 'Macet / Rembes'],
                            'lev' => ['code' => 'Tek', 'label' => 'Tekanan Air (Pressure)', 'pass' => 'Siap Pakai', 'fail' => 'Drop / Kosong'],
                        ],
                        'p3k' => [
                            'tbg' => ['code' => 'Box', 'label' => 'Fisik Kotak P3K', 'pass' => 'Bersih & Utuh', 'fail' => 'Rusak / Kotor'],
                            'slg' => ['code' => 'Rapi', 'label' => 'Kerapian Tata Letak', 'pass' => 'Tertata Rapi', 'fail' => 'Berantakan'],
                            'nozz' => ['code' => 'Isi', 'label' => 'Kelengkapan Obat & Perban', 'pass' => 'Sesuai Standar', 'fail' => 'Kurang / Kosong'],
                            'sgl' => ['code' => 'Exp', 'label' => 'Masa Kadaluarsa Obat', 'pass' => 'Belum Kadaluarsa', 'fail' => 'Ada Expired'],
                            'lev' => ['code' => 'Aks', 'label' => 'Akses & Kunci Kotak', 'pass' => 'Mudah Dijangkau', 'fail' => 'Terkunci / Terhalang'],
                        ],
                        'assembly_point' => [
                            'tbg' => ['code' => 'Rmb', 'label' => 'Papan Rambu Kumpul', 'pass' => 'Jelas & Kokoh', 'fail' => 'Pudar / Rusak'],
                            'slg' => ['code' => 'Jlr', 'label' => 'Jalur Akses Evakuasi', 'pass' => 'Bebas Rintangan', 'fail' => 'Terhalang Material'],
                            'nozz' => ['code' => 'Area', 'label' => 'Kebersihan Permukaan Area', 'pass' => 'Rata & Bersih', 'fail' => 'Becek / Berlubang'],
                            'sgl' => ['code' => 'Lmp', 'label' => 'Lampu Penerangan Darurat', 'pass' => 'Menyala Terang', 'fail' => 'Mati / Redup'],
                            'lev' => ['code' => 'Mrk', 'label' => 'Marka & Garis Batas Kumpul', 'pass' => 'Garis Jelas', 'fail' => 'Pudar / Terhapus'],
                        ],
                        'safety_mirror' => [
                            'tbg' => ['code' => 'Kca', 'label' => 'Kebersihan Kaca Cermin', 'pass' => 'Bening & Bersih', 'fail' => 'Buram / Kotor'],
                            'slg' => ['code' => 'Sdt', 'label' => 'Sudut Pandang (Angle)', 'pass' => 'Optimal Blindspot', 'fail' => 'Bergeser / Tidak Pas'],
                            'nozz' => ['code' => 'Brk', 'label' => 'Braket & Tiang Penyangga', 'pass' => 'Kokoh & Kuat', 'fail' => 'Goyang / Kendor'],
                            'sgl' => ['code' => 'Bnk', 'label' => 'Fisik Cermin & Bingkai', 'pass' => 'Utuh Tanpa Retak', 'fail' => 'Retak / Rusak'],
                            'lev' => ['code' => 'Hlg', 'label' => 'Bebas Halangan Pandang', 'pass' => 'Pandangan Jelas', 'fail' => 'Terhalang Pohon / Barang'],
                        ],
                        'emergency_door' => [
                            'tbg' => ['code' => 'Bar', 'label' => 'Mekanisme Panic Bar', 'pass' => 'Lancar Sekali Dorong', 'fail' => 'Macet / Keras'],
                            'slg' => ['code' => 'Knc', 'label' => 'Bebas Kunci & Gembok', 'pass' => 'Tidak Digembok', 'fail' => 'Tergembok / Terkunci'],
                            'nozz' => ['code' => 'Sgn', 'label' => 'Lampu Exit Sign', 'pass' => 'Menyala Terang', 'fail' => 'Mati / Redup'],
                            'sgl' => ['code' => 'Jlr', 'label' => 'Jalur Akses Keluar', 'pass' => 'Bebas Rintangan', 'fail' => 'Tertutup Barang'],
                            'lev' => ['code' => 'Pnt', 'label' => 'Daun Pintu & Engsel / Closer', 'pass' => 'Menutup Rapat', 'fail' => 'Engsel Rusak / Macet'],
                        ],
                    ];

                    $cfg = $paramConfigs[$category] ?? $paramConfigs['apar'];
                    $tbgVal = $validated['tbg'] ?? true;
                    $slgVal = $validated['slg'] ?? true;
                    $nozzVal = $validated['nozz'] ?? true;
                    $sglVal = $validated['sgl'] ?? true;
                    $levVal = $validated['lev'] ?? true;

                    $checklistResults = [
                        ['id' => 'tbg', 'code' => $cfg['tbg']['code'], 'label' => $cfg['tbg']['label'], 'passed' => $tbgVal, 'jawaban' => $tbgVal ? $cfg['tbg']['pass'] : $cfg['tbg']['fail']],
                        ['id' => 'slg', 'code' => $cfg['slg']['code'], 'label' => $cfg['slg']['label'], 'passed' => $slgVal, 'jawaban' => $slgVal ? $cfg['slg']['pass'] : $cfg['slg']['fail']],
                        ['id' => 'nozz', 'code' => $cfg['nozz']['code'], 'label' => $cfg['nozz']['label'], 'passed' => $nozzVal, 'jawaban' => $nozzVal ? $cfg['nozz']['pass'] : $cfg['nozz']['fail']],
                        ['id' => 'sgl', 'code' => $cfg['sgl']['code'], 'label' => $cfg['sgl']['label'], 'passed' => $sglVal, 'jawaban' => $sglVal ? $cfg['sgl']['pass'] : $cfg['sgl']['fail']],
                        ['id' => 'lev', 'code' => $cfg['lev']['code'], 'label' => $cfg['lev']['label'], 'passed' => $levVal, 'jawaban' => $levVal ? $cfg['lev']['pass'] : $cfg['lev']['fail']],
                    ];
                }
            }

            // Determine overall result status
            $allPassed = true;
            foreach ($checklistResults as $cr) {
                if (isset($cr['passed']) && $cr['passed'] === false) {
                    $allPassed = false;
                    break;
                }
            }
            $resultStatus = $allPassed ? 'Pass' : 'Fail';

            $tipeChecklist = in_array($category, ['apar', 'p3k']) ? 'CONSUMABLE_CHECK' : 'KONDISI_CHECK';
            $photos = $request->filled('foto_bukti') ? [$request->input('foto_bukti')] : [];

            $inspection = FacilityInspection::create([
                'facility_id' => $facility->id,
                'inspector_id' => auth()->id(),
                'inspector_name' => $validated['inspector_name'],
                'inspection_date' => now('Asia/Jakarta')->toDateString(),
                'tipe_checklist' => $tipeChecklist,
                'checklist_results' => $checklistResults,
                'result_status' => $resultStatus,
                'inspection_stage' => 'PETUGAS',
                'notes' => $validated['notes'],
                'foto_bukti' => $photos,
            ]);

            // Update facility specifications with tracking metadata
            $specs = $facility->specifications ?? [];
            $specs['last_inspector_name'] = $validated['inspector_name'];
            $specs['inspection_stage'] = 'PETUGAS_SUBMITTED';
            $specs['inspection_status_label'] = "Diinspeksi oleh {$validated['inspector_name']} — Menunggu Verifikasi Safety Officer";
            $specs['last_inspection_id'] = $inspection->id;
            $specs['is_plant_geofence_valid'] = $request->boolean('is_plant_geofence_valid', true);
            $specs['is_facility_geofence_valid'] = $request->boolean('is_facility_geofence_valid', true);
            $specs['is_camera_realtime'] = $request->boolean('is_camera_realtime', true);
            if ($request->filled('latitude') && $request->filled('longitude')) {
                $specs['gps_coordinates'] = "{$request->latitude}, {$request->longitude}";
                $specs['gps_accuracy'] = $request->filled('accuracy') ? "±{$request->accuracy}m" : "±3m";
            }

            // Khusus P3K yang parameter checklist-nya merah/kurang -> tandai antrean refill.
            // Untuk APAR: parameter fisik yang gagal masuk ke RUSAK (refill hanya terpicu H-1 Tahun).
            if (!$allPassed && $category === 'p3k') {
                $specs['is_refill_queue'] = true;
            } elseif ($category === 'apar' && ($facility->days_until_expired === null || $facility->days_until_expired > 365)) {
                $specs['is_refill_queue'] = false;
            }

            $facility->specifications = $specs;
            $facility->last_inspected_at = now('Asia/Jakarta')->toDateString();
            $facility->status = $allPassed ? 'Good' : 'Critical';
            $facility->save();

            if ($facility->conditionSchedule) {
                $facility->conditionSchedule->update([
                    'terakhir_diperiksa' => now('Asia/Jakarta')->toDateString(),
                    'status_kondisi_terakhir' => $allPassed ? 'BAIK' : 'RUSAK',
                ]);
            }

            ActivityLogger::record(
                $request->user('sanctum'),
                'inspection',
                'inspect',
                $facility->code,
                "Inspeksi lapangan QR pada {$facility->code} ({$facility->nama_item}) oleh {$validated['inspector_name']} dengan hasil: " . ($allPassed ? 'Baik' : 'Rusak / Temuan') . ".",
                ['target_type' => 'facility_inspection', 'target_id' => $inspection->id, 'actor_name' => $validated['inspector_name']]
            );

            return response()->json([
                'success' => true,
                'message' => "Inspeksi oleh {$validated['inspector_name']} berhasil disimpan. Menunggu verifikasi Safety Officer.",
                'data' => [
                    'facility' => $facility,
                    'inspection' => $inspection,
                ]
            ]);
        } catch (\Illuminate\Validation\ValidationException $ve) {
            throw $ve;
        } catch (\Throwable $e) {
            \Log::error("Petugas inspection error for facility {$cleanCode}: " . $e->getMessage(), [
                'trace' => $e->getTraceAsString(),
            ]);
            return response()->json([
                'success' => false,
                'message' => 'Gagal menyimpan inspeksi petugas: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * FORM 2: Submit Safety Officer Verification on field inspection.
     */
    public function submitPicVerification(Request $request, $code)
    {
        $authUser = $request->user('sanctum') ?? $request->user();
        if (!$authUser || !$authUser->hasPermission('monitoring.inspections.approve')) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak: Verifikasi hasil inspeksi hanya dapat dilakukan oleh Safety Officer.',
            ], 403);
        }

        $cleanCode = strtoupper(trim($code));
        $facility = SafetyFacility::where('code', $cleanCode)
            ->orWhere('qr_code_id', $cleanCode)
            ->orWhere('qr_code_id', 'QR-APAR-' . $cleanCode)
            ->orWhere('qr_code_id', 'QR-' . $cleanCode)
            ->first();

        if (!$facility && is_numeric($code)) {
            $facility = SafetyFacility::find($code);
        }

        if (!$facility) {
            return response()->json([
                'success' => false,
                'message' => "Fasilitas K3 dengan kode/ID '{$cleanCode}' tidak ditemukan dalam sistem.",
            ], 404);
        }

        try {
            $validated = $request->validate([
                'pic_name' => 'required|string|max:150', // Native text input
                'verification_status' => 'required|in:VERIFIED,REVISE,REFILL_REQUESTED',
                'verification_notes' => 'nullable|string',
                'pic_latitude' => 'nullable|numeric',
                'pic_longitude' => 'nullable|numeric',
                'pic_plant_geofence_valid' => 'nullable|boolean',
            ]);

            $latestInspection = FacilityInspection::where('facility_id', $facility->id)
                ->latest('id')
                ->first();

            $inspectorName = $latestInspection?->inspector_name
                ?? ($facility->specifications['last_inspector_name'] ?? 'Petugas Lapangan');

            $verificationNotes = $request->input('verification_notes', $validated['verification_notes'] ?? null);

            if ($latestInspection) {
                $latestInspection->update([
                    'pic_name' => $validated['pic_name'],
                    'inspection_stage' => 'PIC_VERIFIED',
                    'verified_at' => now('Asia/Jakarta'),
                    'verification_status' => $validated['verification_status'],
                    'verification_notes' => $verificationNotes,
                ]);
            }

            // Update facility specifications
            $specs = $facility->specifications ?? [];
            $specs['last_pic_name'] = $validated['pic_name'];
            $specs['inspection_stage'] = 'PIC_VERIFIED';
            $specs['inspection_status_label'] = "Diverifikasi oleh Safety Officer {$validated['pic_name']} (Inspektor: {$inspectorName})";
            $specs['pic_plant_geofence_valid'] = $request->boolean('pic_plant_geofence_valid', true);

            if ($validated['verification_status'] === 'REFILL_REQUESTED' && $facility->category === 'p3k') {
                $specs['is_refill_queue'] = true;
            }

            $facility->specifications = $specs;
            $facility->save();

            if ($facility->conditionSchedule) {
                $facility->conditionSchedule->update([
                    'terakhir_diperiksa' => now('Asia/Jakarta')->toDateString(),
                    'status_kondisi_terakhir' => ($validated['verification_status'] === 'VERIFIED') ? 'BAIK' : 'RUSAK',
                ]);
            }

            ActivityLogger::record(
                $request->user('sanctum'),
                'inspection',
                'verify',
                $facility->code,
                "Memverifikasi hasil inspeksi {$facility->code} ({$facility->nama_item}) dengan status: {$validated['verification_status']}.",
                ['target_type' => 'safety_facility', 'target_id' => $facility->id, 'actor_name' => $validated['pic_name']]
            );

            return response()->json([
                'success' => true,
                'message' => "Verifikasi oleh Safety Officer {$validated['pic_name']} atas pemeriksaan {$inspectorName} berhasil disimpan.",
                'data' => [
                    'facility' => $facility,
                    'status_label' => $specs['inspection_status_label'],
                ]
            ]);
        } catch (\Illuminate\Validation\ValidationException $ve) {
            throw $ve;
        } catch (\Throwable $e) {
            \Log::error("PIC verification error for facility {$cleanCode}: " . $e->getMessage(), [
                'trace' => $e->getTraceAsString(),
            ]);
            return response()->json([
                'success' => false,
                'message' => 'Gagal menyimpan verifikasi PIC: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Get Refill Tracker summary (H-1 Tahun <= 365 hari for APAR/P3K, plus failed checklist for P3K).
     */
    public function getRefillSummary(Request $request)
    {
        $category = $request->query('category');
        $query = SafetyFacility::with(['location', 'facilityLocation', 'consumableCycle', 'refillHistories', 'latestInspection'])
            ->where('status_aktif', true);

        if ($category && in_array($category, ['apar', 'p3k'])) {
            $query->where('category', $category);
        } else {
            $query->whereIn('category', ['apar', 'p3k']);
        }

        $facilities = $query->get();

        $refillList = $facilities->filter(function ($item) {
            return $item->needsRefillQueue($item->latestInspection);
        })->sort(function ($a, $b) {
            $aKadaluarsa = $a->calculated_status === 'KADALUARSA' ? 1 : 0;
            $bKadaluarsa = $b->calculated_status === 'KADALUARSA' ? 1 : 0;
            if ($aKadaluarsa !== $bKadaluarsa) {
                return $bKadaluarsa <=> $aKadaluarsa;
            }
            $aFailP3k = ($a->category === 'p3k' && count($a->extractFailedChecklistItems($a->latestInspection)) > 0) ? 1 : 0;
            $bFailP3k = ($b->category === 'p3k' && count($b->extractFailedChecklistItems($b->latestInspection)) > 0) ? 1 : 0;
            if ($aFailP3k !== $bFailP3k) {
                return $bFailP3k <=> $aFailP3k;
            }
            $aDays = $a->days_until_expired ?? PHP_INT_MAX;
            $bDays = $b->days_until_expired ?? PHP_INT_MAX;
            if ($aDays !== $bDays) {
                return $aDays <=> $bDays;
            }
            return $b->id <=> $a->id;
        })->values()->map(function ($item) {
            $latestInsp = $item->latestInspection;
            $item->setAttribute('refill_reasons', $item->getRefillReasons($latestInsp));
            $item->setAttribute('failed_checklist_items', $item->category === 'p3k' ? $item->extractFailedChecklistItems($latestInsp) : []);
            $item->setAttribute('latest_inspection_notes', $latestInsp?->notes);
            $item->setAttribute('latest_inspection_date', $latestInsp?->inspection_date?->format('Y-m-d'));
            $item->setAttribute('latest_inspector_name', $latestInsp?->inspector_name);
            return $item;
        });

        // Breakdown by category + media type/capacity for APAR, or box type for P3K
        $breakdown = [];
        foreach ($refillList as $item) {
            $specs = $item->specifications ?? [];
            if ($item->category === 'p3k') {
                $boxType = $specs['box_type'] ?? ($item->nama_item ?: 'Kotak P3K Standar');
                $key = 'P3K • ' . $boxType;
            } else {
                $media = $specs['type'] ?? 'Dry Chemical Powder';
                $cap = $specs['capacity'] ?? '3 Kg';
                $key = 'APAR • ' . $media . ' - ' . $cap;
            }
            $breakdown[$key] = ($breakdown[$key] ?? 0) + 1;
        }

        return response()->json([
            'success' => true,
            'data' => [
                'total_refill_needed' => $refillList->count(),
                'breakdown' => $breakdown,
                'list' => $refillList,
            ]
        ]);
    }
}
