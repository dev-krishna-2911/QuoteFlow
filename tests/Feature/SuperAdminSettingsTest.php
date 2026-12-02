<?php

use App\Models\AuditLog;
use App\Models\PlatformSetting;
use App\Models\Role;
use App\Models\User;

function settingsAdmin(): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);

    $user = User::factory()->create();
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

test('super admin can view platform settings without secrets', function () {
    $this->actingAs(settingsAdmin())
        ->get(route('super-admin.settings.edit'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('super-admin/settings/index')
            ->where('hasPersistentSettingsStore', true)
            ->where('canUpdateSettings', true)
            ->missing('settings.appKey'));
});

test('super admin can save non-secret platform settings and it is audited', function () {
    $admin = settingsAdmin();

    $this->actingAs($admin)
        ->post(route('super-admin.settings.update'), [
            'app_name' => 'QuoteFlow Pro',
            'locale' => 'en',
            'fallback_locale' => 'en',
            'timezone' => 'UTC',
            'support_email' => 'help@example.com',
            'current_password' => 'password',
        ])
        ->assertRedirect(route('super-admin.settings.edit'));

    expect(PlatformSetting::get('app_name'))->toBe('QuoteFlow Pro')
        ->and(PlatformSetting::get('support_email'))->toBe('help@example.com')
        ->and(AuditLog::where('action', 'settings.updated')->exists())->toBeTrue();

    // settings must never store secrets
    expect(AuditLog::where('action', 'settings.updated')->first()->metadata)->not->toHaveKey('app_key');
});

test('platform settings require valid input', function () {
    $this->actingAs(settingsAdmin())
        ->post(route('super-admin.settings.update'), [
            'app_name' => '',
            'locale' => 'en',
            'fallback_locale' => 'en',
            'timezone' => 'UTC',
            'support_email' => 'not-an-email',
        ])
        ->assertSessionHasErrors(['app_name', 'support_email']);
});

test('non super admin cannot save platform settings', function () {
    $this->actingAs(User::factory()->create())
        ->post(route('super-admin.settings.update'), [
            'app_name' => 'X',
            'locale' => 'en',
            'fallback_locale' => 'en',
            'timezone' => 'UTC',
        ])
        ->assertForbidden();
});

test('guest cannot save platform settings', function () {
    $this->post(route('super-admin.settings.update'), ['app_name' => 'X'])
        ->assertRedirect(route('login'));
});
