<?php

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\EmployeeFeaturePermission;
use App\Models\FeatureEntitlement;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;

function faSuperAdmin(): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);
    $user = User::factory()->create(['email_verified_at' => now()]);
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

function faDepartment(string $name = 'Industrial', string $status = Department::STATUS_ACTIVE): Department
{
    return Department::create(['name' => $name, 'status' => $status]);
}

function faEmployee(Department $department, string $roleSlug = Role::SALES_EXECUTIVE, ?string $email = null): User
{
    $role = Role::firstOrCreate(['slug' => $roleSlug], ['name' => $roleSlug]);
    $user = User::factory()->create(['email' => $email ?? str()->random(8).'@example.com', 'email_verified_at' => now()]);
    $user->forceFill(['status' => User::STATUS_ACTIVE])->save();
    DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);

    return $user->refresh();
}

function faEnable(Department $department, string $feature, bool $enabled = true, ?User $by = null): FeatureEntitlement
{
    return FeatureEntitlement::updateOrCreate(
        ['department_id' => $department->id, 'feature' => $feature],
        ['enabled' => $enabled, 'changed_by' => $by?->id, 'changed_at' => now()],
    );
}

// ---------------- Feature keys ----------------

test('MVP feature keys are stable and canonical', function () {
    expect(Feature::mvpKeys())->toBe([
        'ERP_API_INTEGRATION',
        'EMPLOYEE_MANAGEMENT',
        'SECURE_QUOTATION_LINKS',
        'DEPARTMENT_ACTIVE',
        'CSV_IMPORT',
        'CSV_EXPORT',
        'MANUAL_QUOTATION_CREATION',
        'QUOTATION_EMAIL',
    ]);
    expect(Feature::normalize('csv_import'))->toBe('CSV_IMPORT');
    expect(Feature::isValid('CSV_IMPORT'))->toBeTrue();
    expect(Feature::isValid('NOT_A_FEATURE'))->toBeFalse();
});

// ---------------- Department-level ----------------

test('super admin can enable and disable a department feature; persists after refresh', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment();

    $this->actingAs($admin)->put(route('super-admin.features.update'), ['department_id' => $dept->id, 'feature' => 'CSV_IMPORT', 'enabled' => true])->assertRedirect();
    expect(app(FeatureEntitlementService::class)->enabled($dept->refresh(), 'CSV_IMPORT'))->toBeTrue();

    $this->actingAs($admin)->put(route('super-admin.features.update'), ['department_id' => $dept->id, 'feature' => 'CSV_IMPORT', 'enabled' => false])->assertRedirect();
    expect(app(FeatureEntitlementService::class)->enabled($dept->refresh(), 'CSV_IMPORT'))->toBeFalse();

    // no duplicate entitlement rows
    expect(FeatureEntitlement::where('department_id', $dept->id)->whereIn('feature', ['CSV_IMPORT', 'csv_import'])->count())->toBe(1);
});

test('super admin can toggle ERP/API integration per department with audit and isolation', function () {
    $admin = faSuperAdmin();
    $deptA = faDepartment('Alpha');
    $deptB = faDepartment('Beta');

    $this->actingAs($admin)->put(route('super-admin.features.update'), [
        'department_id' => $deptA->id,
        'feature' => Feature::ERP_API_INTEGRATION,
        'enabled' => true,
    ])->assertRedirect();

    $row = FeatureEntitlement::where('department_id', $deptA->id)
        ->where('feature', Feature::ERP_API_INTEGRATION)
        ->sole();

    $enabledLog = AuditLog::where('action', 'feature.enabled')
        ->where('department_id', $deptA->id)
        ->latest('id')
        ->first();

    expect($row->enabled)->toBeTrue()
        ->and($row->changed_by)->toBe($admin->id)
        ->and($row->changed_at)->not->toBeNull()
        ->and($enabledLog)->not->toBeNull()
        ->and($enabledLog->metadata['feature_key'] ?? $enabledLog->metadata['feature'])->toBe(Feature::ERP_API_INTEGRATION)
        ->and(FeatureEntitlement::where('department_id', $deptB->id)->where('feature', Feature::ERP_API_INTEGRATION)->exists())->toBeFalse();

    $this->actingAs($admin)->put(route('super-admin.features.update'), [
        'department_id' => $deptA->id,
        'feature' => Feature::ERP_API_INTEGRATION,
        'enabled' => false,
    ])->assertRedirect();

    $row->refresh();
    $disabledLog = AuditLog::where('action', 'feature.disabled')
        ->where('department_id', $deptA->id)
        ->latest('id')
        ->first();

    expect($row->enabled)->toBeFalse()
        ->and($row->changed_by)->toBe($admin->id)
        ->and($disabledLog)->not->toBeNull()
        ->and($disabledLog->metadata['feature_key'] ?? $disabledLog->metadata['feature'])->toBe(Feature::ERP_API_INTEGRATION);
});

test('invalid feature key is rejected and no audit/false success', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment();
    $auditBefore = AuditLog::count();

    $this->actingAs($admin)->put(route('super-admin.features.update'), ['department_id' => $dept->id, 'feature' => 'NOPE', 'enabled' => true])
        ->assertSessionHasErrors(['feature']);

    expect(FeatureEntitlement::where('department_id', $dept->id)->exists())->toBeFalse();
    expect(AuditLog::count())->toBe($auditBefore);
});

test('non super admin cannot change department entitlements', function () {
    $dept = faDepartment();
    $admin = faEmployee($dept, Role::DEPARTMENT_ADMIN);

    $this->actingAs($admin)->put(route('super-admin.features.update'), ['department_id' => $dept->id, 'feature' => 'CSV_IMPORT', 'enabled' => true])->assertForbidden();
    $this->actingAs($admin)->put(route('super-admin.features.update'), ['department_id' => $dept->id, 'feature' => 'CSV_IMPORT', 'enabled' => true])->assertForbidden();
    expect(FeatureEntitlement::where('department_id', $dept->id)->where('feature', 'CSV_IMPORT')->exists())->toBeFalse();
});

test('guest cannot access feature management', function () {
    $this->get(route('super-admin.features.index'))->assertRedirect(route('login'));
    $this->put(route('super-admin.features.update'), [])->assertRedirect(route('login'));
});

test('department revocation blocks backend CSV import', function () {
    $dept = faDepartment();
    $admin = faEmployee($dept, Role::DEPARTMENT_ADMIN);
    faEnable($dept, 'EMPLOYEE_MANAGEMENT', true, $admin);
    // CSV_IMPORT disabled (no row)
    $file = UploadedFile::fake()->createWithContent('e.csv', "name,email\nRahul,rahul@example.com\n");

    $this->actingAs($admin)->post(route('department-admin.employees.import'), ['csv' => $file])->assertForbidden();
    expect(User::where('email', 'rahul@example.com')->exists())->toBeFalse();
});

