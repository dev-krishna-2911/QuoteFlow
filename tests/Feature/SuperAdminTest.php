<?php

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Laravel\Prompts\Prompt;

function superAdmin(): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);

    $user = User::factory()->create();
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

test('guests cannot access the super admin module', function () {
    $this->get(route('super-admin.dashboard'))->assertRedirect(route('login'));
});

test('ordinary users cannot access the super admin module', function () {
    $this->actingAs(User::factory()->create())
        ->get(route('super-admin.dashboard'))
        ->assertForbidden();
});

test('department admins cannot access the super admin module', function () {
    $deptAdminRole = Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin']);
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $user = User::factory()->create();
    $user->forceFill(['role_id' => null])->save();
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $deptAdminRole->id, 'status' => 'active']);

    $this->actingAs($user)->get(route('super-admin.dashboard'))->assertForbidden();
});

test('super admin can view the dashboard with real stats', function () {
    $admin = superAdmin();
    Department::create(['name' => 'Sales', 'code' => 'SALES', 'status' => Department::STATUS_ACTIVE]);

    $this->actingAs($admin)
        ->get(route('super-admin.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('super-admin/dashboard')
            ->where('stats.totalDepartments', 1)
            ->where('stats.activeDepartments', 1)
            ->where('stats.superAdmins', 1)
            ->where('stats.hasQuotationData', false)
            ->where('stats.quotations', null));
});

test('super admin can create a department and an audit record is written', function () {
    $admin = superAdmin();

    $this->actingAs($admin)
        ->post(route('super-admin.departments.store'), [
            'name' => 'Engineering',
            'code' => 'ENG',
            'description' => 'Build things',
            'status' => Department::STATUS_ACTIVE,
        ])
        ->assertRedirect();

    $department = Department::where('code', 'ENG')->first();
    expect($department)->not->toBeNull()
        ->and($department->name)->toBe('Engineering');

    expect(AuditLog::where('action', 'department.created')->where('target_id', $department->id)->exists())->toBeTrue();
});

test('department code must be unique', function () {
    $admin = superAdmin();
    Department::create(['name' => 'A', 'code' => 'ENG', 'status' => Department::STATUS_ACTIVE]);

    $this->actingAs($admin)
        ->post(route('super-admin.departments.store'), ['name' => 'B', 'code' => 'ENG', 'status' => Department::STATUS_ACTIVE])
        ->assertSessionHasErrors('code');
});

test('deactivating a department preserves data, memberships, and entitlements', function () {
    $admin = superAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $member = User::factory()->create();
    DepartmentMembership::create(['user_id' => $member->id, 'department_id' => $department->id, 'status' => 'active']);
    app(FeatureEntitlementService::class)->setEnabled($department, 'csv_import', true, $admin);

    $this->actingAs($admin)->post(route('super-admin.departments.deactivate', $department->id))->assertRedirect();

    $department->refresh();
    expect($department->status)->toBe(Department::STATUS_INACTIVE)
        ->and($department->memberships()->count())->toBe(1)
        ->and($department->featureEntitlements()->whereIn('feature', Feature::storageVariants(Feature::CSV_IMPORT))->where('enabled', true)->exists())->toBeTrue()
        ->and($department->featureEntitlements()->whereIn('feature', Feature::storageVariants(Feature::DEPARTMENT_ACTIVE))->where('enabled', false)->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'department.deactivated')->exists())->toBeTrue();
});

test('super admin can assign a department admin reusing an existing user without duplicate membership', function () {
    $admin = superAdmin();
    $deptAdminRole = Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin']);
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $user = User::factory()->create();

    $payload = ['department_id' => $department->id, 'user_id' => $user->id];

    $this->actingAs($admin)->post(route('super-admin.admins.store'), $payload)->assertRedirect();
    $this->actingAs($admin)->post(route('super-admin.admins.store'), $payload)->assertRedirect();

    expect(User::where('email', $user->email)->count())->toBe(1)
        ->and(DepartmentMembership::where('user_id', $user->id)->where('department_id', $department->id)->count())->toBe(1)
        ->and(DepartmentMembership::where('user_id', $user->id)->where('role_id', $deptAdminRole->id)->exists())->toBeTrue()
        // Super Admin assignment must not leak to a Department Admin.
        ->and($user->refresh()->isSuperAdmin())->toBeFalse();
});

