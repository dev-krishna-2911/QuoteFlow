<?php

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\EmployeeFeaturePermission;
use App\Models\FeatureEntitlement;
use App\Models\Product;
use App\Models\Quotation;
use App\Models\QuotationFollowUp;
use App\Models\QuotationLink;
use App\Models\QuotationViewLog;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Http\UploadedFile;
use Inertia\Testing\AssertableInertia;

function seDepartment(string $name = 'Industrial', string $status = Department::STATUS_ACTIVE): Department
{
    return Department::create(['name' => $name, 'status' => $status]);
}

function seExecutive(Department $department, string $roleSlug = Role::SALES_EXECUTIVE, string $status = User::STATUS_ACTIVE): User
{
    $role = Role::firstOrCreate(['slug' => $roleSlug], ['name' => $roleSlug]);
    $user = User::factory()->create(['email_verified_at' => now()]);
    $user->forceFill(['status' => $status])->save();
    DepartmentMembership::create([
        'user_id' => $user->id,
        'department_id' => $department->id,
        'role_id' => $role->id,
        'status' => DepartmentMembership::STATUS_ACTIVE,
    ]);

    return $user->refresh();
}

function seEnable(Department $department, string $feature, bool $enabled = true): FeatureEntitlement
{
    return FeatureEntitlement::updateOrCreate(
        ['department_id' => $department->id, 'feature' => $feature],
        ['enabled' => $enabled, 'changed_at' => now()],
    );
}

function seCustomer(Department $department, string $name = 'Acme Corp'): Customer
{
    return Customer::create([
        'department_id' => $department->id,
        'name' => $name,
        'email' => str($name)->slug().'@example.com',
    ]);
}

function seProduct(Department $department, string $name = 'Widget', float $price = 100, float $tax = 10): Product
{
    return Product::create([
        'department_id' => $department->id,
        'name' => $name,
        'sku' => str($name)->slug()->upper()->toString(),
        'unit_price' => $price,
        'tax_rate' => $tax,
        'status' => Product::STATUS_ACTIVE,
    ]);
}

function seQuotation(Department $department, Customer $customer, string $status = Quotation::STATUS_DRAFT, float $total = 100): Quotation
{
    return Quotation::create([
        'department_id' => $department->id,
        'customer_id' => $customer->id,
        'quotation_number' => 'QTN-TEST-'.str()->upper(str()->random(6)),
        'status' => $status,
        'issue_date' => now()->toDateString(),
        'subtotal' => $total,
        'total' => $total,
    ]);
}

// ---------------- Access ----------------

test('guest is redirected from sales executive routes', function () {
    $this->get('/sales-executive')->assertRedirect(route('login'));
    $this->get('/sales-executive/quotations/create')->assertRedirect(route('login'));
});

test('sales executive can open the dashboard with real department scoped data', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $ownCustomer = seCustomer($department);
    seQuotation($department, $ownCustomer, Quotation::STATUS_ACCEPTED, 250);

    $otherDepartment = seDepartment('Other');
    $otherCustomer = seCustomer($otherDepartment, 'Other Co');
    seQuotation($otherDepartment, $otherCustomer, Quotation::STATUS_ACCEPTED, 5000);

    $this->actingAs($executive)
        ->get(route('sales-executive.dashboard'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/dashboard')
            ->where('stats.totalQuotations', 1)
            ->where('stats.accepted', 1)
            ->where('stats.totalValue', 250)
            ->where('stats.acceptedValue', 250)
            ->where('conversion.rate', 100)
            ->has('trends', 6)
            ->has('quotations.data', 1)
            ->where('quotations.data.0.customer', $ownCustomer->name));
});

test('dashboard conversion rate is zero when there are no quotations', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $this->actingAs($executive)
        ->get(route('sales-executive.dashboard'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('stats.totalQuotations', 0)
            ->where('stats.totalValue', 0)
            ->where('conversion.rate', 0));
});

test('super admin without a sales executive membership is denied', function () {
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);
    $admin = User::factory()->create(['email_verified_at' => now()]);
    $admin->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    $this->actingAs($admin->refresh())->get('/sales-executive')->assertForbidden();
    $this->actingAs($admin)->get('/sales-executive/customers')->assertForbidden();
});

test('inactive user and inactive department are denied', function () {
    $department = seDepartment();
    $inactiveUser = seExecutive($department, Role::SALES_EXECUTIVE, User::STATUS_INACTIVE);
    $this->actingAs($inactiveUser)->get('/sales-executive')->assertForbidden();

    $inactiveDepartment = seDepartment('Closed', Department::STATUS_INACTIVE);
    $member = seExecutive($inactiveDepartment, Role::SALES_EXECUTIVE);
    $this->actingAs($member)->get('/sales-executive')->assertForbidden();
});

// ---------------- Quotations ----------------

test('quotation create page exposes only department customers and active products', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $active = seProduct($department, 'Active item');
    $inactive = seProduct($department, 'Inactive item');
    $inactive->forceFill(['status' => Product::STATUS_INACTIVE])->save();

    $other = seDepartment('Other');
    seCustomer($other, 'Other secret');
    seProduct($other, 'Other product');

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/quotations/create')
            ->has('customers', 1)
            ->where('customers.0.id', $customer->id)
            ->has('products', 1)
            ->where('products.0.id', $active->id)
            ->where('maxDiscountPercent', 25)
            ->where('apiIntegrationEnabled', false));
});

test('quotation create page reflects department and employee ERP/API integration access', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $service = app(FeatureEntitlementService::class);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('apiIntegrationEnabled', false));

    seEnable($department, Feature::ERP_API_INTEGRATION);
    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('apiIntegrationEnabled', true));

    $service->setEmployeeEnabled($executive, Feature::ERP_API_INTEGRATION, false, null, $department);
    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('apiIntegrationEnabled', false));

    $service->setEmployeeEnabled($executive, Feature::ERP_API_INTEGRATION, true, null, $department);
    $service->setEnabled($department, Feature::ERP_API_INTEGRATION, false);
    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('apiIntegrationEnabled', false));
});