test('employee management disabled blocks employee creation server side; preserves existing employees', function () {
    $dept = faDepartment();
    $admin = faEmployee($dept, Role::DEPARTMENT_ADMIN);
    $existing = faEmployee($dept, Role::SALES_EXECUTIVE, 'existing@example.com');
    faEnable($dept, 'EMPLOYEE_MANAGEMENT', false, $admin);

    $before = User::count();
    $this->actingAs($admin)->post(route('department-admin.employees.store'), [
        'name' => 'New', 'email' => 'new@example.com', 'password' => 'secret-password', 'password_confirmation' => 'secret-password',
    ])->assertForbidden();

    expect(User::count())->toBe($before)
        ->and(User::where('email', 'existing@example.com')->exists())->toBeTrue()
        ->and(DepartmentMembership::where('user_id', $existing->id)->exists())->toBeTrue();
});

test('inactive department blocks normal operations even if feature entitlements enabled', function () {
    $dept = faDepartment('X', Department::STATUS_INACTIVE);
    $user = faEmployee($dept, Role::SALES_EXECUTIVE);
    faEnable($dept, 'CSV_IMPORT', true);

    $svc = app(FeatureEntitlementService::class);
    expect($svc->enabled($dept, 'CSV_IMPORT'))->toBeFalse()
        ->and($svc->can($user, $dept, 'CSV_IMPORT'))->toBeFalse()
        ->and($svc->departmentOperational($dept))->toBeFalse()
        ->and(Department::whereKey($dept->id)->exists())->toBeTrue(); // records preserved, not deleted
});

test('real department status is authoritative over a stale DEPARTMENT_ACTIVE entitlement row', function () {
    $dept = faDepartment();
    $user = faEmployee($dept);
    faEnable($dept, 'DEPARTMENT_ACTIVE', false); // stale row from an older state
    faEnable($dept, 'CSV_IMPORT', true);

    $svc = app(FeatureEntitlementService::class);
    expect($dept->isActive())->toBeTrue()
        ->and($svc->enabled($dept, 'DEPARTMENT_ACTIVE'))->toBeTrue()
        ->and($svc->can($user, $dept, 'CSV_IMPORT'))->toBeTrue();
});

// ---------------- Employee-level ----------------

test('super admin can revoke and restore a feature for one employee only', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment();
    faEnable($dept, 'CSV_IMPORT', true, $admin);
    $rahul = faEmployee($dept, Role::SALES_EXECUTIVE, 'rahul@example.com');
    $priya = faEmployee($dept, Role::SALES_EXECUTIVE, 'priya@example.com');

    $this->actingAs($admin)->put(route('super-admin.features.employee.update', $rahul->id), ['feature' => 'CSV_IMPORT', 'enabled' => false, 'department_id' => $dept->id])->assertRedirect();

    $svc = app(FeatureEntitlementService::class);
    expect($svc->employeeOverride($rahul->id, 'CSV_IMPORT'))->toBeFalse()
        ->and($svc->can($rahul, $dept, 'CSV_IMPORT'))->toBeFalse()       // only this employee
        ->and($svc->can($priya, $dept, 'CSV_IMPORT'))->toBeTrue()         // other unaffected
        ->and($svc->enabled($dept, 'CSV_IMPORT'))->toBeTrue();            // department unchanged

    // restore
    $this->actingAs($admin)->put(route('super-admin.features.employee.update', $rahul->id), ['feature' => 'CSV_IMPORT', 'enabled' => true, 'department_id' => $dept->id])->assertRedirect();
    expect($svc->can($rahul, $dept, 'CSV_IMPORT'))->toBeTrue();
    expect(EmployeeFeaturePermission::where('user_id', $rahul->id)->where('feature_key', 'CSV_IMPORT')->count())->toBe(1);
});

test('employee-level enablement cannot override department-level disabled access', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment();
    $user = faEmployee($dept);
    faEnable($dept, 'CSV_IMPORT', false);

    $this->actingAs($admin)->put(route('super-admin.features.employee.update', $user->id), ['feature' => 'CSV_IMPORT', 'enabled' => true, 'department_id' => $dept->id])->assertRedirect();

    expect(app(FeatureEntitlementService::class)->can($user, $dept, 'CSV_IMPORT'))->toBeFalse();
    expect(app(FeatureEntitlementService::class)->employeeOverride($user->id, 'CSV_IMPORT'))->toBeTrue();
});

test('employee-level disabled does not modify department or other employees', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment();
    faEnable($dept, 'SECURE_QUOTATION_LINKS', true);
    $a = faEmployee($dept, Role::SALES_EXECUTIVE, 'a@example.com');
    $b = faEmployee($dept, Role::SALES_EXECUTIVE, 'b@example.com');

    $this->actingAs($admin)->put(route('super-admin.features.employee.update', $a->id), ['feature' => 'SECURE_QUOTATION_LINKS', 'enabled' => false, 'department_id' => $dept->id]);

    $svc = app(FeatureEntitlementService::class);
    expect($svc->enabled($dept, 'SECURE_QUOTATION_LINKS'))->toBeTrue()
        ->and($svc->can($a, $dept, 'SECURE_QUOTATION_LINKS'))->toBeFalse()
        ->and($svc->can($b, $dept, 'SECURE_QUOTATION_LINKS'))->toBeTrue();
});

test('non super admin cannot change employee feature permissions', function () {
    $dept = faDepartment();
    $admin = faEmployee($dept, Role::DEPARTMENT_ADMIN);
    $emp = faEmployee($dept);

    $this->actingAs($admin)->put(route('super-admin.features.employee.update', $emp->id), ['feature' => 'CSV_IMPORT', 'enabled' => false])->assertForbidden();
    expect(EmployeeFeaturePermission::where('user_id', $emp->id)->exists())->toBeFalse();
});

test('employee belongs to another department is rejected', function () {
    $admin = faSuperAdmin();
    $deptA = faDepartment('A');
    $deptB = faDepartment('B');
    $emp = faEmployee($deptA);

    $this->actingAs($admin)->put(route('super-admin.features.employee.update', $emp->id), ['feature' => 'CSV_IMPORT', 'enabled' => false, 'department_id' => $deptB->id])->assertStatus(422);
});

// ---------------- Centralized service: roles/features ----------------

test('centralized service enforces membership + role independently of React', function () {
    $dept = faDepartment();
    faEnable($dept, 'CSV_EXPORT', true);
    $user = faEmployee($dept, Role::SALES_EXECUTIVE);
    $outsider = User::factory()->create(['status' => User::STATUS_ACTIVE]);

    $svc = app(FeatureEntitlementService::class);
    expect($svc->can($user, $dept, 'CSV_EXPORT'))->toBeTrue()
        ->and($svc->can($outsider, $dept, 'CSV_EXPORT'))->toBeFalse()      // no membership
        ->and($svc->can($user, $dept, 'CSV_EXPORT', 'nonexistent.permission'))->toBeFalse(); // role/permission
});

