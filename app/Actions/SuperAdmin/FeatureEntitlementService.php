<?php

namespace App\Actions\SuperAdmin;

use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\EmployeeFeaturePermission;
use App\Models\FeatureEntitlement;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Support\Facades\DB;

/**
 * Single source of truth for department- and employee-level feature access.
 *
 * Effective access hierarchy:
 *   Authenticated active user
 *   → Valid active department membership (Super Admin excepted for configuration)
 *   → Department active status (`departments.status`)
 *   → Department feature entitlement
 *   → Employee feature override (narrows only; cannot re-enable a disabled dept)
 *   → Existing role and permission checks
 */
class FeatureEntitlementService
{
    /** Department-level entitlement. Inactive department always blocks. Unknown keys are disabled. */
    public function enabled(Department $department, string $feature): bool
    {
        $feature = Feature::normalize($feature);

        if ($feature === '' || ! Feature::isValid($feature)) {
            return false;
        }

        if (! $department->isActive()) {
            return false;
        }

        // DEPARTMENT_ACTIVE is the department's own status. `departments.status`
        // is the single source of truth so Department Management activation and
        // deactivation can never be shadowed by a stale entitlement row.
        if ($feature === Feature::DEPARTMENT_ACTIVE) {
            return $department->isActive();
        }

        // EMPLOYEE_MANAGEMENT reflects existing employee-management capability and
        // MANUAL_QUOTATION_CREATION is the module's core write capability; both
        // default ON for operational departments when no row exists. A saved
        // disabled row still blocks. All other MVP features default OFF.
        if (in_array($feature, [Feature::EMPLOYEE_MANAGEMENT, Feature::MANUAL_QUOTATION_CREATION], true)) {
            $row = FeatureEntitlement::query()->where('department_id', $department->id)->whereIn('feature', Feature::storageVariants($feature))->orderByDesc('id')->first();

            if ($row === null) {
                return $department->isActive();
            }

            return $row->enabled;
        }

        // All other MVP features default OFF (sensitive features are not silently enabled).
        return FeatureEntitlement::query()
            ->where('department_id', $department->id)
            ->whereIn('feature', Feature::storageVariants($feature))
            ->where('enabled', true)
            ->exists();
    }

    /** Is the department operational at all? */
    public function departmentOperational(Department $department): bool
    {
        return $this->enabled($department, Feature::DEPARTMENT_ACTIVE);
    }

    /**
     * Employee-level override. null = no explicit override.
     *
     * When a department is supplied, a department-scoped row wins, then a
     * legacy global row (department_id = NULL). Without a department the
     * global row is preferred, otherwise the newest row is used for
     * backwards-compatible callers.
     */
    public function employeeOverride(int $userId, string $feature, ?int $departmentId = null): ?bool
    {
        $feature = Feature::normalize($feature);

        if ($feature === '' || ! Feature::isValid($feature)) {
            return null;
        }

        $query = EmployeeFeaturePermission::query()
            ->where('user_id', $userId)
            ->where('feature_key', $feature);

        if ($departmentId !== null) {
            $scoped = (clone $query)->where('department_id', $departmentId)->first();

            if ($scoped !== null) {
                return $scoped->enabled;
            }

            return (clone $query)->whereNull('department_id')->first()?->enabled;
        }

        return ((clone $query)->whereNull('department_id')->first()
            ?? (clone $query)->orderByDesc('id')->first())?->enabled;
    }

    /**
     * Backend gate. Authenticated + active user, active membership, operational
     * department, department entitlement, no employee-level block, role/permission.
     */
    public function userCanUse(User $user, Department $department, string $feature, ?string $permission = null): bool
    {
        return $this->can($user, $department, $feature, $permission, $user->id);
    }

