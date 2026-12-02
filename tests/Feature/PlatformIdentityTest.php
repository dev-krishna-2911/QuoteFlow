<?php

use App\Actions\SuperAdmin\RecordAuditLog;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\PlatformSetting;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;

function platformIdentityAdmin(string $password = 'password'): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);

    $user = User::factory()->create([
        'password' => Hash::make($password),
        'email_verified_at' => now(),
    ]);
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

function platformIdentityMember(string $roleSlug, string $roleName, Department $department): User
{
    $role = Role::firstOrCreate(['slug' => $roleSlug], ['name' => $roleName]);

    $user = User::factory()->create([
        'password' => Hash::make('password'),
        'email_verified_at' => now(),
    ]);
    $user->forceFill(['role_id' => null, 'status' => User::STATUS_ACTIVE])->save();

    DepartmentMembership::create([
        'user_id' => $user->id,
        'department_id' => $department->id,
        'role_id' => $role->id,
        'status' => DepartmentMembership::STATUS_ACTIVE,
    ]);

    return $user->refresh();
}

function platformIdentityDepartment(): Department
{
    return Department::create([
        'name' => 'Platform Identity Dept',
        'code' => 'IDENT',
        'status' => Department::STATUS_ACTIVE,
    ]);
}

test('super admin can update the platform name with the correct password and the change is audited', function () {
    Storage::fake('public');

    $admin = platformIdentityAdmin();
    PlatformSetting::set('app_name', 'Old Platform');

    $this->actingAs($admin)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'New Platform',
            'current_password' => 'password',
        ])
        ->assertRedirect(route('super-admin.settings.edit'));

    expect(PlatformSetting::get('app_name'))->toBe('New Platform')
        ->and(DB::table('platform_settings')->where('key', 'app_name')->value('value'))->toBe('New Platform');

    $event = AuditLog::where('action', 'platform.identity_updated')->latest('id')->first();

    expect($event)->not->toBeNull()
        ->and($event->actor_id)->toBe($admin->id)
        ->and($event->actor_label)->toBe($admin->name)
        ->and($event->result)->toBe(AuditLog::RESULT_SUCCESS)
        ->and($event->ip_address)->toBe('127.0.0.1')
        ->and($event->metadata['previous_platform_name'])->toBe('Old Platform')
        ->and($event->metadata['new_platform_name'])->toBe('New Platform')
        ->and($event->metadata['logo_changed'])->toBeFalse()
        ->and($event->metadata['actor_email'])->toBe($admin->email)
        ->and($event->metadata['updated_at'])->not->toBeNull();

    // The password is never persisted or exposed.
    expect(json_encode($event->metadata))->not->toContain('password')
        ->and(json_encode($event->metadata))->not->toContain($admin->password);
});

test('super admin can upload and replace the platform logo and the path persists', function () {
    Storage::fake('public');

    $admin = platformIdentityAdmin();
    PlatformSetting::set('app_name', 'Logo Platform');
    PlatformSetting::set('company_logo', 'platform-logo/old.png');
    Storage::disk('public')->put('platform-logo/old.png', 'old-image');

    $file = UploadedFile::fake()->image('new-logo.png', 100, 100);

    $this->actingAs($admin)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'Logo Platform',
            'logo' => $file,
            'current_password' => 'password',
        ])
        ->assertRedirect(route('super-admin.settings.edit'));

    $path = PlatformSetting::get('company_logo');

    expect($path)->not->toBeNull()
        ->and($path)->not->toBe('platform-logo/old.png')
        ->and($path)->toStartWith('platform-logo/')
        ->and(DB::table('platform_settings')->where('key', 'company_logo')->value('value'))->toBe($path)
        ->and(Storage::disk('public')->exists($path))->toBeTrue()
        ->and(Storage::disk('public')->url($path))->toContain($path)
        ->and(Storage::disk('public')->exists('platform-logo/old.png'))->toBeFalse();

    $event = AuditLog::where('action', 'platform.identity_updated')->latest('id')->first();

    expect($event->metadata['logo_changed'])->toBeTrue()
        ->and(json_encode($event->metadata))->not->toContain('password');
});

