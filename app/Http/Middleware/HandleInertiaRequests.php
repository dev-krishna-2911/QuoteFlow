<?php

namespace App\Http\Middleware;

use App\Models\PlatformSetting;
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
            'sidebarOpen' => ! $request->hasCookie('sidebar_state') || $request->cookie('sidebar_state') === 'true',
        ];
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
