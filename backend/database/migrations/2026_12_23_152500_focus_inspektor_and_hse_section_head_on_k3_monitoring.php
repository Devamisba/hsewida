<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration {
    public function up(): void
    {
        $inspektor = Role::where('code', 'inspektor')->first();
        if ($inspektor) {
            $permIds = Permission::whereIn('code', ['dashboard.monitoring.view'])->pluck('id')->all();
            if (!empty($permIds)) {
                $inspektor->permissions()->detach($permIds);
            }
        }

        $sectionHead = Role::where('code', 'hse_section_head')->first();
        if ($sectionHead) {
            $permIds = Permission::whereIn('code', [
                'dashboard.monitoring.view',
                'permits.history.view',
                'permits.history.manage',
            ])->pluck('id')->all();
            if (!empty($permIds)) {
                $sectionHead->permissions()->detach($permIds);
            }
        }
    }

    public function down(): void
    {
        $inspektor = Role::where('code', 'inspektor')->first();
        if ($inspektor) {
            $permIds = Permission::whereIn('code', ['dashboard.monitoring.view'])->pluck('id')->all();
            if (!empty($permIds)) {
                $inspektor->permissions()->syncWithoutDetaching($permIds);
            }
        }

        $sectionHead = Role::where('code', 'hse_section_head')->first();
        if ($sectionHead) {
            $permIds = Permission::whereIn('code', [
                'dashboard.monitoring.view',
                'permits.history.view',
                'permits.history.manage',
            ])->pluck('id')->all();
            if (!empty($permIds)) {
                $sectionHead->permissions()->syncWithoutDetaching($permIds);
            }
        }
    }
};
