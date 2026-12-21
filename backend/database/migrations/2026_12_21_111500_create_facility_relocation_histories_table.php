<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('facility_relocation_histories')) {
            Schema::create('facility_relocation_histories', function (Blueprint $table) {
                $table->id();
                $table->foreignId('facility_id')->constrained('safety_facilities')->cascadeOnDelete();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('moved_by_name', 120)->nullable();
                $table->string('from_location_name', 150)->nullable();
                $table->string('to_location_name', 150)->nullable();
                $table->string('from_area_zone', 100)->nullable();
                $table->string('to_area_zone', 100)->nullable();
                $table->decimal('from_latitude', 10, 6)->nullable();
                $table->decimal('from_longitude', 10, 6)->nullable();
                $table->decimal('to_latitude', 10, 6)->nullable();
                $table->decimal('to_longitude', 10, 6)->nullable();
                $table->string('reason', 255)->nullable();
                $table->timestamp('moved_at')->useCurrent();
                $table->timestamps();

                $table->index(['facility_id', 'moved_at'], 'idx_reloc_fac_moved');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('facility_relocation_histories');
    }
};
