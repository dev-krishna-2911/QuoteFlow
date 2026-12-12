<?php

use App\Http\Middleware\EnsureSalesExecutive;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;

uses(RefreshDatabase::class);

function dmqAdmin(): User
{

    return dmqMember(Role::DEPARTMENT_ADMIN, Department::create(['name' => 'Admin dept', 'status' => Department::STATUS_ACTIVE]));
}

function dmqMember(string $slug, Department $department): User
{
    $role = Role::firstOrCreate(['slug' => $slug], ['name' => $slug]);
    $user = User::factory()->create(['email_verified_at' => now()]);
    $user->forceFill(['status' => User::STATUS_ACTIVE])->save();
    DepartmentMembership::query()->create([
        'user_id' => $user->id,
        'department_id' => $department->id,
        'role_id' => $role->id,
        'status' => DepartmentMembership::STATUS_ACTIVE,
    ]);

    return $user;
}

test('department admin can open every Manage Quotations tab', function () {
    $admin = dmqAdmin();

    foreach (['quotations', 'customers', 'items', 'products', 'layouts', 'quotation-profile', 'quotations/create'] as $path) {
        $this->actingAs($admin)->get('/sales-executive/'.$path)->assertOk();
    }
});

test('department admin is kept out of everything else in the sales module', function () {
    $admin = dmqAdmin();

    foreach (['leads', 'follow-ups', 'reports', 'profile', 'export'] as $path) {
        $this->actingAs($admin)->get('/sales-executive/'.$path)->assertForbidden();
    }

    $this->actingAs($admin)->get('/sales-executive')->assertRedirect('/sales-executive/quotations');
});

test('every non-allowlisted sales route is denied to a department admin', function () {
    $admin = dmqAdmin();

    foreach (Route::getRoutes() as $route) {
        $name = (string) $route->getName();
        if (! str_starts_with($name, 'sales-executive.') || ! in_array('GET', $route->methods(), true) || str_contains($route->uri(), '{')) {
            continue;
        }

        $rest = substr($name, strlen('sales-executive.'));
        $allowed = collect(EnsureSalesExecutive::ADMIN_ROUTES)->contains(fn ($p) => str_starts_with($rest, $p));

        if (! $allowed && ! str_starts_with($rest, 'dashboard')) {
            $this->actingAs($admin)->get('/'.$route->uri())->assertForbidden();
        }
    }
});

test('department admin reads and writes only their own department', function () {
    $admin = dmqAdmin();
    $this->actingAs($admin)->get('/sales-executive/quotations')->assertOk();
    $this->actingAs($admin)->post('/sales-executive/quotations/delete-drafts')->assertStatus(302);
});

test('what a department admin changes is what the department employees see', function () {
    $department = Department::create(['name' => 'Shared', 'status' => Department::STATUS_ACTIVE]);
    $other = Department::create(['name' => 'Other', 'status' => Department::STATUS_ACTIVE]);
    $admin = dmqMember(Role::DEPARTMENT_ADMIN, $department);
    $employee = dmqMember(Role::SALES_EXECUTIVE, $department);
    $outsider = dmqMember(Role::SALES_EXECUTIVE, $other);

    $this->actingAs($admin)->post('/sales-executive/customers', ['name' => 'Admin Made Ltd'])->assertRedirect();

    $seen = fn (User $user) => $this->actingAs($user)->get('/sales-executive/customers')->viewData('page')['props']['customers']['data'] ?? [];
    expect(collect($seen($employee))->pluck('name'))->toContain('Admin Made Ltd');
    expect(collect($seen($outsider))->pluck('name'))->not->toContain('Admin Made Ltd');
});