test('quotation totals are recomputed on the server and client prices are ignored', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department, 'Widget', 100, 10);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'valid_until' => now()->addDays(14)->toDateString(),
        'notes' => 'Test note',
        'items' => [[
            'product_id' => $product->id,
            'quantity' => 2,
            'discount_percent' => 10,
            // Deliberately misleading client values; they must be ignored.
            'name' => 'Tampered name',
            'unit_price' => 0.01,
            'tax_rate' => 0,
        ]],
    ])->assertRedirect();

    $quotation = Quotation::query()->with('items')->sole();

    expect((float) $quotation->subtotal)->toBe(200.0)
        ->and((float) $quotation->discount_total)->toBe(20.0)
        ->and((float) $quotation->tax_total)->toBe(18.0)
        ->and((float) $quotation->total)->toBe(198.0)
        ->and($quotation->items)->toHaveCount(1)
        ->and($quotation->items->first()->name)->toBe('Widget')
        ->and((float) $quotation->items->first()->unit_price)->toBe(100.0)
        ->and($quotation->department_id)->toBe($department->id);
});

test('quotation can be saved as draft or submitted for approval', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertRedirect();

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'submit' => true,
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertRedirect();

    $statuses = Quotation::query()->orderBy('id')->pluck('status')->all();
    expect($statuses)->toBe([Quotation::STATUS_DRAFT, Quotation::STATUS_PENDING_APPROVAL]);
});

test('discount above the permitted cap and cross-department products are rejected', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department);

    $this->actingAs($executive)
        ->post(route('sales-executive.quotations.store'), [
            'customer_id' => $customer->id,
            'issue_date' => now()->toDateString(),
            'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 40]],
        ])
        ->assertSessionHasErrors('items.0.discount_percent');

    $other = seDepartment('Other');
    $foreignProduct = seProduct($other);

    $this->actingAs($executive)
        ->post(route('sales-executive.quotations.store'), [
            'customer_id' => $customer->id,
            'issue_date' => now()->toDateString(),
            'items' => [['product_id' => $foreignProduct->id, 'quantity' => 1, 'discount_percent' => 0]],
        ])
        ->assertSessionHasErrors('items.0.product_id');

    expect(Quotation::count())->toBe(0);
});

test('cross-department customer ids are rejected on quotation store', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $product = seProduct($department);
    $other = seDepartment('Other');
    $foreignCustomer = seCustomer($other, 'Foreign customer');

    $this->actingAs($executive)
        ->post(route('sales-executive.quotations.store'), [
            'customer_id' => $foreignCustomer->id,
            'issue_date' => now()->toDateString(),
            'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
        ])
        ->assertSessionHasErrors('customer_id');

    expect(Quotation::count())->toBe(0);
});

test('quotation show and edit are department isolated and edit only draft', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $draft = seQuotation($department, $customer, Quotation::STATUS_DRAFT, 10);
    $approved = seQuotation($department, $customer, Quotation::STATUS_APPROVED, 20);

    $other = seDepartment('Other');
    $foreign = seQuotation($other, seCustomer($other, 'Foreign'), Quotation::STATUS_DRAFT, 30);

    $this->actingAs($executive)->get("/sales-executive/quotations/{$draft->id}")->assertOk();
    $this->actingAs($executive)->get("/sales-executive/quotations/{$draft->id}/edit")->assertOk();
    $this->actingAs($executive)->get("/sales-executive/quotations/{$approved->id}/edit")->assertForbidden();
    $this->actingAs($executive)->get("/sales-executive/quotations/{$foreign->id}")->assertNotFound();
});

test('quotation workflow transitions are validated and audited', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $quotation = seQuotation($department, $customer, Quotation::STATUS_DRAFT, 10);

    $this->actingAs($executive)
        ->post("/sales-executive/quotations/{$quotation->id}/submit")
        ->assertRedirect();
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_PENDING_APPROVAL);

    // Submitting twice is not allowed from pending approval.
    $this->actingAs($executive)
        ->post("/sales-executive/quotations/{$quotation->id}/submit")
        ->assertSessionHasErrors('status');

    expect(AuditLog::query()->where('action', 'quotation.submitted')->count())->toBe(1);
});

test('department admin can approve a quotation in their department but not another department', function () {
    $department = seDepartment();
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_PENDING_APPROVAL, 10);

    $this->actingAs($admin)
        ->post("/sales-executive/quotations/{$quotation->id}/approve")
        ->assertRedirect();
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_APPROVED)
        ->and($quotation->approved_at)->not->toBeNull();

    $other = seDepartment('Other');
    $foreign = seQuotation($other, seCustomer($other, 'Foreign'), Quotation::STATUS_PENDING_APPROVAL, 10);

    $this->actingAs($admin)
        ->post("/sales-executive/quotations/{$foreign->id}/approve")
        ->assertNotFound();
});

// ---------------- Customers & products ----------------

test('customers are department scoped and can be created and updated', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $own = seCustomer($department, 'Own customer');
    $other = seDepartment('Other');
    seCustomer($other, 'Hidden customer');

    $this->actingAs($executive)
        ->get(route('sales-executive.customers.index'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/customers/index')
            ->has('customers.data', 1)
            ->where('customers.data.0.name', 'Own customer'));

    $this->actingAs($executive)
        ->post(route('sales-executive.customers.store'), [
            'name' => 'New customer',
            'email' => 'new@example.com',
        ])
        ->assertRedirect();

    $created = Customer::query()->where('email', 'new@example.com')->sole();
    expect($created->department_id)->toBe($department->id);

    $this->actingAs($executive)
        ->put("/sales-executive/customers/{$own->id}", ['name' => 'Renamed', 'email' => $own->email])
        ->assertRedirect();
    expect($own->refresh()->name)->toBe('Renamed');

    // Cross-department update attempts resolve to a 404.
    $foreign = Customer::query()->where('department_id', $other->id)->sole();
    $this->actingAs($executive)
        ->put("/sales-executive/customers/{$foreign->id}", ['name' => 'Hijack'])
        ->assertNotFound();
});

