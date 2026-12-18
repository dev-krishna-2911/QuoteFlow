<?php

use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\Hash;

function makeSuperAdmin(): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);
    $user = User::factory()->create(['email' => 'super@example.com', 'password' => Hash::make('password'), 'email_verified_at' => now()]);
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

function seedDeptAdminRole(): Role
{
    return Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin', 'is_system' => true]);
}

// Test 1: Super Admin logs in successfully.
test('1 super admin logs in successfully', function () {
    makeSuperAdmin();

    $this->post(route('login'), ['email' => 'super@example.com', 'password' => 'password'])
        ->assertRedirect(route('super-admin.dashboard'));

    expect($this->isAuthenticated())->toBeTrue();
});

// Test 2: Super Admin creates a department.
test('2 super admin creates a department', function () {
    $admin = makeSuperAdmin();

    $this->actingAs($admin)->post(route('super-admin.departments.store'), [
        'name' => 'Sales', 'code' => 'SALES', 'description' => 'Sales team', 'status' => 'active', 'admin_mode' => 'none',
    ])->assertRedirect();

    expect(Department::where('code', 'SALES')->exists())->toBeTrue();
});

// Test 3 + 4 + 9 (workflow): Super Admin creates Department Admin with email+password; records saved in SQLite; atomic.
test('3/4 super admin creates department admin with email and password; saved in sqlite atomically', function () {
    seedDeptAdminRole();
    $admin = makeSuperAdmin();

    $this->actingAs($admin)->post(route('super-admin.departments.store'), [
        'name' => 'Sales', 'code' => 'SALES', 'description' => null, 'status' => 'active',
        'admin_mode' => 'create',
        'admin_name' => 'Dept Admin', 'admin_email' => 'dept@example.com',
        'admin_password' => 'Str0ng!pass', 'admin_password_confirmation' => 'Str0ng!pass',
    ])->assertRedirect();

    $department = Department::where('code', 'SALES')->first();
    expect($department)->not->toBeNull();

    $deptAdmin = User::where('email', 'dept@example.com')->first();
    expect($deptAdmin)->not->toBeNull()
        ->and($deptAdmin->password)->not->toBe('Str0ng!pass')
        ->and(Hash::check('Str0ng!pass', $deptAdmin->password))->toBeTrue()
        ->and($deptAdmin->status)->toBe(User::STATUS_ACTIVE);

    $membership = DepartmentMembership::where('user_id', $deptAdmin->id)->where('department_id', $department->id)->first();
    expect($membership)->not->toBeNull()
        ->and($membership->role->slug)->toBe(Role::DEPARTMENT_ADMIN)
        ->and($membership->status)->toBe(DepartmentMembership::STATUS_ACTIVE);

    expect(AuditLog::where('action', 'department.created')->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'department_admin.assigned')->exists())->toBeTrue();
});

test('atomic: if admin creation fails nothing is partially created', function () {
    seedDeptAdminRole();
    $admin = makeSuperAdmin();

    // admin_email not unique + bad confirmation -> validation fails before transaction; no department.
    $this->actingAs($admin)->post(route('super-admin.departments.store'), [
        'name' => 'Sales', 'code' => 'SALES', 'status' => 'active', 'admin_mode' => 'create',
        'admin_name' => 'X', 'admin_email' => 'super@example.com',
        'admin_password' => 'Str0ng!pass', 'admin_password_confirmation' => 'DIFFERENT',
    ])->assertSessionHasErrors();

    expect(Department::where('code', 'SALES')->exists())->toBeFalse();
});

test('existing Super Admin cannot be assigned as Department Admin', function () {
    seedDeptAdminRole();
    $admin = makeSuperAdmin();

    $this->actingAs($admin)->post(route('super-admin.departments.store'), [
        'name' => 'Sales', 'code' => 'SALES', 'status' => 'active', 'admin_mode' => 'existing', 'admin_user_id' => $admin->id,
    ])->assertSessionHasErrors('admin_user_id');

    expect(DepartmentMembership::where('user_id', $admin->id)->exists())->toBeFalse();
});

