<?php

namespace App\Http\Controllers\SuperAdmin;

use App\Actions\SuperAdmin\NotifySuperAdmins;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\PasswordUpdateRequest;
use App\Models\PlatformSetting;
use App\Models\User;
use DateTimeZone;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Laravel\Fortify\Features;
use Throwable;

class SettingController extends Controller
{
    /** Non-secret general keys persisted in `platform_settings`. */
    private const GENERAL_KEYS = [
        'app_name',
        'company_name',
        'company_email',
        'contact_number',
        'timezone',
        'currency',
        'locale',
        'fallback_locale',
        'support_email',
    ];

    /** Map general setting key => audit action. */
    private const GENERAL_AUDIT = [
        'app_name' => 'settings.platform_name.changed',
        'company_name' => 'settings.company_name.changed',
        'company_email' => 'settings.company_email.changed',
        'contact_number' => 'settings.contact_number.changed',
        'timezone' => 'settings.timezone.changed',
        'currency' => 'settings.currency.changed',
        'locale' => 'settings.locale.changed',
        'fallback_locale' => 'settings.fallback_locale.changed',
        'support_email' => 'settings.support_email.changed',
    ];

    /**
     * Non-secret, persistent platform settings. Secrets (app key, mail/DB
     * credentials, tokens) are never exposed to React or stored here.
     */
    public function edit(): Response
    {
        Gate::authorize(SuperAdminPermissions::SETTINGS_VIEW);

        $user = Auth::user();

        return Inertia::render('super-admin/settings/index', [
            'settings' => $this->generalSettings(),
            'security' => $this->securitySettings($user),
            'notifications' => $this->notificationSettings(),
            'timezones' => $this->timezones(),
            'currencies' => $this->currencies(),
            // Read-only environment info (never secrets).
            'appUrl' => config('app.url'),
            'environment' => app()->environment(),
            'databaseConnection' => config('database.default'),
            'sessionDriver' => config('session.driver'),
            'cacheStore' => config('cache.default'),
            'queueConnection' => config('queue.default'),
            // Backwards-compatible flat keys (existing page/tests).
            'appUrlLegacy' => config('app.url'),
            'hasPersistentSettingsStore' => true,
            'canUpdateSettings' => Gate::allows(SuperAdminPermissions::SETTINGS_UPDATE),
        ]);
    }

    /**
     * Get platform settings (non-secret).
     */
    public function show(): Response
    {
        return $this->edit();
    }

