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

        if ($user === null) {
            abort(403, 'Sales Executive access is required.');
        }

        // "Back to dashboard" links land an admin on Manage Quotations instead of a 403.
        if ($request->routeIs('sales-executive.dashboard', 'sales-executive.dashboard.alias')
            && ! $user->hasSalesExecutiveRole() && $user->hasDepartmentAdminRole()) {
            return redirect('/sales-executive/quotations');
        }

        if (! $user->hasSalesExecutiveRole() && ! ($user->hasDepartmentAdminRole() && self::adminMayOpen($request))) {
            abort(403, 'Sales Executive access is required.');
        }

        return $next($request);
    }

    /** Route-name prefixes (after "sales-executive.") a Department Admin may use: Manage Quotations only. */
    public const ADMIN_ROUTES = [
        'quotations.',
        'annexures.',
        'quotation-images.',
        'quotation-profile',
        'customers.',
        'items.',
        'spec-templates.',
        'spec-fields.',
        'products.',
        'layouts.',
    ];

    private static function adminMayOpen(Request $request): bool
    {
        return self::adminMayOpenRoute((string) $request->route()?->getName());
    }

    /** Whether a Department Admin (without the Sales Executive role) may open this named route. */
    public static function adminMayOpenRoute(string $name): bool
    {
        if (! str_starts_with($name, 'sales-executive.')) {
            return false;
        }

        $name = substr($name, strlen('sales-executive.'));

        foreach (self::ADMIN_ROUTES as $prefix) {
            if (str_starts_with($name, $prefix)) {
                return true;
            }
        }

        return false;
    }
}
