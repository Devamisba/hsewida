<?php

namespace App\Support;

use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Support\Facades\Log;

class ActivityLogger
{
    /**
     * Record an immutable system audit log entry in Asia/Jakarta time.
     */
    public static function record(
        ?User $actor,
        string $module,
        string $action,
        ?string $targetLabel,
        string $description,
        array $options = []
    ): void {
        try {
            $resolvedUser = $actor ?: auth()->user();
            if ($resolvedUser instanceof User) {
                $resolvedUser->loadMissing('role:id,code,name');
            }

            $actorName = trim((string) ($options['actor_name'] ?? ($resolvedUser?->name ?? 'Sistem')));
            $actorRole = trim((string) ($options['actor_role'] ?? ($resolvedUser?->role?->name ?? ($resolvedUser?->role?->code ?? ''))));

            ActivityLog::create([
                'user_id' => $resolvedUser?->id,
                'actor_name' => $actorName !== '' ? $actorName : 'Sistem',
                'actor_role' => $actorRole !== '' ? $actorRole : null,
                'module' => $module,
                'action' => $action,
                'target_type' => $options['target_type'] ?? null,
                'target_id' => isset($options['target_id']) ? (int) $options['target_id'] : null,
                'target_label' => $targetLabel,
                'description' => $description,
                'metadata' => $options['metadata'] ?? null,
                'ip_address' => $options['ip_address'] ?? (app()->runningInConsole() ? null : request()?->ip()),
                'created_at' => now('Asia/Jakarta'),
            ]);
        } catch (\Throwable $e) {
            Log::warning('ActivityLogger failed: ' . $e->getMessage());
        }
    }
}