test('products page is read only and exposes no pricing mutation route', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seProduct($department, 'Widget');
    $other = seDepartment('Other');
    seProduct($other, 'Foreign');

    $this->actingAs($executive)
        ->get(route('sales-executive.products.index'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/products/index')
            ->where('canManagePricing', false)
            ->has('products.data', 1)
            ->where('products.data.0.name', 'Widget'));

    $this->actingAs($executive)->post('/sales-executive/products')->assertStatus(405);
    $this->actingAs($executive)->put('/sales-executive/products/1')->assertNotFound();
});

// ---------------- Follow-ups ----------------

test('follow-ups are department scoped and transitions still apply', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_APPROVED, 10);

    $this->actingAs($executive)
        ->get(route('sales-executive.follow-ups.index'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/follow-ups/index')
            ->has('followUps.data', 1));

    $this->actingAs($executive)->post(route('sales-executive.follow-ups.store'), [
        'quotation_id' => $quotation->id,
        'note' => 'Called the customer',
        'follow_up_at' => now()->addDay()->toDateString(),
        'status' => Quotation::STATUS_SENT,
    ])->assertRedirect();

    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_SENT)
        ->and(QuotationFollowUp::query()->where('department_id', $department->id)->count())->toBe(1);

    $other = seDepartment('Other');
    $foreign = seQuotation($other, seCustomer($other, 'Foreign'), Quotation::STATUS_APPROVED, 10);

    $this->actingAs($executive)->post(route('sales-executive.follow-ups.store'), [
        'quotation_id' => $foreign->id,
        'note' => 'Cross department attempt',
        'follow_up_at' => now()->addDay()->toDateString(),
    ])->assertSessionHasErrors('quotation_id');

    expect(QuotationFollowUp::query()->where('department_id', $department->id)->count())->toBe(1);
});

// ---------------- Reports & CSV ----------------

test('reports respect department scope and CSV export requires the feature', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_ACCEPTED, 300);
    $other = seDepartment('Other');
    seQuotation($other, seCustomer($other, 'Foreign'), Quotation::STATUS_ACCEPTED, 900);

    $this->actingAs($executive)
        ->get(route('sales-executive.reports.index'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/reports/index')
            ->where('summary.totalQuotations', 1)
            ->where('summary.totalValue', 300)
            ->where('abilities.export', false));

    $this->actingAs($executive)->get(route('sales-executive.reports.export'))->assertForbidden();

    seEnable($department, Feature::CSV_EXPORT);
    $response = $this->actingAs($executive)->get(route('sales-executive.reports.export'));
    $response->assertOk();
    expect($response->headers->get('content-type'))->toContain('text/csv');

    $csv = $response->streamedContent();
    expect($csv)->toContain($quotation->quotation_number)
        ->and($csv)->not->toContain('Foreign');
});

test('employee feature override narrows CSV export access', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::CSV_EXPORT);
    EmployeeFeaturePermission::create([
        'user_id' => $executive->id,
        'department_id' => $department->id,
        'feature_key' => Feature::CSV_EXPORT,
        'enabled' => false,
        'changed_at' => now(),
    ]);

    $this->actingAs($executive)->get(route('sales-executive.export'))->assertForbidden();
});

test('customer CSV import is feature gated and scoped to the department', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $file = UploadedFile::fake()->createWithContent('customers.csv', "name,email,company\nRahul,rahul@example.com,Acme\nSara,sara@example.com,Globex\n");

    $this->actingAs($executive)
        ->post(route('sales-executive.customers.import'), ['csv' => $file])
        ->assertForbidden();

    seEnable($department, Feature::CSV_IMPORT);

    $this->actingAs($executive)
        ->post(route('sales-executive.customers.import'), ['csv' => $file])
        ->assertRedirect();

    expect(Customer::query()->where('department_id', $department->id)->count())->toBe(2)
        ->and(Customer::query()->where('email', 'rahul@example.com')->sole()->department_id)->toBe($department->id);
});

test('quotation export route is feature gated and streams only own department data', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $own = seQuotation($department, seCustomer($department), Quotation::STATUS_DRAFT, 100);

    $this->actingAs($executive)->get(route('sales-executive.export'))->assertForbidden();

    seEnable($department, Feature::CSV_EXPORT);
    $response = $this->actingAs($executive)->get(route('sales-executive.export'));
    $response->assertOk();

    expect($response->streamedContent())->toContain($own->quotation_number);
});

// ---------------- Secure links ----------------

test('secure links are feature gated, hashed at rest and public view enforces expiry and revocation', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_APPROVED, 100);

    $this->actingAs($executive)
        ->post("/sales-executive/quotations/{$quotation->id}/links")
        ->assertForbidden();
    expect(QuotationLink::count())->toBe(0);

    seEnable($department, Feature::SECURE_QUOTATION_LINKS);
    $this->actingAs($executive)
        ->post("/sales-executive/quotations/{$quotation->id}/links", ['expires_in_days' => 7])
        ->assertRedirect();

    $link = QuotationLink::sole();
    expect(strlen($link->token))->toBe(64)
        ->and($link->revoked_at)->toBeNull();

    // A known token can be validated through the public route.
    $known = QuotationLink::create([
        'quotation_id' => $quotation->id,
        'token' => hash('sha256', 'known-token'),
        'expires_at' => now()->addDay(),
    ]);

    $this->get('/q/known-token')->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('public/quotation')
            ->where('quotation.number', $quotation->quotation_number));

    $known->forceFill(['expires_at' => now()->subDay()])->save();
    $this->get('/q/known-token')->assertNotFound();

    $known->forceFill(['expires_at' => now()->addDay()])->save();
    $this->actingAs($executive)
        ->delete("/sales-executive/quotations/{$quotation->id}/links/{$known->id}")
        ->assertRedirect();
    expect($known->refresh()->revoked_at)->not->toBeNull();
    $this->get('/q/known-token')->assertNotFound();
});

