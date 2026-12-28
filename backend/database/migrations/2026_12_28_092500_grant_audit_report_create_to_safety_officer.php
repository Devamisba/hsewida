<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration {
    public function up(): void
    {
        $role = Role::where('code', 'hse')->first();
        if (!$role) {
            return;
        }

        $perm = Permission::firstOrCreate(
            ['code' => 'monitoring.reports.create'],
            [
                'name' => 'Laporan Audit K3 (Buat & Ajukan — Inspektor / Safety Unit Head)',
                'group' => 'Monitoring K3',
            ]
        );

        $role->permissions()->syncWithoutDetaching([$perm->id]);
    }

    public function down(): void
    {
        $role = Role::where('code', 'hse')->first();
        $perm = Permission::where('code', 'monitoring.reports.create')->first();
        if ($role && $perm) {
            $role->permissions()->detach([$perm->id]);
        }
    }
};