test('sales executive effective access map respects department + employee + active status', function () {
    $dept = faDepartment();
    $user = faEmployee($dept, Role::SALES_EXECUTIVE);
    faEnable($dept, 'SECURE_QUOTATION_LINKS', true);
    faEnable($dept, 'CSV_IMPORT', true);
    faEnable($dept, 'CSV_EXPORT', false);
    faEnable($dept, 'ERP_API_INTEGRATION', true);

    $svc = app(FeatureEntitlementService::class);
    $map = $svc->featureAccess($user, $dept);

    expect($map['SECURE_QUOTATION_LINKS'])->toBeTrue()
        ->and($map['CSV_IMPORT'])->toBeTrue()
        ->and($map['CSV_EXPORT'])->toBeFalse()
        ->and($map['ERP_API_INTEGRATION'])->toBeTrue()
        ->and($map['DEPARTMENT_ACTIVE'])->toBeTrue();
});

test('inactive employee is blocked', function () {
    $dept = faDepartment();
    faEnable($dept, 'CSV_IMPORT', true);
    $user = faEmployee($dept);
    $user->forceFill(['status' => User::STATUS_INACTIVE])->save();

    expect(app(FeatureEntitlementService::class)->can($user, $dept, 'CSV_IMPORT'))->toBeFalse();
});

// ---------------- Department Admin integration ----------------

test('department admin CSV import requires CSV_IMPORT + EMPLOYEE_MANAGEMENT', function () {
    $dept = faDepartment();
    $admin = faEmployee($dept, Role::DEPARTMENT_ADMIN);
    faEnable($dept, 'EMPLOYEE_MANAGEMENT', true, $admin);
    // CSV_IMPORT disabled
    $file = UploadedFile::fake()->createWithContent('e.csv', "name,email\nRahul,rahul@example.com\n");
    $this->actingAs($admin)->post(route('department-admin.employees.import'), ['csv' => $file])->assertForbidden();
});

test('department admin feature access props computed backend not trusted', function () {
    $dept = faDepartment();
    $admin = faEmployee($dept, Role::DEPARTMENT_ADMIN);
    faEnable($dept, 'EMPLOYEE_MANAGEMENT', true);

    $this->actingAs($admin)->get(route('department-admin.employees'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->has('featureAccess')
            ->where('canAddEmployee', true)
            ->where('canImportCsv', false));
});

// ---------------- Sales Executive integration ----------------

test('sales executive feature access exposed; unrelated functionality not broken', function () {
    $dept = faDepartment();
    $user = faEmployee($dept, Role::SALES_EXECUTIVE);
    faEnable($dept, 'SECURE_QUOTATION_LINKS', true);

    $this->actingAs($user)->get(route('sales-executive.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('sales-executive/dashboard')
            ->has('featureAccess')
            ->where('featureAccess.SECURE_QUOTATION_LINKS', true)
            ->where('hasQuotationData', true));
});

// ---------------- Audit logging ----------------

test('department feature change creates audit record with previous + new values', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment();
    faEnable($dept, 'CSV_IMPORT', true, $admin);

    $this->actingAs($admin)->put(route('super-admin.features.update'), ['department_id' => $dept->id, 'feature' => 'CSV_IMPORT', 'enabled' => false]);

    $log = AuditLog::where('action', 'feature.disabled')->where('department_id', $dept->id)->latest('id')->first();
    expect($log)->not->toBeNull()
        ->and($log->actor_id)->toBe($admin->id)
        ->and($log->metadata['feature_key'] ?? $log->metadata['feature'])->toBe('CSV_IMPORT')
        ->and((bool) ($log->metadata['previous_value'] ?? false))->toBeTrue()
        ->and((bool) ($log->metadata['new_value'] ?? true))->toBeFalse();
});

test('employee feature change creates employee audit record with previous + new values', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment();
    $emp = faEmployee($dept);

    $this->actingAs($admin)->put(route('super-admin.features.employee.update', $emp->id), ['feature' => 'CSV_IMPORT', 'enabled' => false, 'department_id' => $dept->id]);

    $log = AuditLog::where('action', 'feature.employee_disabled')->where('target_id', null)->latest('id')->first()
        ?? AuditLog::where('action', 'feature.employee_disabled')->latest('id')->first();

    expect($log)->not->toBeNull()
        ->and($log->metadata['employee_id'] ?? null)->toBe($emp->id)
        ->and((bool) ($log->metadata['new_value'] ?? true))->toBeFalse()
        ->and($log->metadata['scope'] ?? null)->toBe('employee');
});

test('no secrets in feature audit metadata', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment();
    $this->actingAs($admin)->put(route('super-admin.features.update'), ['department_id' => $dept->id, 'feature' => 'CSV_IMPORT', 'enabled' => true]);
    $all = json_encode(AuditLog::all()->toArray());
    expect($all)->not->toContain(Hash::make('x'))->not->toContain('password')->not->toContain('token');
});

// ---------------- Feature Management page ----------------

test('feature management page renders real departments + MVP features + history', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment('Real Dept', 'active');

    $this->actingAs($admin)->get(route('super-admin.features.index'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('super-admin/features/index')
            ->has('mvpFeatures', 8)
            ->has('employeeFeatures')
            ->has('departmentPermissions')
            ->has('employeePermissions')
            ->has('history')
            ->where('title', 'Feature Management'));
});

