<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Backend guard: only an active Sales Executive may pass.
 * Never trusts frontend role values.
 */
class EnsureSalesExecutive
{
    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user === null || ! $user->hasSalesExecutiveRole()) {
            abort(403, 'Sales Executive access is required.');
        }

        return $next($request);
    }
}
