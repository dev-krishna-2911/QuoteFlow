<?php

use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\Hash;

function secSuperAdmin(string $password = 'password'): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);
    $user = User::factory()->create(['password' => Hash::make($password), 'email_verified_at' => now()]);
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

test('non-department-admin memberships cannot be managed through super-admin admins routes', function () {
    $admin = secSuperAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $employeeRole = Role::firstOrCreate(['slug' => Role::SALES_EXECUTIVE], ['name' => 'Sales Executive']);
    $employee = User::factory()->create();
    $membership = DepartmentMembership::create([
        'user_id' => $employee->id,
        'department_id' => $department->id,
        'role_id' => $employeeRole->id,
        'status' => DepartmentMembership::STATUS_ACTIVE,
    ]);

    $this->actingAs($admin);

    $this->get(route('super-admin.admins.show', $membership->id))->assertForbidden();
    $this->put(route('super-admin.admins.update', $membership->id), ['department_id' => $department->id, 'status' => 'active'])->assertForbidden();
    $this->put(route('super-admin.admins.user.update', $membership->id), ['name' => 'X', 'email' => 'x@example.com'])->assertForbidden();
    $this->post(route('super-admin.admins.reset-password', $membership->id), ['password' => 'password', 'password_confirmation' => 'password'])->assertForbidden();
    $this->post(route('super-admin.admins.set-active', $membership->id), ['active' => false])->assertForbidden();
    $this->post(route('super-admin.admins.activate', $membership->id))->assertForbidden();
    $this->post(route('super-admin.admins.deactivate', $membership->id))->assertForbidden();

    // unchanged
    expect($membership->fresh()->role_id)->toBe($employeeRole->id)
        ->and($employee->fresh()->email)->toBe($employee->email)
        ->and($membership->fresh()->status)->toBe(DepartmentMembership::STATUS_ACTIVE);
});

test('guests cannot reach super admin admins routes', function () {
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $membership = DepartmentMembership::create(['user_id' => User::factory()->create()->id, 'department_id' => $department->id, 'status' => 'active']);

    $this->get(route('super-admin.admins.index'))->assertRedirect(route('login'));
    $this->post(route('super-admin.admins.store'), [])->assertRedirect(route('login'));
    $this->post(route('super-admin.admins.destroy', $membership->id), ['current_password' => 'x'])->assertRedirect(route('login'));
});

test('department admin cannot perform super admin admins operations', function () {
    $deptAdminRole = Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin']);
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $user = User::factory()->create(['email_verified_at' => now()]);
    $membership = DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $deptAdminRole->id, 'status' => 'active']);

    $this->actingAs($user);
    $this->post(route('super-admin.admins.store'), ['department_id' => $department->id, 'name' => 'X', 'email' => 'x@example.com', 'password' => 'password', 'password_confirmation' => 'password'])->assertForbidden();
    $this->post(route('super-admin.admins.reset-password', $membership->id), ['password' => 'password', 'password_confirmation' => 'password'])->assertForbidden();
    $this->post(route('super-admin.admins.destroy', $membership->id), ['current_password' => 'password'])->assertForbidden();
});

test('last active super admin cannot delete own account via settings', function () {
    $admin = secSuperAdmin();

    expect($admin->isLastActiveSuperAdmin())->toBeTrue();

    $this->actingAs($admin)
        ->delete(route('profile.destroy'), ['password' => 'password'])
        ->assertForbidden();

    expect($admin->fresh())->not->toBeNull();
    expect($admin->fresh()->isSuperAdmin())->toBeTrue();
});

test('department admin cannot tamper role_id or status via profile update', function () {
    $deptAdminRole = Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin']);
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $superAdminRole = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin']);
    $user = User::factory()->create(['email_verified_at' => now(), 'status' => 'active']);
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $deptAdminRole->id, 'status' => 'active']);

    $this->actingAs($user)->patch(route('profile.update'), [
        'name' => 'New Name',
        'email' => $user->email,
        'role_id' => $superAdminRole->id,
        'status' => 'inactive',
    ])->assertSessionHasNoErrors();

    $user->refresh();
    expect($user->isSuperAdmin())->toBeFalse()
        ->and($user->status)->toBe('active')
        ->and($user->role_id)->not->toBe($superAdminRole->id);
});
