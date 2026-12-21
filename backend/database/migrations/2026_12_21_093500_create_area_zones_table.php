<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('area_zones')) {
            Schema::create('area_zones', function (Blueprint $table) {
                $table->id();
                $table->string('name', 100)->unique();
                $table->string('description', 255)->nullable();
                $table->boolean('is_active')->default(true);
                $table->timestamps();
            });
        }

        $now = now();
        $defaults = [
            ['name' => 'UMUM', 'description' => 'Area Umum, Perkantoran, Kantin, Parkir & Pos'],
            ['name' => 'FACTORY 1', 'description' => 'Area Produksi & Filling Factory 1'],
            ['name' => 'FACTORY 2 & WORKSHOP', 'description' => 'Area Teknik, Utilitas & Factory 2'],
            ['name' => 'WARE HOUSE', 'description' => 'Gudang Bahan Baku, Barang Jadi & Transit'],
            ['name' => 'LAB QC', 'description' => 'Laboratorium Quality Control & QA'],
        ];

        foreach ($defaults as $row) {
            DB::table('area_zones')->insertOrIgnore([
                'name' => $row['name'],
                'description' => $row['description'],
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        if (Schema::hasTable('safety_facilities') && Schema::hasColumn('safety_facilities', 'area_zone')) {
            $existingZones = DB::table('safety_facilities')
                ->whereNotNull('area_zone')
                ->where('area_zone', '!=', '')
                ->distinct()
                ->pluck('area_zone');

            foreach ($existingZones as $zoneName) {
                $normalized = strtoupper(trim((string) $zoneName));
                if ($normalized === '') {
                    continue;
                }
                DB::table('area_zones')->insertOrIgnore([
                    'name' => mb_substr($normalized, 0, 100),
                    'description' => null,
                    'is_active' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('area_zones');
    }
};