test('secure link creation is denied when the employee override disables the feature', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_APPROVED, 100);
    seEnable($department, Feature::SECURE_QUOTATION_LINKS);
    EmployeeFeaturePermission::create([
        'user_id' => $executive->id,
        'department_id' => $department->id,
        'feature_key' => Feature::SECURE_QUOTATION_LINKS,
        'enabled' => false,
        'changed_at' => now(),
    ]);

    $this->actingAs($executive)
        ->post("/sales-executive/quotations/{$quotation->id}/links")
        ->assertForbidden();

    expect(QuotationLink::count())->toBe(0);
});

// ---------------- ERP ----------------

test('ERP status and sync are server-side feature gated and audited', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $this->actingAs($executive)
        ->get(route('sales-executive.integrations.erp'))
        ->assertForbidden();

    seEnable($department, Feature::ERP_API_INTEGRATION);

    $this->actingAs($executive)
        ->get(route('sales-executive.integrations.erp'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/integrations/erp')
            ->where('integration.feature_enabled', true)
            ->where('integration.configured', false)
            ->where('integration.connected', false));

    $this->actingAs($executive)
        ->post(route('sales-executive.integrations.erp.sync'))
        ->assertRedirect();

    expect(AuditLog::query()->where('action', 'integration.erp.sync_attempted')->count())->toBe(1)
        ->and(AuditLog::query()->where('action', 'integration.erp.sync_attempted')->sole()->result)->toBe(AuditLog::RESULT_FAILURE);
});

test('ERP/API integration access follows the department and employee hierarchy', function () {
    $departmentA = seDepartment('Alpha');
    $departmentB = seDepartment('Beta');
    $executiveA = seExecutive($departmentA);
    $executiveB = seExecutive($departmentB);
    $service = app(FeatureEntitlementService::class);

    // Both departments start with the feature disabled.
    $this->actingAs($executiveA)->get(route('sales-executive.integrations.erp'))->assertForbidden();
    $this->actingAs($executiveB)->get(route('sales-executive.integrations.erp'))->assertForbidden();

    // Enabling department A must not enable department B.
    seEnable($departmentA, Feature::ERP_API_INTEGRATION);
    $this->actingAs($executiveA)->get(route('sales-executive.integrations.erp'))->assertOk();
    $this->actingAs($executiveB)->get(route('sales-executive.integrations.erp'))->assertForbidden();

    // An employee-level OFF blocks only that employee.
    $service->setEmployeeEnabled($executiveA, Feature::ERP_API_INTEGRATION, false, null, $departmentA);
    $this->actingAs($executiveA)->get(route('sales-executive.integrations.erp'))->assertForbidden();

    // An employee-level ON cannot override a department-level OFF.
    $service->setEmployeeEnabled($executiveB, Feature::ERP_API_INTEGRATION, true, null, $departmentB);
    $this->actingAs($executiveB)->get(route('sales-executive.integrations.erp'))->assertForbidden();

    // Re-enable employee A and enable department B; both are allowed.
    $service->setEmployeeEnabled($executiveA, Feature::ERP_API_INTEGRATION, true, null, $departmentA);
    seEnable($departmentB, Feature::ERP_API_INTEGRATION);
    $this->actingAs($executiveA)->get(route('sales-executive.integrations.erp'))->assertOk();
    $this->actingAs($executiveB)->get(route('sales-executive.integrations.erp'))->assertOk();

    // Employee-level OFF in department B does not affect department A.
    $service->setEmployeeEnabled($executiveB, Feature::ERP_API_INTEGRATION, false, null, $departmentB);
    $this->actingAs($executiveB)->get(route('sales-executive.integrations.erp'))->assertForbidden();
    $this->actingAs($executiveA)->get(route('sales-executive.integrations.erp'))->assertOk();
});

test('internal customer and product search stays available when ERP/API integration is disabled', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department, 'Internal Buyer');
    $product = seProduct($department, 'Internal Widget');

    // The ERP entitlement is off by default.
    $this->actingAs($executive)
        ->get(route('sales-executive.integrations.erp'))
        ->assertForbidden();

    // Internal database-backed quotation lookups are not the integration surface.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['company_name' => 'Internal Buyer']))
        ->assertOk()
        ->assertJsonPath('data.0.id', $customer->id);

    $this->actingAs($executive)
        ->getJson(route('sales-executive.products.search', ['search' => 'Internal Widget']))
        ->assertOk()
        ->assertJsonPath('data.0.id', $product->id);
});

test('sales executives cannot change super admin feature entitlements', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $this->actingAs($executive)
        ->put(route('super-admin.features.update'), [
            'department_id' => $department->id,
            'feature' => Feature::ERP_API_INTEGRATION,
            'enabled' => true,
        ])
        ->assertForbidden();

    $this->actingAs($executive)
        ->put(route('super-admin.features.employee.update', $executive->id), [
            'department_id' => $department->id,
            'feature' => Feature::ERP_API_INTEGRATION,
            'enabled' => false,
        ])
        ->assertForbidden();

    expect(FeatureEntitlement::query()
        ->where('department_id', $department->id)
        ->where('feature', Feature::ERP_API_INTEGRATION)
        ->exists())->toBeFalse();
});

