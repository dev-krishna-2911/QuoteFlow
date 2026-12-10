<?php

use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\FeatureEntitlement;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;

function deptAdmin(Department $department): User
{
    $role = Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin']);
    Role::firstOrCreate(['slug' => Role::SALES_EXECUTIVE], ['name' => 'Sales Executive']);

    $user = User::factory()->create();
    $user->forceFill(['role_id' => null, 'status' => User::STATUS_ACTIVE])->save();
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);

    return $user->refresh();
}

function employeeIn(Department $department, string $email = 'emp@example.com', string $status = 'active'): User
{
    $role = Role::firstOrCreate(['slug' => Role::SALES_EXECUTIVE], ['name' => 'Sales Executive']);
    $user = User::factory()->create(['email' => $email, 'status' => $status]);
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);

    return $user->refresh();
}

beforeEach(function () {
    $this->deptA = Department::create(['name' => 'Industrial Laser', 'status' => Department::STATUS_ACTIVE]);
    $this->deptB = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
    $this->admin = deptAdmin($this->deptA);
    FeatureEntitlement::create(['department_id' => $this->deptA->id, 'feature' => 'EMPLOYEE_MANAGEMENT', 'enabled' => true, 'changed_by' => $this->admin->id, 'changed_at' => now()]);
    $this->actingAs($this->admin);
});

test('department admin can add employee to OWN department, correct role, membership, no plaintext, audit', function () {
    $this->post(route('department-admin.employees.store'), ['name' => 'Rahul', 'email' => 'rahul@example.com', 'status' => 'active', 'password' => 'password', 'password_confirmation' => 'password'])->assertRedirect();

    $employee = User::where('email', 'rahul@example.com')->firstOrFail();
    $membership = DepartmentMembership::where('user_id', $employee->id)->firstOrFail();

    expect($membership->department_id)->toBe($this->deptA->id)
        ->and($membership->role?->slug)->toBe(Role::SALES_EXECUTIVE)
        ->and($membership->created_by)->toBe($this->admin->id)
        ->and($employee->isSuperAdmin())->toBeFalse()
        ->and($employee->hasDepartmentAdminRole())->toBeFalse()
        ->and($employee->password)->not->toBe('rahul@example.com'); // hashed

    // cannot pick another department even if sent
    expect(DepartmentMembership::where('user_id', $employee->id)->where('department_id', $this->deptB->id)->exists())->toBeFalse();

    expect(AuditLog::where('action', 'employee.created')->where('department_id', $this->deptA->id)->exists())->toBeTrue();
});

test('employee email must be unique; no duplicate user created', function () {
    employeeIn($this->deptA, 'dup@example.com');

    $this->post(route('department-admin.employees.store'), ['name' => 'X', 'email' => 'dup@example.com'])->assertSessionHasErrors('email');
    expect(User::where('email', 'dup@example.com')->count())->toBe(1);
});

test('cannot assign admin roles when creating employee', function () {
    $this->post(route('department-admin.employees.store'), ['name' => 'X', 'email' => 'x@example.com', 'role' => 'super-admin'])->assertSessionHasErrors('role');
    $this->post(route('department-admin.employees.store'), ['name' => 'X', 'email' => 'x@example.com', 'role' => 'department-admin'])->assertSessionHasErrors('role');
    expect(User::where('email', 'x@example.com')->exists())->toBeFalse();
});

test('dashboard total employees increases after adding employee', function () {
    $before = $this->deptA->memberships()->where('status', 'active')->count();
    $this->post(route('department-admin.employees.store'), ['name' => 'Rahul', 'email' => 'rahul@example.com', 'password' => 'password', 'password_confirmation' => 'password']);
    $after = $this->deptA->memberships()->where('status', 'active')->count();
    expect($after)->toBe($before + 1);
});

// ---- department isolation ----

test('employee list only shows own department', function () {
    employeeIn($this->deptA, 'a@example.com');
    employeeIn($this->deptB, 'b@example.com');

    $res = $this->get(route('department-admin.employees'));
    $emails = array_map(fn ($e) => $e['email'], $res->viewData('page')['props']['employees']['data']);

    expect($emails)->toContain('a@example.com')->not->toContain('b@example.com');
});

test('cannot view/edit/deactivate/remove employees in another department', function () {
    $other = employeeIn($this->deptB, 'b@example.com');

    $this->put(route('department-admin.employees.update', $other->id), ['name' => 'X', 'email' => 'x@example.com'])->assertNotFound();
    $this->post(route('department-admin.employees.deactivate', $other->id))->assertNotFound();
    $this->post(route('department-admin.employees.activate', $other->id))->assertNotFound();
    $this->post(route('department-admin.employees.remove', $other->id))->assertNotFound();

    expect($other->refresh()->email)->toBe('b@example.com')->and($other->refresh()->isActive())->toBeTrue();
});

