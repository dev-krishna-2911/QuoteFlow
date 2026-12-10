<?php

namespace App\Actions\SuperAdmin;

use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * Secure, transactional permanent removal of a Department Admin.
 *
 * - Verifies the acting Super Admin's current password server-side (Hash::check).
 * - Never trusts frontend role/status; verifies target is a Department Admin in
 *   the expected department; protects the last active Super Admin.
 * - Captures name/email/department snapshots before deletion.
 * - Removes ONLY the admin assignment + the target user's own memberships.
 *   Never touches employees, other users, departments, features, quotations,
 *   customers, or audit history.
 * - Permanently deletes the admin user ONLY when nothing else references them;
 *   otherwise removes admin rights and keeps the account safe (documented).
 * - Writes `department_admin.permanently_deleted` inside the same transaction;
 *   on any failure the transaction rolls back and no success event is written.
 * - Never logs or returns passwords / hashes.
 */
class DepartmentAdminDeletionService
{
    /**
     * @return array{user_permanently_deleted:bool, admin_assignment_removed:bool, department_id:int, target_user_id:int}
     *
     * @throws ValidationException
     */
    public function delete(
        User $actor,
        DepartmentMembership $membership,
        string $password,
        ?string $ipAddress = null,
        ?string $userAgent = null,
        ?int $expectedDepartmentId = null,
    ): array {
        // Actor must be an active Super Admin (backend; never trust frontend).
        if (! $actor->isSuperAdmin()) {
            throw ValidationException::withMessages(['current_password' => 'Only a Super Admin can permanently delete a Department Admin.']);
        }

        // Verify the actor's CURRENT password against the stored hash.
        if (! Hash::check($password, $actor->password)) {
            throw ValidationException::withMessages(['current_password' => 'The provided password is incorrect.']);
        }

        return DB::transaction(function () use ($actor, $membership, $ipAddress, $userAgent, $expectedDepartmentId): array {
            // Re-read inside the transaction for a consistent snapshot.
            $membership->refresh();
            $user = $membership->user;

            if ($user === null) {
                throw ValidationException::withMessages(['membership' => 'Target administrator could not be found.']);
            }

            // Target must actually be a Department Admin.
            if ($membership->role?->slug !== Role::DEPARTMENT_ADMIN) {
                throw ValidationException::withMessages(['membership' => 'Target is not a Department Admin.']);
            }

            // Verify the target admin belongs to the expected department.
            $department = $membership->department;

            if ($department === null) {
                throw ValidationException::withMessages(['membership' => 'Target administrator has no department.']);
            }

            if ($expectedDepartmentId !== null && (int) $membership->department_id !== $expectedDepartmentId) {
                throw ValidationException::withMessages(['membership' => 'Target administrator does not belong to the expected department.']);
            }

            // Never remove the last active Super Admin.
            if ($user->isLastActiveSuperAdmin()) {
                throw ValidationException::withMessages(['membership' => 'Cannot delete the last active Super Admin.']);
            }

            // Never let the actor delete their own admin assignment / account here.
            if ((int) $user->id === (int) $actor->id) {
                throw ValidationException::withMessages(['membership' => 'You cannot delete your own account.']);
            }

            // Snapshots BEFORE deletion (audit must survive target deletion).
            $snapshot = [
                'target_user_id' => $user->id,
                'target_name' => $user->name,
                'target_email' => $user->email,
                'department_id' => $department->id,
                'department_name' => $department->name,
                'membership_id' => $membership->id,
                'role_slug' => $membership->role->slug,
                'user_agent' => $userAgent, // safe metadata; never any password
                // NOTE: deliberately no password / token / hash fields.
            ];

            // 1) Remove the Department Admin assignment in the target department.
            $membership->delete();

            // Re-evaluate remaining references for THIS user only.
            $remainingMemberships = $user->memberships()->count();
            $hasGlobalRole = $user->role_id !== null;
            $otherAdminAssignments = $user->memberships()
                ->whereHas('role', fn ($q) => $q->where('slug', Role::DEPARTMENT_ADMIN))
                ->count();

            // Employees are separate users; we never touch their rows. Historical
            // business records are preserved. `audit_logs` keeps snapshots and
            // uses ON DELETE SET NULL for actor_id; target_* are plain columns.
            $canPermanentlyDeleteUser = $remainingMemberships === 0
                && ! $hasGlobalRole
                && $otherAdminAssignments === 0
                && ! $user->isSuperAdmin();

            // 2) Write the audit record INSIDE the transaction, BEFORE user removal.
            app(RecordAuditLog::class)(
                'department_admin.permanently_deleted',
                $actor,
                User::class,
                $snapshot['target_user_id'],
                $snapshot['department_id'],
                'success',
                $snapshot + [
                    'user_permanently_deleted' => $canPermanentlyDeleteUser,
                    'remaining_memberships' => $remainingMemberships,
                    'has_global_role' => $hasGlobalRole,
                ],
                $ipAddress,
            );

            $userPermanentlyDeleted = false;

            if ($canPermanentlyDeleteUser) {
                // 3) Permanently delete the admin user. Cascades only this user's
                //    own memberships/passkeys; nulls audit actor_id; snapshots kept.
                $user->delete();
                $userPermanentlyDeleted = true;
            }

            return [
                'user_permanently_deleted' => $userPermanentlyDeleted,
                'admin_assignment_removed' => true,
                'department_id' => $snapshot['department_id'],
                'target_user_id' => $snapshot['target_user_id'],
            ];
        });
    }
}