test('incorrect password prevents platform identity changes', function () {
    Storage::fake('public');

    $admin = platformIdentityAdmin();
    PlatformSetting::set('app_name', 'Keep This Name');
    PlatformSetting::set('company_logo', 'platform-logo/keep.png');
    Storage::disk('public')->put('platform-logo/keep.png', 'keep-image');

    $this->actingAs($admin)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'Should Not Change',
            'logo' => UploadedFile::fake()->image('new.png', 50, 50),
            'current_password' => 'wrong-password',
        ])
        ->assertSessionHasErrors('current_password');

    expect(PlatformSetting::get('app_name'))->toBe('Keep This Name')
        ->and(PlatformSetting::get('company_logo'))->toBe('platform-logo/keep.png')
        ->and(Storage::disk('public')->exists('platform-logo/keep.png'))->toBeTrue()
        ->and(Storage::disk('public')->allFiles('platform-logo'))->toBe(['platform-logo/keep.png'])
        ->and(AuditLog::where('action', 'platform.identity_updated')->exists())->toBeFalse();
});

test('missing password prevents platform identity changes', function () {
    Storage::fake('public');

    $admin = platformIdentityAdmin();
    PlatformSetting::set('app_name', 'Keep This Name');

    $this->actingAs($admin)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'Should Not Change',
        ])
        ->assertSessionHasErrors('current_password');

    expect(PlatformSetting::get('app_name'))->toBe('Keep This Name')
        ->and(AuditLog::where('action', 'platform.identity_updated')->exists())->toBeFalse();
});

test('guest cannot update the global platform identity', function () {
    $this->post(route('super-admin.settings.platform-identity.update'), [
        'platform_name' => 'Guest Attempt',
        'current_password' => 'password',
    ])->assertRedirect(route('login'));

    expect(PlatformSetting::get('app_name'))->not->toBe('Guest Attempt');
});

test('department admin cannot update the global platform identity', function () {
    $department = platformIdentityDepartment();
    $departmentAdmin = platformIdentityMember(Role::DEPARTMENT_ADMIN, 'Department Admin', $department);

    $this->actingAs($departmentAdmin)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'Department Attempt',
            'current_password' => 'password',
        ])
        ->assertForbidden();

    expect(PlatformSetting::get('app_name'))->not->toBe('Department Attempt');
});

test('sales executive cannot update the global platform identity', function () {
    $department = platformIdentityDepartment();
    $salesExecutive = platformIdentityMember(Role::SALES_EXECUTIVE, 'Sales Executive', $department);

    $this->actingAs($salesExecutive)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'Sales Attempt',
            'current_password' => 'password',
        ])
        ->assertForbidden();

    expect(PlatformSetting::get('app_name'))->not->toBe('Sales Attempt');
});

test('invalid image uploads are rejected without changing the current identity', function () {
    Storage::fake('public');

    $admin = platformIdentityAdmin();
    PlatformSetting::set('app_name', 'Stable Name');
    PlatformSetting::set('company_logo', 'platform-logo/stable.png');
    Storage::disk('public')->put('platform-logo/stable.png', 'stable-image');

    // SVG is intentionally not accepted.
    $this->actingAs($admin)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'Changed Name',
            'logo' => UploadedFile::fake()->create('evil.svg', 10, 'image/svg+xml'),
            'current_password' => 'password',
        ])
        ->assertSessionHasErrors('logo');

    // A non-image payload with an image extension is also rejected.
    $this->actingAs($admin)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'Changed Name',
            'logo' => UploadedFile::fake()->create('notes.txt', 10, 'text/plain'),
            'current_password' => 'password',
        ])
        ->assertSessionHasErrors('logo');

    expect(PlatformSetting::get('app_name'))->toBe('Stable Name')
        ->and(PlatformSetting::get('company_logo'))->toBe('platform-logo/stable.png')
        ->and(Storage::disk('public')->exists('platform-logo/stable.png'))->toBeTrue()
        ->and(AuditLog::where('action', 'platform.identity_updated')->exists())->toBeFalse();
});

