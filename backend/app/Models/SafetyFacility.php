<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Carbon\Carbon;

class SafetyFacility extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'code',
        'nama_item',
        'category',
        'tipe_item',
        'qr_code_id',
        'tanggal_daftar',
        'location_id',
        'facility_location_id',
        'area_zone',
        'latitude',
        'longitude',
        'specifications',
        'status',
        'status_aktif',
        'last_inspected_at',
    ];

    protected $casts = [
        'latitude' => 'float',
        'longitude' => 'float',
        'specifications' => 'array',
        'last_inspected_at' => 'date:Y-m-d',
        'tanggal_daftar' => 'date:Y-m-d',
        'status_aktif' => 'boolean',
    ];

    protected $appends = [
        'calculated_status',
        'days_until_expired',
        'expiry_tier',
        'is_overdue',
    ];

    public function location()
    {
        return $this->belongsTo(Location::class);
    }

    public function facilityLocation(): BelongsTo
    {
        return $this->belongsTo(FacilityLocation::class, 'facility_location_id');
    }

    public function inspections()
    {
        return $this->hasMany(FacilityInspection::class, 'facility_id')->latest();
    }

    public function latestInspection()
    {
        return $this->hasOne(FacilityInspection::class, 'facility_id')->latestOfMany();
    }

    public function consumableCycle()
    {
        return $this->hasOne(FacilityConsumableCycle::class, 'facility_id');
    }

    public function conditionSchedule()
    {
        return $this->hasOne(FacilityConditionSchedule::class, 'facility_id');
    }

    public function refillHistories()
    {
        return $this->hasMany(FacilityRefillHistory::class, 'facility_id')->latest();
    }

    public function relocationHistories(): HasMany
    {
        return $this->hasMany(FacilityRelocationHistory::class, 'facility_id')
            ->orderByDesc('moved_at')
            ->orderByDesc('id');
    }

    public function alerts()
    {
        return $this->hasMany(FacilityAlert::class, 'facility_id')->latest();
    }

    /**
     * Real-time calculation of status based on branching logic (Consumable vs Kondisi).
     */
    public function getCalculatedStatusAttribute(): string
    {
        if ($this->tipe_item === 'CONSUMABLE') {
            $cycle = $this->consumableCycle;
            if (!$cycle || !$cycle->expired_at) {
                return 'AMAN';
            }

            $today = Carbon::today('Asia/Jakarta');
            $expiredDate = Carbon::parse($cycle->expired_at, 'Asia/Jakarta')->startOfDay();

            if ($today->gt($expiredDate)) {
                return 'KADALUARSA';
            }

            $diffDays = $today->diffInDays($expiredDate, false);
            $threshold = $cycle->threshold_warning_hari ?: 30;

            if ($diffDays <= $threshold) {
                return 'MENDEKATI_KADALUARSA';
            }

            return 'AMAN';
        } else {
            // KONDISI
            $schedule = $this->conditionSchedule;
            $facSt = strtoupper((string) ($this->status ?: ''));
            $isFacDamaged = in_array($facSt, ['RUSAK', 'CRITICAL', 'PERLU_PERHATIAN', 'PERLU_PERBAIKAN', 'NEEDS ATTENTION'], true);

            if (!$schedule) {
                return $isFacDamaged ? 'RUSAK' : 'BAIK';
            }

            if ($schedule->terakhir_diperiksa) {
                $lastInspected = Carbon::parse($schedule->terakhir_diperiksa, 'Asia/Jakarta')->startOfDay();
                $interval = $schedule->interval_pemeriksaan_hari ?: 30;
                $daysSince = Carbon::today('Asia/Jakarta')->diffInDays($lastInspected);

                if ($daysSince > $interval) {
                    return 'JADWAL_TERLEWAT';
                }
            } else {
                return 'JADWAL_TERLEWAT';
            }

            $st = strtoupper((string) ($schedule->status_kondisi_terakhir ?: 'BAIK'));
            if (
                $isFacDamaged ||
                in_array($st, ['RUSAK', 'CRITICAL', 'PERLU_PERHATIAN', 'PERLU_PERBAIKAN', 'NEEDS ATTENTION'], true)
            ) {
                return 'RUSAK';
            }

            return $st;
        }
    }

    /**
     * Days remaining until expired (for Consumable).
     */
    public function getDaysUntilExpiredAttribute(): ?int
    {
        if ($this->tipe_item === 'CONSUMABLE' && $this->consumableCycle && $this->consumableCycle->expired_at) {
            $today = Carbon::today('Asia/Jakarta');
            $expired = Carbon::parse($this->consumableCycle->expired_at, 'Asia/Jakarta')->startOfDay();
            if ($today->gt($expired)) {
                return -1 * abs((int)$today->diffInDays($expired));
            }
            return abs((int)$today->diffInDays($expired));
        }
        return null;
    }

    /**
     * 5-Tier Expiry Horizon for Consumables:
     * - AMAN: > 365 Hari (> 1 Tahun)
     * - H_1TAHUN: 181 - 365 Hari (6 - 12 Bulan)
     * - H_6BULAN: 91 - 180 Hari (3 - 6 Bulan)
     * - H_3BULAN: 0 - 90 Hari (< 3 Bulan)
     * - KADALUARSA: < 0 Hari
     */
    public function getExpiryTierAttribute(): ?string
    {
        if ($this->tipe_item === 'CONSUMABLE') {
            $days = $this->days_until_expired;
            if ($days === null) return 'AMAN';
            if ($days < 0) return 'KADALUARSA';
            if ($days <= 90) return 'H_3BULAN';
            if ($days <= 180) return 'H_6BULAN';
            if ($days <= 365) return 'H_1TAHUN';
            return 'AMAN';
        }
        return null;
    }

    /**
     * Check if condition inspection is overdue (for Kondisi).
     */
    public function getIsOverdueAttribute(): bool
    {
        if ($this->tipe_item === 'KONDISI' && $this->conditionSchedule) {
            if (!$this->conditionSchedule->terakhir_diperiksa) {
                return true;
            }
            $last = Carbon::parse($this->conditionSchedule->terakhir_diperiksa, 'Asia/Jakarta')->startOfDay();
            $interval = $this->conditionSchedule->interval_pemeriksaan_hari ?: 30;
            return Carbon::today('Asia/Jakarta')->diffInDays($last) > $interval;
        }
        return false;
    }

    /**
     * Evaluate whether a single checklist result entry passed.
     */
    public static function isChecklistItemPassed(array $item): bool
    {
        if (array_key_exists('passed', $item) && $item['passed'] === false) {
            return false;
        }

        $answer = strtolower(trim((string) ($item['jawaban'] ?? '')));
        if ($answer !== '') {
            $failKeywords = [
                'tidak', 'rendah', 'tinggi', 'false', 'expired', 'ada expired',
                'putus', 'rusak', 'macet', 'terhalang', 'kurang', 'habis',
                'kosong', 'berantakan', 'kotor', 'mati', 'pudar', 'buram',
                'goyang', 'retak', 'terkunci', 'tergembok', 'pecah', 'buntu',
                'tersumbat', 'drop', 'kritis', 'minor', 'perhatian', 'nok',
            ];
            foreach ($failKeywords as $kw) {
                if ($answer === $kw || str_contains($answer, $kw)) {
                    return false;
                }
            }
        }

        return true;
    }

    /**
     * Extract failed checklist items from the given or latest inspection.
     */
    public function extractFailedChecklistItems($inspection = null): array
    {
        $insp = $inspection ?? ($this->relationLoaded('latestInspection') ? $this->latestInspection : null);
        if (!$insp && $this->relationLoaded('inspections')) {
            $insp = $this->inspections->first();
        }
        if (!$insp || !is_array($insp->checklist_results)) {
            return [];
        }

        // Inspeksi yang sudah berstatus Pass (termasuk yang dipulihkan via Refill/CAPA) bukan temuan aktif
        if (strtolower((string) $insp->result_status) === 'pass') {
            return [];
        }

        $failed = [];
        foreach ($insp->checklist_results as $row) {
            if (!is_array($row)) {
                continue;
            }
            if (!self::isChecklistItemPassed($row)) {
                $failed[] = [
                    'id' => $row['id'] ?? null,
                    'code' => $row['code'] ?? null,
                    'label' => $row['label'] ?? ($row['item'] ?? ($row['code'] ?? 'Parameter')),
                    'jawaban' => $row['jawaban'] ?? 'Tidak Sesuai',
                    'damage_description' => $row['damage_description'] ?? null,
                ];
            }
        }

        return $failed;
    }

    /**
     * Determine whether this consumable facility should appear in the Refill Queue.
     * - APAR: triggered ONLY by expiry horizon <= H-1 Tahun (<= 365 hari).
     *   Physical/checklist failures go to RUSAK instead.
     * - P3K: triggered by expiry horizon <= H-1 Tahun (<= 365 hari)
     *   OR any failed/red checklist item / explicit refill flag.
     */
    public function needsRefillQueue($latestInspection = null): bool
    {
        if (!$this->status_aktif || !in_array($this->category, ['apar', 'p3k'], true)) {
            return false;
        }

        $days = $this->days_until_expired;
        $isWithinOneYear = ($days !== null && $days <= 365);

        if ($this->category === 'apar') {
            return $isWithinOneYear;
        }

        // Category: p3k
        if ($isWithinOneYear) {
            return true;
        }

        $specs = is_array($this->specifications) ? $this->specifications : [];
        if (!empty($specs['is_refill_queue'])) {
            return true;
        }

        if (strtoupper((string) $this->status) === 'REFILL_REQUESTED') {
            return true;
        }

        $insp = $latestInspection ?? ($this->relationLoaded('latestInspection') ? $this->latestInspection : null);
        if (!$insp && $this->relationLoaded('inspections')) {
            $insp = $this->inspections->first();
        }

        if ($insp) {
            if (strtoupper((string) $insp->verification_status) === 'REFILL_REQUESTED') {
                return true;
            }
            if (strtolower((string) $insp->result_status) === 'fail') {
                return true;
            }
        }

        return false;
    }

    /**
     * Human-readable trigger reasons why this unit is in the Refill Queue.
     */
    public function getRefillReasons($latestInspection = null): array
    {
        if (!$this->needsRefillQueue($latestInspection)) {
            return [];
        }

        $reasons = [];
        $days = $this->days_until_expired;
        if ($days !== null) {
            if ($days < 0) {
                $reasons[] = 'Kadaluarsa (lewat ' . abs($days) . ' hari)';
            } elseif ($days <= 90) {
                $reasons[] = "Masa Berlaku H-3 Bulan (sisa {$days} hari)";
            } elseif ($days <= 180) {
                $reasons[] = "Masa Berlaku H-6 Bulan (sisa {$days} hari)";
            } elseif ($days <= 365) {
                $reasons[] = "Masa Berlaku H-1 Tahun (sisa {$days} hari)";
            }
        }

        if ($this->category === 'p3k') {
            $failedItems = $this->extractFailedChecklistItems($latestInspection);
            $insp = $latestInspection ?? ($this->relationLoaded('latestInspection') ? $this->latestInspection : null);
            if (!$insp && $this->relationLoaded('inspections')) {
                $insp = $this->inspections->first();
            }

            if (count($failedItems) > 0) {
                $reasons[] = 'Checklist Merah (' . count($failedItems) . ' item kurang/bermasalah)';
            } elseif ($insp && strtolower((string) $insp->result_status) === 'fail') {
                $reasons[] = 'Temuan Checklist P3K';
            } elseif (
                strtoupper((string) $this->status) === 'REFILL_REQUESTED'
                || strtoupper((string) ($insp?->verification_status ?? '')) === 'REFILL_REQUESTED'
            ) {
                $reasons[] = 'Pengajuan Refill Safety Officer';
            } elseif (empty($reasons) && !empty($this->specifications['is_refill_queue'])) {
                $reasons[] = 'Antrean Restock P3K';
            }
        }

        return $reasons;
    }
}
