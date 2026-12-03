<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use App\Support\RbacCatalog;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();
        $permissions = RbacCatalog::permissions();
        $defaults = RbacCatalog::defaultRolePermissions();
        $legacyMap = RbacCatalog::legacyPermissionMapping();

        // 1. Upsert granular permissions
        foreach ($permissions as $perm) {
            $existing = DB::table('permissions')->where('code', $perm['code'])->first();
            if ($existing) {
                DB::table('permissions')
                    ->where('id', $existing->id)
                    ->update([
                        'name' => $perm['name'],
                        'group' => $perm['group'],
                        'updated_at' => $now,
                    ]);
            } else {
                DB::table('permissions')->insert([
                    'code' => $perm['code'],
                    'name' => $perm['name'],
                    'group' => $perm['group'],
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }

        $permIdByCode = DB::table('permissions')->pluck('id', 'code')->toArray();

        // 2. Migrate existing role_permissions cleanly
        $roles = DB::table('roles')->whereNull('deleted_at')->get();
        foreach ($roles as $role) {
            $existingCodes = DB::table('role_permissions')
                ->join('permissions', 'role_permissions.permission_id', '=', 'permissions.id')
                ->where('role_permissions.role_id', $role->id)
                ->pluck('permissions.code')
                ->toArray();

            $targetCodes = [];

            // Preserve equivalent access from any assigned legacy codes
            foreach ($existingCodes as $code) {
                if (isset($legacyMap[$code])) {
                    $targetCodes = array_merge($targetCodes, $legacyMap[$code]);
                } elseif (isset($permIdByCode[$code])) {
                    $targetCodes[] = $code;
                }
            }

            // Merge built-in role defaults to ensure new submodule splits work seamlessly
            if (isset($defaults[$role->code])) {
                $targetCodes = array_merge($targetCodes, $defaults[$role->code]);
            }

            $targetCodes = array_values(array_unique($targetCodes));

            // Replace pivot rows for this role inside DB
            DB::table('role_permissions')->where('role_id', $role->id)->delete();

            $inserts = [];
            foreach ($targetCodes as $code) {
                if (isset($permIdByCode[$code])) {
                    $inserts[] = [
                        'role_id' => $role->id,
                        'permission_id' => $permIdByCode[$code],
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                }
            }

            if (!empty($inserts)) {
                DB::table('role_permissions')->insert($inserts);
            }
        }

        // 3. Remove replaced legacy 17-schema permission rows so permission lists remain clean
        $legacyCodes = array_keys($legacyMap);
        $legacyIds = DB::table('permissions')->whereIn('code', $legacyCodes)->pluck('id')->toArray();
        if (!empty($legacyIds)) {
            DB::table('role_permissions')->whereIn('permission_id', $legacyIds)->delete();
            DB::table('permissions')->whereIn('id', $legacyIds)->delete();
        }
    }

    public function down(): void
    {
        // Keep data safe on rollback; permissions remain intact.
    }
};
