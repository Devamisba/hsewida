<?php

use App\Models\SafetyFacility;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Sinkronisasi antrean refill:
     * - APAR: hanya terpicu oleh masa kadaluarsa <= H-1 Tahun (365 hari), bukan checklist fisik
     *   dan bukan data awal seeder yang masa berlakunya masih > 1 tahun (mis. 2031).
     * - P3K: tetap masuk antrean refill bila masa kadaluarsa <= 365 hari, ada permintaan
     *   REFILL_REQUESTED, atau inspeksi terakhir memiliki checklist gagal (Fail).
     */
    public function up(): void
    {
        $facilities = SafetyFacility::with(['consumableCycle', 'latestInspection'])
            ->whereIn('category', ['apar', 'p3k'])
            ->get();

        foreach ($facilities as $facility) {
            $specs = is_array($facility->specifications) ? $facility->specifications : [];
            $hasFlag = !empty($specs['is_refill_queue']);
            $days = $facility->days_until_expired;
            $isWithinOneYear = ($days !== null && $days <= 365);

            if ($facility->category === 'apar') {
                if ($hasFlag) {
                    $specs['is_refill_queue'] = false;
                    $facility->specifications = $specs;
                    $facility->save();
                }
                continue;
            }

            // P3K
            $latestInsp = $facility->latestInspection;
            $latestFailed = $latestInsp && strtolower((string) $latestInsp->result_status) === 'fail';
            $isManualRefill = strtoupper((string) $facility->status) === 'REFILL_REQUESTED'
                || strtoupper((string) ($latestInsp?->verification_status ?? '')) === 'REFILL_REQUESTED';

            if ($latestFailed || $isManualRefill) {
                if (!$hasFlag) {
                    $specs['is_refill_queue'] = true;
                    $facility->specifications = $specs;
                    $facility->save();
                }
            } elseif ($hasFlag && !$isWithinOneYear) {
                $specs['is_refill_queue'] = false;
                $facility->specifications = $specs;
                $facility->save();
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Data cleanup is non-destructive and intentional.
    }
};