// ---------------- Profile ----------------

test('sales executive can update only their own profile identity fields', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $other = seExecutive($department);
    $originalRole = $executive->role_id;

    $this->actingAs($executive)
        ->get(route('sales-executive.profile'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/profile/index')
            ->where('profile.department', $department->name));

    $this->actingAs($executive)
        ->put(route('sales-executive.profile.update'), [
            'name' => 'Updated Name',
            'email' => $executive->email,
            'role_id' => $other->role_id,
            'department_id' => 999,
        ])
        ->assertRedirect(route('sales-executive.profile'));

    $executive->refresh();
    expect($executive->name)->toBe('Updated Name')
        ->and($executive->role_id)->toBe($originalRole)
        ->and(DepartmentMembership::query()->where('user_id', $executive->id)->sole()->department_id)->toBe($department->id);
});

// ---------------- Print view & privilege boundaries ----------------

test('quotation print view is department scoped', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_APPROVED, 100);

    $this->actingAs($executive)
        ->get("/sales-executive/quotations/{$quotation->id}/print")
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('print/quotation')
            ->where('quotation.number', $quotation->quotation_number));

    $other = seDepartment('Other');
    $foreign = seQuotation($other, seCustomer($other, 'Foreign'), Quotation::STATUS_APPROVED, 100);

    $this->actingAs($executive)
        ->get("/sales-executive/quotations/{$foreign->id}/print")
        ->assertNotFound();
});

test('sales executives cannot reach department employee administration', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::EMPLOYEE_MANAGEMENT);

    $this->actingAs($executive)->get('/department-admin/employees')->assertForbidden();
    $this->actingAs($executive)->post('/department-admin/employees')->assertForbidden();
});

// ---------------- Customer & product APIs ----------------

test('customer search endpoint is department scoped and searches company contact email and phone', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $companyMatch = Customer::create([
        'department_id' => $department->id,
        'name' => 'Buyer One',
        'company' => 'Atlas Robotics',
        'contact_person' => 'Priya Nair',
        'email' => 'priya@atlas.test',
        'phone' => '+1 202 555 0100',
    ]);
    $emailMatch = Customer::create([
        'department_id' => $department->id,
        'name' => 'Buyer Two',
        'email' => 'ops@northwind.test',
    ]);

    $other = seDepartment('Other');
    Customer::create([
        'department_id' => $other->id,
        'name' => 'Hidden Buyer',
        'company' => 'Atlas Robotics',
        'email' => 'hidden@atlas.test',
    ]);

    foreach (['Atlas Robotics', 'Priya', 'northwind'] as $term) {
        $this->actingAs($executive)
            ->getJson(route('sales-executive.customers.search', ['search' => $term]))
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonCount(1, 'data');
    }

    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['search' => '+1 202 555 0100']))
        ->assertOk()
        ->assertJsonPath('data.0.id', $companyMatch->id)
        ->assertJsonPath('data.0.billing_address', null);

    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search'))
        ->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonMissing(['id' => Customer::where('department_id', $other->id)->sole()->id]);

    expect($emailMatch->id)->not->toBe($companyMatch->id);
});

test('customer search supports independent company email and phone fields and combined filters', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $meridian = Customer::create([
        'department_id' => $department->id,
        'name' => 'Meridian Industrial Supply',
        'company' => 'Meridian Industrial Supply Pvt Ltd',
        'contact_person' => 'Elena Rostova',
        'email' => 'elena@meridian.test',
        'phone' => '+91 98765 43210',
        'billing_address' => '12 Industrial Estate',
        'tax_number' => 'GST-DEMO-9001',
        'country' => 'India',
        'state' => 'Karnataka',
        'city' => 'Bengaluru',
        'postal_code' => '560058',
    ]);
    $northwind = Customer::create([
        'department_id' => $department->id,
        'name' => 'Northwind Traders',
        'company' => 'Northwind Traders',
        'contact_person' => 'Sam Lee',
        'email' => 'sam@northwind.test',
        'phone' => '+1 (202) 555-0100',
    ]);
    $duplicate = Customer::create([
        'department_id' => $department->id,
        'name' => 'Meridian Branch',
        'company' => 'Meridian Branch Office',
        'email' => 'elena@meridian.test',
        'phone' => '+91 98765 99999',
    ]);

    // Company only: partial and case-insensitive.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['company_name' => 'meridian INDUSTRIAL']))
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $meridian->id)
        ->assertJsonPath('data.0.company', 'Meridian Industrial Supply Pvt Ltd')
        ->assertJsonPath('data.0.contact_person', 'Elena Rostova')
        ->assertJsonPath('data.0.billing_address', '12 Industrial Estate')
        ->assertJsonPath('data.0.tax_number', 'GST-DEMO-9001')
        ->assertJsonPath('data.0.country', 'India')
        ->assertJsonPath('data.0.state', 'Karnataka')
        ->assertJsonPath('data.0.city', 'Bengaluru')
        ->assertJsonPath('data.0.postal_code', '560058');

    // Email only: case-insensitive and handles duplicate email records.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['email' => 'ELENA@MERIDIAN.TEST']))
        ->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonFragment(['id' => $meridian->id])
        ->assertJsonFragment(['id' => $duplicate->id]);

    // Phone only: formatting-insensitive across local and international forms.
    foreach (['9876543210', '+91 98765 43210', '+91-98765-43210', '919876543210', '  +91 98765 43210  '] as $phoneTerm) {
        $this->actingAs($executive)
            ->getJson(route('sales-executive.customers.search', ['phone' => $phoneTerm]))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $meridian->id);
    }

    // Company + email narrows to the exact record.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', [
            'company_name' => 'Meridian Industrial',
            'email' => 'elena@meridian.test',
        ]))
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $meridian->id);

    // Company + phone narrows to the exact record.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', [
            'company_name' => 'Meridian',
            'phone' => '+91-98765-43210',
        ]))
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $meridian->id);

    // All three fields together.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', [
            'company_name' => 'Meridian Industrial Supply',
            'email' => 'elena@meridian.test',
            'phone' => '9876543210',
        ]))
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $meridian->id);

    // Multiple matches are returned so the user can choose.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['company_name' => 'Meridian']))
        ->assertOk()
        ->assertJsonCount(2, 'data');

    // No matching record.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['company_name' => 'Does Not Exist']))
        ->assertOk()
        ->assertJsonCount(0, 'data')
        ->assertJsonPath('meta.total', 0);

    // LIKE wildcards in user input are treated literally, not as match-all.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['company_name' => '%']))
        ->assertOk()
        ->assertJsonCount(0, 'data');

    // No filter still lists only the current department.
    $otherDepartment = seDepartment('Other');
    $foreign = Customer::create([
        'department_id' => $otherDepartment->id,
        'name' => 'Foreign Buyer',
        'company' => 'Meridian Industrial Supply',
        'email' => 'elena@meridian.test',
        'phone' => '+91 98765 43210',
    ]);

    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search'))
        ->assertOk()
        ->assertJsonCount(3, 'data')
        ->assertJsonMissing(['id' => $foreign->id]);
});

