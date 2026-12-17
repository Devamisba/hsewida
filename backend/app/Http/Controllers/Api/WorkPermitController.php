<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Carbon\Carbon;
use App\Models\WorkPermit;
use App\Models\Vendor;
use App\Models\Location;
use App\Models\PermitTypeOption;
use App\Models\PpeOption;
use App\Models\SafetyOfficer;
use App\Models\Notification;
use App\Models\SystemSetting;
use App\Services\WorkPermitService;

class WorkPermitController extends Controller
{
    /**
     * Generate auto sequential permit number: WP-YYMM-XXX
     */
    private function generatePermitNumber(): string
    {
        $prefix = 'WP-' . date('ym') . '-';
        $latest = WorkPermit::where('permit_number', 'like', $prefix . '%')
            ->orderBy('id', 'desc')
            ->value('permit_number');

        if ($latest) {
            $lastNumber = intval(substr($latest, -3));
            $nextNumber = str_pad($lastNumber + 1, 3, '0', STR_PAD_LEFT);
        } else {
            $nextNumber = '001';
        }

        return $prefix . $nextNumber;
    }

    /**
     * Terapkan filter kepemilikan izin kerja bagi vendor/pemohon, termasuk izin perpanjangan
     * yang dibuatkan oleh Admin atau petugas internal atas nama izin induk milik vendor.
     */
    private function applyVendorOwnershipFilter($query, $user): void
    {
        $query->where(function ($sub) use ($user) {
            $sub->where('user_id', $user->id);

            if (!empty($user->vendor_id)) {
                $sub->orWhere('vendor_id', $user->vendor_id);
            }

            if (!empty($user->company_name)) {
                $companyName = trim($user->company_name);
                $sub->orWhereHas('vendor', function ($vq) use ($companyName) {
                    $vq->where('company_name', $companyName);
                });
            }

            $sub->orWhereHas('rootPermit', function ($rq) use ($user) {
                $rq->where('user_id', $user->id);
                if (!empty($user->vendor_id)) {
                    $rq->orWhere('vendor_id', $user->vendor_id);
                }
            })->orWhereHas('parentPermit', function ($pq) use ($user) {
                $pq->where('user_id', $user->id);
                if (!empty($user->vendor_id)) {
                    $pq->orWhere('vendor_id', $user->vendor_id);
                }
            });
        });
    }

    /**
     * Cek apakah user adalah pemilik (atau satu perusahaan/rantai induk) dari izin kerja ini.
     */
    private function isVendorPermitOwner(WorkPermit $permit, $user): bool
    {
        if ($permit->user_id && (int) $permit->user_id === (int) $user->id) {
            return true;
        }
        if ($permit->vendor_id && !empty($user->vendor_id) && (int) $permit->vendor_id === (int) $user->vendor_id) {
            return true;
        }
        if ($permit->vendor && !empty($user->company_name) && strcasecmp(trim((string) $permit->vendor->company_name), trim((string) $user->company_name)) === 0) {
            return true;
        }
        if ($permit->rootPermit && (
            ((int) $permit->rootPermit->user_id === (int) $user->id)
            || (!empty($user->vendor_id) && (int) $permit->rootPermit->vendor_id === (int) $user->vendor_id)
        )) {
            return true;
        }
        if ($permit->parentPermit && (
            ((int) $permit->parentPermit->user_id === (int) $user->id)
            || (!empty($user->vendor_id) && (int) $permit->parentPermit->vendor_id === (int) $user->vendor_id)
        )) {
            return true;
        }

        return false;
    }

    /**
     * Get permits submitted by the current authenticated contractor/vendor.
     * Rule: 
     * - Ditolak (oleh human/sistem) tampil di Izin Saya selama 24 jam sejak diubah (updated_at).
     * - Selesai langsung seketika pindah ke menu Riwayat (non-toleransi).
     */
    public function myRequests(Request $request)
    {
        WorkPermitService::syncExpiredPermits();

        $user = $request->user();
        $roleCode = strtolower($user->role ? $user->role->code : '');
        $twentyFourHoursAgo = now()->subHours(24);
        $jakartaNow = Carbon::now('Asia/Jakarta');
        $today = $jakartaNow->toDateString();
        $currentTime = $jakartaNow->format('H:i');

        $query = WorkPermit::with([
            'location', 
            'vendor', 
            'permitTypes', 
            'ppes', 
            'workers', 
            'jsas', 
            'approvals.user:id,name',
            'parentPermit:id,permit_number,user_id,vendor_id,start_date,end_date,project_end_date,status,job_title,request_type,extension_phase',
            'rootPermit:id,permit_number,user_id,vendor_id,start_date,end_date,project_end_date,job_title,status',
            'childPermits:id,parent_permit_id,permit_number,status,request_type,extension_phase,start_date,end_date'
        ]);

        if ($roleCode !== 'admin') {
            $this->applyVendorOwnershipFilter($query, $user);
        }

        $permits = $query
            ->where(function ($q) use ($twentyFourHoursAgo) {
                // Permit aktif/dalam proses (Draft, Menunggu..., Disetujui yang masih berlaku)
                $q->whereNotIn('status', ['Ditolak', 'Selesai'])
                  // Permit Ditolak: HANYA tampil jika belum lewat 24 jam sejak ditolak
                  ->orWhere(function ($sub) use ($twentyFourHoursAgo) {
                      $sub->where('status', 'Ditolak')
                          ->where('updated_at', '>=', $twentyFourHoursAgo);
                  });
                // Note: Izin 'Selesai' langsung pindah ke menu Riwayat tanpa jeda
            })
            ->orderBy('created_at', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        // INLINE AUDIT & REMEDIATION (Khusus Role Pemohon/Vendor):
        // Memastikan izin kerja yang periode kerjanya sudah berakhir tidak muncul di Izin Saya
        $activePermits = $permits->filter(function ($p) use ($today, $currentTime) {
            $endDate = $p->end_date ? Carbon::parse($p->end_date)->toDateString() : null;
            $endTime = $p->daily_end_time ?: '23:59';

            $isPeriodEnded = false;
            if ($endDate) {
                if ($endDate < $today) {
                    $isPeriodEnded = true;
                } elseif ($endDate === $today && $endTime <= $currentTime) {
                    $isPeriodEnded = true;
                }
            }

            // Jika status Disetujui tapi periode sudah lewat -> update jadi Selesai & jangan tampilkan di Izin Saya
            if ($p->status === 'Disetujui' && $isPeriodEnded) {
                $p->status = 'Selesai';
                $p->updated_at = now();
                $p->save();
                return false;
            }

            // Jika status dalam antrean review tapi periode sudah lewat -> update jadi Ditolak
            if (!in_array($p->status, ['Disetujui', 'Selesai', 'Ditolak']) && $isPeriodEnded) {
                $p->status = 'Ditolak';
                $p->reject_reason = 'Ditolak Otomatis oleh Sistem: Periode izin kerja telah berakhir sebelum proses persetujuan (approval) selesai disetujui.';
                $p->updated_at = now();
                $p->save();
                return true; // tetap tampil selama 24 jam untuk notifikasi penolakan
            }

            if ($p->status === 'Selesai') {
                return false;
            }

            return true;
        })->values();

        return response()->json([
            'success' => true,
            'data' => $activePermits,
        ]);
    }

    /**
     * Get review queue filtered by reviewer role.
     */
    public function reviewQueue(Request $request)
    {
        WorkPermitService::syncExpiredPermits();

        $user = $request->user();
        $roleCode = $user->role ? $user->role->code : '';

        $query = WorkPermit::with([
            'location', 
            'vendor', 
            'permitTypes', 
            'ppes', 
            'workers', 
            'jsas', 
            'user:id,name,company_name', 
            'approvals.user:id,name', 
            'parentPermit:id,permit_number,user_id,vendor_id,start_date,end_date,project_end_date,status,job_title,request_type,extension_phase',
            'rootPermit:id,permit_number,user_id,vendor_id,start_date,end_date,project_end_date,job_title,status',
            'childPermits:id,parent_permit_id,permit_number,status,request_type,extension_phase,start_date,end_date'
        ]);

        $tab = $request->query('tab', 'pending');

        if ($tab === 'approved_by_me') {
            if ($roleCode === 'admin') {
                $query->whereHas('approvals', function ($aq) {
                    $aq->where('action', 'Approve');
                });
            } else {
                $stageRoleCodes = [];
                if ($user->hasAnyPermission(['review.pic.view', 'review.pic.approve'])) {
                    array_push($stageRoleCodes, 'pic_vendor', 'pic_widatra');
                }
                if ($user->hasAnyPermission(['review.hse.view', 'review.hse.approve'])) {
                    array_push($stageRoleCodes, 'hse', 'pic_k3');
                }
                if ($user->hasAnyPermission(['review.ga_dept.view', 'review.ga_dept.approve'])) {
                    $stageRoleCodes[] = 'ga_dept_head';
                }
                if ($user->hasAnyPermission(['review.ga_div.view', 'review.ga_div.approve'])) {
                    $stageRoleCodes[] = 'ga_div_head';
                }

                $query->whereHas('approvals', function ($aq) use ($roleCode, $user, $stageRoleCodes) {
                    $aq->where('action', 'Approve')
                       ->where(function ($sub) use ($roleCode, $user, $stageRoleCodes) {
                           $sub->where('user_id', $user->id)
                               ->orWhere('role_at_action', $roleCode);
                           if (!empty($stageRoleCodes)) {
                               $sub->orWhereIn('role_at_action', $stageRoleCodes);
                           }
                       });
                });
            }
        } else {
            if ($roleCode === 'admin') {
                $query->whereIn('status', [
                    'Menunggu PIC Widatra',
                    'Menunggu PIC Vendor',
                    'Menunggu HSE',
                    'Menunggu Dept Head HRD&GA',
                    'Menunggu Head Dept HRD&GA',
                    'Menunggu Head Division HRD&GA',
                    'Menunggu GA Dept Head',
                    'Menunggu GA Div Head',
                ]);
            } else {
                $allowedStatuses = [];
                if ($user->hasAnyPermission(['review.pic.view', 'review.pic.approve'])) {
                    array_push($allowedStatuses, 'Menunggu PIC Widatra', 'Menunggu PIC Vendor');
                }
                if ($user->hasAnyPermission(['review.hse.view', 'review.hse.approve'])) {
                    $allowedStatuses[] = 'Menunggu HSE';
                }
                if ($user->hasAnyPermission(['review.ga_dept.view', 'review.ga_dept.approve'])) {
                    array_push($allowedStatuses, 'Menunggu Dept Head HRD&GA', 'Menunggu Head Dept HRD&GA', 'Menunggu GA Dept Head');
                }
                if ($user->hasAnyPermission(['review.ga_div.view', 'review.ga_div.approve'])) {
                    array_push($allowedStatuses, 'Menunggu Head Division HRD&GA', 'Menunggu GA Div Head');
                }

                if (empty($allowedStatuses)) {
                    return response()->json(['success' => true, 'data' => []]);
                }

                $query->whereIn('status', array_values(array_unique($allowedStatuses)));
            }
        }

        $permits = $query->orderBy('created_at', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $permits,
        ]);
    }

