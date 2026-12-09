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
        if (!Schema::hasTable('safety_officers')) {
            Schema::create('safety_officers', function (Blueprint $table) {
                $table->id();
                $table->string('name', 120);
                $table->string('phone_number', 50)->nullable();
                $table->boolean('is_active')->default(true);
                $table->timestamps();
                $table->softDeletes();
            });
        }

        if (Schema::hasTable('permit_approvals') && !Schema::hasColumn('permit_approvals', 'approver_name')) {
            Schema::table('permit_approvals', function (Blueprint $table) {
                $table->string('approver_name', 120)->nullable()->after('user_id');
            });
        }

        if (Schema::hasTable('safety_officers') && DB::table('safety_officers')->count() === 0) {
            $now = now();
            DB::table('safety_officers')->insert([
                [
                    'name' => 'Nur Yakhya Romadhon',
                    'phone_number' => '+62 812-3487-2790',
                    'is_active' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ],
                [
                    'name' => 'Denta Wisnu Pradipta',
                    'phone_number' => '+62 822-3345-4591',
                    'is_active' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ],
            ]);
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('permit_approvals') && Schema::hasColumn('permit_approvals', 'approver_name')) {
            Schema::table('permit_approvals', function (Blueprint $table) {
                $table->dropColumn('approver_name');
            });
        }

        Schema::dropIfExists('safety_officers');
    }
};
