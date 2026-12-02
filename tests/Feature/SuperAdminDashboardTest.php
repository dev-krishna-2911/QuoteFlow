<?php

use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;

function saAdmin(): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);

    $user = User::factory()->create();
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

test('dashboard exposes total employees counting distinct users with active memberships', function () {
    $admin = saAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);

    $member = User::factory()->create();
    DepartmentMembership::create(['user_id' => $member->id, 'department_id' => $department->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);

    // Inactive membership must not count as an employee.
    $inactive = User::factory()->create();
    DepartmentMembership::create(['user_id' => $inactive->id, 'department_id' => $department->id, 'status' => DepartmentMembership::STATUS_INACTIVE]);

    $this->actingAs($admin)
        ->get(route('super-admin.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page->where('stats.totalEmployees', 1));
});

test('dashboard exposes platform activity in the last 24 hours from audit logs', function () {
    $admin = saAdmin();

    // recent event
    AuditLog::create(['action' => 'department.created', 'result' => 'success', 'created_at' => now()->subHours(2)]);
    // old event (outside 24h)
    AuditLog::create(['action' => 'department.updated', 'result' => 'success', 'created_at' => now()->subDays(3)]);

    $this->actingAs($admin)
        ->get(route('super-admin.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page->where('stats.platformActivity24h', 1));
});

test('dashboard does not invent quotation or customer data', function () {
    $admin = saAdmin();

    $this->actingAs($admin)
        ->get(route('super-admin.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('stats.hasQuotationData', false)
            ->where('stats.totalQuotations', null)
            ->where('stats.totalCustomers', null)
            ->where('stats.quotations', null)
            ->where('stats.customers', null)
            ->where('monthlyQuotationTrends.hasQuotationData', false)
            ->where('monthlyQuotationTrends.trends', []));
});

test('top departments are ranked from real membership data', function () {
    $admin = saAdmin();
    $big = Department::create(['name' => 'Big', 'status' => Department::STATUS_ACTIVE]);
    $small = Department::create(['name' => 'Small', 'status' => Department::STATUS_ACTIVE]);

    DepartmentMembership::create(['user_id' => $admin->id, 'department_id' => $big->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);
    $member = User::factory()->create();
    DepartmentMembership::create(['user_id' => $member->id, 'department_id' => $big->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);
    DepartmentMembership::create(['user_id' => $member->id, 'department_id' => $small->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);

    $this->actingAs($admin)
        ->get(route('super-admin.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('topDepartments.items.0.name', 'Big')
            ->where('topDepartments.items.0.quotationCount', null));
});

test('recent platform activities come from audit logs and support filtering + pagination', function () {
    $admin = saAdmin();
    $department = Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);

    AuditLog::create(['action' => 'department.created', 'actor_label' => 'Ada', 'department_id' => $department->id, 'result' => 'success', 'created_at' => now()]);
    AuditLog::create(['action' => 'feature.enabled', 'actor_label' => 'Bob', 'department_id' => $department->id, 'result' => 'success', 'created_at' => now()]);

    $this->actingAs($admin)
        ->get(route('super-admin.dashboard', ['search' => 'feature']))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('activities.total', 1)
            ->where('activities.data.0.action', 'feature.enabled')
            ->where('activities.data.0.status', 'Updated'));
});

test('failed audit events map to Failed status', function () {
    $admin = saAdmin();

    AuditLog::create(['action' => 'feature.disabled', 'result' => AuditLog::RESULT_FAILURE, 'created_at' => now()]);

    $this->actingAs($admin)
        ->get(route('super-admin.dashboard'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page->where('activities.data.0.status', 'Failed'));
});