test('feature history exposes actor, action, previous/new values and IP address', function () {
    $admin = faSuperAdmin();
    $dept = faDepartment('Audit Dept');

    $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.9'])
        ->actingAs($admin)
        ->put(route('super-admin.features.update'), [
            'department_id' => $dept->id,
            'feature' => 'CSV_IMPORT',
            'enabled' => true,
        ])
        ->assertRedirect();

    $this->actingAs($admin)->get(route('super-admin.features.index'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->has('history.data', 1)
            ->where('history.data.0.action', 'feature.enabled')
            ->where('history.data.0.featureKey', 'CSV_IMPORT')
            ->where('history.data.0.department', 'Audit Dept')
            ->where('history.data.0.admin', $admin->name)
            ->where('history.data.0.result', 'success')
            ->where('history.data.0.previousValue', false)
            ->where('history.data.0.newValue', true)
            ->where('history.data.0.ipAddress', '203.0.113.9'));
});

test('CSV_EXPORT disabled rejects backend export; enabled returns CSV', function () {
    $dept = faDepartment();
    $admin = faEmployee($dept, Role::DEPARTMENT_ADMIN);
    faEmployee($dept, Role::SALES_EXECUTIVE, 'x@example.com');

    $this->actingAs($admin)->get(route('department-admin.employees.export'))->assertForbidden();

    faEnable($dept, 'CSV_EXPORT', true, $admin);
    $res = $this->actingAs($admin)->get(route('department-admin.employees.export'))->assertOk();
    expect($res->headers->get('content-type'))->toContain('text/csv');
});

test('CSV_IMPORT employee-level override blocks only selected employee', function () {
    $dept = faDepartment();
    $admin = faEmployee($dept, Role::DEPARTMENT_ADMIN, 'admin@example.com');
    faEnable($dept, 'CSV_IMPORT', true, $admin);
    faEnable($dept, 'EMPLOYEE_MANAGEMENT', true, $admin);

    $svc = app(FeatureEntitlementService::class);
    $svc->setEmployeeEnabled($admin, 'CSV_IMPORT', false, $admin, $dept);

    $file = UploadedFile::fake()->createWithContent('e.csv', 'name,email
Rahul,rahul@example.com');
    $this->actingAs($admin)->post(route('department-admin.employees.import'), ['csv' => $file])->assertForbidden();
});

// ---------------- Existing database departments + dropdown/search ----------------

test('feature page departments can be searched by name, code, status and selected department', function () {
    $admin = faSuperAdmin();
    Department::create(['name' => 'Industrial Laser', 'code' => 'Cam-32C', 'status' => Department::STATUS_ACTIVE]);
    Department::create(['name' => 'Laser industry', 'code' => 'Cam-235-2A', 'status' => Department::STATUS_ACTIVE]);
    Department::create(['name' => 'Medical Manufacturing', 'code' => 'MEC-202-C', 'status' => Department::STATUS_INACTIVE]);
    Department::create(['name' => 'medial', 'code' => null, 'status' => Department::STATUS_INACTIVE]);

    // Partial, case-insensitive name search.
    $this->actingAs($admin)->get(route('super-admin.features.index', ['department_search' => 'laser']))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->has('departmentPermissions', 2)
            ->has('departments', 4) // dropdown always lists every DB department
            ->where('departmentPermissions.0.name', 'Industrial Laser')
            ->where('departmentPermissions.1.name', 'Laser industry'));

    // Partial code search (exact user example).
    $this->actingAs($admin)->get(route('super-admin.features.index', ['department_search' => 'cam-32c']))
        ->assertInertia(fn ($page) => $page
            ->has('departmentPermissions', 1)
            ->where('departmentPermissions.0.code', 'Cam-32C'));

    // Status filter alone.
    $this->actingAs($admin)->get(route('super-admin.features.index', ['department_status' => Department::STATUS_INACTIVE]))
        ->assertInertia(fn ($page) => $page->has('departmentPermissions', 2));

    // Filters combine.
    $this->actingAs($admin)->get(route('super-admin.features.index', ['department_search' => 'medical', 'department_status' => Department::STATUS_ACTIVE]))
        ->assertInertia(fn ($page) => $page->has('departmentPermissions', 0));

    // Selecting a department scopes the table to it (saved permissions).
    $department = Department::where('code', 'Cam-32C')->firstOrFail();
    $this->actingAs($admin)->get(route('super-admin.features.index', ['department_id' => $department->id]))
        ->assertInertia(fn ($page) => $page
            ->has('departmentPermissions', 1)
            ->where('departmentPermissions.0.id', $department->id)
            ->where('departmentPermissions.0.code', 'Cam-32C'));

    // No filters returns the full list.
    $this->actingAs($admin)->get(route('super-admin.features.index'))
        ->assertInertia(fn ($page) => $page->has('departmentPermissions', 4));
});

test('selected department shows its saved permission values, not defaults', function () {
    $admin = faSuperAdmin();
    $department = Department::create(['name' => 'Industrial Laser', 'code' => 'Cam-32C', 'status' => Department::STATUS_ACTIVE]);

    faEnable($department, 'EMPLOYEE_MANAGEMENT', true);
    faEnable($department, 'SECURE_QUOTATION_LINKS', false);
    faEnable($department, 'CSV_IMPORT', false);
    faEnable($department, 'CSV_EXPORT', false);

    $this->actingAs($admin)->get(route('super-admin.features.index', ['department_id' => $department->id, 'feature_search' => 'csv']))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->has('departmentPermissions', 1)
            ->where('departmentPermissions.0.features.EMPLOYEE_MANAGEMENT.enabled', true)
            ->where('departmentPermissions.0.features.SECURE_QUOTATION_LINKS.enabled', false)
            ->where('departmentPermissions.0.features.CSV_IMPORT.enabled', false)
            ->where('departmentPermissions.0.features.CSV_EXPORT.enabled', false)
            ->where('departmentPermissions.0.features.ERP_API_INTEGRATION.enabled', false)
            ->where('departmentPermissions.0.features.DEPARTMENT_ACTIVE.enabled', true)
            ->where('filters.feature_search', 'csv')
            ->has('mvpFeatures', 8));
});

test('department status reflected on the feature page after an entitlement change', function () {
    $admin = faSuperAdmin();
    $department = faDepartment('Status Dept');

    $this->actingAs($admin)->put(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => 'CSV_EXPORT',
        'enabled' => true,
    ])->assertRedirect();

    $this->actingAs($admin)->get(route('super-admin.features.index', ['department_id' => $department->id]))
        ->assertInertia(fn ($page) => $page
            ->where('departmentPermissions.0.features.CSV_EXPORT.enabled', true)
            ->where('departmentPermissions.0.features.CSV_IMPORT.enabled', false));
});

// ---------------- DEPARTMENT_ACTIVE uses real department status ----------------