test('customer search normalizes phone country codes without dropping distinctions', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $india = Customer::create([
        'department_id' => $department->id,
        'name' => 'India Buyer',
        'phone' => '+91 98765 43210',
    ]);
    $us = Customer::create([
        'department_id' => $department->id,
        'name' => 'US Buyer',
        'phone' => '+1 987 654 3210',
    ]);

    // The same trailing digits match both records; ambiguous results are
    // returned instead of silently selecting one.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['phone' => '9876543210']))
        ->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonFragment(['id' => $india->id])
        ->assertJsonFragment(['id' => $us->id]);

    // A full international number still resolves to the correct record.
    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['phone' => '+91 98765 43210']))
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $india->id);
});

test('customer search caps results per page', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    foreach (range(1, 25) as $index) {
        Customer::create([
            'department_id' => $department->id,
            'name' => 'Customer '.$index,
            'email' => "customer{$index}@example.test",
        ]);
    }

    $this->actingAs($executive)
        ->getJson(route('sales-executive.customers.search', ['per_page' => 100]))
        ->assertOk()
        ->assertJsonPath('meta.per_page', 20)
        ->assertJsonCount(20, 'data');
});

test('product search endpoint exposes only active department products with pricing and specs', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $active = Product::create([
        'department_id' => $department->id,
        'name' => 'Precision Laser Cutter',
        'sku' => 'PLC-200',
        'description' => 'Cutting platform',
        'category' => 'Laser Cutting',
        'specifications' => '200W source',
        'unit_price' => 12500.50,
        'currency' => 'USD',
        'unit' => 'unit',
        'tax_rate' => 8.25,
        'max_discount_percent' => 12,
        'status' => Product::STATUS_ACTIVE,
    ]);

    $inactive = Product::create([
        'department_id' => $department->id,
        'name' => 'Retired Laser Cutter',
        'sku' => 'RLC-100',
        'unit_price' => 10,
        'tax_rate' => 0,
        'status' => Product::STATUS_INACTIVE,
    ]);

    $other = seDepartment('Other');
    $foreign = Product::create([
        'department_id' => $other->id,
        'name' => 'Foreign Laser',
        'sku' => 'FL-1',
        'unit_price' => 99,
        'status' => Product::STATUS_ACTIVE,
    ]);

    foreach (['Precision', 'PLC-200', 'Laser Cutting', 'platform'] as $term) {
        $this->actingAs($executive)
            ->getJson(route('sales-executive.products.search', ['search' => $term]))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $active->id)
            ->assertJsonPath('data.0.name', 'Precision Laser Cutter')
            ->assertJsonPath('data.0.code', 'PLC-200')
            ->assertJsonPath('data.0.description', 'Cutting platform')
            ->assertJsonPath('data.0.specifications', '200W source')
            ->assertJsonPath('data.0.unit_price', 12500.5)
            ->assertJsonPath('data.0.currency', 'USD')
            ->assertJsonPath('data.0.unit', 'unit')
            ->assertJsonPath('data.0.tax_rate', 8.25)
            ->assertJsonPath('data.0.max_discount_percent', 12)
            ->assertJsonPath('data.0.status', Product::STATUS_ACTIVE)
            ->assertJsonPath('data.0.department.id', $department->id);
    }

    $this->actingAs($executive)
        ->getJson(route('sales-executive.products.search'))
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonMissing(['id' => $inactive->id]);

    $this->actingAs($executive)
        ->getJson(route('sales-executive.products.show.json', $active))
        ->assertOk()
        ->assertJsonPath('data.id', $active->id)
        ->assertJsonPath('data.code', 'PLC-200')
        ->assertJsonPath('data.unit_price', 12500.5)
        ->assertJsonPath('data.currency', 'USD')
        ->assertJsonPath('data.tax_rate', 8.25)
        ->assertJsonPath('data.max_discount_percent', 12)
        ->assertJsonPath('data.department.id', $department->id);

    $this->actingAs($executive)
        ->getJson(route('sales-executive.products.show.json', $inactive))
        ->assertNotFound();

    $this->actingAs($executive)
        ->getJson(route('sales-executive.products.show.json', $foreign))
        ->assertNotFound();
});

// ---------------- Price snapshots & charges ----------------

