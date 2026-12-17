<?php

use App\Actions\SalesExecutive\CompanyProfile;
use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Item;
use App\Models\Lead;
use App\Models\PlatformSetting;
use App\Models\Quotation;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

function daiMember(string $slug, Department $department): User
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

function daiDepartment(string $name): array
{
    $department = Department::create(['name' => $name, 'status' => Department::STATUS_ACTIVE]);
    $sales = daiMember(Role::SALES_EXECUTIVE, $department);
    $customer = Customer::query()->create(['department_id' => $department->id, 'name' => $name.' customer']);

    foreach ([['USD', 100, Quotation::STATUS_ACCEPTED], ['INR', 5000, Quotation::STATUS_DRAFT]] as $i => [$currency, $total, $status]) {
        Quotation::query()->create([
            'department_id' => $department->id,
            'customer_id' => $customer->id,
            'customer_name' => $customer->name,
            'created_by' => $sales->id,
            'quotation_number' => "QTN-{$department->id}-{$i}",
            'title' => 'Test',
            'status' => $status,
            'currency' => $currency,
            'total' => $total,
            'issue_date' => now(),
        ]);
    }

    Lead::query()->create([
        'department_id' => $department->id,
        'customer_id' => $customer->id,
        'assigned_to' => $sales->id,
        'requirement' => $name.' requirement',
        'source' => 'phone',
        'status' => Lead::STATUS_NEW,
        'priority' => 'normal',
        'next_follow_up_at' => now()->subDay(),
    ]);

    Item::query()->create(['department_id' => $department->id, 'name' => $name.' machine', 'item_type' => 'product', 'price' => 100, 'tax_rate' => 0]);

    return [$department, daiMember(Role::DEPARTMENT_ADMIN, $department), $sales];
}

test('reports cover only the admin department and never add currencies together', function () {
    [, $admin] = daiDepartment('Own');
    daiDepartment('Other');

    $this->actingAs($admin)->get('/department-admin/reports')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('department-admin/reports')
        ->where('summary.quotations', 2)
        ->where('summary.accepted', 1)
        ->has('money', 2)
        ->has('topCustomers', 2)
        ->where('topCustomers.0.name', 'Own customer'));

    $this->actingAs($admin)->get('/department-admin/dashboard')->assertInertia(fn (Assert $page) => $page
        ->where('stats.totalQuotations', 2)
        ->where('stats.openLeads', 1)
        ->has('values', 2));
});

test('report export is refused while CSV export is off', function () {
    [, $admin] = daiDepartment('Own');

    $this->actingAs($admin)->get('/department-admin/reports/export')->assertForbidden();
});

test('leads and follow-ups show only the admin department', function () {
    [, $admin] = daiDepartment('Own');
    daiDepartment('Other');

    $this->actingAs($admin)->get('/department-admin/leads')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->has('leads.data', 1)
        ->where('leads.data.0.customer', 'Own customer')
        ->has('owners', 1)
        ->has('due', 1)
        ->where('due.0.overdue', true));
});

test('the price list shows only the admin department items', function () {
    [, $admin] = daiDepartment('Own');
    daiDepartment('Other');

    $this->actingAs($admin)->get('/department-admin/pricing')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->has('items.data', 1)
        ->where('items.data.0.name', 'Own machine'));
});

test('sales staff cannot open the department admin pages', function () {
    [, , $sales] = daiDepartment('Own');

    foreach (['reports', 'reports/export', 'leads', 'pricing', 'integrations'] as $path) {
        $this->actingAs($sales)->get('/department-admin/'.$path)->assertForbidden();
    }
});

test('old module links lead to the working pages', function () {
    [, $admin] = daiDepartment('Own');

    foreach (['customers' => 'customers', 'products-services' => 'items', 'quotation-templates' => 'layouts'] as $from => $to) {
        $this->actingAs($admin)->get('/department-admin/'.$from)->assertRedirect('/sales-executive/'.$to);
    }
});

test('settings lists only own employees and changing the password needs the current one', function () {
    [, $admin, $sales] = daiDepartment('Own');
    daiDepartment('Other');

    $this->actingAs($admin)->get('/department-admin/settings')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->has('employees', 1)
        ->where('employees.0.id', $sales->id));

    $new = 'A-new-Passw0rd!2026';
    $change = ['password' => $new, 'password_confirmation' => $new];
    $this->actingAs($admin)->put('/settings/password', [...$change, 'current_password' => 'wrong'])
        ->assertSessionHasErrors('current_password');
    $this->actingAs($admin)->put('/settings/password', [...$change, 'current_password' => 'password'])
        ->assertSessionHasNoErrors();
    expect(Hash::check($new, $admin->refresh()->password))->toBeTrue();
});

test('a department logo prints for that department only and can be removed', function () {
    Storage::fake('public');
    [$department, $admin, $sales] = daiDepartment('LOGOA');
    [$other] = daiDepartment('LOGOB');
    $platform = UploadedFile::fake()->image('platform.png', 40, 20)->store('company-logo', 'public');
    PlatformSetting::updateOrCreate(['key' => 'company_logo'], ['value' => $platform]);
    $profile = app(CompanyProfile::class);

    $this->actingAs($sales)->post('/department-admin/settings/logo', ['logo' => UploadedFile::fake()->image('a.png')])->assertForbidden();
    $this->actingAs($admin)->post('/department-admin/settings/logo', ['logo' => UploadedFile::fake()->create('a.svg', 5, 'image/svg+xml')])->assertSessionHasErrors('logo');
    $this->actingAs($admin)->post('/department-admin/settings/logo', ['logo' => UploadedFile::fake()->image('a.png', 300, 100)])->assertSessionHasNoErrors();

    $path = $department->refresh()->logo_path;
    Storage::disk('public')->assertExists($path);

    expect($profile->get($department)['logo_url'])->toEndWith($path)
        ->and($profile->get(Department::find($other->id))['logo_url'])->toEndWith($platform)
        ->and($profile->logoDataUri($department))->toStartWith('data:image/png;base64,');

    $this->actingAs($sales)->get('/sales-executive/quotations/create')
        ->assertInertia(fn ($page) => $page->where('company.logo_url', $profile->get($department)['logo_url']));

    $this->actingAs($admin)->delete('/department-admin/settings/logo')->assertRedirect();
    Storage::disk('public')->assertMissing($path);

    expect($profile->get($department->refresh())['logo_url'])->toEndWith($platform);
});