test('DEPARTMENT_ACTIVE toggle updates real department status and blocks operations without deleting data', function () {
    $admin = faSuperAdmin();
    $department = faDepartment('Ops Dept');
    $deptAdmin = faEmployee($department, Role::DEPARTMENT_ADMIN, 'ops-admin@example.com');
    $sales = faEmployee($department, Role::SALES_EXECUTIVE, 'ops-sales@example.com');

    faEnable($department, 'EMPLOYEE_MANAGEMENT', true);
    faEnable($department, 'CSV_IMPORT', true);
    faEnable($department, 'CSV_EXPORT', true);

    $this->actingAs($admin)->put(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => 'DEPARTMENT_ACTIVE',
        'enabled' => false,
    ])->assertRedirect();

    expect($department->refresh()->status)->toBe(Department::STATUS_INACTIVE)
        ->and(app(FeatureEntitlementService::class)->can($deptAdmin, $department, 'CSV_IMPORT'))->toBeFalse();

    // Normal Department Admin and Sales Executive operations are blocked by the backend.
    $this->actingAs($deptAdmin)->get(route('department-admin.employees'))->assertForbidden();
    $this->actingAs($deptAdmin)->get(route('department-admin.employees.export'))->assertForbidden();
    $this->actingAs($deptAdmin)->post(route('department-admin.employees.store'), [
        'name' => 'Inactive Department Employee',
        'email' => 'inactive-department@example.com',
        'password' => 'secret-password',
        'password_confirmation' => 'secret-password',
    ])->assertForbidden();
    $this->actingAs($sales)->get(route('sales-executive.dashboard'))->assertForbidden();
    $this->actingAs($sales)->get(route('sales-executive.export'))->assertForbidden();

    // Nothing deleted: memberships, employees and other entitlements survive.
    expect(DepartmentMembership::where('user_id', $deptAdmin->id)->exists())->toBeTrue()
        ->and(DepartmentMembership::where('user_id', $sales->id)->exists())->toBeTrue()
        ->and(User::where('email', 'ops-sales@example.com')->exists())->toBeTrue()
        ->and(FeatureEntitlement::where('department_id', $department->id)->where('feature', 'CSV_IMPORT')->exists())->toBeTrue()
        ->and(User::where('email', 'inactive-department@example.com')->exists())->toBeFalse();

    // Reactivating restores operations but keeps other saved permissions.
    $this->actingAs($admin)->put(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => 'DEPARTMENT_ACTIVE',
        'enabled' => true,
    ])->assertRedirect();

    expect($department->refresh()->status)->toBe(Department::STATUS_ACTIVE);

    $this->actingAs($deptAdmin->fresh())->get(route('department-admin.employees'))->assertOk();
    $this->actingAs($sales->fresh())->get(route('sales-executive.dashboard'))->assertOk();

    expect(app(FeatureEntitlementService::class)->enabled($department->refresh(), 'CSV_IMPORT'))->toBeTrue();
});

test('inactive department blocks sales executive operations', function () {
    $department = faDepartment('Inactive Sales', Department::STATUS_INACTIVE);
    $user = faEmployee($department, Role::SALES_EXECUTIVE);

    $this->actingAs($user)->get(route('sales-executive.dashboard'))->assertForbidden();
});

test('department toggle returns the saved database state to JSON clients', function () {
    $admin = faSuperAdmin();
    $department = faDepartment('Json Dept');

    $this->actingAs($admin)->putJson(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => 'CSV_EXPORT',
        'enabled' => true,
    ])->assertOk()->assertJson([
        'department_id' => $department->id,
        'department_status' => Department::STATUS_ACTIVE,
        'feature' => 'CSV_EXPORT',
        'enabled' => true,
    ]);

    $saved = FeatureEntitlement::where('department_id', $department->id)->where('feature', 'CSV_EXPORT')->firstOrFail();
    expect($saved->enabled)->toBeTrue();
    expect(AuditLog::where('action', 'feature.enabled')->where('department_id', $department->id)->exists())->toBeTrue();
});

// ---------------- Exhaustive toggle audit ----------------

test('every MVP department toggle saves, audits, and survives a page refresh', function (string $feature) {
    $admin = faSuperAdmin();
    $department = faDepartment('Toggle '.$feature);
    faEnable($department, $feature, true, $admin);
    $auditBefore = AuditLog::count();

    $offResponse = $this->actingAs($admin)->putJson(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => $feature,
        'enabled' => false,
    ])->assertOk()->assertJson([
        'department_id' => $department->id,
        'feature' => $feature,
        'enabled' => false,
    ]);

    if ($feature === Feature::DEPARTMENT_ACTIVE) {
        expect($offResponse->json('department_status'))->toBe(Department::STATUS_INACTIVE);
    }

    $row = FeatureEntitlement::where('department_id', $department->id)
        ->whereIn('feature', Feature::storageVariants($feature))
        ->firstOrFail();

    expect($row->enabled)->toBeFalse()
        ->and($row->changed_by)->toBe($admin->id)
        ->and($row->changed_at)->not->toBeNull()
        ->and($department->refresh()->status)->toBe(
            $feature === Feature::DEPARTMENT_ACTIVE
                ? Department::STATUS_INACTIVE
                : Department::STATUS_ACTIVE,
        )
        ->and(AuditLog::count())->toBe($auditBefore + 1);

    $disabled = AuditLog::latest('id')->firstOrFail();
    expect($disabled->action)->toBe('feature.disabled')
        ->and($disabled->actor_id)->toBe($admin->id)
        ->and($disabled->department_id)->toBe($department->id)
        ->and($disabled->metadata['feature_key'])->toBe($feature)
        ->and((bool) $disabled->metadata['previous_value'])->toBeTrue()
        ->and((bool) $disabled->metadata['new_value'])->toBeFalse();

    $this->actingAs($admin)
        ->get(route('super-admin.features.index', ['department_id' => $department->id]))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where("departmentPermissions.0.features.{$feature}.enabled", false));

    $this->actingAs($admin)->putJson(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => $feature,
        'enabled' => true,
    ])->assertOk()->assertJson([
        'department_id' => $department->id,
        'feature' => $feature,
        'enabled' => true,
    ]);

    $row->refresh();
    expect($row->enabled)->toBeTrue()
        ->and($row->changed_by)->toBe($admin->id)
        ->and($row->changed_at)->not->toBeNull()
        ->and($department->refresh()->status)->toBe(Department::STATUS_ACTIVE);

    $enabled = AuditLog::latest('id')->firstOrFail();
    expect($enabled->action)->toBe('feature.enabled')
        ->and($enabled->actor_id)->toBe($admin->id)
        ->and($enabled->department_id)->toBe($department->id)
        ->and($enabled->metadata['feature_key'])->toBe($feature)
        ->and((bool) $enabled->metadata['previous_value'])->toBeFalse()
        ->and((bool) $enabled->metadata['new_value'])->toBeTrue();

    $this->actingAs($admin)
        ->get(route('super-admin.features.index', ['department_id' => $department->id]))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where("departmentPermissions.0.features.{$feature}.enabled", true));
})->with(Feature::mvpKeys());

