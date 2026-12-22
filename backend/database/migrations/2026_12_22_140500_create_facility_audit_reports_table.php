<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('facility_audit_reports', function (Blueprint $table) {
            $table->id();
            $table->string('report_month', 7); // YYYY-MM
            $table->string('category', 50)->default('all');
            $table->string('area_zone', 100)->default('ALL');
            $table->string('status', 40)->default('PENDING_SAFETY_OFFICER'); // PENDING_SAFETY_OFFICER, PENDING_HSE_HEAD, APPROVED, REJECTED
            $table->json('snapshot_data')->nullable();
            $table->json('summary_stats')->nullable();

            // Tahap Pembuatan / Pengajuan (Safety Unit Head / Inspektor)
            $table->foreignId('submitted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('submitted_by_name', 150)->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->text('submit_notes')->nullable();

            // Approval Tahap 1 (Diketahui Oleh - Safety Officer)
            $table->foreignId('safety_officer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('safety_officer_name', 150)->nullable();
            $table->timestamp('safety_officer_approved_at')->nullable();
            $table->text('safety_officer_notes')->nullable();

            // Approval Tahap 2 Final (Disetujui Oleh - HSE Section Head)
            $table->foreignId('section_head_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('section_head_name', 150)->nullable();
            $table->timestamp('section_head_approved_at')->nullable();
            $table->text('section_head_notes')->nullable();

            // Penolakan / Revisi
            $table->foreignId('rejected_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('rejected_by_name', 150)->nullable();
            $table->string('rejected_stage', 40)->nullable();
            $table->timestamp('rejected_at')->nullable();
            $table->text('reject_reason')->nullable();

            $table->timestamps();

            $table->index(['report_month', 'category', 'area_zone'], 'idx_audit_report_scope');
            $table->index('status', 'idx_audit_report_status');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('facility_audit_reports');
    }
};
