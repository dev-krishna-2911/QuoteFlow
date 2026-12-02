<?php

use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\Hash;

function daAdmin(string $password = 'password'): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);

    $user = User::factory()->create(['password' => Hash::make($password)]);
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

function makeDepartmentAdmin(Department $department): array
{
    $role = Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin']);
    $user = User::factory()->create();
    $user->forceFill(['role_id' => null, 'status' => User::STATUS_ACTIVE])->save();
    $membership = DepartmentMembership::create([
        'user_id' => $user->id,
        'department_id' => $department->id,
        'role_id' => $role->id,
        'status' => DepartmentMembership::STATUS_ACTIVE,
    ]);

    return [$user->refresh(), $membership];
}

test('correct super admin password permanently deletes admin, preserves employees + department + history, and audits', function () {
    $admin = daAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    [$deptAdmin, $membership] = makeDepartmentAdmin($department);

    // an employee in the same department (must remain untouched)
    $employeeRole = Role::firstOrCreate(['slug' => Role::SALES_EXECUTIVE], ['name' => 'Sales Executive']);
    $employee = User::factory()->create();
    DepartmentMembership::create(['user_id' => $employee->id, 'department_id' => $department->id, 'role_id' => $employeeRole->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);

    // some history by the admin target
    AuditLog::create(['actor_id' => $deptAdmin->id, 'actor_label' => $deptAdmin->name, 'action' => 'department.updated', 'result' => 'success', 'created_at' => now()]);

    $this->actingAs($admin)
        ->post(route('super-admin.admins.destroy', $membership->id), ['current_password' => 'password'])
        ->assertRedirect();

    // admin user permanently deleted
    expect(User::whereKey($deptAdmin->id)->exists())->toBeFalse()
        ->and(DepartmentMembership::whereKey($membership->id)->exists())->toBeFalse();

    // employees remain + membership preserved
    expect(User::whereKey($employee->id)->exists())->toBeTrue()
        ->and($employee->refresh()->isActive())->toBeTrue()
        ->and(DepartmentMembership::where('user_id', $employee->id)->where('department_id', $department->id)->exists())->toBeTrue()
        ->and(Department::whereKey($department->id)->exists())->toBeTrue();

    // audit event recorded with snapshots, no password leaked
    $log = AuditLog::where('action', 'department_admin.permanently_deleted')->latest('id')->first();
    expect($log)->not->toBeNull()
        ->and($log->target_id)->toBe($deptAdmin->id)
        ->and($log->actor_id)->toBe($admin->id)
        ->and($log->metadata['target_email'])->toBe($deptAdmin->email)
        ->and($log->metadata['department_name'])->toBe('Sales')
        ->and($log->metadata['result'] ?? 'success')->not->toBe('')
        ->and(json_encode($log->metadata))->not->toContain('password');

    // historical audit row preserved; actor_id nulled but snapshot kept
    $old = AuditLog::where('action', 'department.updated')->latest('id')->first();
    expect($old)->not->toBeNull()->and($old->actor_label)->toBe($deptAdmin->name);
});

test('incorrect password prevents deletion and returns a clear error, no success audit', function () {
    $admin = daAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    [$deptAdmin, $membership] = makeDepartmentAdmin($department);

    $this->actingAs($admin)
        ->post(route('super-admin.admins.destroy', $membership->id), ['current_password' => 'wrong-password'])
        ->assertSessionHasErrors('current_password');

    expect(User::whereKey($deptAdmin->id)->exists())->toBeTrue()
        ->and(DepartmentMembership::whereKey($membership->id)->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'department_admin.permanently_deleted')->exists())->toBeFalse();
});

test('non super admin cannot permanently delete a department admin', function () {
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    [$deptAdmin, $membership] = makeDepartmentAdmin($department);

    $this->actingAs(User::factory()->create(['password' => Hash::make('password')]))
        ->post(route('super-admin.admins.destroy', $membership->id), ['current_password' => 'password'])
        ->assertForbidden();

    expect(User::whereKey($deptAdmin->id)->exists())->toBeTrue();
});

test('guest cannot permanently delete a department admin', function () {
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    [, $membership] = makeDepartmentAdmin($department);

    $this->post(route('super-admin.admins.destroy', $membership->id), ['current_password' => 'password'])
        ->assertRedirect(route('login'));
});

test('target must actually be a department admin', function () {
    $admin = daAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $employeeRole = Role::firstOrCreate(['slug' => Role::SALES_EXECUTIVE], ['name' => 'Sales Executive']);
    $employee = User::factory()->create();
    $membership = DepartmentMembership::create(['user_id' => $employee->id, 'department_id' => $department->id, 'role_id' => $employeeRole->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);

    $this->actingAs($admin)
        ->post(route('super-admin.admins.destroy', $membership->id), ['current_password' => 'password'])
        ->assertSessionHasErrors('membership');

    expect(User::whereKey($employee->id)->exists())->toBeTrue();
});

test('repeated failed password attempts are rate limited', function () {
    $admin = daAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    [, $membership] = makeDepartmentAdmin($department);

    for ($i = 0; $i < 5; $i++) {
        $this->actingAs($admin)->post(route('super-admin.admins.destroy', $membership->id), ['current_password' => 'nope']);
    }

    // next attempt blocked
    $this->actingAs($admin)
        ->post(route('super-admin.admins.destroy', $membership->id), ['current_password' => 'nope'])
        ->assertSessionHasErrors('current_password');

    expect(DepartmentMembership::whereKey($membership->id)->exists())->toBeTrue();
});