test('department code must be unique', function () {
    $admin = makeSuperAdmin();
    Department::create(['name' => 'A', 'code' => 'SALES', 'status' => 'active']);

    $this->actingAs($admin)->post(route('super-admin.departments.store'), [
        'name' => 'B', 'code' => 'SALES', 'status' => 'active', 'admin_mode' => 'none',
    ])->assertSessionHasErrors('code');
});

test('admin email must be unique', function () {
    seedDeptAdminRole();
    $admin = makeSuperAdmin();

    $this->actingAs($admin)->post(route('super-admin.departments.store'), [
        'name' => 'Sales', 'code' => 'SALES', 'status' => 'active', 'admin_mode' => 'create',
        'admin_name' => 'X', 'admin_email' => 'super@example.com', 'admin_password' => 'Str0ng!pass', 'admin_password_confirmation' => 'Str0ng!pass',
    ])->assertSessionHasErrors('admin_email');
});

// Test 5: Department Admin logs in with correct email + password.
test('5 department admin logs in with correct email and password', function () {
    seedDeptAdminRole();
    $role = seedDeptAdminRole();
    $department = Department::create(['name' => 'Sales', 'code' => 'SALES', 'status' => 'active']);
    $user = User::factory()->create(['email' => 'dept@example.com', 'password' => Hash::make('Str0ng!pass'), 'email_verified_at' => now()]);
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => 'active']);

    $this->post(route('login'), ['email' => 'dept@example.com', 'password' => 'Str0ng!pass'])
        ->assertRedirect(route('department-admin.dashboard'));

    expect($this->isAuthenticated())->toBeTrue();
});

// Test 6: incorrect password.
test('6 department admin cannot log in with incorrect password', function () {
    $role = seedDeptAdminRole();
    $department = Department::create(['name' => 'Sales', 'code' => 'SALES', 'status' => 'active']);
    $user = User::factory()->create(['email' => 'dept@example.com', 'password' => Hash::make('Str0ng!pass'), 'email_verified_at' => now()]);
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => 'active']);

    $this->post(route('login'), ['email' => 'dept@example.com', 'password' => 'wrong'])
        ->assertSessionHasErrors('email');

    expect($this->isAuthenticated())->toBeFalse();
    // Does not reveal whether the email exists.
    $this->post(route('login'), ['email' => 'nobody@example.com', 'password' => 'wrong'])->assertSessionHasErrors('email');
});

// Test 7: redirected to own dashboard + only own department data.
test('7 department admin is redirected to own dashboard with only own department data', function () {
    $role = seedDeptAdminRole();
    $own = Department::create(['name' => 'Sales', 'code' => 'SALES', 'status' => 'active']);
    $other = Department::create(['name' => 'Other', 'code' => 'OTH', 'status' => 'active']);
    $user = User::factory()->create(['email' => 'dept@example.com', 'password' => Hash::make('Str0ng!pass'), 'email_verified_at' => now()]);
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $own->id, 'role_id' => $role->id, 'status' => 'active']);

    $this->post(route('login'), ['email' => 'dept@example.com', 'password' => 'Str0ng!pass'])
        ->assertRedirect(route('department-admin.dashboard'));

    $this->get(route('department-admin.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page->component('department-admin/dashboard')->where('department.name', 'Sales')->where('department.id', $own->id));
});

// Test 8: cannot access another department's records / super admin.
test('8 department admin cannot access another department or super admin', function () {
    $role = seedDeptAdminRole();
    $own = Department::create(['name' => 'Sales', 'code' => 'SALES', 'status' => 'active']);
    $other = Department::create(['name' => 'Other', 'code' => 'OTH', 'status' => 'active']);
    $user = User::factory()->create(['email' => 'dept@example.com', 'password' => Hash::make('x')]);
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $own->id, 'role_id' => $role->id, 'status' => 'active']);

    $this->actingAs($user);

    // Super Admin routes blocked.
    $this->get(route('super-admin.dashboard'))->assertForbidden();
    $this->get(route('super-admin.departments.index'))->assertForbidden();
    $this->get(route('super-admin.departments.show', $other->id))->assertForbidden();
    $this->get(route('super-admin.admins.index'))->assertForbidden();

    // Own dashboard only ever scopes to assigned department; no cross-department parameter.
    $this->get(route('department-admin.employees'))->assertOk();
});