test('department management status changes keep the department active feature row in sync', function () {
    $admin = faSuperAdmin();
    $department = faDepartment('Management Sync');
    $deptAdmin = faEmployee($department, Role::DEPARTMENT_ADMIN);
    faEnable($department, 'EMPLOYEE_MANAGEMENT', true, $admin);

    $this->actingAs($admin)
        ->post(route('super-admin.departments.deactivate', $department->id))
        ->assertRedirect();

    $disabled = FeatureEntitlement::where('department_id', $department->id)
        ->whereIn('feature', Feature::storageVariants(Feature::DEPARTMENT_ACTIVE))
        ->firstOrFail();

    expect($department->refresh()->status)->toBe(Department::STATUS_INACTIVE)
        ->and($disabled->enabled)->toBeFalse()
        ->and($disabled->changed_by)->toBe($admin->id);

    $this->actingAs($admin)
        ->post(route('super-admin.departments.activate', $department->id))
        ->assertRedirect();

    expect($department->refresh()->status)->toBe(Department::STATUS_ACTIVE)
        ->and($disabled->refresh()->enabled)->toBeTrue()
        ->and($disabled->changed_by)->toBe($admin->id);

    $this->actingAs($deptAdmin)->get(route('department-admin.employees'))->assertOk();
    expect(DepartmentMembership::where('user_id', $deptAdmin->id)->exists())->toBeTrue();
});

test('every employee feature toggle saves only that employee override and audits', function (string $feature) {
    $admin = faSuperAdmin();
    $department = faDepartment('Employee '.$feature);
    $target = faEmployee($department, Role::SALES_EXECUTIVE, 'target-'.$feature.'@example.com');
    $other = faEmployee($department, Role::SALES_EXECUTIVE, 'other-'.$feature.'@example.com');
    faEnable($department, $feature, true, $admin);

    $service = app(FeatureEntitlementService::class);
    $service->setEmployeeEnabled($target, $feature, true, $admin, $department);
    $auditBefore = AuditLog::count();
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.7']);

    $this->actingAs($admin)->putJson(route('super-admin.features.employee.update', $target->id), [
        'feature' => $feature,
        'enabled' => false,
        'department_id' => $department->id,
    ])->assertOk()->assertJson([
        'user_id' => $target->id,
        'department_id' => $department->id,
        'feature' => $feature,
        'enabled' => false,
    ]);

    $row = EmployeeFeaturePermission::where('user_id', $target->id)
        ->where('department_id', $department->id)
        ->where('feature_key', $feature)
        ->firstOrFail();

    expect($row->enabled)->toBeFalse()
        ->and($row->changed_by)->toBe($admin->id)
        ->and($row->changed_at)->not->toBeNull()
        ->and(EmployeeFeaturePermission::where('user_id', $target->id)->where('feature_key', $feature)->count())->toBe(1)
        ->and($service->can($target, $department, $feature))->toBeFalse()
        ->and($service->can($other, $department, $feature))->toBeTrue()
        ->and($service->enabled($department, $feature))->toBeTrue()
        ->and(AuditLog::count())->toBe($auditBefore + 1);

    $disabled = AuditLog::latest('id')->firstOrFail();
    expect($disabled->action)->toBe('feature.employee_disabled')
        ->and($disabled->actor_id)->toBe($admin->id)
        ->and($disabled->department_id)->toBe($department->id)
        ->and($disabled->metadata['scope'])->toBe('employee')
        ->and($disabled->metadata['employee_id'])->toBe($target->id)
        ->and($disabled->metadata['feature_key'])->toBe($feature)
        ->and((bool) $disabled->metadata['previous_value'])->toBeTrue()
        ->and((bool) $disabled->metadata['new_value'])->toBeFalse()
        ->and($disabled->ip_address)->toBe('198.51.100.7');

    $this->actingAs($admin)
        ->get(route('super-admin.features.index', [
            'employee_search' => $target->email,
            'employee_department' => (string) $department->id,
        ]))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('employeePermissions.data.0.id', $target->id)
            ->where('employeePermissions.data.0.departmentId', $department->id)
            ->where("employeePermissions.data.0.features.{$feature}.enabled", false)
            ->where("employeePermissions.data.0.features.{$feature}.explicit", true));

    $this->actingAs($admin)->putJson(route('super-admin.features.employee.update', $target->id), [
        'feature' => $feature,
        'enabled' => true,
        'department_id' => $department->id,
    ])->assertOk()->assertJson([
        'user_id' => $target->id,
        'department_id' => $department->id,
        'feature' => $feature,
        'enabled' => true,
    ]);

    $row->refresh();
    expect($row->enabled)->toBeTrue()
        ->and($row->changed_by)->toBe($admin->id)
        ->and($row->changed_at)->not->toBeNull()
        ->and(EmployeeFeaturePermission::where('user_id', $target->id)->where('feature_key', $feature)->count())->toBe(1)
        ->and($service->can($target, $department, $feature))->toBeTrue();

    $enabled = AuditLog::latest('id')->firstOrFail();
    expect($enabled->action)->toBe('feature.employee_enabled')
        ->and((bool) $enabled->metadata['previous_value'])->toBeFalse()
        ->and((bool) $enabled->metadata['new_value'])->toBeTrue();
})->with([
    Feature::ERP_API_INTEGRATION,
    Feature::EMPLOYEE_MANAGEMENT,
    Feature::SECURE_QUOTATION_LINKS,
    Feature::CSV_IMPORT,
    Feature::CSV_EXPORT,
]);

test('DEPARTMENT_ACTIVE cannot be overridden per employee', function () {
    $admin = faSuperAdmin();
    $department = faDepartment('Employee Department Active');
    $employee = faEmployee($department);

    $this->actingAs($admin)->put(route('super-admin.features.employee.update', $employee->id), [
        'feature' => Feature::DEPARTMENT_ACTIVE,
        'enabled' => false,
        'department_id' => $department->id,
    ])->assertStatus(422);

    expect(EmployeeFeaturePermission::where('user_id', $employee->id)
        ->where('feature_key', Feature::DEPARTMENT_ACTIVE)
        ->exists())->toBeFalse();
});

