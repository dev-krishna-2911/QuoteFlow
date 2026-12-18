<?php

use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\DepartmentMessage;
use App\Models\FeatureEntitlement;
use App\Models\Quotation;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

/** @return array{0:Department, 1:User, 2:User} department, admin, employee */
function damDepartment(string $name): array
{
    $department = Department::create(['name' => $name, 'status' => Department::STATUS_ACTIVE]);
    $people = [];
    foreach ([Role::DEPARTMENT_ADMIN, Role::SALES_EXECUTIVE] as $slug) {
        $role = Role::firstOrCreate(['slug' => $slug], ['name' => $slug]);
        $user = User::factory()->create(['email_verified_at' => now()]);
        $user->forceFill(['status' => User::STATUS_ACTIVE])->save();
        DepartmentMembership::query()->create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);
        $people[] = $user;
    }

    return [$department, ...$people];
}

test('an employee and the admin can message each other and unread counts follow', function () {
    [, $admin, $employee] = damDepartment('Own');

    $this->actingAs($employee)->post('/sales-executive/messages', ['body' => 'Need help'])->assertRedirect();
    $this->actingAs($admin)->get('/department-admin/messages')->assertInertia(fn (Assert $page) => $page
        ->where('unreadMessages', 1)
        ->where('people.0.unread', 1));
    $this->actingAs($admin)->get('/department-admin/messages?employee='.$employee->id)->assertInertia(fn (Assert $page) => $page
        ->where('messages.0.body', 'Need help')
        ->where('unreadMessages', 0));

    $this->actingAs($admin)->post('/department-admin/messages/'.$employee->id, ['body' => 'On it'])->assertRedirect();
    $this->actingAs($employee)->get('/sales-executive/messages')->assertInertia(fn (Assert $page) => $page
        ->has('messages', 2)
        ->where('messages.1.mine', false));
    expect(DepartmentMessage::query()->whereNull('read_at')->count())->toBe(0);
});

test('messages never cross departments', function () {
    [, , $employee] = damDepartment('Own');
    [, $otherAdmin, $otherEmployee] = damDepartment('Other');
    $this->actingAs($employee)->post('/sales-executive/messages', ['body' => 'Private']);

    $this->actingAs($otherAdmin)->get('/department-admin/messages?employee='.$employee->id)->assertInertia(fn (Assert $page) => $page
        ->where('selected', null)
        ->has('messages', 0)
        ->has('people', 1));
    $this->actingAs($otherAdmin)->post('/department-admin/messages/'.$employee->id, ['body' => 'x'])->assertNotFound();
    $this->actingAs($otherEmployee)->get('/sales-executive/messages')->assertInertia(fn (Assert $page) => $page->has('messages', 0));
});

test('a message to everyone reaches only the own department', function () {
    [$department, $admin] = damDepartment('Own');
    damDepartment('Other');

    $this->actingAs($admin)->post('/department-admin/messages/broadcast', ['body' => 'Meeting'])->assertRedirect();

    expect(DepartmentMessage::query()->pluck('department_id')->all())->toBe([$department->id]);
});

test('an admin can revoke and give back a feature for one employee', function () {
    [$department, $admin, $employee] = damDepartment('Own');
    FeatureEntitlement::query()->create(['department_id' => $department->id, 'feature' => Feature::CSV_EXPORT, 'enabled' => true]);
    $url = "/department-admin/employees/{$employee->id}/permissions";

    $this->actingAs($employee)->get('/sales-executive/customers/export')->assertOk();

    $this->actingAs($admin)->putJson($url, ['feature' => Feature::CSV_EXPORT, 'allowed' => false])->assertOk();
    $this->actingAs($employee)->get('/sales-executive/customers/export')->assertForbidden();

    $this->actingAs($admin)->putJson($url, ['feature' => Feature::CSV_EXPORT, 'allowed' => true])->assertOk();
    $this->actingAs($employee)->get('/sales-executive/customers/export')->assertOk();
});

test('revoking quotation creation blocks making quotations and items', function () {
    [, $admin, $employee] = damDepartment('Own');

    $this->actingAs($admin)->putJson("/department-admin/employees/{$employee->id}/permissions", ['feature' => Feature::MANUAL_QUOTATION_CREATION, 'allowed' => false])->assertOk();

    $this->actingAs($employee)->get('/sales-executive/quotations/create')->assertForbidden();
    $this->actingAs($employee)->get('/sales-executive/items/create')->assertForbidden();
});

