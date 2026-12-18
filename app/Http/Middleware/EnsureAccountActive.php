<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/**
 * Signs out a user whose account was deactivated after they logged in.
 *
 * Login already refuses inactive accounts, but a session (or a remember-me
 * cookie) that was issued earlier would otherwise keep working on every page
 * that only checks `auth`. Runs on every web request.
 */
class EnsureAccountActive
{
    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = Auth::guard('web')->user();

        if (! $user instanceof User || $user->isActive()) {
            return $next($request);
        }

        // logout() also rotates remember_token, so the recaller cookie dies too.
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        Inertia::clearHistory();

        $message = __('Your account has been deactivated. Please contact your administrator.');

        if ($request->expectsJson()) {
            return new JsonResponse(['message' => $message], 401);
        }

        // 303: this runs outside Inertia's middleware, so a PUT/PATCH/DELETE
        // must not be replayed against /login by the browser.
        return redirect()->route('login', [], 303)->withErrors(['email' => $message]);
    }
}
