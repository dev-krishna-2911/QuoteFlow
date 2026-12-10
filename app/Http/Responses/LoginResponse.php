<?php

namespace App\Http\Responses;

use App\Models\Role;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Fortify\Contracts\LoginResponse as LoginResponseContract;
use Symfony\Component\HttpFoundation\Response;

/**
 * Role-based dashboard redirect after Laravel has authenticated the user,
 * regenerated the session, and verified the account is active.
 */
class LoginResponse implements LoginResponseContract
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
            return $this->respond($request, route('super-admin.dashboard'));
        }

        // Department Admin → own dashboard, but only with role + assigned active department.
        if ($user->hasDepartmentAdminRole()) {
            if ($user->departmentAdminDepartment() === null) {
                Auth::logout();
                $request->session()->invalidate();
                $request->session()->regenerateToken();

                return redirect()->route('login')->withErrors(['email' => __('Your account has no active assigned department.')]);
            }

            return $this->respond($request, route('department-admin.dashboard'));
        }

        // Sales Executive → Sales Executive module.
        if ($this->hasRole($user, Role::SALES_EXECUTIVE)) {
            return $this->respond($request, route('sales-executive.dashboard'));
        }

        return $this->respond($request, route('dashboard'));
    }

    private function hasRole(User $user, string $slug): bool
    {
        return $user->role?->slug === $slug
            || $user->memberships()->whereHas('role', fn ($query) => $query->where('slug', $slug))->exists();
    }

    private function respond(Request $request, string $url): Response|JsonResponse
    {
        if ($request->wantsJson()) {
            return new JsonResponse(['two_factor' => false, 'redirect' => $url]);
        }

        return redirect()->intended($url);
    }
}