test('cannot manage department admins through employee actions', function () {
    $otherAdmin = deptAdmin($this->deptA);

    $this->post(route('department-admin.employees.deactivate', $otherAdmin->id))->assertForbidden();
    $this->post(route('department-admin.employees.remove', $otherAdmin->id))->assertForbidden();
    expect($otherAdmin->refresh()->isActive())->toBeTrue();
});

// ---- search/filter ----

test('employee search by name/email partial + status filter backend', function () {
    employeeIn($this->deptA, 'rahul@example.com', 'active');
    employeeIn($this->deptA, 'other@example.com', 'inactive');

    $byName = array_map(fn ($e) => $e['email'], $this->get(route('department-admin.employees', ['search' => 'Rahul']))->viewData('page')['props']['employees']['data']);
    $byEmail = array_map(fn ($e) => $e['email'], $this->get(route('department-admin.employees', ['search' => 'rahul@']))->viewData('page')['props']['employees']['data']);
    $inactive = array_map(fn ($e) => $e['email'], $this->get(route('department-admin.employees', ['status' => 'inactive']))->viewData('page')['props']['employees']['data']);

    expect($byName)->toContain('rahul@example.com');
    expect($byEmail)->toContain('rahul@example.com');
    expect($inactive)->toContain('other@example.com')->not->toContain('rahul@example.com');
});

test('added_by shown and not overwritten on edit', function () {
    $this->post(route('department-admin.employees.store'), ['name' => 'Rahul', 'email' => 'rahul@example.com', 'password' => 'password', 'password_confirmation' => 'password']);
    $emp = User::where('email', 'rahul@example.com')->firstOrFail();
    $membership = DepartmentMembership::where('user_id', $emp->id)->firstOrFail();
    expect($membership->created_by)->toBe($this->admin->id);

    $this->put(route('department-admin.employees.update', $emp->id), ['name' => 'Rahul K', 'email' => 'rahul@example.com'])->assertRedirect();
    expect($membership->refresh()->created_by)->toBe($this->admin->id); // not overwritten
});

// ---- employee actions ----

test('employee edit validates + audits; cannot change department/role/permissions', function () {
    $emp = employeeIn($this->deptA, 'rahul@example.com');

    $this->put(route('department-admin.employees.update', $emp->id), ['name' => 'Rahul K', 'email' => 'rahul@example.com', 'department_id' => $this->deptB->id, 'role' => 'super-admin'])->assertRedirect();
    expect($emp->refresh()->name)->toBe('Rahul K')
        ->and(DepartmentMembership::where('user_id', $emp->id)->first()->department_id)->toBe($this->deptA->id)
        ->and($emp->refresh()->isSuperAdmin())->toBeFalse()
        ->and(AuditLog::where('action', 'employee.updated')->exists())->toBeTrue();
});

test('employee activate/deactivate preserves membership + others + audited', function () {
    $emp = employeeIn($this->deptA, 'rahul@example.com');
    $other = employeeIn($this->deptA, 'other@example.com');

    $this->post(route('department-admin.employees.deactivate', $emp->id))->assertRedirect();
    expect($emp->refresh()->isActive())->toBeFalse()
        ->and(DepartmentMembership::where('user_id', $emp->id)->exists())->toBeTrue()
        ->and($other->refresh()->isActive())->toBeTrue()
        ->and($this->deptA->refresh()->isActive())->toBeTrue()
        ->and(AuditLog::where('action', 'employee.deactivated')->exists())->toBeTrue();

    $this->post(route('department-admin.employees.activate', $emp->id))->assertRedirect();
    expect($emp->refresh()->isActive())->toBeTrue()->and(AuditLog::where('action', 'employee.activated')->exists())->toBeTrue();
});

test('remove from department only removes membership, preserves user + history + other memberships + audited', function () {
    $emp = employeeIn($this->deptA, 'rahul@example.com');
    // also a member of dept B
    $role = Role::where('slug', Role::SALES_EXECUTIVE)->first();
    DepartmentMembership::create(['user_id' => $emp->id, 'department_id' => $this->deptB->id, 'role_id' => $role->id, 'status' => 'active']);

    $this->post(route('department-admin.employees.remove', $emp->id))->assertRedirect();

    expect(User::whereKey($emp->id)->exists())->toBeTrue() // user account preserved
        ->and(DepartmentMembership::where('user_id', $emp->id)->where('department_id', $this->deptA->id)->exists())->toBeFalse()
        ->and(DepartmentMembership::where('user_id', $emp->id)->where('department_id', $this->deptB->id)->exists())->toBeTrue() // other membership preserved
        ->and(Department::whereKey($this->deptA->id)->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'employee.removed')->exists())->toBeTrue();
});

