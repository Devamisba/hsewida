<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class CheckPermission
{
    /**
     * Authorize request if the authenticated user holds any of the required permissions.
     * Multiple permissions passed as "code1|code2" or comma-separated arguments use OR logic.
     */
    public function handle(Request $request, Closure $next, string ...$permissions): Response
    {
        $user = $request->user();

        if (!$user || !$user->role) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak: Akun belum memiliki peran (role).',
            ], 403);
        }

        if ($user->role->code === 'admin') {
            return $next($request);
        }

        $required = [];
        foreach ($permissions as $permArg) {
            foreach (explode('|', $permArg) as $code) {
                $trimmed = trim($code);
                if ($trimmed !== '') {
                    $required[] = $trimmed;
                }
            }
        }

        if (empty($required) || $user->hasAnyPermission($required)) {
            return $next($request);
        }

        return response()->json([
            'success' => false,
            'message' => 'Akses ditolak: Anda tidak memiliki izin (' . implode(' / ', $required) . ') untuk aksi ini.',
        ], 403);
    }
}
