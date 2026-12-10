<?php

use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;

function empAdmin(): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);

    $user = User::factory()->create();
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

function makeEmployee(Department $department, string $email, string $status = 'active', ?string $roleSlug = null): User
{
    $role = $roleSlug
        ? Role::firstOrCreate(['slug' => $roleSlug], ['name' => $roleSlug])
        : Role::firstOrCreate(['slug' => Role::SALES_EXECUTIVE], ['name' => 'Sales Executive']);

    $user = User::factory()->create(['email' => $email, 'status' => $status]);
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);

    return $user->refresh();
}

function employeeList(string $query = ''): array
{
    return test()->getJson('/super-admin/employees/list'.$query)->json();
}

beforeEach(function () {
    $this->admin = empAdmin();
    $this->actingAs($this->admin);
    $this->deptA = Department::create(['name' => 'Industrial Laser', 'code' => 'Cam-32C', 'status' => Department::STATUS_ACTIVE]);
    $this->deptB = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
});

test('employee list excludes super admins and requires membership', function () {
    makeEmployee($this->deptA, 'rahul@example.com');

    $data = employeeList();

    $emails = array_map(fn ($e) => $e['email'], $data['data']);
    expect($emails)->toContain('rahul@example.com')
        ->not->toContain($this->admin->email);
});

test('case 1: department only returns all employees in that department', function () {
    makeEmployee($this->deptA, 'a@example.com');
    makeEmployee($this->deptA, 'b@example.com');
    makeEmployee($this->deptB, 'c@example.com');

    $data = employeeList('?department_id='.$this->deptA->id);
    $emails = array_map(fn ($e) => $e['email'], $data['data']);

    expect($emails)->toContain('a@example.com', 'b@example.com')
        ->not->toContain('c@example.com');
});

test('case 2: email only returns matching employee', function () {
    makeEmployee($this->deptA, 'rahul@example.com');
    makeEmployee($this->deptB, 'other@example.com');

    $data = employeeList('?email=rahul@example.com');
    expect(array_map(fn ($e) => $e['email'], $data['data']))->toBe(['rahul@example.com']);
});

test('case 3: status only returns matching status across all departments', function () {
    makeEmployee($this->deptA, 'active@example.com', 'active');
    makeEmployee($this->deptB, 'inactive@example.com', 'inactive');

    $data = employeeList('?status=inactive');
    expect(array_map(fn ($e) => $e['email'], $data['data']))->toBe(['inactive@example.com']);
});

test('case 4: department + status combines correctly', function () {
    makeEmployee($this->deptA, 'a@example.com', 'active');
    makeEmployee($this->deptA, 'i@example.com', 'inactive');
    makeEmployee($this->deptB, 'x@example.com', 'active');

    $data = employeeList('?department_id='.$this->deptA->id.'&status=active');
    expect(array_map(fn ($e) => $e['email'], $data['data']))->toBe(['a@example.com']);
});

test('case 5: department + email requires membership in that department', function () {
    makeEmployee($this->deptA, 'rahul@example.com');

    $inDept = employeeList('?department_id='.$this->deptA->id.'&email=rahul@example.com');
    $wrongDept = employeeList('?department_id='.$this->deptB->id.'&email=rahul@example.com');

    expect($inDept['data'])->toHaveCount(1)
        ->and($wrongDept['data'])->toHaveCount(0);
});

test('case 6: email + status', function () {
    makeEmployee($this->deptA, 'rahul@example.com', 'inactive');

    expect(employeeList('?email=rahul@example.com&status=active')['data'])->toHaveCount(0);
    expect(employeeList('?email=rahul@example.com&status=inactive')['data'])->toHaveCount(1);
});

test('case 7: partial email search', function () {
    makeEmployee($this->deptA, 'rahul@example.com');

    expect(array_map(fn ($e) => $e['email'], employeeList('?email=rahul')['data']))->toBe(['rahul@example.com']);
});

