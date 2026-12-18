<?php

namespace App\Http\Responses;

use App\Http\Middleware\EnsureSalesExecutive;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use Laravel\Fortify\Contracts\LoginResponse as LoginResponseContract;
use Laravel\Passkeys\Contracts\PasskeyLoginResponse as PasskeyLoginResponseContract;
use Symfony\Component\HttpFoundation\Response;

/**
 * Role-based dashboard redirect after Laravel has authenticated the user,
 * regenerated the session, and verified the account is active. Used for
 * password login, passkey login, and `/` for an already signed-in visitor.
 *
 * A user is only ever sent to a module whose guard will let them in; a user
 * who holds a module role but cannot use any module is signed out with a
 * message instead of being left on a 403 page that has no logout button.
 */
class LoginResponse implements LoginResponseContract, PasskeyLoginResponseContract
{
    public function toResponse($request): Response|JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user() ?? Auth::user();

        if ($user === null) {
            return $request->wantsJson()
                ? new JsonResponse(['message' => __('auth.failed')], 401)
                : redirect()->route('login');
        }

        // Super Admin → platform dashboard.
        if ($user->isSuperAdmin()) {
            return $this->respond($request, route('super-admin.dashboard'), ['/super-admin', '/settings']);
        }

        // Department Admin → own dashboard, only with an assigned active department.
        if ($user->departmentAdminDepartment() !== null) {
            return $this->respond(
                $request,
                route('department-admin.dashboard'),
                $user->hasSalesExecutiveRole() ? ['/department-admin', '/sales-executive', '/settings'] : ['/department-admin', '/settings'],
                salesAdminPages: true,
            );
        }

        // Sales Executive → module, only with an active membership in an active department.
        if ($user->hasSalesExecutiveRole() && $this->hasOperationalDepartment($user)) {
            return $this->respond($request, route('sales-executive.dashboard'), ['/sales-executive', '/settings']);
        }

        // Holds a module role but no usable module: sign out with the reason.
        if ($this->holdsModuleRole($user)) {
            return $this->refuse($request, $user->hasDepartmentAdminRole()
                ? __('Your account has no active assigned department.')
                : __('Your department access is inactive. Please contact your administrator.'));
        }

        return $this->respond($request, route('dashboard'), ['/dashboard', '/settings']);
    }

    /** Mirrors EnsureDepartmentOperational: an active membership in an active department. */
    private function hasOperationalDepartment(User $user): bool
    {
        return $user->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->whereHas('department', fn ($query) => $query->where('status', Department::STATUS_ACTIVE))
            ->exists();
    }

    /** Any department-module role, whatever the membership's status. */
    private function holdsModuleRole(User $user): bool
    {
        $slugs = [Role::DEPARTMENT_ADMIN, Role::SALES_EXECUTIVE];

        return in_array($user->role?->slug, $slugs, true)
            || $user->memberships()->whereHas('role', fn ($query) => $query->whereIn('slug', $slugs))->exists();
    }

    private function refuse(Request $request, string $message): Response|JsonResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        Inertia::clearHistory();

        return $request->wantsJson()
            ? new JsonResponse(['message' => $message], 403)
            : redirect()->route('login')->withErrors(['email' => $message]);
    }

    /**
     * Go to the page the user originally asked for only when it lies inside
     * their own module on this site; a page left behind by someone else's
     * expired session (or any foreign address) falls back to their dashboard.
     *
     * @param  list<string>  $allowedPrefixes
     * @param  bool  $salesAdminPages  also allow the Manage Quotations pages a Department Admin may open
     */
    private function respond(Request $request, string $home, array $allowedPrefixes, bool $salesAdminPages = false): Response|JsonResponse
    {
        $intended = $request->hasSession() ? $request->session()->pull('url.intended') : null;
        $target = is_string($intended) && $this->isAllowed($request, $intended, $allowedPrefixes, $salesAdminPages) ? $intended : $home;

        if ($request->wantsJson()) {
            return new JsonResponse(['two_factor' => false, 'redirect' => $target]);
        }

        return redirect()->to($target);
    }

    /** @param  list<string>  $allowedPrefixes */
    private function isAllowed(Request $request, string $url, array $allowedPrefixes, bool $salesAdminPages): bool
    {
        $parts = parse_url($url);

        if ($parts === false || ! isset($parts['host']) || strcasecmp($parts['host'], $request->getHost()) !== 0) {
            return false;
        }

        $path = '/'.ltrim($parts['path'] ?? '/', '/');

        foreach ($allowedPrefixes as $prefix) {
            if ($path === $prefix || str_starts_with($path, $prefix.'/')) {
                return true;
            }
        }

        return $salesAdminPages && str_starts_with($path, '/sales-executive/') && $this->isSalesAdminPage($path);
    }

    /** Same allow-list EnsureSalesExecutive applies to a Department Admin. */
    private function isSalesAdminPage(string $path): bool
    {
        try {
            $route = app('router')->getRoutes()->match(Request::create($path, 'GET'));
        } catch (\Throwable) {
            return false;
        }

        return EnsureSalesExecutive::adminMayOpenRoute((string) $route->getName());
    }
}