    /**
     * Centralized authorization. `$employeeUserId` lets callers evaluate an
     * employee override for a specific user; Super Admin still needs department
     * to be operational for normal operations. Never trusts client input.
     */
    public function can(User $user, Department $department, string $feature, ?string $permission = null, ?int $employeeUserId = null): bool
    {
        $feature = Feature::normalize($feature);

        if ($feature === '' || ! Feature::isValid($feature)) {
            return false;
        }

        if (! $user->isActive()) {
            return false;
        }

        // Valid membership before department/feature state. Super Admin
        // overrides membership for configuration but not department status.
        if (! $user->isSuperAdmin()) {
            $isMember = $user->memberships()
                ->where('department_id', $department->id)
                ->where('status', DepartmentMembership::STATUS_ACTIVE)
                ->exists();

            if (! $isMember) {
                return false;
            }
        }

        // Department status is checked before any entitlement can grant access.
        if (! $this->departmentOperational($department)) {
            return false;
        }

        // The DEPARTMENT_ACTIVE feature itself: operational check above already applies.
        if ($feature !== Feature::DEPARTMENT_ACTIVE && ! $this->enabled($department, $feature)) {
            return false;
        }

        // Employee-level disabled overrides department-enabled for this employee only;
        // employee-enabled can never re-enable a department-disabled feature (checked above).
        if (! $user->isSuperAdmin()) {
            $employeeId = $employeeUserId ?? $user->id;

            if ($this->employeeOverride($employeeId, $feature, $department->id) === false) {
                return false;
            }
        }

        if ($permission !== null
            && ! $user->hasDepartmentPermission($department, $permission)
            && ! $user->hasPermission($permission)) {
            return false;
        }

        return true;
    }

    /** @return array<string, bool> canonical key => effective access for this user+department */
    public function featureAccess(User $user, Department $department): array
    {
        $access = [];

        foreach (Feature::mvpKeys() as $key) {
            $access[$key] = $this->can($user, $department, $key);
        }

        return $access;
    }

    public function setEnabled(Department $department, string $feature, bool $enabled, ?User $changedBy = null): FeatureEntitlement
    {
        $feature = Feature::normalize($feature);

        if (! Feature::isValid($feature)) {
            throw new \InvalidArgumentException('Invalid feature key.');
        }

        return DB::transaction(function () use ($department, $feature, $enabled, $changedBy): FeatureEntitlement {
            $entitlement = FeatureEntitlement::query()->where('department_id', $department->id)
                ->whereIn('feature', Feature::storageVariants($feature))
                ->lockForUpdate()
                ->first() ?? new FeatureEntitlement;

            // Persist under the canonical key; never delete existing records.
            $entitlement->forceFill([
                'department_id' => $department->id,
                'feature' => $feature,
                'enabled' => $enabled,
                'changed_by' => $changedBy?->id,
                'changed_at' => now(),
            ])->save();

            // DEPARTMENT_ACTIVE uses the existing Department Management activation
            // logic: the real `departments.status` column is the source of truth.
            // Data (members, quotations, entitlements) is preserved either way.
            if ($feature === Feature::DEPARTMENT_ACTIVE) {
                $department->forceFill([
                    'status' => $enabled ? Department::STATUS_ACTIVE : Department::STATUS_INACTIVE,
                ])->save();
            }

            return $entitlement->refresh();
        });
    }

    public function setEmployeeEnabled(User $employee, string $feature, bool $enabled, ?User $changedBy = null, ?Department $department = null): EmployeeFeaturePermission
    {
        $feature = Feature::normalize($feature);

        if (! Feature::isValid($feature)) {
            throw new \InvalidArgumentException('Invalid feature key.');
        }

        return DB::transaction(function () use ($employee, $feature, $enabled, $changedBy, $department): EmployeeFeaturePermission {
            $query = EmployeeFeaturePermission::query()
                ->where('user_id', $employee->id)
                ->where('feature_key', $feature);

            // A department-scoped override is stored per department; a NULL
            // department remains a global fallback for legacy rows.
            $query = $department !== null
                ? $query->where('department_id', $department->id)
                : $query->whereNull('department_id');

            $override = $query->lockForUpdate()->first() ?? new EmployeeFeaturePermission;

            $override->forceFill([
                'user_id' => $employee->id,
                'department_id' => $department?->id,
                'feature_key' => $feature,
                'enabled' => $enabled,
                'changed_by' => $changedBy?->id,
                'changed_at' => now(),
            ])->save();

            return $override->refresh();
        });
    }
}
