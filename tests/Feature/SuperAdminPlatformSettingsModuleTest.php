<?php

use App\Models\AuditLog;
use App\Models\PlatformSetting;
use App\Models\Role;
use App\Models\User;
use App\Notifications\AdminActivityNotification;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

function psAdmin(): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);

    $user = User::factory()->create([
        'password' => Hash::make('OldPassw0rd!23'),
        'email_verified_at' => now(),
    ]);
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

// ---------- Page + authorization ----------

test('super admin can view platform settings page', function () {
    $this->actingAs(psAdmin())
        ->get(route('super-admin.settings.edit'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('super-admin/settings/index')
            ->where('hasPersistentSettingsStore', true)
            ->where('canUpdateSettings', true)
            ->has('security')
            ->has('notifications')
            ->has('timezones')
            ->has('currencies')
            ->missing('settings.appKey'));
});

test('department admin cannot access platform settings', function () {
    $role = Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin']);
    $user = User::factory()->create(['email_verified_at' => now()]);
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    $this->actingAs($user->refresh())->get(route('super-admin.settings.edit'))->assertForbidden();
    $this->actingAs($user->refresh())->post(route('super-admin.settings.update'), ['app_name' => 'X'])->assertForbidden();
    $this->actingAs($user->refresh())->post(route('super-admin.settings.password.update'), [])->assertForbidden();
    $this->actingAs($user->refresh())->post(route('super-admin.settings.notifications.update'), [])->assertForbidden();
});

test('employee cannot access platform settings', function () {
    $user = User::factory()->create(['email_verified_at' => now()]);
    $user->forceFill(['status' => User::STATUS_ACTIVE])->save();

    $this->actingAs($user->refresh())->get(route('super-admin.settings.edit'))->assertForbidden();
    $this->actingAs($user->refresh())->post(route('super-admin.settings.security.update'), [])->assertForbidden();
});

test('guest is redirected to login', function () {
    $this->get(route('super-admin.settings.edit'))->assertRedirect(route('login'));
    $this->post(route('super-admin.settings.update'), [])->assertRedirect(route('login'));
});

// ---------- General settings ----------

test('general settings persist and are audited', function () {
    $admin = psAdmin();

    $this->actingAs($admin)->post(route('super-admin.settings.update'), [
        'app_name' => 'QuoteFlow Enterprise',
        'company_name' => 'Acme Ltd',
        'company_email' => 'info@acme.test',
        'contact_number' => '+44 20 7946 0958',
        'timezone' => 'Asia/Kolkata',
        'currency' => 'INR',
        'locale' => 'en',
        'fallback_locale' => 'en',
        'support_email' => 'help@acme.test',
        'current_password' => 'OldPassw0rd!23',
    ])->assertRedirect(route('super-admin.settings.edit'));

    expect(PlatformSetting::get('app_name'))->toBe('QuoteFlow Enterprise')
        ->and(PlatformSetting::get('company_name'))->toBe('Acme Ltd')
        ->and(PlatformSetting::get('company_email'))->toBe('info@acme.test')
        ->and(PlatformSetting::get('contact_number'))->toBe('+44 20 7946 0958')
        ->and(PlatformSetting::get('timezone'))->toBe('Asia/Kolkata')
        ->and(PlatformSetting::get('currency'))->toBe('INR')
        ->and(AuditLog::where('action', 'settings.updated')->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'settings.platform_name.changed')->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'settings.company_name.changed')->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'settings.company_email.changed')->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'settings.contact_number.changed')->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'settings.timezone.changed')->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'settings.currency.changed')->exists())->toBeTrue();
});

test('invalid general settings are rejected', function () {
    $this->actingAs(psAdmin())->post(route('super-admin.settings.update'), [
        'app_name' => '',
        'locale' => 'en',
        'fallback_locale' => 'en',
        'timezone' => 'Not/AZone',
        'company_email' => 'not-an-email',
        'currency' => 'NOTREAL',
    ])->assertSessionHasErrors(['app_name', 'timezone', 'company_email', 'currency']);
});

// ---------- Logo ----------

test('company logo upload stores safe generated file and audits', function () {
    Storage::fake('public');

    $file = UploadedFile::fake()->image('evil-name.png', 50, 50);

    $this->actingAs(psAdmin())->post(route('super-admin.settings.logo'), ['logo' => $file, 'current_password' => 'OldPassw0rd!23'])
        ->assertRedirect(route('super-admin.settings.edit'));

    $path = PlatformSetting::get('company_logo');
    expect($path)->not->toBeNull()
        ->and($path)->not->toBe('evil-name.png')
        ->and($path)->toStartWith('company-logo/')
        ->and(Storage::disk('public')->exists($path))->toBeTrue()
        ->and(AuditLog::where('action', 'settings.company_logo.changed')->exists())->toBeTrue();
});

test('invalid logo upload rejected and existing preserved', function () {
    Storage::fake('public');

    $admin = psAdmin();
    PlatformSetting::set('company_logo', 'company-logo/existing.png');
    Storage::disk('public')->put('company-logo/existing.png', 'x');

    // disallowed type
    $this->actingAs($admin)->post(route('super-admin.settings.logo'), [
        'logo' => UploadedFile::fake()->create('evil.svg', 10, 'image/svg+xml'),
        'current_password' => 'OldPassw0rd!23',
    ])->assertSessionHasErrors(['logo']);

    // too large (>2MB)
    $this->actingAs($admin)->post(route('super-admin.settings.logo'), [
        'logo' => UploadedFile::fake()->create('big.png', 3000, 'image/png'),
        'current_password' => 'OldPassw0rd!23',
    ])->assertSessionHasErrors(['logo']);

    expect(PlatformSetting::get('company_logo'))->toBe('company-logo/existing.png')
        ->and(Storage::disk('public')->exists('company-logo/existing.png'))->toBeTrue();
});

