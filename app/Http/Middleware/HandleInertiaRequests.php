<?php

namespace App\Http\Middleware;

use App\Actions\SalesExecutive\FollowUpDueList;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Models\DepartmentMessage;
use App\Models\PlatformSetting;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            'name' => $this->platformName(),
            'logoUrl' => $this->platformLogoUrl(),
            'auth' => [
                'user' => $request->user(),
                'isSuperAdmin' => $request->user()?->isSuperAdmin() ?? false,
            ],
            // Sales Executive pages render inside the Department Admin shell for an admin.
            'salesWorkspace' => fn (): string => $request->user()?->hasSalesExecutiveRole() ? 'sales_executive' : 'department_admin',
            'sidebarOpen' => ! $request->hasCookie('sidebar_state') || $request->cookie('sidebar_state') === 'true',
            'unreadMessages' => fn (): int => $this->unreadMessages($request),
            'followUpsOverdue' => fn (): ?int => $this->followUpsOverdue($request),
        ];
    }

    /** The bell's badge: unread messages for this person. Never throws. */
    protected function unreadMessages(Request $request): int
    {
        $user = $request->user();

        if (! $user instanceof User) {
            return 0;
        }

        try {
            if ($user->hasSalesExecutiveRole()) {
                $department = app(SalesExecutiveContext::class)->department($request);

                return DepartmentMessage::query()->unreadForEmployee($department->id, $user->id)->count();
            }

            $department = $user->departmentAdminDepartment();

            return $department === null ? 0 : DepartmentMessage::query()->unreadFromEmployees($department->id)->count();
        } catch (\Throwable) {
            return 0;
        }
    }

    /**
     * P10 menu badge: overdue follow-ups in the sales executive's own
     * department. Only on Sales Executive pages, only with follow-ups.view,
     * and never throws (a missing membership just hides the badge).
     */
    protected function followUpsOverdue(Request $request): ?int
    {
        if (! $request->routeIs('sales-executive.*') || $request->user() === null) {
            return null;
        }

        try {
            $context = app(SalesExecutiveContext::class);

            if (! $context->can($request, SalesExecutivePermissions::FOLLOW_UPS_VIEW)) {
                return null;
            }

            return app(FollowUpDueList::class)->overdueCount(
                $context->department($request),
                $context->can($request, SalesExecutivePermissions::LEADS_VIEW),
                true,
            );
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * Saved platform name falls back to the configured app name; never throws
     * if the settings table is not yet migrated.
     */
    protected function platformName(): string
    {
        $fallback = (string) config('app.name', 'Laravel');

        try {
            $value = PlatformSetting::get('app_name', $fallback);

            return $value !== null && $value !== '' ? $value : $fallback;
        } catch (\Throwable) {
            return $fallback;
        }
    }

    /**
     * Saved company logo URL (public disk), or null. Never throws.
     */
    protected function platformLogoUrl(): ?string
    {
        try {
            $path = PlatformSetting::get('company_logo');

            if ($path === null || $path === '') {
                return null;
            }

            $disk = Storage::disk('public');

            return $disk->exists($path) ? $disk->url($path) : null;
        } catch (\Throwable) {
            return null;
        }
    }
}
