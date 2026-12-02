<?php

namespace App\Providers;

use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Models\PlatformSetting;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureDefaults();
    }

    /**
     * Configure default behaviors for production-ready applications.
     */
    protected function configureDefaults(): void
    {
        // Super Admin bypass; every Super Admin permission is checked on the backend.
        Gate::before(fn (User $user): ?bool => $user->isSuperAdmin() ? true : null);

        foreach (SuperAdminPermissions::all() as $slug => $name) {
            Gate::define($slug, fn (User $user): bool => $user->hasPermission($slug));
        }

        Date::use(CarbonImmutable::class);

        DB::prohibitDestructiveCommands(
            app()->isProduction(),
        );

        // Apply a Super Admin configurable password policy on top of a
        // non-weakenable production baseline. Falls back to framework defaults
        // when the settings table is not yet migrated.
        Password::defaults(fn (): ?Password => $this->configuredPasswordPolicy());

        $this->applySavedPlatformSettings();
    }

    /**
     * Build the effective password policy. Existing production requirements
     * are a floor and can never be silently weakened; length can only be raised.
     */
    protected function configuredPasswordPolicy(): ?Password
    {
        $isProduction = app()->isProduction();

        $savedMin = $this->savedSetting('password_min_length');
        $baseline = $isProduction ? 12 : 8;
        $minLength = max($baseline, is_numeric($savedMin) ? (int) $savedMin : $baseline);

        $requireUppercase = $this->savedFlag('password_require_uppercase', $isProduction);
        $requireLowercase = $this->savedFlag('password_require_lowercase', $isProduction);
        $requireNumber = $this->savedFlag('password_require_number', $isProduction);
        $requireSpecial = $this->savedFlag('password_require_special', $isProduction);

        // Production baseline cannot be disabled.
        if ($isProduction) {
            $requireUppercase = true;
            $requireLowercase = true;
            $requireNumber = true;
            $requireSpecial = true;
        }

        $policy = Password::min($minLength);

        if ($requireUppercase || $requireLowercase) {
            $policy = $policy->mixedCase();
        }

        if ($requireNumber) {
            $policy = $policy->numbers();
        }

        if ($requireSpecial) {
            $policy = $policy->symbols();
        }

        // Keep "letters" requirement + pwned check in production.
        if ($isProduction) {
            $policy = $policy->letters()->uncompromised();
        }

        return $policy;
    }

    /**
     * Apply safe saved runtime settings (name/timezone). Never throws when the
     * settings table is not yet available (e.g. during migrate/key:generate).
     */
    protected function applySavedPlatformSettings(): void
    {
        $appName = $this->savedSetting('app_name');

        if (is_string($appName) && $appName !== '') {
            config(['app.name' => $appName]);
        }

        $timezone = $this->savedSetting('timezone');

        if (is_string($timezone) && $timezone !== '' && in_array($timezone, \DateTimeZone::listIdentifiers(\DateTimeZone::ALL), true)) {
            config(['app.timezone' => $timezone]);

            try {
                date_default_timezone_set($timezone);
            } catch (\Throwable) {
                // Keep the existing timezone if the identifier is not usable.
            }
        }
    }

    protected function savedSetting(string $key): ?string
    {
        try {
            if (! Schema::hasTable('platform_settings')) {
                return null;
            }

            return PlatformSetting::get($key);
        } catch (\Throwable) {
            return null;
        }
    }

    protected function savedFlag(string $key, bool $default): bool
    {
        $value = $this->savedSetting($key);

        if ($value === null) {
            return $default;
        }

        return $value === '1' || $value === 'true';
    }
}