test('quotation items store a product snapshot and ignore later catalog price changes', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = Product::create([
        'department_id' => $department->id,
        'name' => 'Snapshot Product',
        'sku' => 'SNAP-1',
        'description' => 'Original description',
        'specifications' => 'Original specs',
        'unit_price' => 100,
        'currency' => 'USD',
        'unit' => 'unit',
        'tax_rate' => 10,
        'status' => Product::STATUS_ACTIVE,
    ]);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 3, 'discount_percent' => 5]],
    ])->assertRedirect();

    $product->forceFill(['unit_price' => 999, 'tax_rate' => 50, 'name' => 'Renamed Product', 'description' => 'New description'])->save();

    $quotation = Quotation::query()->with('items')->sole();
    $item = $quotation->items->sole();

    expect($item->name)->toBe('Snapshot Product')
        ->and($item->sku)->toBe('SNAP-1')
        ->and($item->description)->toBe('Original description')
        ->and($item->specifications)->toBe('Original specs')
        ->and($item->unit)->toBe('unit')
        ->and($item->currency)->toBe('USD')
        ->and((float) $item->unit_price)->toBe(100.0)
        ->and((float) $item->quantity)->toBe(3.0)
        ->and((float) $item->discount_percent)->toBe(5.0)
        ->and((float) $item->tax_rate)->toBe(10.0)
        ->and((float) $item->line_subtotal)->toBe(300.0)
        ->and((float) $item->line_discount)->toBe(15.0)
        ->and((float) $item->line_tax)->toBe(28.5)
        ->and((float) $item->line_total)->toBe(313.5)
        ->and((float) $quotation->total)->toBe(313.5);
});

test('per product discount caps are enforced server side', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = Product::create([
        'department_id' => $department->id,
        'name' => 'Capped Product',
        'sku' => 'CAP-1',
        'unit_price' => 100,
        'tax_rate' => 0,
        'max_discount_percent' => 10,
        'status' => Product::STATUS_ACTIVE,
    ]);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 15]],
    ])->assertSessionHasErrors('items.0.discount_percent');

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 10]],
    ])->assertRedirect();

    expect((float) Quotation::query()->sole()->total)->toBe(90.0);
});

test('additional charges are validated and included in server totals', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department, 'Base', 100, 10);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
        'additional_charges' => [
            ['name' => 'Freight', 'description' => 'Door delivery', 'amount' => 50, 'tax_treatment' => 'non_taxable', 'tax_rate' => 0],
            ['name' => 'Installation', 'description' => '', 'amount' => 100, 'tax_treatment' => 'taxable', 'tax_rate' => 18],
        ],
    ])->assertRedirect();

    $quotation = Quotation::query()->with('additionalCharges')->sole();

    expect((float) $quotation->subtotal)->toBe(100.0)
        ->and((float) $quotation->additional_charges_total)->toBe(150.0)
        ->and((float) $quotation->additional_tax_total)->toBe(18.0)
        ->and((float) $quotation->tax_total)->toBe(28.0)
        ->and((float) $quotation->total)->toBe(278.0)
        ->and($quotation->additionalCharges)->toHaveCount(2)
        ->and($quotation->additionalCharges->first()->name)->toBe('Freight')
        ->and((float) $quotation->additionalCharges->first()->line_tax)->toBe(0.0);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
        'additional_charges' => [['name' => 'Bad', 'amount' => -5]],
    ])->assertSessionHasErrors('additional_charges.0.amount');
});

// ---------------- Secure links & PDF ----------------

test('save draft never creates a secure link while generating a link does with a 15 day expiry', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertRedirect()->assertSessionHasNoErrors();

    expect(QuotationLink::count())->toBe(0)
        ->and(AuditLog::query()->where('action', 'quotation.created')->count())->toBe(1)
        ->and(AuditLog::query()->where('action', 'quotation.draft_saved')->count())->toBe(1);

    seEnable($department, Feature::SECURE_QUOTATION_LINKS);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'generate_link' => true,
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertRedirect()->assertSessionHasNoErrors();

    $link = QuotationLink::query()->latest('id')->firstOrFail();

    expect($link->revoked_at)->toBeNull()
        ->and(strlen($link->token))->toBe(64)
        ->and(abs($link->expires_at->getTimestamp() - now()->addDays(QuotationLink::EXPIRY_DAYS)->getTimestamp()))->toBeLessThan(10);

    expect(AuditLog::query()->where('action', 'quotation.link_generated')->count())->toBe(1);
});

test('public quotation view exposes safe data and logs the view', function () {
    $department = seDepartment();
    $customer = seCustomer($department);
    $quotation = seQuotation($department, $customer, Quotation::STATUS_APPROVED, 200);
    $quotation->forceFill([
        'title' => 'Public title',
        'payment_terms' => 'Payment on delivery',
        'delivery_terms' => 'Two weeks',
        'warranty_terms' => 'One year',
        'notes' => 'Thanks for your business',
    ])->save();

    $product = seProduct($department, 'Visible item', 100, 10);
    $quotation->items()->create([
        'product_id' => $product->id,
        'name' => 'Visible item',
        'sku' => 'VIS-1',
        'description' => 'Visible description',
        'specifications' => 'Visible specs',
        'currency' => 'USD',
        'unit' => 'unit',
        'unit_price' => 100,
        'quantity' => 2,
        'discount_percent' => 0,
        'tax_rate' => 10,
        'line_subtotal' => 200,
        'line_discount' => 0,
        'line_tax' => 20,
        'line_total' => 220,
    ]);

    QuotationLink::create([
        'quotation_id' => $quotation->id,
        'token' => hash('sha256', 'public-token'),
        'expires_at' => now()->addDays(15),
    ]);

    $this->get('/q/public-token')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('public/quotation')
            ->where('quotation.number', $quotation->quotation_number)
            ->where('quotation.items.0.specifications', 'Visible specs')
            ->where('quotation.payment_terms', 'Payment on delivery')
            ->has('company.name')
            ->missing('quotation.id')
            ->missing('quotation.customer.id'));

    expect(QuotationViewLog::query()->where('action', QuotationViewLog::ACTION_VIEWED)->count())->toBe(1)
        ->and(QuotationViewLog::query()->sole()->department_id)->toBe($department->id)
        ->and(AuditLog::query()->where('action', 'quotation.viewed')->count())->toBe(1);
});