test('employee override is scoped to the selected department for multi-department users', function () {
    $admin = faSuperAdmin();
    $first = faDepartment('First Dept');
    $second = faDepartment('Second Dept');
    $user = faEmployee($first, Role::SALES_EXECUTIVE, 'multi@example.com');
    $role = Role::where('slug', Role::SALES_EXECUTIVE)->firstOrFail();

    DepartmentMembership::create([
        'user_id' => $user->id,
        'department_id' => $second->id,
        'role_id' => $role->id,
        'status' => DepartmentMembership::STATUS_ACTIVE,
    ]);

    faEnable($first, 'CSV_IMPORT', true, $admin);
    faEnable($second, 'CSV_IMPORT', true, $admin);

    $service = app(FeatureEntitlementService::class);

    $this->actingAs($admin)->putJson(route('super-admin.features.employee.update', $user->id), [
        'feature' => 'CSV_IMPORT',
        'enabled' => false,
        'department_id' => $first->id,
    ])->assertOk();

    expect($service->can($user, $first, 'CSV_IMPORT'))->toBeFalse()
        ->and($service->can($user, $second, 'CSV_IMPORT'))->toBeTrue()
        ->and(EmployeeFeaturePermission::where('user_id', $user->id)->count())->toBe(1)
        ->and(EmployeeFeaturePermission::where('user_id', $user->id)->where('department_id', $first->id)->where('enabled', false)->exists())->toBeTrue();

    $this->actingAs($admin)->putJson(route('super-admin.features.employee.update', $user->id), [
        'feature' => 'CSV_IMPORT',
        'enabled' => false,
        'department_id' => $second->id,
    ])->assertOk();

    expect($service->can($user, $first, 'CSV_IMPORT'))->toBeFalse()
        ->and($service->can($user, $second, 'CSV_IMPORT'))->toBeFalse()
        ->and(EmployeeFeaturePermission::where('user_id', $user->id)->count())->toBe(2);

    // Restoring one department must not restore or alter the other department.
    $this->actingAs($admin)->putJson(route('super-admin.features.employee.update', $user->id), [
        'feature' => 'CSV_IMPORT',
        'enabled' => true,
        'department_id' => $first->id,
    ])->assertOk();

    expect($service->can($user, $first, 'CSV_IMPORT'))->toBeTrue()
        ->and($service->can($user, $second, 'CSV_IMPORT'))->toBeFalse()
        ->and(EmployeeFeaturePermission::where('user_id', $user->id)->count())->toBe(2);

    $this->actingAs($admin)
        ->get(route('super-admin.features.index', [
            'employee_search' => $user->email,
            'employee_department' => (string) $second->id,
        ]))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('employeePermissions.data.0.departmentId', $second->id)
            ->where('employeePermissions.data.0.features.CSV_IMPORT.enabled', false)
            ->where('employeePermissions.data.0.features.CSV_IMPORT.explicit', true));
});

test('effective access hierarchy enforces all four department feature and employee combinations', function () {
    $admin = faSuperAdmin();
    $department = faDepartment('Hierarchy Dept');
    $user = faEmployee($department, Role::SALES_EXECUTIVE);
    $service = app(FeatureEntitlementService::class);

    // Active + department ON + employee ON => allowed.
    faEnable($department, 'CSV_IMPORT', true, $admin);
    $service->setEmployeeEnabled($user, 'CSV_IMPORT', true, $admin, $department);
    expect($service->can($user, $department, 'CSV_IMPORT'))->toBeTrue();

    // Active + department ON + employee OFF => denied.
    $service->setEmployeeEnabled($user, 'CSV_IMPORT', false, $admin, $department);
    expect($service->can($user, $department, 'CSV_IMPORT'))->toBeFalse();

    // Active + department OFF + employee ON => denied (employee cannot override department).
    faEnable($department, 'CSV_IMPORT', false, $admin);
    $service->setEmployeeEnabled($user, 'CSV_IMPORT', true, $admin, $department);
    expect($service->can($user, $department, 'CSV_IMPORT'))->toBeFalse();

    // Inactive + department ON + employee ON => denied.
    faEnable($department, 'CSV_IMPORT', true, $admin);
    $service->setEmployeeEnabled($user, 'CSV_IMPORT', true, $admin, $department);
    $department->forceFill(['status' => Department::STATUS_INACTIVE])->save();
    expect($service->can($user, $department->refresh(), 'CSV_IMPORT'))->toBeFalse();
});

test('employee management OFF blocks creation, ON restores it, and an employee override can block it again', function () {
    $superAdmin = faSuperAdmin();
    $department = faDepartment('Employee Mgmt Dept');
    $admin = faEmployee($department, Role::DEPARTMENT_ADMIN, 'employee-admin@example.com');
    $before = User::count();

    faEnable($department, 'EMPLOYEE_MANAGEMENT', false, $superAdmin);
    $this->actingAs($admin)->post(route('department-admin.employees.store'), [
        'name' => 'Blocked Employee',
        'email' => 'blocked-employee@example.com',
        'password' => 'secret-password',
        'password_confirmation' => 'secret-password',
    ])->assertForbidden();
    expect(User::count())->toBe($before);

    faEnable($department, 'EMPLOYEE_MANAGEMENT', true, $superAdmin);
    $this->actingAs($admin)->post(route('department-admin.employees.store'), [
        'name' => 'Allowed Employee',
        'email' => 'allowed-employee@example.com',
        'password' => 'secret-password',
        'password_confirmation' => 'secret-password',
    ])->assertRedirect();

    $created = User::where('email', 'allowed-employee@example.com')->first();
    expect($created)->not->toBeNull()
        ->and(DepartmentMembership::where('user_id', $created?->id)->where('department_id', $department->id)->exists())->toBeTrue();

    app(FeatureEntitlementService::class)->setEmployeeEnabled($admin, 'EMPLOYEE_MANAGEMENT', false, $superAdmin, $department);

    $this->actingAs($admin)->post(route('department-admin.employees.store'), [
        'name' => 'Override Blocked',
        'email' => 'override-blocked@example.com',
        'password' => 'secret-password',
        'password_confirmation' => 'secret-password',
    ])->assertForbidden();

    expect(User::where('email', 'override-blocked@example.com')->exists())->toBeFalse()
        ->and(User::where('email', 'allowed-employee@example.com')->exists())->toBeTrue();
});

test('CSV import preview and commit are blocked when CSV_IMPORT is off and work when on', function () {
    $department = faDepartment('CSV Import Dept');
    $admin = faEmployee($department, Role::DEPARTMENT_ADMIN, 'csv-admin@example.com');
    faEnable($department, 'EMPLOYEE_MANAGEMENT', true, $admin);

    $file = UploadedFile::fake()->createWithContent('employees.csv', "name,email\nRahul,rahul-import@example.com\n");

    $this->actingAs($admin)
        ->post(route('department-admin.employees.import-preview'), ['csv' => $file])
        ->assertForbidden();
    $this->actingAs($admin)
        ->post(route('department-admin.employees.import'), ['csv' => $file])
        ->assertForbidden();
    expect(User::where('email', 'rahul-import@example.com')->exists())->toBeFalse();

    faEnable($department, 'CSV_IMPORT', true, $admin);

    $this->actingAs($admin)
        ->post(route('department-admin.employees.import-preview'), ['csv' => $file])
        ->assertOk()
        ->assertJson(['valid_rows' => 1]);

    $this->actingAs($admin)
        ->post(route('department-admin.employees.import'), ['csv' => $file])
        ->assertRedirect();

    $employee = User::where('email', 'rahul-import@example.com')->first();
    expect($employee)->not->toBeNull()
        ->and(DepartmentMembership::where('user_id', $employee?->id)->where('department_id', $department->id)->exists())->toBeTrue();
});

