<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Role;
use App\Models\Permission;
use App\Support\ActivityLogger;

class RolePermissionController extends Controller
{
    /**
     * Get all roles with permissions and user count.
     */
    public function indexRoles()
    {
        $roles = Role::with(['permissions'])
            ->withCount('users')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $roles,
        ]);
    }

    /**
     * Create a new role.
     */
    public function storeRole(Request $request)
    {
        $validated = $request->validate([
            'code' => 'required|string|unique:roles,code|max:50',
            'name' => 'required|string|max:100',
            'description' => 'nullable|string',
            'permission_ids' => 'nullable|array',
            'permission_ids.*' => 'exists:permissions,id',
        ]);

        $role = Role::create([
            'code' => $validated['code'],
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'is_active' => true,
        ]);

        if (!empty($validated['permission_ids'])) {
            $role->permissions()->sync($validated['permission_ids']);
        }

        ActivityLogger::record(
            $request->user(),
            'rbac',
            'create',
            "Role: {$role->name}",
            "Membuat role baru {$role->name} ({$role->code}).",
            ['target_type' => 'role', 'target_id' => $role->id]
        );

        return response()->json([
            'success' => true,
            'message' => 'Role berhasil ditambahkan.',
            'data' => $role->load('permissions'),
        ], 201);
    }

    /**
     * Update an existing role.
     */
    public function updateRole(Request $request, $id)
    {
        $role = Role::findOrFail($id);

        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:100',
            'description' => 'nullable|string',
            'is_active' => 'sometimes|boolean',
            'permission_ids' => 'nullable|array',
            'permission_ids.*' => 'exists:permissions,id',
        ]);

        $role->update($validated);

        if (isset($validated['permission_ids'])) {
            $role->permissions()->sync($validated['permission_ids']);
        }

        ActivityLogger::record(
            $request->user(),
            'rbac',
            'update',
            "Role: {$role->name}",
            "Memperbarui profil role {$role->name} ({$role->code}).",
            ['target_type' => 'role', 'target_id' => $role->id]
        );

        return response()->json([
            'success' => true,
            'message' => 'Role berhasil diperbarui.',
            'data' => $role->load('permissions'),
        ]);
    }

    /**
     * Get all available permissions grouped.
     */
    public function indexPermissions()
    {
        $permissions = Permission::all()->groupBy('group');

        return response()->json([
            'success' => true,
            'data' => $permissions,
        ]);
    }

    /**
     * Assign permissions to a role.
     */
    public function updateRolePermissions(Request $request, $id)
    {
        $role = Role::findOrFail($id);

        $validated = $request->validate([
            'permission_ids' => 'required|array',
            'permission_ids.*' => 'exists:permissions,id',
        ]);

        $permissionIds = $validated['permission_ids'];

        // Anti-lockout: admin retains RBAC management permissions
        if ($role->code === 'admin') {
            $criticalRbacIds = Permission::whereIn('code', [
                'rbac.roles.view',
                'rbac.roles.manage',
                'rbac.users.view',
            ])->pluck('id')->all();
            $permissionIds = array_values(array_unique(array_merge($permissionIds, $criticalRbacIds)));
        }

        $role->permissions()->sync($permissionIds);

        ActivityLogger::record(
            $request->user(),
            'rbac',
            'update_permissions',
            "Role: {$role->name}",
            "Mengubah matriks hak akses role {$role->name} (" . count($permissionIds) . " izin aktif).",
            ['target_type' => 'role', 'target_id' => $role->id, 'metadata' => ['permission_count' => count($permissionIds)]]
        );

        return response()->json([
            'success' => true,
            'message' => 'Hak akses role berhasil diperbarui.',
            'data' => $role->load('permissions'),
        ]);
    }

    /**
     * Delete a custom role (protected against default system roles).
     */
    public function destroyRole($id)
    {
        $role = Role::withCount('users')->findOrFail($id);

        $systemRoles = ['pemohon', 'pic_vendor', 'hse', 'pic_k3', 'inspektor', 'hse_section_head', 'ga_dept_head', 'ga_div_head', 'admin'];
        if (in_array($role->code, $systemRoles)) {
            return response()->json([
                'success' => false,
                'message' => 'Role bawaan sistem (' . $role->name . ') tidak dapat dihapus.',
            ], 422);
        }

        if ($role->users_count > 0) {
            return response()->json([
                'success' => false,
                'message' => 'Role tidak dapat dihapus karena masih digunakan oleh ' . $role->users_count . ' pengguna aktif.',
            ], 422);
        }

        $roleName = $role->name;
        $roleCode = $role->code;
        $roleId = $role->id;
        $role->delete();

        ActivityLogger::record(
            auth()->user(),
            'rbac',
            'delete',
            "Role: {$roleName}",
            "Menghapus role kustom {$roleName} ({$roleCode}).",
            ['target_type' => 'role', 'target_id' => $roleId]
        );

        return response()->json([
            'success' => true,
            'message' => 'Role ' . $roleName . ' berhasil dihapus.',
        ]);
    }
}