test('quotation snapshots customer details so later customer edits do not rewrite it', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department, 'Original Customer');
    $customer->forceFill([
        'company' => 'Original Company',
        'billing_address' => 'Original billing address',
    ])->save();
    $product = seProduct($department);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertRedirect()->assertSessionHasNoErrors();

    $quotation = Quotation::query()->sole();

    expect($quotation->customer_name)->toBe('Original Customer')
        ->and($quotation->customer_company)->toBe('Original Company')
        ->and($quotation->customer_billing_address)->toBe('Original billing address');

    $customer->forceFill([
        'name' => 'Renamed Customer',
        'company' => 'Renamed Company',
        'billing_address' => 'Renamed billing address',
    ])->save();

    QuotationLink::create([
        'quotation_id' => $quotation->id,
        'token' => hash('sha256', 'snapshot-token'),
        'expires_at' => now()->addDays(QuotationLink::EXPIRY_DAYS),
    ]);

    $this->get('/q/snapshot-token')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.customer.name', 'Original Customer')
            ->where('quotation.customer.company', 'Original Company')
            ->where('quotation.customer.billing_address', 'Original billing address'));

    expect($quotation->refresh()->customerDetails()['name'])->toBe('Original Customer');
});

test('authenticated and public PDF endpoints return real PDFs and respect scope and expiry', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_APPROVED, 100);

    $response = $this->actingAs($executive)
        ->get(route('sales-executive.quotations.pdf', $quotation));
    $response->assertOk()->assertHeader('content-type', 'application/pdf');
    expect(str_starts_with($response->getContent(), '%PDF'))->toBeTrue();

    $download = $this->actingAs($executive)
        ->get(route('sales-executive.quotations.pdf.download', $quotation));
    $download->assertOk();
    expect($download->headers->get('content-disposition'))->toContain('attachment');

    expect(AuditLog::query()->where('action', 'quotation.pdf_downloaded')->count())->toBe(1);

    $other = seDepartment('Other');
    $foreign = seQuotation($other, seCustomer($other, 'Foreign'), Quotation::STATUS_APPROVED, 50);
    $this->actingAs($executive)->get(route('sales-executive.quotations.pdf', $foreign))->assertNotFound();

    QuotationLink::create([
        'quotation_id' => $quotation->id,
        'token' => hash('sha256', 'pdf-token'),
        'expires_at' => now()->addDays(15),
    ]);

    $public = $this->get(route('quotations.public.pdf', ['token' => 'pdf-token']));
    $public->assertOk()->assertHeader('content-type', 'application/pdf');
    expect(str_starts_with($public->getContent(), '%PDF'))->toBeTrue();

    $publicDownload = $this->get(route('quotations.public.pdf.download', ['token' => 'pdf-token']));
    $publicDownload->assertOk();

    expect(QuotationViewLog::query()->where('action', QuotationViewLog::ACTION_PDF_DOWNLOADED)->count())->toBe(1);

    QuotationLink::query()->where('token', hash('sha256', 'pdf-token'))->update(['expires_at' => now()->subDay()]);
    $this->get(route('quotations.public.pdf', ['token' => 'pdf-token']))->assertNotFound();
});

test('quotation PDF paginates across multiple pages for long item lists', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_APPROVED, 100);

    for ($index = 1; $index <= 40; $index++) {
        $quotation->items()->create([
            'name' => 'Line item '.$index,
            'sku' => 'LINE-'.$index,
            'description' => str_repeat('Detailed specification text. ', 6),
            'currency' => 'USD',
            'unit' => 'unit',
            'unit_price' => 10,
            'quantity' => 1,
            'discount_percent' => 0,
            'tax_rate' => 10,
            'line_subtotal' => 10,
            'line_discount' => 0,
            'line_tax' => 1,
            'line_total' => 11,
        ]);
    }

    $response = $this->actingAs($executive)
        ->get(route('sales-executive.quotations.pdf', $quotation));

    $response->assertOk()->assertHeader('content-type', 'application/pdf');

    preg_match_all('#/Type\s*/Page\b#', (string) $response->getContent(), $matches);

    expect(count($matches[0]))->toBeGreaterThan(1);
});

// ---------------- Feature permissions & isolation ----------------

test('manual quotation creation feature entitlement gates create and store actions', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department);

    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertForbidden();

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertForbidden();

    expect(Quotation::count())->toBe(0);
});

test('employee enable override cannot restore a department disabled manual quotation feature', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    EmployeeFeaturePermission::create([
        'user_id' => $executive->id,
        'department_id' => $department->id,
        'feature_key' => Feature::MANUAL_QUOTATION_CREATION,
        'enabled' => true,
        'changed_at' => now(),
    ]);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertForbidden();
});

test('deactivating a department revokes public link access while the link row is preserved', function () {
    $department = seDepartment();
    $customer = seCustomer($department);
    $quotation = seQuotation($department, $customer, Quotation::STATUS_APPROVED, 100);

    $link = QuotationLink::create([
        'quotation_id' => $quotation->id,
        'token' => hash('sha256', 'revoked-by-status'),
        'expires_at' => now()->addDays(15),
    ]);

    $this->get('/q/revoked-by-status')->assertOk();

    $department->forceFill(['status' => Department::STATUS_INACTIVE])->save();

    $this->get('/q/revoked-by-status')->assertNotFound();
    expect(QuotationLink::query()->whereKey($link->id)->exists())->toBeTrue();
});