// ---------- Password change ----------

test('super admin can change own password with current password', function () {
    Mail::fake();
    $admin = psAdmin();

    $this->actingAs($admin)->post(route('super-admin.settings.password.update'), [
        'current_password' => 'OldPassw0rd!23',
        'password' => 'NewPassw0rd!45',
        'password_confirmation' => 'NewPassw0rd!45',
    ])->assertRedirect();

    expect(Hash::check('NewPassw0rd!45', $admin->refresh()->password))->toBeTrue()
        ->and(AuditLog::where('action', 'settings.password.changed')->exists())->toBeTrue();

    // secrets never logged
    $log = AuditLog::where('action', 'settings.password.changed')->first();
    expect(json_encode($log->metadata))->not->toContain('NewPassw0rd!45')->not->toContain('OldPassw0rd!23');
});

test('incorrect current password is rejected and nothing changes', function () {
    $admin = psAdmin();
    $before = $admin->password;

    $this->actingAs($admin)->post(route('super-admin.settings.password.update'), [
        'current_password' => 'wrong-password',
        'password' => 'NewPassw0rd!45',
        'password_confirmation' => 'NewPassw0rd!45',
    ])->assertSessionHasErrors(['current_password']);

    expect($admin->refresh()->password)->toBe($before)
        ->and(AuditLog::where('action', 'settings.password.changed')->exists())->toBeFalse();
});

test('password confirmation must match', function () {
    $admin = psAdmin();

    $this->actingAs($admin)->post(route('super-admin.settings.password.update'), [
        'current_password' => 'OldPassw0rd!23',
        'password' => 'NewPassw0rd!45',
        'password_confirmation' => 'Different!45',
    ])->assertSessionHasErrors(['password']);
});

// ---------- Password policy ----------

test('password policy settings persist and are audited', function () {
    $this->actingAs(psAdmin())->post(route('super-admin.settings.security.update'), [
        'password_min_length' => 16,
        'password_require_uppercase' => true,
        'password_require_lowercase' => true,
        'password_require_number' => true,
        'password_require_special' => true,
    ])->assertRedirect(route('super-admin.settings.edit'));

    expect(PlatformSetting::get('password_min_length'))->toBe('16')
        ->and(PlatformSetting::get('password_require_special'))->toBe('1')
        ->and(AuditLog::where('action', 'settings.security_policy.changed')->exists())->toBeTrue();
});

test('weakening policy is bounded server side', function () {
    $this->actingAs(psAdmin())->post(route('super-admin.settings.security.update'), [
        'password_min_length' => 1, // below allowed minimum
        'password_require_uppercase' => false,
        'password_require_lowercase' => false,
        'password_require_number' => false,
        'password_require_special' => false,
    ])->assertSessionHasErrors(['password_min_length']);
});

// ---------- Session security ----------

test('force logout other sessions clears other sessions', function () {
    config(['session.driver' => 'database']);
    $admin = psAdmin();

    // create current + other sessions
    $current = Str::random(40);
    DB::table('sessions')->insert([
        ['id' => $current, 'user_id' => $admin->id, 'ip_address' => '127.0.0.1', 'user_agent' => 't', 'payload' => 'x', 'last_activity' => time()],
        ['id' => Str::random(40), 'user_id' => $admin->id, 'ip_address' => '127.0.0.1', 'user_agent' => 't', 'payload' => 'x', 'last_activity' => time()],
    ]);

    $this->actingAs($admin)
        ->withSession(['_token' => 'x'])
        ->post(route('super-admin.settings.session.force-logout'))
        ->assertRedirect();

    // current session id differs after regeneration; other sessions for user removed
    expect(DB::table('sessions')->where('user_id', $admin->id)->count())->toBeLessThanOrEqual(1)
        ->and(AuditLog::where('action', 'settings.session.force_logout_others')->exists())->toBeTrue();
});

// ---------- Notifications ----------

test('notification preferences persist and are audited', function () {
    $this->actingAs(psAdmin())->post(route('super-admin.settings.notifications.update'), [
        'notifications' => ['security_alerts' => false, 'admin_activity' => true],
    ])->assertRedirect(route('super-admin.settings.edit'));

    expect(PlatformSetting::get('notifications.security_alerts'))->toBe('0')
        ->and(PlatformSetting::get('notifications.admin_activity'))->toBe('1')
        ->and(AuditLog::where('action', 'settings.notification_preferences.changed')->exists())->toBeTrue();
});

test('admin activity notification sent to other super admins when enabled', function () {
    Notification::fake();

    $admin1 = psAdmin();
    $admin2 = psAdmin();

    PlatformSetting::set('notifications.admin_activity', '1');

    $this->actingAs($admin1)->post(route('super-admin.settings.update'), [
        'app_name' => 'Changed Name',
        'locale' => 'en',
        'fallback_locale' => 'en',
        'timezone' => 'UTC',
        'current_password' => 'OldPassw0rd!23',
    ]);

    Notification::assertSentTo($admin2, AdminActivityNotification::class);
});

// ---------- Audit safety ----------

test('audit logs never contain secrets', function () {
    Mail::fake();
    $admin = psAdmin();

    $this->actingAs($admin)->post(route('super-admin.settings.password.update'), [
        'current_password' => 'OldPassw0rd!23',
        'password' => 'SuperSecret!999',
        'password_confirmation' => 'SuperSecret!999',
    ]);

    $all = json_encode(AuditLog::all()->toArray());
    expect($all)->not->toContain('SuperSecret!999')->not->toContain('OldPassw0rd!23');
});