test('oversized image uploads are rejected without changing the current identity', function () {
    Storage::fake('public');

    $admin = platformIdentityAdmin();
    PlatformSetting::set('app_name', 'Stable Name');

    $this->actingAs($admin)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'Changed Name',
            'logo' => UploadedFile::fake()->create('big.png', 3000, 'image/png'),
            'current_password' => 'password',
        ])
        ->assertSessionHasErrors('logo');

    expect(PlatformSetting::get('app_name'))->toBe('Stable Name')
        ->and(AuditLog::where('action', 'platform.identity_updated')->exists())->toBeFalse();
});

test('updated identity is shared with super admin, department admin and sales executive layouts', function () {
    Storage::fake('public');

    $admin = platformIdentityAdmin();
    $file = UploadedFile::fake()->image('shared-logo.png', 80, 80);

    $this->actingAs($admin)
        ->post(route('super-admin.settings.platform-identity.update'), [
            'platform_name' => 'Shared Platform',
            'logo' => $file,
            'current_password' => 'password',
        ])
        ->assertRedirect(route('super-admin.settings.edit'));

    $path = PlatformSetting::get('company_logo');
    $expectedLogoUrl = Storage::disk('public')->url((string) $path);

    // Super Admin layout props.
    $this->actingAs($admin)
        ->get(route('super-admin.settings.edit'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('name', 'Shared Platform')
            ->where('logoUrl', $expectedLogoUrl));

    // Department Admin layout props.
    $department = platformIdentityDepartment();
    $departmentAdmin = platformIdentityMember(Role::DEPARTMENT_ADMIN, 'Department Admin', $department);

    $this->actingAs($departmentAdmin)
        ->get(route('department-admin.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('name', 'Shared Platform')
            ->where('logoUrl', $expectedLogoUrl));

    // Sales Executive layout props.
    $salesExecutive = platformIdentityMember(Role::SALES_EXECUTIVE, 'Sales Executive', $department);

    $this->actingAs($salesExecutive)
        ->get(route('sales-executive.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('name', 'Shared Platform')
            ->where('logoUrl', $expectedLogoUrl));
});

test('an audit failure rolls back the platform identity update without false success', function () {
    Storage::fake('public');

    $admin = platformIdentityAdmin();
    PlatformSetting::set('app_name', 'Stable Name');
    PlatformSetting::set('company_logo', 'platform-logo/stable.png');
    Storage::disk('public')->put('platform-logo/stable.png', 'stable-image');

    $mock = Mockery::mock(RecordAuditLog::class);
    $mock->shouldReceive('fromRequest')->once()->andThrow(new RuntimeException('audit unavailable'));
    $this->app->instance(RecordAuditLog::class, $mock);

    $this->withoutExceptionHandling();

    try {
        $this->actingAs($admin)
            ->post(route('super-admin.settings.platform-identity.update'), [
                'platform_name' => 'Broken Update',
                'logo' => UploadedFile::fake()->image('new.png', 50, 50),
                'current_password' => 'password',
            ]);

        expect(false)->toBeTrue('The platform identity update should have failed.');
    } catch (RuntimeException $exception) {
        expect($exception->getMessage())->toBe('audit unavailable');
    }

    expect(PlatformSetting::get('app_name'))->toBe('Stable Name')
        ->and(PlatformSetting::get('company_logo'))->toBe('platform-logo/stable.png')
        ->and(Storage::disk('public')->exists('platform-logo/stable.png'))->toBeTrue()
        ->and(Storage::disk('public')->allFiles('platform-logo'))->toBe(['platform-logo/stable.png'])
        ->and(AuditLog::where('action', 'platform.identity_updated')->exists())->toBeFalse();
});

test('legacy general settings cannot change the platform name without the current password', function () {
    $admin = platformIdentityAdmin();
    PlatformSetting::set('app_name', 'Legacy Name');

    $this->actingAs($admin)
        ->post(route('super-admin.settings.update'), [
            'app_name' => 'Bypass Attempt',
            'locale' => 'en',
            'fallback_locale' => 'en',
            'timezone' => 'UTC',
        ])
        ->assertSessionHasErrors('current_password');

    expect(PlatformSetting::get('app_name'))->toBe('Legacy Name');
});
