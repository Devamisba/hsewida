<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\User;
use App\Support\ActivityLogger;
use Carbon\Carbon;
use Illuminate\Http\Request;

class ActivityLogController extends Controller
{
    /**
     * List system activity / audit logs (Admin & RBAC viewers).
     */
    public function index(Request $request)
    {
        $user = $request->user();
        $roleCode = strtolower((string) ($user?->role?->code ?? ''));
        if ($roleCode !== 'admin' && !$user?->hasAnyPermission(['rbac.roles.view', 'rbac.users.view'])) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak: Log Aktivitas hanya dapat diakses oleh Administrator.',
            ], 403);
        }

        ActivityLogger::pruneIfDue();

        $query = ActivityLog::query();

        if ($request->filled('module') && strtolower((string) $request->input('module')) !== 'all') {
            $query->where('module', trim((string) $request->input('module')));
        }

        if ($request->filled('action') && strtolower((string) $request->input('action')) !== 'all') {
            $query->where('action', trim((string) $request->input('action')));
        }

        if ($request->filled('user_id') && (string) $request->input('user_id') !== 'all') {
            $query->where('user_id', (int) $request->input('user_id'));
        }

        if ($request->filled('date_from')) {
            try {
                $from = Carbon::parse((string) $request->input('date_from'), 'Asia/Jakarta')->startOfDay();
                $query->where('created_at', '>=', $from);
            } catch (\Throwable $e) {
                // Ignore invalid date filter
            }
        }

        if ($request->filled('date_to')) {
            try {
                $to = Carbon::parse((string) $request->input('date_to'), 'Asia/Jakarta')->endOfDay();
                $query->where('created_at', '<=', $to);
            } catch (\Throwable $e) {
                // Ignore invalid date filter
            }
        }

        if ($request->filled('search')) {
            $s = trim((string) $request->input('search'));
            $query->where(function ($q) use ($s) {
                $q->where('actor_name', 'like', "%{$s}%")
                  ->orWhere('actor_role', 'like', "%{$s}%")
                  ->orWhere('target_label', 'like', "%{$s}%")
                  ->orWhere('description', 'like', "%{$s}%")
                  ->orWhere('action', 'like', "%{$s}%");
            });
        }

        $perPage = max(5, min(100, (int) $request->input('per_page', 10)));
        $paginated = $query->orderByDesc('id')->paginate($perPage);

        $todayStart = Carbon::today('Asia/Jakarta')->startOfDay();
        $todayEnd = Carbon::today('Asia/Jakarta')->endOfDay();
        $todayCount = ActivityLog::whereBetween('created_at', [$todayStart, $todayEnd])->count();
        $totalCount = ActivityLog::count();

        $moduleCounts = ActivityLog::selectRaw('module, COUNT(*) as total')
            ->groupBy('module')
            ->pluck('total', 'module');

        $actors = User::withTrashed()
            ->select('id', 'name')
            ->orderBy('name')
            ->get()
            ->map(fn ($u) => ['id' => $u->id, 'name' => $u->name])
            ->values();

        return response()->json([
            'success' => true,
            'data' => [
                'items' => $paginated->items(),
                'pagination' => [
                    'current_page' => $paginated->currentPage(),
                    'last_page' => $paginated->lastPage(),
                    'per_page' => $paginated->perPage(),
                    'total' => $paginated->total(),
                ],
                'summary' => [
                    'total' => $totalCount,
                    'today' => $todayCount,
                    'module_counts' => $moduleCounts,
                ],
                'actors' => $actors,
            ],
        ]);
    }
}