test('ERP/API integration is blocked when disabled and available when enabled', function () {
    $department = faDepartment('ERP Dept');
    $admin = faEmployee($department, Role::DEPARTMENT_ADMIN);

    $this->actingAs($admin)->get(route('department-admin.integrations'))->assertForbidden();

    faEnable($department, 'ERP_API_INTEGRATION', true);

    $this->actingAs($admin)->get(route('department-admin.integrations'))->assertOk();

    app(FeatureEntitlementService::class)->setEmployeeEnabled($admin, 'ERP_API_INTEGRATION', false, null, $department);
    $this->actingAs($admin)->get(route('department-admin.integrations'))->assertForbidden();
});

test('sales executive CSV export respects department entitlement and employee override', function () {
    $admin = faSuperAdmin();
    $department = faDepartment('Sales Export Dept');
    $sales = faEmployee($department, Role::SALES_EXECUTIVE, 'sales-export@example.com');
    $service = app(FeatureEntitlementService::class);

    $this->actingAs($sales)->get(route('sales-executive.export'))->assertForbidden();

    faEnable($department, 'CSV_EXPORT', true, $admin);
    $export = $this->actingAs($sales)->get(route('sales-executive.export'))->assertOk();
    expect($export->headers->get('content-type'))->toContain('text/csv');

    $service->setEmployeeEnabled($sales, 'CSV_EXPORT', false, $admin, $department);
    $this->actingAs($sales)->get(route('sales-executive.export'))->assertForbidden();

    $service->setEmployeeEnabled($sales, 'CSV_EXPORT', true, $admin, $department);
    $this->actingAs($sales)->get(route('sales-executive.export'))->assertOk();
});

test('invalid department, employee, and feature identifiers are rejected without writes or false audits', function () {
    $admin = faSuperAdmin();
    $department = faDepartment('Validation Dept');
    $employee = faEmployee($department, Role::SALES_EXECUTIVE, 'validated@example.com');
    $auditBefore = AuditLog::count();

    $this->actingAs($admin)->put(route('super-admin.features.update'), [
        'department_id' => 999999,
        'feature' => 'CSV_IMPORT',
        'enabled' => true,
    ])->assertSessionHasErrors(['department_id']);

    $this->actingAs($admin)->put(route('super-admin.features.employee.update', 999999), [
        'feature' => 'CSV_IMPORT',
        'enabled' => false,
        'department_id' => $department->id,
    ])->assertNotFound();

    $this->actingAs($admin)->put(route('super-admin.features.employee.update', $employee->id), [
        'feature' => 'NOT_A_FEATURE',
        'enabled' => false,
        'department_id' => $department->id,
    ])->assertSessionHasErrors(['feature']);

    expect(FeatureEntitlement::where('department_id', 999999)->exists())->toBeFalse()
        ->and(EmployeeFeaturePermission::where('user_id', $employee->id)->exists())->toBeFalse()
        ->and(AuditLog::count())->toBe($auditBefore);
});

test('guest and non super admins cannot change employee feature permissions', function () {
    $department = faDepartment('Employee Security');
    $deptAdmin = faEmployee($department, Role::DEPARTMENT_ADMIN);
    $sales = faEmployee($department, Role::SALES_EXECUTIVE);
    $target = faEmployee($department, Role::SALES_EXECUTIVE, 'target-secure@example.com');

    $this->put(route('super-admin.features.employee.update', $target->id), [
        'feature' => 'CSV_IMPORT',
        'enabled' => false,
    ])->assertRedirect(route('login'));

    foreach ([$deptAdmin, $sales] as $actor) {
        $this->actingAs($actor)->put(route('super-admin.features.employee.update', $target->id), [
            'feature' => 'CSV_IMPORT',
            'enabled' => false,
            'department_id' => $department->id,
        ])->assertForbidden();
    }

    expect(EmployeeFeaturePermission::where('user_id', $target->id)->exists())->toBeFalse();
});

test('audit failure rolls back the entitlement write atomically', function () {
    $admin = faSuperAdmin();
    $department = faDepartment('Rollback Dept');

    $mock = Mockery::mock(RecordAuditLog::class);
    $mock->shouldReceive('fromRequest')->once()->andThrow(new RuntimeException('audit unavailable'));
    $this->app->instance(RecordAuditLog::class, $mock);

    $this->withoutExceptionHandling();

    try {
        $this->actingAs($admin)->put(route('super-admin.features.update'), [
            'department_id' => $department->id,
            'feature' => 'CSV_IMPORT',
            'enabled' => true,
        ]);
    } catch (RuntimeException) {
        // Expected: the transaction must roll back when the audit write fails.
    }

    expect(FeatureEntitlement::where('department_id', $department->id)->exists())->toBeFalse()
        ->and(AuditLog::where('department_id', $department->id)->exists())->toBeFalse();
});

test('permission hierarchy is enforced through actual backend requests', function () {
    $superAdmin = faSuperAdmin();
    $department = faDepartment('Request Hierarchy Dept');
    $admin = faEmployee($department, Role::DEPARTMENT_ADMIN, 'request-hierarchy-admin@example.com');
    $service = app(FeatureEntitlementService::class);
    $route = route('department-admin.integrations');

    // Active department + department feature ON + employee override ON => allowed.
    faEnable($department, Feature::ERP_API_INTEGRATION, true, $superAdmin);
    $service->setEmployeeEnabled($admin, Feature::ERP_API_INTEGRATION, true, $superAdmin, $department);
    $this->actingAs($admin)->get($route)->assertOk();

    // Active department + department feature ON + employee override OFF => denied.
    $service->setEmployeeEnabled($admin, Feature::ERP_API_INTEGRATION, false, $superAdmin, $department);
    $this->actingAs($admin)->get($route)->assertForbidden();

    // Active department + department feature OFF + employee override ON => denied.
    $service->setEmployeeEnabled($admin, Feature::ERP_API_INTEGRATION, true, $superAdmin, $department);
    $this->actingAs($superAdmin)->putJson(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => Feature::ERP_API_INTEGRATION,
        'enabled' => false,
    ])->assertOk();
    $this->actingAs($admin)->get($route)->assertForbidden();

    // Inactive department + department feature ON + employee override ON => denied.
    $this->actingAs($superAdmin)->putJson(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => Feature::ERP_API_INTEGRATION,
        'enabled' => true,
    ])->assertOk();
    $this->actingAs($superAdmin)->putJson(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => Feature::DEPARTMENT_ACTIVE,
        'enabled' => false,
    ])->assertOk();
    $this->actingAs($admin)->get($route)->assertForbidden();

    // Restore active status; the employee override was never discarded.
    $this->actingAs($superAdmin)->putJson(route('super-admin.features.update'), [
        'department_id' => $department->id,
        'feature' => Feature::DEPARTMENT_ACTIVE,
        'enabled' => true,
    ])->assertOk();
    $this->actingAs($admin)->get($route)->assertOk();
});