    /**
     * Get permit history (Approved, Rejected, Completed).
     */
    public function history(Request $request)
    {
        WorkPermitService::syncExpiredPermits();

        $user = $request->user();
        $roleCode = strtolower($user->role ? $user->role->code : '');

        $query = WorkPermit::with([
            'location', 
            'vendor', 
            'permitTypes', 
            'ppes', 
            'workers', 
            'jsas', 
            'approvals.user:id,name', 
            'parentPermit:id,permit_number,user_id,vendor_id,start_date,end_date,project_end_date,status,job_title,request_type,extension_phase',
            'rootPermit:id,permit_number,user_id,vendor_id,start_date,end_date,project_end_date,job_title,status',
            'childPermits:id,parent_permit_id,permit_number,status,request_type,extension_phase,start_date,end_date'
        ]);

        $today = now()->format('Y-m-d');

        // Tanpa izin lihat semua (permits.history.manage), pengguna hanya melihat arsip miliknya (anti-IDOR)
        if (!$user->hasPermission('permits.history.manage') && $roleCode !== 'admin') {
            $this->applyVendorOwnershipFilter($query, $user);
            $query->whereIn('status', ['Disetujui', 'Selesai', 'Ditolak']);
        } elseif ($roleCode === 'pic_vendor') {
            // PIC Widatra: Menangani Tahap 1. Melihat izin final (Disetujui, Selesai, Ditolak)
            // PLUS izin yang sedang berjalan (Menunggu HSE, Menunggu Dept Head, dll) yang sudah disetujui PIC Widatra
            $query->where(function ($q) use ($user, $roleCode) {
                $q->whereIn('status', ['Disetujui', 'Selesai', 'Ditolak'])
                  ->orWhere(function ($inProgQ) use ($user, $roleCode) {
                      $inProgQ->where('status', 'like', 'Menunggu%')
                              ->whereHas('approvals', function ($aq) use ($user, $roleCode) {
                                  $aq->where('action', 'Approve')
                                     ->where(function ($sub) use ($user, $roleCode) {
                                         $sub->where('user_id', $user->id)
                                             ->orWhere('role_at_action', $roleCode)
                                             ->orWhere('role_at_action', 'pic_vendor')
                                             ->orWhere('role_at_action', 'pic_widatra');
                                     });
                              });
                  });
            });
        } elseif (in_array($roleCode, ['hse', 'pic_k3'])) {
            // Tim K3 / HSE Officer: Menangani Tahap 2.
            $query->where(function ($q) use ($user) {
                $q->whereIn('status', ['Disetujui', 'Selesai'])
                  ->orWhere(function ($rejectQ) {
                      $rejectQ->where('status', 'Ditolak')
                          ->whereHas('approvals', function ($aq) {
                              $aq->where(function ($subAq) {
                                  $subAq->where('role_at_action', 'pic_vendor')->where('action', 'Approve');
                              })->orWhere(function ($subAq) {
                                  $subAq->whereIn('role_at_action', ['hse', 'pic_k3']);
                              });
                          });
                  })
                  ->orWhere(function ($inProgQ) use ($user) {
                      $inProgQ->where('status', 'like', 'Menunggu%')
                              ->whereHas('approvals', function ($aq) use ($user) {
                                  $aq->where('action', 'Approve')
                                     ->where(function ($sub) use ($user) {
                                         $sub->where('user_id', $user->id)
                                             ->orWhereIn('role_at_action', ['hse', 'pic_k3']);
                                     });
                              });
                  });
            });
        } elseif ($roleCode === 'ga_dept_head') {
            // Head Dept HRD&GA: Menangani Tahap 3.
            $query->where(function ($q) use ($user) {
                $q->whereIn('status', ['Disetujui', 'Selesai'])
                  ->orWhere(function ($rejectQ) {
                      $rejectQ->where('status', 'Ditolak')
                          ->whereHas('approvals', function ($aq) {
                              $aq->where(function ($subAq) {
                                  $subAq->whereIn('role_at_action', ['hse', 'pic_k3'])->where('action', 'Approve');
                              })->orWhere(function ($subAq) {
                                  $subAq->where('role_at_action', 'ga_dept_head');
                              });
                          });
                  })
                  ->orWhere(function ($inProgQ) use ($user) {
                      $inProgQ->where('status', 'like', 'Menunggu%')
                              ->whereHas('approvals', function ($aq) use ($user) {
                                  $aq->where('action', 'Approve')
                                     ->where(function ($sub) use ($user) {
                                         $sub->where('user_id', $user->id)
                                             ->orWhere('role_at_action', 'ga_dept_head');
                                     });
                              });
                  });
            });
        } elseif ($roleCode === 'ga_div_head') {
            // Head Division HRD&GA: Menangani Tahap 4.
            $query->where(function ($q) use ($user) {
                $q->whereIn('status', ['Disetujui', 'Selesai'])
                  ->orWhere(function ($rejectQ) {
                      $rejectQ->where('status', 'Ditolak')
                          ->whereHas('approvals', function ($aq) {
                              $aq->where(function ($subAq) {
                                  $subAq->where('role_at_action', 'ga_dept_head')->where('action', 'Approve');
                              })->orWhere(function ($subAq) {
                                  $subAq->where('role_at_action', 'ga_div_head');
                              });
                          });
                  })
                  ->orWhere(function ($inProgQ) use ($user) {
                      $inProgQ->where('status', 'like', 'Menunggu%')
                              ->whereHas('approvals', function ($aq) use ($user) {
                                  $aq->where('action', 'Approve')
                                     ->where(function ($sub) use ($user) {
                                         $sub->where('user_id', $user->id)
                                             ->orWhere('role_at_action', 'ga_div_head');
                                     });
                              });
                  });
            });
        } else {
            // Admin: Menampilkan seluruh izin final maupun yang sedang berjalan dalam alur approval
            $query->where(function ($q) {
                $q->whereIn('status', ['Disetujui', 'Selesai', 'Ditolak'])
                  ->orWhere('status', 'like', 'Menunggu%');
            });
        }

        // Filter tab tambahan jika disediakan
        if ($request->has('status') && !empty($request->status) && $request->status !== 'ALL') {
            if ($request->status === 'Habis Kontrak' || $request->status === 'Expired') {
                $query->where('status', 'Disetujui')->where('end_date', '<', $today);
            } elseif ($request->status === 'Menunggu' || $request->status === 'Sedang Berjalan') {
                $query->where('status', 'like', 'Menunggu%');
            } else {
                $query->where('status', $request->status);
            }
        }

        $permits = $query->orderBy('end_date', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        // INLINE AUDIT & REMEDIATION (Riwayat Izin Kerja):
        // Memastikan izin kerja yang periode kerjanya sudah berakhir berstatus 'Selesai'
        $jakartaNow = Carbon::now('Asia/Jakarta');
        $todayStr = $jakartaNow->toDateString();
        $currentTimeStr = $jakartaNow->format('H:i');

        foreach ($permits as $p) {
            $endDate = $p->end_date ? Carbon::parse($p->end_date)->toDateString() : null;
            $endTime = $p->daily_end_time ?: '23:59';
            $isPeriodEnded = false;
            if ($endDate) {
                if ($endDate < $todayStr) {
                    $isPeriodEnded = true;
                } elseif ($endDate === $todayStr && $endTime <= $currentTimeStr) {
                    $isPeriodEnded = true;
                }
            }

            if ($p->status === 'Disetujui' && $isPeriodEnded) {
                $p->status = 'Selesai';
                $p->updated_at = now();
                $p->save();
            }
        }

        return response()->json([
            'success' => true,
            'data' => $permits,
        ]);
    }

    /**
     * Submit a new Work Permit (Wizard 4 Steps).
     */
    public function store(Request $request)
    {
        $user = $request->user();

        // 1. Validate General Fields (Step 1)
        $validated = $request->validate([
            'requestType' => 'required|in:Baru,Perpanjangan',
            'parentPermitId' => 'nullable|exists:work_permits,id',
            'namaKontraktor' => 'required|string|max:255',
            'jenisPekerjaan' => 'required|string|max:255',
            'lokasi' => 'required', // can be location_id or location string
            'mulaiKerja' => 'required|date',
            'selesaiKerja' => 'required|date|after_or_equal:mulaiKerja',
            'jamKerjaMulai' => 'required',
            'jamKerjaAkhir' => 'required',
            'penanggungJawab' => 'required|string|max:255',
            'noHpPJ' => 'required|string|max:50',
            'pengawasPekerjaan' => 'required|string|max:255',
            'noHpPengawas' => 'required|string|max:50',
            'pengawasHse' => 'required|string|max:255',
            'noHpHse' => 'required|string|max:50',
            'totalTenagaKerja' => 'nullable|integer',

            // Step 2
            'permitTypes' => 'required|array|min:1',
            'otherPermitType' => 'nullable|string',
            'ppe' => 'required|array|min:1',
            'workEquipment' => 'nullable|array',

            // Step 3
            'pekerja' => 'required|array|min:1',
            'pekerja.*.nama' => 'required|string',
            'pekerja.*.jabatan' => 'required|string',
            'pekerja.*.alamat' => 'required|string',
            'pekerja.*.id_card_photo' => 'required|string',

            // Step 4
            'jsa' => 'required|array|min:1',
            'jsa.*.tahapan' => 'required|string',
            'jsa.*.peralatan' => 'nullable|string',
            'jsa.*.potensi' => 'required|string',
            'jsa.*.pengendalian' => 'required|string',
            'jsa.*.tanggapDarurat' => 'required|string',
        ], [
            'namaKontraktor.required' => 'Mohon isi Nama Perusahaan Vendor.',
            'jenisPekerjaan.required' => 'Mohon isi Jenis Pekerjaan.',
            'lokasi.required' => 'Mohon pilih atau ketik Lokasi Pekerjaan.',
            'mulaiKerja.required' => 'Mohon tentukan Tanggal Mulai Kerja.',
            'selesaiKerja.required' => 'Mohon tentukan Tanggal Selesai Kerja.',
            'jamKerjaMulai.required' => 'Mohon tentukan Jam Kerja Mulai.',
            'jamKerjaAkhir.required' => 'Mohon tentukan Jam Kerja Selesai.',
            'penanggungJawab.required' => 'Mohon isi Nama Penanggung Jawab Vendor.',
            'noHpPJ.required' => 'Mohon isi No. HP Penanggung Jawab Vendor.',
            'pengawasPekerjaan.required' => 'Mohon isi Nama Pengawas Pekerjaan (User Widatra).',
            'noHpPengawas.required' => 'Mohon isi No. HP Pengawas Pekerjaan.',
            'pengawasHse.required' => 'Mohon isi Nama Pengawas K3 / HSE Lapangan.',
            'noHpHse.required' => 'Mohon isi No. HP Pengawas K3 / HSE.',
            'permitTypes.required' => 'Mohon pilih minimal satu Jenis Izin Kerja.',
            'permitTypes.min' => 'Mohon pilih minimal satu Jenis Izin Kerja.',
            'ppe.required' => 'Mohon pilih minimal satu Alat Pelindung Diri (APD) Wajib.',
            'ppe.min' => 'Mohon pilih minimal satu Alat Pelindung Diri (APD) Wajib.',
            'pekerja.required' => 'Mohon isi data Tenaga Kerja minimal 1 orang.',
            'pekerja.min' => 'Mohon isi data Tenaga Kerja minimal 1 orang.',
            'pekerja.*.nama.required' => 'Mohon lengkapi Nama Tenaga Kerja.',
            'pekerja.*.jabatan.required' => 'Mohon lengkapi Jabatan Tenaga Kerja.',
            'pekerja.*.alamat.required' => 'Mohon lengkapi Alamat Tenaga Kerja.',
            'pekerja.*.id_card_photo.required' => 'Mohon unggah Foto ID Card / KTP Tenaga Kerja.',
            'jsa.required' => 'Mohon isi data Job Safety Analysis (JSA) minimal 1 tahapan kerja.',
            'jsa.min' => 'Mohon isi data Job Safety Analysis (JSA) minimal 1 tahapan kerja.',
            'jsa.*.tahapan.required' => 'Mohon isi kolom Tahapan Pekerjaan pada tabel JSA.',
            'jsa.*.potensi.required' => 'Mohon isi kolom Potensi Bahaya pada tabel JSA.',
            'jsa.*.pengendalian.required' => 'Mohon isi kolom Pengendalian Bahaya pada tabel JSA.',
            'jsa.*.tanggapDarurat.required' => 'Mohon isi kolom Tanggap Darurat pada tabel JSA.',
        ]);

        // 2. Business Rules Validation (Configurable via Master Data Settings)
        $maxPermitDays = (int) SystemSetting::getValue('max_permit_duration_days', 6);
        $minLeadDays = (int) SystemSetting::getValue('min_lead_time_days', 3);

        // Rule Lead Time: start_date >= today + minLeadDays (only for new requests)
        $start = Carbon::parse($validated['mulaiKerja'])->startOfDay();
        $minStart = Carbon::today()->addDays($minLeadDays)->startOfDay();
        if ($validated['requestType'] === 'Baru' && $start->lt($minStart)) {
            return response()->json([
                'success' => false,
                'message' => "Aturan K3: Pengajuan izin kerja baru wajib diajukan minimal H-{$minLeadDays} sebelum tanggal pelaksanaan (" . $minStart->toDateString() . ")."
            ], 422);
        }

        // Rule Project End Date & Ticket Expiry Cycle (Maks. 6 hari per siklus tiket K3)
        $projectEnd = Carbon::parse($validated['selesaiKerja'])->startOfDay();
        if ($projectEnd->lt($start)) {
            return response()->json([
                'success' => false,
                'message' => 'Tanggal selesai pekerjaan tidak boleh mendahului tanggal mulai pekerjaan.'
            ], 422);
        }

        $cycleDays = $maxPermitDays > 0 ? $maxPermitDays : 6;
        $totalProjectDays = $start->diffInDays($projectEnd) + 1;
        if ($totalProjectDays > $cycleDays) {
            $ticketEnd = $start->copy()->addDays($cycleDays - 1);
        } else {
            $ticketEnd = $projectEnd;
        }

        // Resolve or create Vendor
        $vendor = Vendor::firstOrCreate(
            ['company_name' => $validated['namaKontraktor']],
            [
                'main_contact_name' => $validated['penanggungJawab'],
                'main_contact_phone' => $validated['noHpPJ'],
                'status' => 'Aktif'
            ]
        );

        // Resolve Location ID
        $locationId = null;
        if (is_numeric($validated['lokasi'])) {
            $locationId = $validated['lokasi'];
        } else {
            $loc = Location::firstOrCreate(['name' => $validated['lokasi']]);
            $locationId = $loc->id;
        }

        // Determine Risk Level from Permit Types
        $highRiskTypes = ['Confined Space', 'Hot Work', 'Work at Height', 'High Voltage Electricity', 'Heavy Lifting', 'Excavation', 'LOTO', 'Excavation (LOTO)'];
        $hasHighRisk = PermitTypeOption::whereIn('name', $validated['permitTypes'])
            ->where('risk_level', 'High Risk')
            ->exists();
        if (!$hasHighRisk) {
            foreach ($validated['permitTypes'] as $ptName) {
                if (in_array($ptName, $highRiskTypes)) {
                    $hasHighRisk = true;
                    break;
                }
            }
        }
        $riskLevel = $hasHighRisk ? 'Tinggi' : 'Sedang';

        // Multi-Phase Extension Validation & Anti-Branching
        $rootPermitId = null;
        $extensionPhase = 0;
        $ownerUserId = $user->id;
        $ownerVendorId = $vendor->id;

        if ($validated['requestType'] === 'Perpanjangan') {
            if (empty($validated['parentPermitId'])) {
                return response()->json([
                    'success' => false,
                    'message' => 'Permohonan perpanjangan wajib menyertakan ID dokumen izin acuan (parentPermitId).'
                ], 422);
            }

            $parentPermit = WorkPermit::find($validated['parentPermitId']);
            if (!$parentPermit) {
                return response()->json([
                    'success' => false,
                    'message' => 'Dokumen izin kerja acuan tidak ditemukan di sistem.'
                ], 422);
            }

            if ($parentPermit->status !== 'Disetujui') {
                return response()->json([
                    'success' => false,
                    'message' => 'Hanya izin kerja berstatus Disetujui yang dapat diajukan perpanjangan.'
                ], 422);
            }

            // Authorization check: Admin can do anything, others require permits.request.create + ownership
            $roleCode = strtolower($user->role ? $user->role->code : '');
            if ($roleCode !== 'admin') {
                $hasCreatePermission = $user->hasPermission('permits.request.create');

                if (!$hasCreatePermission) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Role Anda tidak memiliki hak akses untuk mengajukan perpanjangan izin kerja.'
                    ], 403);
                }

                if (!$this->isVendorPermitOwner($parentPermit, $user)) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Anda tidak memiliki hak akses untuk memperpanjang izin kerja ini karena Anda bukan pembuat izin kerja tersebut.'
                    ], 403);
                }
            }

            // Anti-branching check: ensure parent permit has no active child extension
            $activeChild = WorkPermit::where('parent_permit_id', $parentPermit->id)
                ->whereNotIn('status', ['Ditolak'])
                ->first();
            if ($activeChild) {
                return response()->json([
                    'success' => false,
                    'message' => "Izin kerja {$parentPermit->permit_number} sudah memiliki pengajuan perpanjangan aktif ({$activeChild->permit_number} - Status: {$activeChild->status}). Silakan lanjutkan proses dari izin perpanjangan tersebut."
                ], 422);
            }

            // Cek apakah target proyek izin induk / masa berlaku induk sudah habis
            $today = Carbon::today();
            $parentEnd = $parentPermit->end_date ? Carbon::parse($parentPermit->end_date)->startOfDay() : null;
            if ($parentEnd && $parentEnd->lt($today)) {
                return response()->json([
                    'success' => false,
                    'message' => "Masa berlaku izin kerja induk {$parentPermit->permit_number} telah berakhir, sehingga tidak dapat diperpanjang atau diajukan ulang."
                ], 422);
            }
            $rootProjectEnd = $this->resolveRootProjectEndDate($parentPermit);
            if ($rootProjectEnd && $rootProjectEnd->lt($today)) {
                return response()->json([
                    'success' => false,
                    'message' => "Target proyek dari izin kerja induk telah berakhir pada {$rootProjectEnd->toDateString()}, sehingga tidak dapat diperpanjang atau diajukan ulang."
                ], 422);
            }

            if ($rootProjectEnd && $projectEnd->lt($rootProjectEnd)) {
                $projectEnd = $rootProjectEnd;
            }

            $extensionPhase = ($parentPermit->extension_phase ?: 0) + 1;
            $rootPermitId = $parentPermit->root_permit_id ?: $parentPermit->id;
            // Warisi user_id & vendor_id pemilik izin induk agar perpanjangan yang dibuat Admin/petugas
            // tetap muncul di menu Izin Saya dan Riwayat milik Vendor pemilik izin kerja
            if (!empty($parentPermit->user_id)) {
                $ownerUserId = $parentPermit->user_id;
            }
            if (!empty($parentPermit->vendor_id)) {
                $ownerVendorId = $parentPermit->vendor_id;
            }
        }

        // Execute Database Insertion in a Transaction
        return DB::transaction(function () use ($validated, $user, $ownerUserId, $ownerVendorId, $locationId, $riskLevel, $rootPermitId, $extensionPhase, $start, $ticketEnd, $projectEnd) {
            $permitNumber = $this->generatePermitNumber();
            $qrToken = 'QR-' . $permitNumber . '-' . Str::random(8);

            $permit = WorkPermit::create([
                'permit_number' => $permitNumber,
                'user_id' => $ownerUserId,
                'vendor_id' => $ownerVendorId,
                'request_type' => $validated['requestType'],
                'parent_permit_id' => $validated['parentPermitId'] ?? null,
                'root_permit_id' => $rootPermitId,
                'extension_phase' => $extensionPhase,
                'job_title' => $validated['jenisPekerjaan'],
                'location_id' => $locationId,
                'start_date' => $start->toDateString(),
                'end_date' => $ticketEnd->toDateString(),
                'project_end_date' => $projectEnd->toDateString(),
                'daily_start_time' => $validated['jamKerjaMulai'],
                'daily_end_time' => $validated['jamKerjaAkhir'],
                'pic_name' => $validated['penanggungJawab'],
                'pic_phone' => $validated['noHpPJ'],
                'supervisor_name' => $validated['pengawasPekerjaan'],
                'supervisor_phone' => $validated['noHpPengawas'],
                'hse_officer_name' => $validated['pengawasHse'],
                'hse_officer_phone' => $validated['noHpHse'],
                'total_workers' => count($validated['pekerja']),
                'risk_level' => $riskLevel,
                'status' => 'Menunggu PIC Widatra',
                'qr_code_token' => $qrToken,
            ]);

            // If new permit (Fase 0), set root_permit_id to self
            if ($validated['requestType'] === 'Baru') {
                $permit->root_permit_id = $permit->id;
                $permit->save();
            }

            // Sync Permit Types
            foreach ($validated['permitTypes'] as $ptName) {
                $opt = PermitTypeOption::firstOrCreate(['name' => $ptName]);
                $customText = ($ptName === 'Others') ? ($validated['otherPermitType'] ?? null) : null;
                $permit->permitTypes()->attach($opt->id, ['custom_type' => $customText]);
            }

            // Sync PPE
            foreach ($validated['ppe'] as $ppeName) {
                $opt = PpeOption::firstOrCreate(['name' => $ppeName]);
                $permit->ppes()->attach($opt->id);
            }

            // Equipments
            if (!empty($validated['workEquipment'])) {
                foreach ($validated['workEquipment'] as $eqName) {
                    if (trim($eqName) !== '') {
                        $permit->equipments()->create(['equipment_name' => trim($eqName)]);
                    }
                }
            }

            // Workers
            foreach ($validated['pekerja'] as $w) {
                $permit->workers()->create([
                    'worker_name' => $w['nama'],
                    'position' => $w['jabatan'],
                    'address' => $w['alamat'] ?? null,
                    'id_card_photo' => $w['id_card_photo'] ?? null,
                ]);
            }

            // JSA
            $seq = 1;
            foreach ($validated['jsa'] as $j) {
                $permit->jsas()->create([
                    'step_sequence' => $seq++,
                    'work_step' => $j['tahapan'],
                    'equipment_used' => $j['peralatan'] ?? null,
                    'hazard_potential' => $j['potensi'],
                    'mitigation_control' => $j['pengendalian'],
                    'emergency_response' => $j['tanggapDarurat'],
                ]);
            }

            // Initial Approval Audit Trail
            $isExtendedByStaff = $validated['requestType'] === 'Perpanjangan' && (int)$ownerUserId !== (int)$user->id;
            $permit->approvals()->create([
                'user_id' => $user->id,
                'approver_name' => $user->name,
                'role_at_action' => $user->role ? $user->role->code : 'pemohon',
                'action' => 'Submit',
                'note' => $isExtendedByStaff
                    ? "Pengajuan perpanjangan izin kerja diajukan oleh {$user->name} atas nama vendor."
                    : ($validated['requestType'] === 'Perpanjangan' ? 'Pengajuan perpanjangan izin kerja oleh vendor.' : 'Pengajuan permit kerja baru oleh vendor.'),
                'action_date' => now(),
            ]);

            if ($isExtendedByStaff) {
                Notification::create([
                    'user_id' => $ownerUserId,
                    'type' => 'permit_extended',
                    'reference_id' => $permit->id,
                    'message' => "Perpanjangan izin kerja {$permitNumber} telah diajukan oleh {$user->name} untuk proyek Anda.",
                ]);
            }

            return response()->json([
                'success' => true,
                'message' => 'Izin kerja berhasil diajukan dengan nomor ' . $permitNumber,
                'data' => $permit->load(['location', 'permitTypes', 'ppes', 'workers', 'jsas']),
            ], 201);
        });
    }

    private function resolveRootProjectEndDate(WorkPermit $permit): ?Carbon
    {
        $rootPermit = null;
        if ($permit->root_permit_id && (int)$permit->root_permit_id !== (int)$permit->id) {
            $rootPermit = $permit->relationLoaded('rootPermit')
                ? $permit->rootPermit
                : WorkPermit::find($permit->root_permit_id);
        }

        $candidate = $rootPermit?->project_end_date
            ?? $permit->project_end_date
            ?? $rootPermit?->end_date
            ?? $permit->end_date;

        return $candidate ? Carbon::parse($candidate)->startOfDay() : null;
    }

    private function resolveStagePermission(string $status): ?string
    {
        return match ($status) {
            'Menunggu PIC Widatra', 'Menunggu PIC Vendor' => 'review.pic.approve',
            'Menunggu HSE' => 'review.hse.approve',
            'Menunggu Dept Head HRD&GA', 'Menunggu Head Dept HRD&GA', 'Menunggu GA Dept Head' => 'review.ga_dept.approve',
            'Menunggu Head Division HRD&GA', 'Menunggu GA Div Head' => 'review.ga_div.approve',
            default => null,
        };
    }

    private function resolveStageRoleCode(string $status): ?string
    {
        return match ($status) {
            'Menunggu PIC Widatra', 'Menunggu PIC Vendor' => 'pic_vendor',
            'Menunggu HSE' => 'hse',
            'Menunggu Dept Head HRD&GA', 'Menunggu Head Dept HRD&GA', 'Menunggu GA Dept Head' => 'ga_dept_head',
            'Menunggu Head Division HRD&GA', 'Menunggu GA Div Head' => 'ga_div_head',
            default => null,
        };
    }

    /**
     * Get full details of a specific permit.
     */
    public function show(Request $request, $id)
    {
        WorkPermitService::syncExpiredPermits();

        $query = WorkPermit::with([
            'user:id,name,email,company_name',
            'vendor',
            'location',
            'permitTypes',
            'ppes',
            'equipments',
            'workers.documents',
            'jsas',
            'approvals.user:id,name',
            'parentPermit:id,permit_number,user_id,vendor_id,start_date,end_date,project_end_date,status,job_title,request_type,extension_phase',
            'rootPermit:id,permit_number,user_id,vendor_id,start_date,end_date,project_end_date,job_title,status',
            'childPermits:id,parent_permit_id,permit_number,status,request_type,extension_phase,start_date,end_date'
        ]);

        $permit = is_numeric($id) 
            ? $query->findOrFail($id) 
            : $query->where('permit_number', $id)->firstOrFail();

        $user = $request->user();
        $roleCode = strtolower($user->role ? $user->role->code : '');
        $canViewAll = $roleCode === 'admin' || $user->hasAnyPermission([
            'permits.history.manage',
            'review.pic.view', 'review.pic.approve',
            'review.hse.view', 'review.hse.approve',
            'review.ga_dept.view', 'review.ga_dept.approve',
            'review.ga_div.view', 'review.ga_div.approve',
            'review.close.manage',
        ]);
        $isOwner = $this->isVendorPermitOwner($permit, $user);

        if (!$canViewAll && !$isOwner) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak: Anda tidak berhak melihat detail izin kerja milik pihak lain.',
            ], 403);
        }

        return response()->json([
            'success' => true,
            'data' => $permit,
        ]);
    }

    /**
     * Approve permit to next review stage.
     */
    public function approve(Request $request, $id)
    {
        $user = $request->user();
        $roleCode = $user->role ? $user->role->code : '';
        $permit = WorkPermit::findOrFail($id);

        // Jika izin kerja telah melewati tanggal masa berlaku, tolak otomatis
        if ($permit->end_date && Carbon::parse($permit->end_date)->startOfDay()->lt(Carbon::today())) {
            WorkPermitService::syncExpiredPermits();
            return response()->json([
                'success' => false,
                'message' => 'Masa kerja izin ini telah berakhir dan otomatis ditolak oleh sistem. Izin tidak dapat disetujui lagi.',
            ], 422);
        }

        $requiredPermission = $this->resolveStagePermission($permit->status);

        if (!$requiredPermission) {
            return response()->json([
                'success' => false,
                'message' => 'Status permit tidak valid untuk disetujui (Status saat ini: ' . $permit->status . ').'
            ], 422);
        }

        // Strict sequential enforcement: only roles granted the active stage's approve permission (or admin) can approve
        $isAuthorized = ($roleCode === 'admin') || $user->hasPermission($requiredPermission);

        if (!$isAuthorized) {
            return response()->json([
                'success' => false,
                'message' => 'Wewenang terkunci: Tahap ' . $permit->status . ' memerlukan hak akses ' . $requiredPermission . '.',
            ], 403);
        }

        $approverName = $user->name;
        if ($permit->status === 'Menunggu HSE') {
            $request->validate([
                'safety_officer_id' => 'required|integer|exists:safety_officers,id',
            ], [
                'safety_officer_id.required' => 'Mohon pilih nama Safety Officer yang menyetujui terlebih dahulu.',
                'safety_officer_id.exists' => 'Nama Safety Officer yang dipilih tidak valid.',
            ]);

            $safetyOfficer = SafetyOfficer::where('id', $request->input('safety_officer_id'))
                ->where('is_active', true)
                ->first();

            if (!$safetyOfficer) {
                return response()->json([
                    'success' => false,
                    'message' => 'Safety Officer yang dipilih sudah tidak aktif. Silakan pilih Safety Officer yang aktif.',
                ], 422);
            }

            $approverName = $safetyOfficer->name;
        }

        $currentStageStatus = $permit->status;
        $nextStatus = match ($currentStageStatus) {
            'Menunggu PIC Widatra', 'Menunggu PIC Vendor' => 'Menunggu HSE',
            'Menunggu HSE' => 'Menunggu Dept Head HRD&GA',
            'Menunggu Dept Head HRD&GA', 'Menunggu Head Dept HRD&GA', 'Menunggu GA Dept Head' => 'Menunggu Head Division HRD&GA',
            'Menunggu Head Division HRD&GA', 'Menunggu GA Div Head' => 'Disetujui',
            default => null,
        };

        $permit->status = $nextStatus;
        if ($nextStatus === 'Disetujui' && !$permit->qr_code_token) {
            $permit->qr_code_token = 'QR-' . $permit->permit_number . '-' . Str::random(8);
        }
        $permit->save();

        // Audit Trail: bila disetujui oleh Admin, catat role_at_action sesuai tahap yang diotorisasi
        // agar kartu Stepper 1-4 dan riwayat persetujuan akurat per tahap.
        $recordedRoleAtAction = strtolower($roleCode) === 'admin'
            ? ($this->resolveStageRoleCode($currentStageStatus) ?? $roleCode)
            : $roleCode;

        $approvalNote = $permit->status === 'Menunggu Dept Head HRD&GA' && $approverName !== $user->name
            ? ("Disetujui oleh Safety Officer ({$approverName})")
            : ($request->note ?? ('Disetujui oleh ' . ($user->role ? $user->role->name : $user->name)));

        $permit->approvals()->create([
            'user_id' => $user->id,
            'approver_name' => $approverName,
            'role_at_action' => $recordedRoleAtAction,
            'action' => 'Approve',
            'note' => $approvalNote,
            'action_date' => now(),
        ]);

        // Send Notification to Vendor
        Notification::create([
            'user_id' => $permit->user_id,
            'type' => 'permit_approved',
            'reference_id' => $permit->id,
            'message' => 'Izin kerja ' . $permit->permit_number . ' telah disetujui ke tahap: ' . $nextStatus,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Izin kerja berhasil disetujui ke tahap ' . $nextStatus . '.',
            'data' => $permit->load('approvals.user:id,name'),
        ]);
    }

    /**
     * Reject permit with mandatory reject reason.
     */
    public function reject(Request $request, $id)
    {
        $request->validate([
            'reject_reason' => 'required|string|min:5',
        ]);

        $user = $request->user();
        $roleCode = $user->role ? $user->role->code : '';
        $permit = WorkPermit::findOrFail($id);

        // Jika izin kerja telah melewati tanggal masa berlaku, tolak otomatis
        if ($permit->end_date && Carbon::parse($permit->end_date)->startOfDay()->lt(Carbon::today())) {
            WorkPermitService::syncExpiredPermits();
            return response()->json([
                'success' => false,
                'message' => 'Masa kerja izin ini telah berakhir dan otomatis ditolak oleh sistem. Izin tidak dapat disetujui lagi.',
            ], 422);
        }

        $requiredPermission = $this->resolveStagePermission($permit->status);

        if (!$requiredPermission) {
            return response()->json([
                'success' => false,
                'message' => 'Status permit tidak valid untuk ditolak (Status saat ini: ' . $permit->status . ').'
            ], 422);
        }

        // Strict sequential enforcement for rejection as well
        $isAuthorized = ($roleCode === 'admin') || $user->hasPermission($requiredPermission);

        if (!$isAuthorized) {
            return response()->json([
                'success' => false,
                'message' => 'Wewenang terkunci: Penolakan pada tahap ' . $permit->status . ' memerlukan hak akses ' . $requiredPermission . '.',
            ], 403);
        }

        $permit->status = 'Ditolak';
        $permit->reject_reason = $request->reject_reason;
        $permit->save();

        // Audit Trail
        $permit->approvals()->create([
            'user_id' => $user->id,
            'role_at_action' => $roleCode,
            'action' => 'Reject',
            'note' => $request->reject_reason,
            'action_date' => now(),
        ]);

        // Send Notification to Vendor
        Notification::create([
            'user_id' => $permit->user_id,
            'type' => 'permit_rejected',
            'reference_id' => $permit->id,
            'message' => 'Izin kerja ' . $permit->permit_number . ' ditolak pada tahap ' . $permit->status . '. Alasan: ' . $request->reject_reason,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Izin kerja telah ditolak.',
            'data' => $permit->load('approvals.user:id,name'),
        ]);
    }

    /**
     * Request extension for an approved permit (H-3 before expiry rule).
     */
    public function extend(Request $request, $id)
    {
        $parent = WorkPermit::findOrFail($id);

        if ($parent->status !== 'Disetujui') {
            return response()->json([
                'success' => false,
                'message' => 'Hanya izin kerja yang telah Disetujui yang dapat diajukan perpanjangan.'
            ], 422);
        }

        $user = $request->user();
        $roleCode = strtolower($user->role ? $user->role->code : '');

        // Rule: Admin can do anything, other roles require permits.request.create + ownership
        if ($roleCode !== 'admin') {
            $hasCreatePermission = $user->hasPermission('permits.request.create');

            if (!$hasCreatePermission) {
                return response()->json([
                    'success' => false,
                    'message' => 'Role Anda tidak memiliki hak akses untuk mengajukan perpanjangan izin kerja.'
                ], 403);
            }

            if (!$this->isVendorPermitOwner($parent, $user)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Anda tidak memiliki hak akses untuk memperpanjang izin kerja ini karena Anda bukan pembuat izin kerja tersebut.'
                ], 403);
            }
        }

        // Anti-branching check: ensure this permit has no active child extension
        $activeChild = WorkPermit::where('parent_permit_id', $parent->id)
            ->whereNotIn('status', ['Ditolak'])
            ->first();
        if ($activeChild) {
            return response()->json([
                'success' => false,
                'message' => "Izin kerja {$parent->permit_number} sudah memiliki pengajuan perpanjangan aktif ({$activeChild->permit_number} - Status: {$activeChild->status}). Silakan lanjutkan dari izin perpanjangan tersebut."
            ], 422);
        }

        // Rule: Only eligible if remaining days <= extension_window_days
        $extensionWindowDays = (int) SystemSetting::getValue('extension_window_days', 3);
        $maxPermitDays = (int) SystemSetting::getValue('max_permit_duration_days', 6);
        $durationToAdd = $maxPermitDays > 0 ? ($maxPermitDays - 1) : 5;

        $endDate = Carbon::parse($parent->end_date)->startOfDay();
        $today = Carbon::today();
        if ($endDate->lt($today)) {
            return response()->json([
                'success' => false,
                'message' => "Masa berlaku izin kerja induk {$parent->permit_number} telah berakhir, sehingga tidak dapat diperpanjang."
            ], 422);
        }

        $rootProjectEnd = $this->resolveRootProjectEndDate($parent);
        if ($rootProjectEnd && $rootProjectEnd->lt($today)) {
            return response()->json([
                'success' => false,
                'message' => "Target proyek dari izin kerja induk telah berakhir pada {$rootProjectEnd->toDateString()}, sehingga tidak dapat diperpanjang lagi."
            ], 422);
        }

        $diffDays = $today->diffInDays($endDate, false);

        if ($diffDays > $extensionWindowDays) {
            return response()->json([
                'success' => false,
                'message' => "Perpanjangan hanya dapat diajukan ketika masa berlaku permit tersisa {$extensionWindowDays} hari atau kurang (Sisa hari saat ini: {$diffDays} hari)."
            ], 422);
        }

        $nextPhase = ($parent->extension_phase ?: 0) + 1;
        $rootPermit = $parent->root_permit_id ? WorkPermit::find($parent->root_permit_id) : $parent;
        $parentProjectEnd = $rootProjectEnd ?: ($parent->project_end_date ? Carbon::parse($parent->project_end_date)->startOfDay() : $endDate);
        $nextStartDate = $endDate->copy()->addDay();
        $maxNextEndDate = $nextStartDate->copy()->addDays($durationToAdd);
        $suggestedEndDate = ($parentProjectEnd->gt($nextStartDate) && $parentProjectEnd->lt($maxNextEndDate)) 
            ? $parentProjectEnd 
            : $maxNextEndDate;

        return response()->json([
            'success' => true,
            'message' => 'Permit valid untuk diajukan perpanjangan.',
            'data' => [
                'parent_permit' => $parent->load(['location', 'permitTypes', 'ppes', 'workers', 'jsas']),
                'root_permit' => $rootPermit ? [
                    'id' => $rootPermit->id,
                    'permit_number' => $rootPermit->permit_number,
                    'start_date' => $rootPermit->start_date ? $rootPermit->start_date->format('Y-m-d') : null,
                    'end_date' => $rootPermit->end_date ? $rootPermit->end_date->format('Y-m-d') : null,
                    'project_end_date' => $rootPermit->project_end_date ? $rootPermit->project_end_date->format('Y-m-d') : ($rootPermit->end_date ? $rootPermit->end_date->format('Y-m-d') : null),
                ] : null,
                'next_phase' => $nextPhase,
                'suggested_start_date' => $nextStartDate->toDateString(),
                'suggested_end_date' => $suggestedEndDate->toDateString(),
                'project_end_date' => $parentProjectEnd->toDateString(),
                'project_chain' => $parent->project_chain,
            ]
        ]);
    }

    /**
     * Get list of approved permits eligible for extension for the logged-in user.
     */
    public function getEligibleExtensions(Request $request)
    {
        WorkPermitService::syncExpiredPermits();

        $user = $request->user();
        $roleCode = strtolower($user->role ? $user->role->code : '');

        // Only users with permits.request.create can extend
        $hasCreatePermission = $user->hasPermission('permits.request.create');

        if (!$hasCreatePermission) {
            return response()->json([
                'success' => true,
                'data' => [],
                'extension_window_days' => 3,
                'message' => 'Role Anda tidak memiliki hak akses untuk memperpanjang izin kerja.'
            ]);
        }

        $extensionWindowDays = (int) SystemSetting::getValue('extension_window_days', 3);
        $maxPermitDays = (int) SystemSetting::getValue('max_permit_duration_days', 6);
        $durationToAdd = $maxPermitDays > 0 ? ($maxPermitDays - 1) : 5;
        $today = Carbon::today();

        $query = WorkPermit::with([
            'location', 
            'vendor', 
            'permitTypes', 
            'ppes', 
            'workers', 
            'jsas',
            'parentPermit',
            'rootPermit',
            'childPermits:id,parent_permit_id,status,permit_number'
        ])
        ->where('status', 'Disetujui');

        // Ownership rule: Admin can see all, other roles see owned/chain/company permits
        if ($roleCode !== 'admin') {
            $this->applyVendorOwnershipFilter($query, $user);
        }

        $permits = $query->orderBy('end_date', 'asc')->get();

        // Filter: must be within extension window AND have no active child extension
        $eligible = $permits->filter(function ($permit) use ($extensionWindowDays, $today) {
            // Anti-branching: no active child
            $hasActiveChild = $permit->childPermits->contains(function ($child) {
                return $child->status !== 'Ditolak';
            });
            if ($hasActiveChild) {
                return false;
            }

            // Window check: remaining days <= extensionWindowDays AND not expired (end_date >= today)
            // serta target proyek izin induk belum berakhir
            $endDate = Carbon::parse($permit->end_date)->startOfDay();
            if ($endDate->lt($today)) {
                return false;
            }
            $rootProjectEnd = $this->resolveRootProjectEndDate($permit);
            if ($rootProjectEnd && $rootProjectEnd->lt($today)) {
                return false;
            }
            $diffDays = $today->diffInDays($endDate, false);
            return $diffDays <= $extensionWindowDays;
        })->map(function ($permit) use ($durationToAdd, $today) {
            $endDate = Carbon::parse($permit->end_date)->startOfDay();
            $diffDays = $today->diffInDays($endDate, false);
            $nextPhase = ($permit->extension_phase ?: 0) + 1;
            $rootPermit = $permit->root_permit_id ? WorkPermit::find($permit->root_permit_id) : $permit;
            $rootProjectEnd = $this->resolveRootProjectEndDate($permit);
            $parentProjectEnd = $rootProjectEnd ?: ($permit->project_end_date ? Carbon::parse($permit->project_end_date)->startOfDay() : $endDate);
            $nextStartDate = $endDate->copy()->addDay();
            $maxNextEndDate = $nextStartDate->copy()->addDays($durationToAdd);
            $suggestedEndDate = ($parentProjectEnd->gt($nextStartDate) && $parentProjectEnd->lt($maxNextEndDate)) 
                ? $parentProjectEnd 
                : $maxNextEndDate;

            return [
                'id' => $permit->id,
                'permit_number' => $permit->permit_number,
                'job_title' => $permit->job_title,
                'vendor_id' => $permit->vendor_id,
                'user_id' => $permit->user_id,
                'status' => $permit->status,
                'request_type' => $permit->request_type,
                'extension_phase' => $permit->extension_phase ?: 0,
                'next_phase' => $nextPhase,
                'start_date' => $permit->start_date ? Carbon::parse($permit->start_date)->toDateString() : null,
                'end_date' => $permit->end_date ? Carbon::parse($permit->end_date)->toDateString() : null,
                'project_end_date' => $parentProjectEnd->toDateString(),
                'days_remaining' => $diffDays,
                'suggested_start_date' => $nextStartDate->toDateString(),
                'suggested_end_date' => $suggestedEndDate->toDateString(),
                'location' => $permit->location,
                'vendor' => $permit->vendor,
                'pic_name' => $permit->pic_name,
                'pic_phone' => $permit->pic_phone,
                'supervisor_name' => $permit->supervisor_name,
                'supervisor_phone' => $permit->supervisor_phone,
                'hse_officer_name' => $permit->hse_officer_name,
                'hse_officer_phone' => $permit->hse_officer_phone,
                'daily_start_time' => $permit->daily_start_time ?: '08:00',
                'daily_end_time' => $permit->daily_end_time ?: '17:00',
                'permit_types' => $permit->permitTypes ? $permit->permitTypes->pluck('name')->toArray() : [],
                'ppes' => $permit->ppes ? $permit->ppes->pluck('name')->toArray() : [],
                'workers' => $permit->workers,
                'jsas' => $permit->jsas,
                'root_permit_id' => $rootPermit ? $rootPermit->id : $permit->id,
                'root_permit_number' => $rootPermit ? $rootPermit->permit_number : $permit->permit_number,
                'cumulative_start_date' => $rootPermit && $rootPermit->start_date ? Carbon::parse($rootPermit->start_date)->toDateString() : ($permit->start_date ? Carbon::parse($permit->start_date)->toDateString() : null),
            ];
        })->values();

        return response()->json([
            'success' => true,
            'data' => $eligible,
            'extension_window_days' => $extensionWindowDays,
        ]);
    }

    /**
     * Safety close-out / Housekeeping sign-off after work completion.
     */
    public function closePermit(Request $request, $id)
    {
        $user = $request->user();
        $roleCode = $user->role ? $user->role->code : '';
        $permit = WorkPermit::findOrFail($id);

        // Jika izin kerja telah melewati tanggal masa berlaku, tolak otomatis
        if ($permit->end_date && Carbon::parse($permit->end_date)->startOfDay()->lt(Carbon::today())) {
            WorkPermitService::syncExpiredPermits();
            return response()->json([
                'success' => false,
                'message' => 'Masa kerja izin ini telah berakhir dan otomatis ditolak oleh sistem. Izin tidak dapat disetujui lagi.',
            ], 422);
        }

        if ($permit->status !== 'Disetujui') {
            return response()->json([
                'success' => false,
                'message' => 'Hanya izin kerja berstatus Disetujui yang dapat ditutup/diselesaikan.'
            ], 422);
        }

        $permit->status = 'Selesai';
        $permit->save();

        $permit->approvals()->create([
            'user_id' => $user->id,
            'role_at_action' => $roleCode,
            'action' => 'Close',
            'note' => $request->note ?? 'Penutupan izin kerja resmi & verifikasi safety housekeeping selesai.',
            'action_date' => now(),
        ]);

        Notification::create([
            'user_id' => $permit->user_id,
            'type' => 'permit_closed',
            'reference_id' => $permit->id,
            'message' => 'Izin kerja ' . $permit->permit_number . ' telah resmi diselesaikan & ditutup oleh Tim K3 (HSE).',
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Izin kerja berhasil ditutup dengan status Selesai.',
            'data' => $permit,
        ]);
    }

    /**
     * Public verification endpoint via QR Code Token.
     */
    public function verifyQrToken($token)
    {
        $permit = WorkPermit::with(['location', 'vendor', 'permitTypes', 'ppes', 'workers'])
            ->where('qr_code_token', $token)
            ->orWhere('permit_number', $token)
            ->first();

        if (!$permit) {
            return response()->json([
                'success' => false,
                'message' => 'QR Code tidak valid atau izin kerja tidak ditemukan di sistem HSE Widatra.'
            ], 404);
        }

        $contractorName = $permit->vendor ? $permit->vendor->company_name : ($permit->user ? $permit->user->company_name : $permit->pic_name);

        return response()->json([
            'success' => true,
            'message' => 'Izin kerja terverifikasi resmi oleh sistem HSE PT Widatra Bhakti.',
            'data' => [
                'permit_number' => $permit->permit_number,
                'contractor' => $contractorName ?: '-',
                'job_title' => $permit->job_title ?: '-',
                'pic_name' => $permit->pic_name ?: '-',
                'pic_phone' => $permit->pic_phone ?: '-',
                'supervisor_name' => $permit->supervisor_name ?: '-',
                'supervisor_phone' => $permit->supervisor_phone ?: '-',
                'hse_officer_name' => $permit->hse_officer_name ?: '-',
                'hse_officer_phone' => $permit->hse_officer_phone ?: '-',
                'location' => $permit->location ? $permit->location->name : ($permit->lokasi ?: '-'),
                'daily_start_time' => $permit->daily_start_time ?: '08:00',
                'daily_end_time' => $permit->daily_end_time ?: '17:00',
                'working_hours' => ($permit->daily_start_time ?: '08:00') . ' s.d. ' . ($permit->daily_end_time ?: '17:00') . ' WIB',
                'start_date' => $permit->start_date ? $permit->start_date->format('Y-m-d') : null,
                'end_date' => $permit->end_date ? $permit->end_date->format('Y-m-d') : null,
                'project_end_date' => $permit->project_end_date ? $permit->project_end_date->format('Y-m-d') : ($permit->end_date ? $permit->end_date->format('Y-m-d') : null),
                'extension_phase' => (int) ($permit->extension_phase ?? 0),
                'period' => ($permit->start_date ? $permit->start_date->format('d/m/y') : '-') . ' s/d ' . ($permit->end_date ? $permit->end_date->format('d/m/y') : '-'),
                'total_workers' => $permit->total_workers ?: ($permit->workers ? $permit->workers->count() : 1),
                'risk_level' => $permit->risk_level ?: 'Sedang',
                'status' => $permit->status,
                'permit_types' => $permit->permitTypes ? $permit->permitTypes->pluck('name') : [],
                'ppes' => $permit->ppes ? $permit->ppes->pluck('name') : [],
                'workers' => $permit->workers ? $permit->workers->map(function ($w) {
                    return [
                        'name' => $w->worker_name,
                        'position' => $w->position ?: '-',
                        'id_card_photo' => $w->id_card_photo,
                    ];
                }) : [],
            ]
        ]);
    }
}
