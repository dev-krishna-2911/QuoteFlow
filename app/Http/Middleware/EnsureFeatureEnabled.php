<?php

namespace App\Http\Middleware;

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Models\Department;
use App\Models\User;
use App\Support\Feature;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Rejects a request when department/employee feature access is not effective.
 * Usage: ->middleware('feature_enabled:<feature>[,<department-parameter>]')
 * Always re-checks on the backend; never trusts React-sent flags.
 */
class EnsureFeatureEnabled
{
    public function __construct(private readonly FeatureEntitlementService $featureEntitlements) {}

    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next, string $feature, string $departmentParameter = 'department'): Response
    {
        $user = $request->user();

        if ($user === null) {
            abort(401);
        }

        if (! Feature::isValid($feature)) {
            abort(403, 'This feature has been disabled by your platform administrator.');
        }

        $feature = Feature::normalize($feature);
        $department = $this->resolveDepartment($request, $departmentParameter);

        if (! $department instanceof Department) {
            abort(404);
        }

        if (! $department->isActive()) {
            abort(403, 'Your department is currently inactive. Please contact your administrator.');
        }

        if (! $this->featureEntitlements->userCanUse($user, $department, $feature)) {
            abort(403, 'This feature has been disabled by your platform administrator.');
        }

        return $next($request);
    }

    private function resolveDepartment(Request $request, string $departmentParameter): ?Department
    {
        $routeDepartment = $request->route($departmentParameter);

        if ($routeDepartment instanceof Department) {
            return $routeDepartment;
        }

        if (is_numeric($routeDepartment)) {
            $found = Department::find((int) $routeDepartment);

            if ($found instanceof Department) {
                return $found;
            }
        }

        // route `department_id`
        $routeDepartmentId = $request->route('department_id');

        if (is_numeric($routeDepartmentId)) {
            $found = Department::find((int) $routeDepartmentId);

            if ($found instanceof Department) {
                return $found;
            }
        }

        // Explicit `department` route value (not trusted user input for ownership; re-checked in service).
        $requestDepartment = $request->route($departmentParameter) ?? $request->input($departmentParameter);

        if ($requestDepartment instanceof Department) {
            return $requestDepartment;
        }

        if (is_numeric($requestDepartment)) {
            $found = Department::find((int) $requestDepartment);

            if ($found instanceof Department) {
                return $found;
            }
        }

        $user = $request->user();

        if ($user instanceof User && $user->hasDepartmentAdminRole()) {
            return $user->departmentAdminDepartment();
        }

        // Sales Executive: single-operation context uses their first active
        // membership whose department itself is active.
        if ($user instanceof User) {
            $membershipDepartment = $user->departments()
                ->where('departments.status', Department::STATUS_ACTIVE)
                ->orderBy('departments.id')
                ->first();

            if ($membershipDepartment instanceof Department) {
                return $membershipDepartment;
            }
        }

        return null;
    }
}
