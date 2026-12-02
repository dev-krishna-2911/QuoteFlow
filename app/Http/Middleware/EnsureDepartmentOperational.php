<?php

namespace App\Http\Middleware;

use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Backend guard for user-facing operational modules: at least one active
 * membership must belong to a department whose real `departments.status` is
 * active. Deactivating a department through Department Management or the
 * DEPARTMENT_ACTIVE feature toggle therefore blocks normal operations, while
 * all existing data is preserved.
 */
class EnsureDepartmentOperational
{
    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user instanceof User || ! $user->isActive()) {
            abort(403, 'An active account is required.');
        }

        $departments = $user->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->with('department:id,name,code,status')
            ->get()
            ->pluck('department')
            ->filter(fn (mixed $department): bool => $department instanceof Department);

        if ($departments->contains(fn (Department $department): bool => $department->isActive())) {
            return $next($request);
        }

        abort(403, 'Your department is currently inactive. Please contact your administrator.');
    }
}