    /**
     * Persist safe, non-secret general settings. Super Admin only + backend validation.
     */
    public function update(Request $request, RecordAuditLog $recordAuditLog, NotifySuperAdmins $notify): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::SETTINGS_UPDATE);

        $validated = $request->validate([
            'app_name' => ['sometimes', 'required', 'string', 'max:255'],
            'locale' => ['required', 'string', 'max:16'],
            'fallback_locale' => ['required', 'string', 'max:16'],
            'timezone' => ['required', 'string', 'max:64', Rule::in($this->timezones())],
            'currency' => ['nullable', 'string', 'max:8', Rule::in(array_column($this->currencies(), 'code'))],
            'company_name' => ['nullable', 'string', 'max:255'],
            'company_email' => ['nullable', 'email', 'max:255'],
            'contact_number' => ['nullable', 'string', 'max:32', 'regex:/^\+?[0-9\s().\-]{6,32}$/'],
            'support_email' => ['nullable', 'email', 'max:255'],
            'current_password' => ['nullable', 'string'],
        ]);

        $actor = $request->user();

        $currentAppName = $this->get('app_name', (string) config('app.name'));
        $submittedAppName = array_key_exists('app_name', $validated)
            ? $validated['app_name']
            : $currentAppName;

        // The platform name is global identity. Any change must be verified with
        // the acting Super Admin's current password, even through this legacy
        // general-settings endpoint.
        if ($submittedAppName !== $currentAppName) {
            $this->ensureCurrentPassword($request, (string) ($validated['current_password'] ?? ''));
        }

        $before = [];
        $after = [];

        foreach (self::GENERAL_KEYS as $key) {
            $before[$key] = $this->get($key);
        }

        $payload = [
            'locale' => $validated['locale'],
            'fallback_locale' => $validated['fallback_locale'],
            'timezone' => $validated['timezone'],
            'currency' => $validated['currency'] ?? null,
            'company_name' => $validated['company_name'] ?? null,
            'company_email' => $validated['company_email'] ?? null,
            'contact_number' => $validated['contact_number'] ?? null,
            'support_email' => $validated['support_email'] ?? null,
        ];

        // Only write the platform name when it was actually submitted (the
        // dedicated identity flow owns it now).
        if (array_key_exists('app_name', $validated)) {
            $payload['app_name'] = $submittedAppName;
        }

        DB::transaction(function () use ($payload, &$after, $actor): void {
            foreach ($payload as $key => $value) {
                $this->set($key, $value === null ? null : (string) $value, $actor);
                $after[$key] = $value === null ? null : (string) $value;
            }
        });

        $changes = [];

        foreach (self::GENERAL_KEYS as $key) {
            if (($before[$key] ?? null) !== ($after[$key] ?? null) && array_key_exists($key, $payload)) {
                $changes[$key] = $after[$key]; // non-secret values only

                $recordAuditLog->fromRequest(
                    $request,
                    self::GENERAL_AUDIT[$key],
                    PlatformSetting::class,
                    null,
                    null,
                    'success',
                    ['key' => $key, 'value' => $after[$key]],
                );
            }
        }

        // Backwards-compatible summary event (existing listeners/tests).
        $recordAuditLog->fromRequest($request, 'settings.updated', PlatformSetting::class, null, null, 'success', $changes);

        // A platform-name change is also a platform identity update.
        if (($before['app_name'] ?? null) !== ($after['app_name'] ?? null)) {
            $recordAuditLog->fromRequest($request, 'platform.identity_updated', PlatformSetting::class, null, null, 'success', [
                'previous_platform_name' => $before['app_name'] ?? null,
                'new_platform_name' => $after['app_name'] ?? null,
                'logo_changed' => false,
                'updated_at' => now()->toIso8601String(),
                'actor_email' => $actor?->email,
            ]);
        }

        $notify->adminActivity($actor, 'Platform settings changed', 'General platform settings were updated.');

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Platform settings saved.']);

        return to_route('super-admin.settings.edit');
    }

    /**
     * Upload a new company logo. Backend-validated, safe generated filename,
     * existing logo preserved on failure.
     */
    public function uploadLogo(Request $request, RecordAuditLog $recordAuditLog, NotifySuperAdmins $notify): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::SETTINGS_UPDATE);

        // PNG/JPG/JPEG/WebP only. SVG is not accepted (no safe SVG sanitizer available).
        $validated = $request->validate([
            'logo' => ['required', 'file', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
            'current_password' => ['required', 'string'],
        ]);

        $this->ensureCurrentPassword($request, $validated['current_password']);

        $actor = $request->user();
        $file = $validated['logo'];

        $extension = strtolower($file->getClientOriginalExtension() ?: $file->extension() ?: 'png');
        $extension = in_array($extension, ['png', 'jpg', 'jpeg', 'webp'], true) ? $extension : 'png';

        $disk = Storage::disk('public');
        $directory = 'company-logo';
        $filename = Str::uuid()->toString().'.'.$extension;
        $path = $directory.'/'.$filename;

        // Store new file first; only replace setting once stored successfully.
        $stored = $disk->putFileAs($directory, $file, $filename);

        if ($stored === false) {
            return back()->withErrors(['logo' => 'Logo could not be stored. Your existing logo was preserved.']);
        }

        $previous = $this->get('company_logo');

        $this->set('company_logo', $path, $actor);

        // Remove old file only after the new one is in place.
        if (is_string($previous) && $previous !== '' && $previous !== $path && $disk->exists($previous)) {
            try {
                $disk->delete($previous);
            } catch (Throwable) {
                // Old file cleanup is best-effort.
            }
        }

        $recordAuditLog->fromRequest($request, 'settings.company_logo.changed', PlatformSetting::class, null, null, 'success', [
            'key' => 'company_logo',
            'path' => $path, // generated safe path, no user-supplied name
        ]);

        // A logo change is also a platform identity update.
        $recordAuditLog->fromRequest($request, 'platform.identity_updated', PlatformSetting::class, null, null, 'success', [
            'previous_platform_name' => $this->get('app_name', (string) config('app.name')),
            'new_platform_name' => $this->get('app_name', (string) config('app.name')),
            'logo_changed' => true,
            'updated_at' => now()->toIso8601String(),
            'actor_email' => $actor?->email,
        ]);

        $notify->adminActivity($actor, 'Company logo changed', 'The company logo was updated.');

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Logo uploaded.']);

        return to_route('super-admin.settings.edit');
    }

    /**
     * Update the platform-wide identity (name and optional logo) after verifying
     * the acting Super Admin's current password.
     *
     * The new image is stored first. Database changes and the audit event run in
     * one transaction; the previous image is removed only after success, and the
     * newly stored file is cleaned up if anything fails.
     */
    public function updatePlatformIdentity(Request $request, RecordAuditLog $recordAuditLog, NotifySuperAdmins $notify): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::SETTINGS_UPDATE);

        $validated = $request->validate([
            'platform_name' => ['required', 'string', 'max:255'],
            'logo' => ['nullable', 'file', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
            'current_password' => ['required', 'string'],
        ]);

        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(403);
        }

        $this->ensureCurrentPassword($request, $validated['current_password']);

        $disk = Storage::disk('public');
        $previousName = $this->get('app_name', (string) config('app.name'));
        $previousLogo = $this->get('company_logo');
        $newLogoPath = null;

        if ($request->hasFile('logo')) {
            $file = $request->file('logo');

            if (! $file instanceof UploadedFile) {
                return back()->withErrors(['logo' => 'The uploaded image is invalid.']);
            }

            $extension = strtolower((string) ($file->guessExtension() ?: $file->getClientOriginalExtension() ?: 'png'));

            if (! in_array($extension, ['png', 'jpg', 'jpeg', 'webp'], true)) {
                $extension = 'png';
            }

            $directory = 'platform-logo';
            $filename = Str::uuid()->toString().'.'.$extension;
            $stored = $disk->putFileAs($directory, $file, $filename);

            if ($stored === false) {
                return back()->withErrors(['logo' => 'The logo could not be stored. Your existing identity was preserved.']);
            }

            $newLogoPath = $directory.'/'.$filename;
        }

        try {
            DB::transaction(function () use ($actor, $validated, $newLogoPath, $previousName, $recordAuditLog, $request): void {
                $this->set('app_name', $validated['platform_name'], $actor);

                if ($newLogoPath !== null) {
                    $this->set('company_logo', $newLogoPath, $actor);
                }

                $recordAuditLog->fromRequest($request, 'platform.identity_updated', PlatformSetting::class, null, null, 'success', [
                    'previous_platform_name' => $previousName,
                    'new_platform_name' => $validated['platform_name'],
                    'logo_changed' => $newLogoPath !== null,
                    'updated_at' => now()->toIso8601String(),
                    'actor_email' => $actor->email,
                ]);
            });
        } catch (Throwable $exception) {
            if ($newLogoPath !== null) {
                try {
                    $disk->delete($newLogoPath);
                } catch (Throwable) {
                    // Best-effort cleanup of the file stored before the failure.
                }
            }

            throw $exception;
        }

        // Only remove the previous file after the new identity is committed.
        if ($newLogoPath !== null && is_string($previousLogo) && $previousLogo !== '' && $previousLogo !== $newLogoPath && $disk->exists($previousLogo)) {
            try {
                $disk->delete($previousLogo);
            } catch (Throwable) {
                // Old file cleanup is best-effort.
            }
        }

        $notify->adminActivity($actor, 'Platform identity changed', 'The platform name or logo was updated.');

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Platform identity updated.']);

        return to_route('super-admin.settings.edit');
    }

    /**
     * Get security settings (supported, non-secret).
     */
    public function security(Request $request): Response
    {
        Gate::authorize(SuperAdminPermissions::SETTINGS_VIEW);

        return Inertia::render('super-admin/settings/index', [
            'settings' => $this->generalSettings(),
            'security' => $this->securitySettings($request->user()),
            'notifications' => $this->notificationSettings(),
            'timezones' => $this->timezones(),
            'currencies' => $this->currencies(),
            'hasPersistentSettingsStore' => true,
            'canUpdateSettings' => Gate::allows(SuperAdminPermissions::SETTINGS_UPDATE),
        ]);
    }

    /**
     * Update supported security policy settings (password policy).
     */
    public function updateSecurity(Request $request, RecordAuditLog $recordAuditLog, NotifySuperAdmins $notify): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::SETTINGS_UPDATE);

        $validated = $request->validate([
            'password_min_length' => ['required', 'integer', 'min:8', 'max:128'],
            'password_require_uppercase' => ['required', 'boolean'],
            'password_require_lowercase' => ['required', 'boolean'],
            'password_require_number' => ['required', 'boolean'],
            'password_require_special' => ['required', 'boolean'],
        ]);

        $actor = $request->user();

        DB::transaction(function () use ($validated, $actor): void {
            $this->set('password_min_length', (string) $validated['password_min_length'], $actor);
            $this->set('password_require_uppercase', $validated['password_require_uppercase'] ? '1' : '0', $actor);
            $this->set('password_require_lowercase', $validated['password_require_lowercase'] ? '1' : '0', $actor);
            $this->set('password_require_number', $validated['password_require_number'] ? '1' : '0', $actor);
            $this->set('password_require_special', $validated['password_require_special'] ? '1' : '0', $actor);
        });

        $recordAuditLog->fromRequest($request, 'settings.security_policy.changed', PlatformSetting::class, null, null, 'success', [
            'keys' => array_keys($validated), // never secrets
        ]);

        $notify->adminActivity($actor, 'Security policy changed', 'Password policy settings were updated.');
        $notify->securityAlert($actor, 'Security policy changed', 'The password policy was updated on the platform.');

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Security settings saved.']);

        return to_route('super-admin.settings.edit');
    }

    /**
     * Change the authenticated Super Admin's own password.
     * Current password verified; new password hashed; session rotated; audited; rate-limited.
     */
    public function changePassword(PasswordUpdateRequest $request, RecordAuditLog $recordAuditLog, NotifySuperAdmins $notify): RedirectResponse
    {
        // Only authorized Super Admins reach here (route middleware + auth).
        $user = $request->user();

        // Re-verify current password securely (never compare plaintext).
        if (! Hash::check($request->string('current_password')->toString(), $user->password)) {
            return back()->withErrors(['current_password' => 'The current password is incorrect.']);
        }

        $user->update(['password' => Hash::make($request->string('password')->toString())]);

        // Rotate session + remember token; keep current session, invalidate others.
        $request->session()->regenerate();
        $user->forceFill(['remember_token' => Str::random(60)])->save();
        $this->clearOtherSessions($user, $request->session()->getId());

        // Record only that the password changed. Never log secrets.
        $recordAuditLog->fromRequest($request, 'settings.password.changed', User::class, $user->id, null, 'success', []);

        $notify->securityAlert($user, 'Password changed', 'Your password was successfully changed.');

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Password updated.']);

        return back();
    }

    /**
     * Force logout of other sessions for the authenticated Super Admin.
     */
    public function forceLogoutOtherSessions(Request $request, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::SETTINGS_UPDATE);

        $user = $request->user();
        $current = $request->session()->getId();

        $deleted = $this->clearOtherSessions($user, $current);

        $request->session()->regenerate();

        $recordAuditLog->fromRequest($request, 'settings.session.force_logout_others', User::class, $user->id, null, 'success', [
            'sessions_cleared' => $deleted,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Other sessions have been logged out.']);

        return back();
    }

    /**
     * Update supported notification preferences.
     */
    public function updateNotifications(Request $request, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::SETTINGS_UPDATE);

        $request->validate([
            'notifications.security_alerts' => ['required', 'boolean'],
            'notifications.admin_activity' => ['required', 'boolean'],
        ]);

        $actor = $request->user();

        $securityAlerts = $request->boolean('notifications.security_alerts');
        $adminActivity = $request->boolean('notifications.admin_activity');

        DB::transaction(function () use ($securityAlerts, $adminActivity, $actor): void {
            $this->set('notifications.security_alerts', $securityAlerts ? '1' : '0', $actor);
            $this->set('notifications.admin_activity', $adminActivity ? '1' : '0', $actor);
        });

        $recordAuditLog->fromRequest($request, 'settings.notification_preferences.changed', PlatformSetting::class, null, null, 'success', [
            'notifications.security_alerts' => $securityAlerts,
            'notifications.admin_activity' => $adminActivity,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Notification preferences saved.']);

        return to_route('super-admin.settings.edit');
    }

    // ---------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------

    /** @return array<string, mixed> */
    private function generalSettings(): array
    {
        return [
            // Keep original camelCase keys for backwards compatibility.
            'appName' => $this->get('app_name', (string) config('app.name')),
            'appUrl' => config('app.url'),
            'environment' => app()->environment(),
            'locale' => $this->get('locale', (string) config('app.locale')),
            'fallbackLocale' => $this->get('fallback_locale', (string) config('app.fallback_locale')),
            'timezone' => $this->get('timezone', (string) config('app.timezone')),
            'supportEmail' => $this->get('support_email'),
            'databaseConnection' => config('database.default'),
            'sessionDriver' => config('session.driver'),
            'cacheStore' => config('cache.default'),
            'queueConnection' => config('queue.default'),
            // New keys.
            'platformName' => $this->get('app_name', (string) config('app.name')),
            'companyName' => $this->get('company_name'),
            'companyEmail' => $this->get('company_email'),
            'contactNumber' => $this->get('contact_number'),
            'currency' => $this->get('currency', 'USD'),
            'companyLogoUrl' => $this->logoUrl(),
        ];
    }

    /** @return array<string, mixed> */
    private function securitySettings(?User $user): array
    {
        return [
            'passwordRules' => Password::defaults()->toPasswordRulesString(),
            'passwordPolicy' => $this->passwordPolicy(),
            'canManagePasskeys' => Features::canManagePasskeys(),
            'twoFactorEnabled' => Features::enabled(Features::twoFactorAuthentication()),
            'session' => [
                'driver' => config('session.driver'),
                'lifetime' => (int) config('session.lifetime'),
                'secure' => (bool) config('session.secure'),
                'encrypt' => (bool) config('session.encrypt'),
                'sameSite' => (string) config('session.same_site'),
                'currentSessionCount' => $user ? $this->sessionCount($user) : 0,
                // These are environment/server-level; not runtime-editable here.
                'lifetimeEnvKey' => 'SESSION_LIFETIME',
            ],
        ];
    }

    /** @return array<string, mixed> */
    private function passwordPolicy(): array
    {
        return [
            'password_min_length' => (int) ($this->get('password_min_length') ?? (app()->isProduction() ? 12 : 8)),
            'password_require_uppercase' => $this->flag('password_require_uppercase', app()->isProduction()),
            'password_require_lowercase' => $this->flag('password_require_lowercase', app()->isProduction()),
            'password_require_number' => $this->flag('password_require_number', app()->isProduction()),
            'password_require_special' => $this->flag('password_require_special', app()->isProduction()),
        ];
    }

    /** @return array<string, bool> */
    private function notificationSettings(): array
    {
        return [
            'security_alerts' => $this->flag('notifications.security_alerts', true),
            'admin_activity' => $this->flag('notifications.admin_activity', false),
        ];
    }

    /** @return array<int, string> */
    private function timezones(): array
    {
        return DateTimeZone::listIdentifiers(DateTimeZone::ALL);
    }

    /** @return array<int, array{code: string, label: string}> */
    private function currencies(): array
    {
        return [
            ['code' => 'USD', 'label' => 'US Dollar (USD)'],
            ['code' => 'EUR', 'label' => 'Euro (EUR)'],
            ['code' => 'GBP', 'label' => 'British Pound (GBP)'],
            ['code' => 'INR', 'label' => 'Indian Rupee (INR)'],
            ['code' => 'JPY', 'label' => 'Japanese Yen (JPY)'],
            ['code' => 'AUD', 'label' => 'Australian Dollar (AUD)'],
            ['code' => 'CAD', 'label' => 'Canadian Dollar (CAD)'],
            ['code' => 'CHF', 'label' => 'Swiss Franc (CHF)'],
            ['code' => 'CNY', 'label' => 'Chinese Yuan (CNY)'],
            ['code' => 'SGD', 'label' => 'Singapore Dollar (SGD)'],
            ['code' => 'AED', 'label' => 'UAE Dirham (AED)'],
            ['code' => 'BRL', 'label' => 'Brazilian Real (BRL)'],
            ['code' => 'ZAR', 'label' => 'South African Rand (ZAR)'],
        ];
    }

    private function logoUrl(): ?string
    {
        $path = $this->get('company_logo');

        if ($path === null || $path === '') {
            return null;
        }

        try {
            $disk = Storage::disk('public');

            if (! $disk->exists($path)) {
                return null;
            }

            return $disk->url($path);
        } catch (Throwable) {
            return null;
        }
    }

    private function sessionCount(User $user): int
    {
        try {
            if ((string) config('session.driver') !== 'database' || ! Schema::hasTable('sessions')) {
                return 0;
            }

            return DB::table('sessions')->where('user_id', $user->id)->count();
        } catch (Throwable) {
            return 0;
        }
    }

    private function clearOtherSessions(User $user, string $currentSessionId): int
    {
        try {
            if ((string) config('session.driver') !== 'database' || ! Schema::hasTable('sessions')) {
                return 0;
            }

            return DB::table('sessions')
                ->where('user_id', $user->id)
                ->where('id', '!=', $currentSessionId)
                ->delete();
        } catch (Throwable) {
            return 0;
        }
    }

    private function get(string $key, ?string $default = null): ?string
    {
        try {
            if (! $this->settingsTableExists()) {
                return $default;
            }

            return PlatformSetting::get($key, $default);
        } catch (Throwable) {
            return $default;
        }
    }

    private function set(string $key, ?string $value, ?User $actor = null): void
    {
        PlatformSetting::set($key, $value);
    }

    /**
     * Verify the authenticated Super Admin's current password.
     *
     * @throws ValidationException
     */
    private function ensureCurrentPassword(Request $request, string $password): void
    {
        $user = $request->user();

        if (! $user instanceof User || ! $user->isSuperAdmin() || ! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => 'The provided password is incorrect.',
            ]);
        }
    }

    private function flag(string $key, bool $default): bool
    {
        $value = $this->get($key);

        if ($value === null) {
            return $default;
        }

        return $value === '1' || $value === 'true';
    }

    private function settingsTableExists(): bool
    {
        try {
            return Schema::hasTable('platform_settings');
        } catch (Throwable) {
            return false;
        }
    }
}
