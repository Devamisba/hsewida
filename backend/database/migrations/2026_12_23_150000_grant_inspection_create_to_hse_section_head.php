<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration {
    public function up(): void
    {
        $role = Role::where('code', 'hse_section_head')->first();
        if (!$role) {
            return;
        }

        $perm = Permission::firstOrCreate(
            ['code' => 'monitoring.inspections.create'],
            [
                'name' => 'Inspeksi K3 & Scan QR Lapangan (Input Petugas Tier 1)',
                'group' => 'Monitoring K3',
            ]
        );

        $role->permissions()->syncWithoutDetaching([$perm->id]);
    }

    public function down(): void
    {
        $role = Role::where('code', 'hse_section_head')->first();
        $perm = Permission::where('code', 'monitoring.inspections.create')->first();
        if ($role && $perm) {
            $role->permissions()->detach([$perm->id]);
        }
    }
};
