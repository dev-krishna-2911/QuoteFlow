<?php

namespace App\Actions\SalesExecutive;

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Http\Request;

/**
 * Resolves and authorizes the Sales Executive operating context.
 *
 * The department is ALWAYS resolved server-side from the authenticated user's
 * active Sales Executive membership in an active department. Client-supplied
 * department IDs are never trusted. Feature/employee/role checks are delegated
 * to the existing FeatureEntitlementService (single source of truth).
 */
class SalesExecutiveContext
{
    /** @var array<int, DepartmentMembership> */
    private array $resolved = [];

    public function __construct(private readonly FeatureEntitlementService $featureEntitlements) {}

    public function user(Request $request): User
    {
        $user = $request->user();

        if (! $user instanceof User || ! $user->isActive()) {
            abort(403, 'An active account is required.');
        }

        return $user;
    }

    public function membership(Request $request): DepartmentMembership
    {
        $user = $this->user($request);

        if (isset($this->resolved[$user->id])) {
            return $this->resolved[$user->id];
        }

        $membership = $user->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->whereHas('role', fn ($query) => $query->where('slug', Role::SALES_EXECUTIVE))
            ->whereHas('department', fn ($query) => $query->where('status', Department::STATUS_ACTIVE))
            ->with(['department', 'role'])
            ->orderBy('id')
            ->first();

        // A Department Admin works the Manage Quotations section of their own department.
        if (! $membership instanceof DepartmentMembership && $user->hasDepartmentAdminRole()) {
            $membership = $user->memberships()
                ->where('status', DepartmentMembership::STATUS_ACTIVE)
                ->whereHas('role', fn ($query) => $query->where('slug', Role::DEPARTMENT_ADMIN))
                ->whereHas('department', fn ($query) => $query->where('status', Department::STATUS_ACTIVE))
                ->with(['department', 'role'])
                ->orderBy('id')
                ->first();
        }

        if (! $membership instanceof DepartmentMembership || ! $membership->department instanceof Department) {
            abort(403, 'An active Sales Executive membership in an active department is required.');
        }

        return $this->resolved[$user->id] = $membership;
    }

    public function department(Request $request): Department
    {
        return $this->membership($request)->department;
    }

    public function can(Request $request, string $permission, ?string $feature = null): bool
    {
        $membership = $this->membership($request);

        return $this->featureEntitlements->can(
            $membership->user,
            $membership->department,
            $feature ?? Feature::DEPARTMENT_ACTIVE,
            $permission,
        );
    }

    public function authorize(Request $request, string $permission, ?string $feature = null, string $message = 'You are not allowed to perform this action.'): void
    {
        if (! $this->can($request, $permission, $feature)) {
            abort(403, $message);
        }
    }

    public function featureEnabled(Request $request, string $feature): bool
    {
        $membership = $this->membership($request);

        return $this->featureEntitlements->can($membership->user, $membership->department, $feature);
    }

    /**
     * Department Admin / approver check used by the quotation approval routes.
     * Both department scoping and the approval permission are enforced.
     */
    public function canApprove(User $user, Department $department): bool
    {
        return $this->featureEntitlements->can(
            $user,
            $department,
            Feature::DEPARTMENT_ACTIVE,
            'department_admin.quotations.approve',
        );
    }
}
