<?php

namespace App\Actions\SuperAdmin;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * Secure, transactional permanent deletion of audit log records.
 *
 * - Verifies the acting Super Admin server-side; never trusts the frontend.
 * - Verifies the actor's CURRENT password with Hash::check.
 * - Single deletion writes `audit_log.permanently_deleted` before removing the
 *   target row so the deletion survives; bulk deletion removes every existing
 *   row and then writes `audit_log.all_permanently_deleted` so the purge itself
 *   survives as the only remaining audit record.
 * - Departments, users, memberships, and feature entitlements are untouched.
 * - Never stores or returns the password / password hash.
 */
class AuditLogDeletionService
{
    /**
     * @return array{deleted_audit_id:int, deletion_audit_id:int}
     *
     * @throws ValidationException
     */
    public function delete(
        User $actor,
        AuditLog $auditLog,
        string $password,
        ?string $ipAddress = null,
    ): array {
        $this->ensureCanDelete($actor, $password, 'an audit log');

        return DB::transaction(function () use ($actor, $auditLog, $ipAddress): array {
            // Re-read inside the transaction for a consistent snapshot.
            $auditLog->refresh();
            $auditLog->loadMissing('department:id,name,code');

            // Snapshots BEFORE deletion (the event must outlive the target row).
            $snapshot = [
                'deleted_audit_id' => $auditLog->id,
                'deleted_action' => $auditLog->action,
                'deleted_actor_id' => $auditLog->actor_id,
                'deleted_actor_label' => $auditLog->actor_label ?? $auditLog->actor?->name,
                'deleted_target_type' => $auditLog->target_type,
                'deleted_target_id' => $auditLog->target_id,
                'deleted_department_id' => $auditLog->department_id,
                'deleted_department_name' => $auditLog->department?->name,
                'deleted_result' => $auditLog->result,
                'deleted_created_at' => $auditLog->created_at?->toIso8601String(),
                'deleted_ip_address' => $auditLog->ip_address,
                'deleted_by_id' => $actor->id,
                'deleted_by_label' => $actor->name,
                'deleted_at' => now()->toIso8601String(),
            ];

            // Record the deletion inside the transaction BEFORE removing the row.
            // Deliberately no password / token / hash fields.
            $deletionEvent = app(RecordAuditLog::class)(
                'audit_log.permanently_deleted',
                $actor,
                AuditLog::class,
                $auditLog->id,
                $auditLog->department_id,
                AuditLog::RESULT_SUCCESS,
                $snapshot,
                $ipAddress,
            );

            // Remove ONLY the selected audit log record.
            $auditLog->delete();

            return [
                'deleted_audit_id' => $snapshot['deleted_audit_id'],
                'deletion_audit_id' => $deletionEvent->id,
            ];
        });
    }

    /**
     * Permanently delete every existing audit log in one transaction.
     *
     * The batch is wiped first, then one `audit_log.all_permanently_deleted`
     * event is written so the purge remains visible and is not itself deleted.
     *
     * @return array{deleted_count:int, deletion_audit_id:int|null}
     *
     * @throws ValidationException
     */
    public function deleteAll(
        User $actor,
        string $password,
        ?string $ipAddress = null,
    ): array {
        $this->ensureCanDelete($actor, $password, 'all audit logs');

        return DB::transaction(function () use ($actor, $ipAddress): array {
            $count = AuditLog::query()->count();

            if ($count === 0) {
                return ['deleted_count' => 0, 'deletion_audit_id' => null];
            }

            $oldest = AuditLog::query()->min('created_at');
            $newest = AuditLog::query()->max('created_at');

            // Remove every existing audit record in one statement.
            AuditLog::query()->delete();

            // The purge event is written AFTER the wipe so it survives the batch.
            $event = app(RecordAuditLog::class)(
                'audit_log.all_permanently_deleted',
                $actor,
                AuditLog::class,
                null,
                null,
                AuditLog::RESULT_SUCCESS,
                [
                    'deleted_count' => $count,
                    'oldest_created_at' => is_string($oldest) ? $oldest : null,
                    'newest_created_at' => is_string($newest) ? $newest : null,
                    'deleted_by_id' => $actor->id,
                    'deleted_by_label' => $actor->name,
                    'deleted_at' => now()->toIso8601String(),
                ],
                $ipAddress,
            );

            return [
                'deleted_count' => $count,
                'deletion_audit_id' => $event->id,
            ];
        });
    }

    /**
     * @throws ValidationException
     */
    private function ensureCanDelete(User $actor, string $password, string $target): void
    {
        if (! $actor->isSuperAdmin()) {
            throw ValidationException::withMessages(['current_password' => "Only a Super Admin can permanently delete {$target}."]);
        }

        if (! Hash::check($password, $actor->password)) {
            throw ValidationException::withMessages(['current_password' => 'The provided password is incorrect.']);
        }
    }
}