test('permissions cannot be changed for other departments, admins or unknown features', function () {
    [, $admin, $employee] = damDepartment('Own');
    [, $otherAdmin] = damDepartment('Other');
    $body = ['feature' => Feature::CSV_EXPORT, 'allowed' => false];

    $this->actingAs($otherAdmin)->putJson("/department-admin/employees/{$employee->id}/permissions", $body)->assertNotFound();
    $this->actingAs($admin)->putJson("/department-admin/employees/{$admin->id}/permissions", $body)->assertForbidden();
    $this->actingAs($admin)->putJson("/department-admin/employees/{$employee->id}/permissions", ['feature' => Feature::DEPARTMENT_ACTIVE, 'allowed' => false])->assertUnprocessable();
    $this->actingAs($employee)->getJson("/department-admin/employees/{$employee->id}/permissions")->assertForbidden();
});

test('approval requests show with their note and can be approved or rejected', function () {
    [$department, $admin, $employee] = damDepartment('Own');
    [, $otherAdmin] = damDepartment('Other');
    $customer = Customer::query()->create(['department_id' => $department->id, 'name' => 'Acme', 'created_by' => $employee->id]);

    [$first, $second] = array_map(fn (int $i): Quotation => Quotation::query()->create([
        'department_id' => $department->id,
        'customer_id' => $customer->id,
        'customer_name' => $customer->name,
        'created_by' => $employee->id,
        'quotation_number' => "QTN-DAM-{$i}",
        'title' => 'Test',
        'status' => Quotation::STATUS_PENDING_APPROVAL,
        'currency' => 'INR',
        'total' => 100,
        'submitted_at' => now()->addMinutes($i),
        'issue_date' => now(),
    ]), [1, 2]);
    // Set by the workflow on submit, so not mass-assignable.
    $first->forceFill(['submit_message' => 'Please check the discount'])->save();

    $this->actingAs($admin)->get('/department-admin/messages')->assertInertia(fn (Assert $page) => $page
        ->has('approvals', 2)
        ->where('approvals.0.number', 'QTN-DAM-1')
        ->where('approvals.0.message', 'Please check the discount'));
    $this->actingAs($otherAdmin)->get('/department-admin/messages')->assertInertia(fn (Assert $page) => $page
        ->has('approvals', 0));
    $this->actingAs($otherAdmin)->post("/sales-executive/quotations/{$first->id}/approve")->assertNotFound();

    $this->actingAs($admin)->post("/sales-executive/quotations/{$first->id}/approve")->assertRedirect();
    $this->actingAs($admin)->post("/sales-executive/quotations/{$second->id}/return", ['comment' => 'Too high'])->assertRedirect();

    expect($first->refresh()->status)->toBe(Quotation::STATUS_APPROVED)
        ->and($second->refresh()->status)->toBe(Quotation::STATUS_DRAFT)
        ->and($second->return_comment)->toBe('Too high');
});

test('the unread badge endpoint counts only the signed-in person\'s own unread messages', function () {
    [, $admin, $employee] = damDepartment('Own');
    [, $otherAdmin] = damDepartment('Other');

    $this->get('/messages/unread-count')->assertRedirect('/login');
    $this->actingAs($admin)->getJson('/messages/unread-count')->assertOk()->assertExactJson(['unread' => 0]);

    $this->actingAs($employee)->post('/sales-executive/messages', ['body' => 'One']);
    $this->actingAs($employee)->post('/sales-executive/messages', ['body' => 'Two']);

    $this->actingAs($admin)->getJson('/messages/unread-count')
        ->assertOk()
        ->assertExactJson(['unread' => 2])
        ->assertHeader('Cache-Control', 'no-store, private');
    // Another department's admin never sees them.
    $this->actingAs($otherAdmin)->getJson('/messages/unread-count')->assertExactJson(['unread' => 0]);
    // Polling the count does not mark anything read.
    $this->actingAs($admin)->getJson('/messages/unread-count')->assertExactJson(['unread' => 2]);

    $this->actingAs($admin)->post('/department-admin/messages/'.$employee->id, ['body' => 'Reply']);
    $this->actingAs($employee)->getJson('/messages/unread-count')->assertExactJson(['unread' => 1]);
    $this->actingAs($admin)->get('/department-admin/messages?employee='.$employee->id);
    $this->actingAs($admin)->getJson('/messages/unread-count')->assertExactJson(['unread' => 0]);
});
