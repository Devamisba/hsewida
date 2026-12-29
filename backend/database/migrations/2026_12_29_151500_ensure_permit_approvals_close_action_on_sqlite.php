<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (DB::getDriverName() === 'sqlite' && Schema::hasTable('permit_approvals')) {
            Schema::table('permit_approvals', function (Blueprint $table) {
                $table->enum('action', ['Submit', 'Approve', 'Reject', 'Close'])->change();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Non-destructive enum compatibility alignment
    }
};