test('assigning a department admin to an inactive department is rejected', function () {
    $admin = superAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_INACTIVE]);
    $user = User::factory()->create();

    $this->actingAs($admin)
        ->post(route('super-admin.admins.store'), ['department_id' => $department->id, 'user_id' => $user->id])
        ->assertSessionHasErrors('department_id');

    expect(DepartmentMembership::count())->toBe(0);
});

test('feature entitlements can be enabled and disabled and are audited', function () {
    $admin = superAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);

    $this->actingAs($admin)->put(route('super-admin.features.update'), ['department_id' => $department->id, 'feature' => 'csv_import', 'enabled' => true])->assertRedirect();
    expect(app(FeatureEntitlementService::class)->enabled($department->refresh(), 'csv_import'))->toBeTrue();

    $this->actingAs($admin)->put(route('super-admin.features.update'), ['department_id' => $department->id, 'feature' => 'csv_import', 'enabled' => false])->assertRedirect();
    expect(app(FeatureEntitlementService::class)->enabled($department->refresh(), 'csv_import'))->toBeFalse();

    expect(AuditLog::where('action', 'feature.enabled')->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'feature.disabled')->exists())->toBeTrue()
        ->and($department->featureEntitlements()->count())->toBe(1); // preserved, toggled
});

test('feature service blocks disabled features and non-members', function () {
    $admin = superAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $service = app(FeatureEntitlementService::class);

    expect($service->userCanUse($admin, $department, 'csv_import'))->toBeFalse();

    $service->setEnabled($department, 'csv_import', true, $admin);
    expect($service->userCanUse($admin, $department, 'csv_import'))->toBeTrue();

    $outsider = User::factory()->create();
    expect($service->userCanUse($outsider, $department, 'csv_import'))->toBeFalse();
});

test('audit logs cannot be updated and secrets are not logged', function () {
    $admin = superAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);

    app(RecordAuditLog::class)(
        'test.action',
        $admin,
        Department::class,
        $department->id,
        $department->id,
        'success',
        ['password' => 'supersecret', 'name' => 'ok'],
    );

    $log = AuditLog::latest('id')->first();
    expect($log->metadata['password'])->toBe('[redacted]')
        ->and($log->metadata['name'])->toBe('ok');

    // Records cannot be edited; deletion requires the current password.
    $this->actingAs($admin)->put(route('super-admin.audit.show', $log->id), ['action' => 'x'])->assertMethodNotAllowed();
    $this->actingAs($admin)->delete(route('super-admin.audit.destroy', $log->id))->assertSessionHasErrors('current_password');
    expect(AuditLog::whereKey($log->id)->exists())->toBeTrue();
});

test('super-admin:create promotes an existing user idempotently without storing a password', function () {
    $user = User::factory()->create(['email' => 'boss@example.com', 'name' => 'Boss']);
    Prompt::fake([]);
    $originalHash = $user->password;

    $this->artisan('super-admin:create', ['--name' => 'Boss', '--email' => 'boss@example.com'])
        ->expectsConfirmation('User boss@example.com exists. Promote to Super Admin?', 'yes')
        ->assertSuccessful();

    // Second run: already a Super Admin, no confirmation needed, no duplicates.
    $this->artisan('super-admin:create', ['--name' => 'Boss', '--email' => 'boss@example.com'])
        ->assertSuccessful();

    $user->refresh();
    expect($user->isSuperAdmin())->toBeTrue()
        ->and($user->password)->toBe($originalHash)
        ->and(User::where('email', 'boss@example.com')->count())->toBe(1)
        ->and(Role::where('slug', Role::SUPER_ADMIN)->count())->toBe(1);

    $role = Role::where('slug', Role::SUPER_ADMIN)->first();
    expect($role->permissions()->where('slug', SuperAdminPermissions::DASHBOARD_VIEW)->exists())->toBeTrue();
    expect(AuditLog::where('action', 'super_admin.created')->count())->toBe(2);
});