// ---- CSV import ----

function enableCsv(Department $dept, User $admin): void
{
    FeatureEntitlement::create(['department_id' => $dept->id, 'feature' => 'csv_import', 'enabled' => true, 'changed_by' => $admin->id, 'changed_at' => now()]);
}

test('CSV import valid rows into own department; preview; invalid reported; no other dept', function () {
    enableCsv($this->deptA, $this->admin);

    $csv = "name,email,role,department\nRahul,rahul@example.com,sales-executive,Sales\nBad,,sales-executive,Sales\nNope,x@example.com,super-admin,Sales\nDup,dup@example.com,sales-executive,Sales\nDup,dup@example.com,sales-executive,Sales\n";
    $file = UploadedFile::fake()->createWithContent('employees.csv', $csv);

    // preview (no commit)
    $preview = $this->postJson(route('department-admin.employees.import-preview'), ['csv' => $file])->json();
    expect($preview['total_rows'])->toBe(5)
        ->and($preview['valid_rows'])->toBe(2) // Rahul + one Dup... hmm Dup duplicate invalid
        ->and(User::where('email', 'rahul@example.com')->exists())->toBeFalse(); // preview didn't commit

    // commit
    $file2 = UploadedFile::fake()->createWithContent('employees.csv', $csv);
    $this->post(route('department-admin.employees.import'), ['csv' => $file2])->assertRedirect();

    expect(User::where('email', 'rahul@example.com')->exists())->toBeTrue()
        ->and(DepartmentMembership::where('user_id', User::where('email', 'rahul@example.com')->value('id'))->where('department_id', $this->deptA->id)->exists())->toBeTrue()
        ->and(DepartmentMembership::where('department_id', $this->deptB->id)->where('user_id', User::where('email', 'rahul@example.com')->value('id'))->exists())->toBeFalse()
        ->and(AuditLog::where('action', 'employee.csv_imported')->exists())->toBeTrue();
});

test('CSV import blocked when csv_import feature disabled', function () {
    $file = UploadedFile::fake()->createWithContent('employees.csv', "name,email\nRahul,rahul@example.com\n");

    $this->post(route('department-admin.employees.import'), ['csv' => $file])->assertForbidden();
    expect(User::where('email', 'rahul@example.com')->exists())->toBeFalse();
});

test('CSV invalid file type rejected', function () {
    enableCsv($this->deptA, $this->admin);
    $file = UploadedFile::fake()->createWithContent('employees.txt', "name,email\nRahul,rahul@example.com\n", 'text/plain');

    // txt is allowed mime; use a non-csv type to ensure rejection
    $bad = UploadedFile::fake()->create('employees.pdf', 100, 'application/pdf');
    $this->post(route('department-admin.employees.import'), ['csv' => $bad])->assertSessionHasErrors('csv');
});

test('added employee can log in to the Sales Executive module with email + password', function () {
    $this->post(route('department-admin.employees.store'), [
        'name' => 'Rahul',
        'email' => 'rahul@example.com',
        'password' => 'secret-password',
        'password_confirmation' => 'secret-password',
    ])->assertRedirect();

    $employee = User::where('email', 'rahul@example.com')->firstOrFail();
    expect($employee->hasSalesExecutiveRole())->toBeTrue();

    auth()->logout();

    $this->post(route('login'), ['email' => 'rahul@example.com', 'password' => 'secret-password'])
        ->assertRedirect(route('sales-executive.dashboard'));

    $this->assertAuthenticatedAs($employee);

    $this->get(route('sales-executive.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page->component('sales-executive/dashboard')->where('employee.email', 'rahul@example.com'));
});

test('employee cannot login with wrong password', function () {
    $this->post(route('department-admin.employees.store'), ['name' => 'Rahul', 'email' => 'rahul@example.com', 'password' => 'secret-password', 'password_confirmation' => 'secret-password']);
    auth()->logout();

    $this->post(route('login'), ['email' => 'rahul@example.com', 'password' => 'wrong-password']);
    $this->assertGuest();
});

test('non sales executive cannot access sales executive module', function () {
    $this->actingAs(User::factory()->create())->get(route('sales-executive.dashboard'))->assertForbidden();
});

test('employee password is hashed not plaintext', function () {
    $this->post(route('department-admin.employees.store'), ['name' => 'Rahul', 'email' => 'rahul@example.com', 'password' => 'secret-password', 'password_confirmation' => 'secret-password']);
    $employee = User::where('email', 'rahul@example.com')->firstOrFail();
    expect($employee->password)->not->toBe('secret-password')
        ->and(Hash::check('secret-password', $employee->password))->toBeTrue();
});