test('email suggestions are scoped to selected department', function () {
    makeEmployee($this->deptA, 'rahul@example.com');
    makeEmployee($this->deptB, 'other@example.com');

    $inA = $this->getJson('/super-admin/employees/suggestions?department_id='.$this->deptA->id.'&search=')->json('suggestions');
    $emailsA = array_map(fn ($s) => $s['email'], $inA);

    expect($emailsA)->toContain('rahul@example.com')->not->toContain('other@example.com');

    // all departments when none selected
    $all = array_map(fn ($s) => $s['email'], $this->getJson('/super-admin/employees/suggestions?search=')->json('suggestions'));
    expect($all)->toContain('rahul@example.com', 'other@example.com');

    // partial email search
    $partial = array_map(fn ($s) => $s['email'], $this->getJson('/super-admin/employees/suggestions?search=rah')->json('suggestions'));
    expect($partial)->toBe(['rahul@example.com']);
});

test('lookup auto-populates status and verifies department membership', function () {
    makeEmployee($this->deptA, 'rahul@example.com', 'inactive');

    $found = $this->getJson('/super-admin/employees/lookup?email=rahul@example.com&department_id='.$this->deptA->id)->json();
    expect($found['found'])->toBeTrue()
        ->and($found['employee']['status'])->toBe('inactive');

    $wrongDept = $this->getJson('/super-admin/employees/lookup?email=rahul@example.com&department_id='.$this->deptB->id)->json();
    expect($wrongDept['found'])->toBeFalse();
});

test('employee activate and deactivate do not affect department or other employees + audited', function () {
    $emp = makeEmployee($this->deptA, 'rahul@example.com');
    $other = makeEmployee($this->deptA, 'other@example.com');

    $this->post(route('super-admin.employees.deactivate', $emp->id))->assertRedirect();
    expect($emp->refresh()->isActive())->toBeFalse()
        ->and($other->refresh()->isActive())->toBeTrue()
        ->and(Department::whereKey($this->deptA->id)->where('status', 'active')->exists())->toBeTrue()
        ->and(DepartmentMembership::where('user_id', $emp->id)->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'employee.deactivated')->exists())->toBeTrue();

    $this->post(route('super-admin.employees.activate', $emp->id))->assertRedirect();
    expect($emp->refresh()->isActive())->toBeTrue()
        ->and(AuditLog::where('action', 'employee.activated')->exists())->toBeTrue();
});

test('employee edit validates + audits', function () {
    $emp = makeEmployee($this->deptA, 'rahul@example.com');

    $this->put(route('super-admin.employees.update', $emp->id), ['name' => 'Rahul K', 'email' => 'rahul.k@example.com'])->assertRedirect();
    expect($emp->refresh()->email)->toBe('rahul.k@example.com')
        ->and(AuditLog::where('action', 'employee.updated')->exists())->toBeTrue();

    // duplicate email rejected
    $other = makeEmployee($this->deptA, 'taken@example.com');
    $this->put(route('super-admin.employees.update', $emp->id), ['name' => 'X', 'email' => 'taken@example.com'])->assertSessionHasErrors('email');
});

test('employee delete is separate, protected for admins, preserves others + audited', function () {
    $emp = makeEmployee($this->deptA, 'rahul@example.com');
    $other = makeEmployee($this->deptA, 'other@example.com');

    $this->delete(route('super-admin.employees.destroy', $emp->id))->assertRedirect();
    expect(User::whereKey($emp->id)->exists())->toBeFalse()
        ->and(User::whereKey($other->id)->exists())->toBeTrue()
        ->and(Department::whereKey($this->deptA->id)->exists())->toBeTrue()
        ->and(User::whereKey($this->admin->id)->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'employee.deleted')->where('target_id', $emp->id)->exists())->toBeTrue();
});

test('employee delete cannot remove department admin or super admin', function () {
    $adminRole = Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin']);
    $deptAdmin = User::factory()->create();
    DepartmentMembership::create(['user_id' => $deptAdmin->id, 'department_id' => $this->deptA->id, 'role_id' => $adminRole->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);

    $this->delete(route('super-admin.employees.destroy', $deptAdmin->id))->assertSessionHasErrors('user');
    expect(User::whereKey($deptAdmin->id)->exists())->toBeTrue();

    // super admin cannot be deleted via employee route
    $this->delete(route('super-admin.employees.destroy', $this->admin->id))->assertSessionHasErrors('user');
    expect(User::whereKey($this->admin->id)->exists())->toBeTrue();
});

test('non super admin cannot access employee management', function () {
    $this->actingAs(User::factory()->create())->getJson('/super-admin/employees/list')->assertForbidden();
});
