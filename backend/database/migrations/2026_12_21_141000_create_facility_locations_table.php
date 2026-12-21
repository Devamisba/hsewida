<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('facility_locations')) {
            Schema::create('facility_locations', function (Blueprint $table) {
                $table->id();
                $table->string('name', 150)->unique();
                $table->string('description', 255)->nullable();
                $table->boolean('is_active')->default(true);
                $table->timestamps();
            });
        }

        if (Schema::hasTable('safety_facilities') && !Schema::hasColumn('safety_facilities', 'facility_location_id')) {
            Schema::table('safety_facilities', function (Blueprint $table) {
                $table->foreignId('facility_location_id')
                    ->nullable()
                    ->after('location_id')
                    ->constrained('facility_locations')
                    ->nullOnDelete();
            });
        }

        if (!Schema::hasTable('safety_facilities')) {
            return;
        }

        $now = now();
        $oldLocations = Schema::hasTable('locations')
            ? DB::table('locations')->pluck('name', 'id')->toArray()
            : [];

        $cache = [];
        $rows = DB::table('safety_facilities')->get();

        foreach ($rows as $row) {
            $specs = json_decode((string)($row->specifications ?? ''), true);
            if (!is_array($specs)) {
                $specs = [];
            }

            $oldLocName = trim((string)($oldLocations[$row->location_id] ?? ''));
            $detailLoc = trim((string)($specs['detail_location'] ?? ''));
            $namaItem = trim((string)($row->nama_item ?? ''));
            $code = trim((string)($row->code ?? ''));

            $cleanNamaItem = $namaItem;
            $targetLocName = '';

            if ($detailLoc !== '') {
                $targetLocName = $detailLoc;
                $suffix = ' - ' . $detailLoc;
                if ($namaItem !== '' && str_ends_with($namaItem, $suffix)) {
                    $stripped = trim(substr($namaItem, 0, strlen($namaItem) - strlen($suffix)));
                    if ($stripped !== '') {
                        $cleanNamaItem = $stripped;
                    }
                }
            } elseif ($namaItem !== '' && preg_match('/^(.+?)\s+-\s+(.+)$/', $namaItem, $m)) {
                $left = trim($m[1]);
                $right = trim($m[2]);
                // Pecah hanya bila bagian kiri memuat kode unit (mis. "APAR A-01 - Parkir Sepeda Motor 1")
                if ($code !== '' && stripos($left, $code) !== false && strcasecmp($right, $code) !== 0) {
                    $cleanNamaItem = $left;
                    $targetLocName = $right;
                } else {
                    $targetLocName = $oldLocName;
                }
            } else {
                $targetLocName = $oldLocName;
            }

            $targetLocName = mb_substr(trim($targetLocName), 0, 150);
            $facLocId = null;

            if ($targetLocName !== '') {
                $key = mb_strtolower($targetLocName);
                if (!isset($cache[$key])) {
                    $existing = DB::table('facility_locations')
                        ->whereRaw('LOWER(name) = ?', [$key])
                        ->first();
                    if ($existing) {
                        $cache[$key] = (int)$existing->id;
                    } else {
                        $cache[$key] = (int)DB::table('facility_locations')->insertGetId([
                            'name' => $targetLocName,
                            'description' => null,
                            'is_active' => true,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]);
                    }
                }
                $facLocId = $cache[$key];
            }

            $updates = [];
            if ($facLocId !== null && $row->facility_location_id === null) {
                $updates['facility_location_id'] = $facLocId;
            }
            if ($cleanNamaItem !== '' && $cleanNamaItem !== $namaItem) {
                $updates['nama_item'] = $cleanNamaItem;
            }
            if (!empty($updates)) {
                $updates['updated_at'] = $now;
                DB::table('safety_facilities')->where('id', $row->id)->update($updates);
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('safety_facilities') && Schema::hasColumn('safety_facilities', 'facility_location_id')) {
            Schema::table('safety_facilities', function (Blueprint $table) {
                $table->dropConstrainedForeignId('facility_location_id');
            });
        }
        Schema::dropIfExists('facility_locations');
    }
};
