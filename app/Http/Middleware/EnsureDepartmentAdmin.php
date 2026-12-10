<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Backend guard: only an active Department Admin with an assigned active
 * department may pass. Never trusts frontend role/department values, and
 * never lets a Department Admin act on another department.
 */
class EnsureDepartmentAdmin
{
    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user === null || ! $user->hasDepartmentAdminRole()) {
            abort(403, 'Department Admin access is required.');
        }

        if ($user->departmentAdminDepartment() === null) {
            abort(403, 'No active assigned department.');
        }

        return $next($request);
    }
}
