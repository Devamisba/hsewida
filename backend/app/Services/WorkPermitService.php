<?php

namespace App\Services;

use App\Models\WorkPermit;
use App\Models\PermitApproval;
use Carbon\Carbon;
use Illuminate\Support\Facades\Log;

class WorkPermitService
{
    /**
     * Sinkronisasi izin kerja yang tanggal akhirnya (end_date) telah terlewati:
     * 1. Status 'Disetujui' dengan end_date < today (atau end_date == today dan jam kerja selesai) -> 'Selesai'.
     * 2. Status belum disetujui (Menunggu Review, dll.) dengan end_date < today -> 'Ditolak' (Kedaluwarsa otomatis).
     *
     * @return int Jumlah izin yang diperbarui
     */
    public static function syncExpiredPermits(): int
    {
        try {
            $jakartaNow = Carbon::now('Asia/Jakarta');
            $today = $jakartaNow->toDateString();
            $currentTime = $jakartaNow->format('H:i');
            $now = $jakartaNow->copy();
            $totalChanged = 0;

            // 1. Izin Disetujui yang masa kerjanya telah tuntas:
            // - end_date < today (lewat hari)
            // - ATAU end_date == today dan daily_end_time <= currentTime (jam kerja hari ini sudah selesai)
            $expiredApprovedCount = WorkPermit::where('status', 'Disetujui')
                ->where(function ($q) use ($today, $currentTime) {
                    $q->whereDate('end_date', '<', $today)
                      ->orWhere(function ($sub) use ($today, $currentTime) {
                          $sub->whereDate('end_date', '=', $today)
                              ->whereNotNull('daily_end_time')
                              ->where('daily_end_time', '<=', $currentTime);
                      });
                })
                ->update([
                    'status' => 'Selesai',
                    'updated_at' => $now,
                ]);

            $totalChanged += $expiredApprovedCount;

            // 2. Izin belum disetujui (Menunggu Review / Draft) yang masa kerjanya telah lewat -> Ubah menjadi 'Ditolak'
            $expiredPending = WorkPermit::whereNotIn('status', ['Disetujui', 'Selesai', 'Ditolak'])
                ->where(function ($q) use ($today, $currentTime) {
                    $q->whereDate('end_date', '<', $today)
                      ->orWhere(function ($sub) use ($today, $currentTime) {
                          $sub->whereDate('end_date', '=', $today)
                              ->whereNotNull('daily_end_time')
                              ->where('daily_end_time', '<=', $currentTime);
                      });
                })
                ->get();

            foreach ($expiredPending as $permit) {
                $reason = 'Ditolak Otomatis oleh Sistem: Periode izin kerja telah berakhir sebelum proses persetujuan (approval) selesai disetujui.';
                
                $permit->status = 'Ditolak';
                $permit->reject_reason = $reason;
                $permit->updated_at = $now;
                $permit->save();

                // Catat ke log approval jika belum ada record penolakan sistem
                try {
                    $alreadyLogged = PermitApproval::where('work_permit_id', $permit->id)
                        ->where('action', 'Reject')
                        ->where('role_at_action', 'SYSTEM')
                        ->exists();

                    if (!$alreadyLogged) {
                        PermitApproval::create([
                            'work_permit_id' => $permit->id,
                            'user_id' => null,
                            'role_at_action' => 'SYSTEM',
                            'action' => 'Reject',
                            'note' => $reason,
                            'action_date' => $now,
                        ]);
                    }
                } catch (\Throwable $ignored) {
                    // Abaikan kesalahan log approval agar tidak menggugurkan update status izin
                }

                $totalChanged++;
            }

            return $totalChanged;
        } catch (\Throwable $e) {
            Log::error('Gagal sinkronisasi izin kedaluwarsa: ' . $e->getMessage());
            return 0;
        }
    }

    /**
     * Hitung Safe Man-Hours dari koleksi WorkPermit (Disetujui / Selesai):
     * Total Pekerja x Jam Kerja/Hari x Hari Selamat Terlaksana (opsional dibatasi sejak $sinceDate untuk YTD).
     */
    public static function calculateSafeManHours(iterable $permits, ?Carbon $sinceDate = null): int
    {
        $safeManHours = 0;
        $todayCarbon = Carbon::today('Asia/Jakarta');
        $minStart = $sinceDate ? $sinceDate->copy()->startOfDay() : null;

        foreach ($permits as $p) {
            $workers = (int) ($p->total_workers > 0
                ? $p->total_workers
                : max($p->workers ? $p->workers->count() : 0, 1));

            $hoursPerDay = 8;
            if (!empty($p->daily_start_time) && !empty($p->daily_end_time)) {
                try {
                    $startH = Carbon::parse($p->daily_start_time);
                    $endH = Carbon::parse($p->daily_end_time);
                    $diffH = abs($startH->diffInHours($endH));
                    if ($diffH > 0 && $diffH <= 24) {
                        $hoursPerDay = $diffH;
                    }
                } catch (\Throwable $e) {
                    $hoursPerDay = 8;
                }
            }

            if ($p->start_date && $p->end_date) {
                $startD = Carbon::parse($p->start_date)->startOfDay();
                $endD = Carbon::parse($p->end_date)->startOfDay();

                if ($minStart && $endD->lt($minStart)) {
                    continue;
                }

                $effectiveStart = ($minStart && $startD->lt($minStart)) ? $minStart : $startD;

                if ($effectiveStart->lte($todayCarbon)) {
                    $effectiveEnd = $endD->lt($todayCarbon) ? $endD : $todayCarbon;
                    if ($effectiveEnd->gte($effectiveStart)) {
                        $days = $effectiveStart->diffInDays($effectiveEnd) + 1;
                        $safeManHours += ($workers * $hoursPerDay * $days);
                    }
                }
            }
        }

        return $safeManHours;
    }
}