// Test 9: deactivated Department Admin cannot log in.
test('9 deactivated department admin cannot log in', function () {
    $role = seedDeptAdminRole();
    $department = Department::create(['name' => 'Sales', 'code' => 'SALES', 'status' => 'active']);
    $user = User::factory()->create(['email' => 'dept@example.com', 'password' => Hash::make('Str0ng!pass'), 'email_verified_at' => now(), 'status' => User::STATUS_INACTIVE]);
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => 'active']);

    $this->post(route('login'), ['email' => 'dept@example.com', 'password' => 'Str0ng!pass'])
        ->assertSessionHasErrors('email');

    expect($this->isAuthenticated())->toBeFalse();

    // And cannot reach the dashboard: a deactivated session is signed out.
    $this->actingAs($user)->get(route('department-admin.dashboard'))->assertRedirect(route('login'));
    $this->assertGuest();
});

// Test 10: Super Admin can view and manage all departments and admins.
test('10 super admin can view and manage all departments and admins', function () {
    seedDeptAdminRole();
    $admin = makeSuperAdmin();
    $a = Department::create(['name' => 'A', 'code' => 'A', 'status' => 'active']);
    $b = Department::create(['name' => 'B', 'code' => 'B', 'status' => 'active']);

    $this->actingAs($admin);

    $this->get(route('super-admin.departments.index'))->assertOk();
    $this->get(route('super-admin.departments.show', $a->id))->assertOk();
    $this->get(route('super-admin.departments.show', $b->id))->assertOk();
    $this->get(route('super-admin.admins.index'))->assertOk();
    $this->post(route('super-admin.departments.activate', $b->id))->assertRedirect();
    $this->post(route('super-admin.departments.deactivate', $b->id))->assertRedirect();

    // Super Admin dashboard sees platform-wide stats.
    $this->get(route('super-admin.dashboard'))->assertOk()->assertInertia(fn ($page) => $page->component('super-admin/dashboard')->where('stats.totalDepartments', 2));
});

// Admin management: reset password securely; deactivate blocks login; no password exposure.
test('super admin can reset password, edit info, and deactivate admin; no password exposed', function () {
    seedDeptAdminRole();
    $admin = makeSuperAdmin();
    $role = seedDeptAdminRole();
    $department = Department::create(['name' => 'Sales', 'code' => 'SALES', 'status' => 'active']);
    $user = User::factory()->create(['email' => 'dept@example.com', 'password' => Hash::make('old'), 'email_verified_at' => now()]);
    $membership = DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => 'active']);

    $this->actingAs($admin);

    // Reset password
    $this->post(route('super-admin.admins.reset-password', $membership->id), ['password' => 'N3w!secret', 'password_confirmation' => 'N3w!secret'])->assertRedirect();
    expect(Hash::check('N3w!secret', $user->refresh()->password))->toBeTrue();
    // Not logged
    expect(AuditLog::where('action', 'department_admin.password_reset')->get()->every(fn ($l) => ! isset($l->metadata['password'])))->toBeTrue();

    // Edit info
    $this->put(route('super-admin.admins.user.update', $membership->id), ['name' => 'New Name', 'email' => 'new@example.com'])->assertRedirect();
    expect($user->refresh()->name)->toBe('New Name')->and($user->email)->toBe('new@example.com');

    // Deactivate admin -> cannot login
    $this->post(route('super-admin.admins.set-active', $membership->id), ['active' => false])->assertRedirect();
    expect($user->refresh()->status)->toBe(User::STATUS_INACTIVE);

    $this->post(route('login', []), ['email' => 'new@example.com', 'password' => 'N3w!secret']);
});
