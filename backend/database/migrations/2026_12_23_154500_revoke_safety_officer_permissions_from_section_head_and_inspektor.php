<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration {
    public function up(): void
    {
        $safetyOfficerOnlyCodes = [
            'monitoring.inspections.approve',
            'monitoring.reports.approve_safety_officer',
            'review.pic.view',
            'review.pic.approve',
            'review.hse.view',
            'review.hse.approve',
            'review.ga_dept.view',
            'review.ga_dept.approve',
            'review.ga_div.view',
            'review.ga_div.approve',
            'review.close.manage',
        ];

        $revokeIds = Permission::whereIn('code', $safetyOfficerOnlyCodes)->pluck('id')->all();
        if (!empty($revokeIds)) {
            foreach (['hse_section_head', 'inspektor'] as $roleCode) {
                $role = Role::where('code', $roleCode)->first();
                if ($role) {
                    $role->permissions()->detach($revokeIds);
                }
            }
        }
    }

    public function down(): void
    {
        // Intentionally left empty: revoked permissions belong to Safety Officer / Work Permit reviewers.
    }
};
