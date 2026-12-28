<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('facility_audit_reports', function (Blueprint $table) {
            $table->string('filter_key', 64)->default('ALL')->after('area_zone');
            $table->json('filter_scope')->nullable()->after('filter_key');
            $table->index(['report_month', 'category', 'area_zone', 'filter_key'], 'idx_audit_report_scope_filter');
        });
    }

    public function down(): void
    {
        Schema::table('facility_audit_reports', function (Blueprint $table) {
            $table->dropIndex('idx_audit_report_scope_filter');
            $table->dropColumn(['filter_key', 'filter_scope']);
        });
    }
};
