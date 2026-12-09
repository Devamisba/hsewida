<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Split "Excavation (LOTO)" into two distinct permit types: "Excavation" and "LOTO".
     */
    public function up(): void
    {
        if (!Schema::hasTable('permit_type_options')) {
            return;
        }

        $now = now();
        $combined = DB::table('permit_type_options')->where('name', 'Excavation (LOTO)')->first();
        $excavation = DB::table('permit_type_options')->where('name', 'Excavation')->first();

        $excavationId = $excavation?->id;
        $riskLevel = $combined->risk_level ?? 'High Risk';

        if ($combined && !$excavation) {
            DB::table('permit_type_options')
                ->where('id', $combined->id)
                ->update([
                    'name' => 'Excavation',
                    'is_active' => true,
                    'updated_at' => $now,
                ]);
            $excavationId = $combined->id;
        } elseif (!$excavation) {
            $excavationId = DB::table('permit_type_options')->insertGetId([
                'name' => 'Excavation',
                'risk_level' => $riskLevel,
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        $loto = DB::table('permit_type_options')->where('name', 'LOTO')->first();
        if (!$loto) {
            $lotoId = DB::table('permit_type_options')->insertGetId([
                'name' => 'LOTO',
                'risk_level' => $riskLevel,
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        } else {
            $lotoId = $loto->id;
            if (!$loto->is_active || $loto->deleted_at !== null) {
                DB::table('permit_type_options')
                    ->where('id', $lotoId)
                    ->update(['is_active' => true, 'deleted_at' => null, 'updated_at' => $now]);
            }
        }

        // Preserve any default PPE mappings configured on Excavation onto LOTO if LOTO has none
        if (Schema::hasTable('permit_type_default_ppes') && $excavationId && $lotoId) {
            $hasLotoPpes = DB::table('permit_type_default_ppes')
                ->where('permit_type_option_id', $lotoId)
                ->exists();
            if (!$hasLotoPpes) {
                $excavationPpeIds = DB::table('permit_type_default_ppes')
                    ->where('permit_type_option_id', $excavationId)
                    ->pluck('ppe_option_id');
                foreach ($excavationPpeIds as $ppeId) {
                    DB::table('permit_type_default_ppes')->insert([
                        'permit_type_option_id' => $lotoId,
                        'ppe_option_id' => $ppeId,
                    ]);
                }
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (!Schema::hasTable('permit_type_options')) {
            return;
        }

        $excavation = DB::table('permit_type_options')->where('name', 'Excavation')->first();
        $combined = DB::table('permit_type_options')->where('name', 'Excavation (LOTO)')->first();
        if ($excavation && !$combined) {
            DB::table('permit_type_options')
                ->where('id', $excavation->id)
                ->update(['name' => 'Excavation (LOTO)', 'updated_at' => now()]);
        }

        $loto = DB::table('permit_type_options')->where('name', 'LOTO')->first();
        if ($loto) {
            DB::table('permit_type_options')->where('id', $loto->id)->delete();
        }
    }
};
