<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('safety_facilities') && Schema::hasColumn('safety_facilities', 'status_aktif')) {
            DB::table('safety_facilities')
                ->whereNull('deleted_at')
                ->where('status_aktif', false)
                ->update([
                    'status_aktif' => true,
                    'updated_at' => now(),
                ]);
        }
    }

    public function down(): void
    {
        // Tidak ada rollback untuk pemulihan unit aktif
    }
};
