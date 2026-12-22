<?php

use App\Actions\SalesExecutive\CompanyProfile;
use App\Actions\SalesExecutive\QuotationPdfExports;
use App\Actions\SalesExecutive\QuotationPdfRenderer;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Jobs\RenderQuotationPdf;
use App\Jobs\SendQuotationEmail;
use App\Mail\QuotationMail;
use App\Models\Annexure;
use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\EmployeeFeaturePermission;
use App\Models\FeatureEntitlement;
use App\Models\Item;
use App\Models\Lead;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Quotation;
use App\Models\QuotationEmail;
use App\Models\QuotationFollowUp;
use App\Models\QuotationGroup;
use App\Models\QuotationImage;
use App\Models\QuotationItem;
use App\Models\QuotationLayout;
use App\Models\QuotationLink;
use App\Models\QuotationViewLog;
use App\Models\Role;
use App\Models\SalesProfile;
use App\Models\SpecField;
use App\Models\SpecTemplate;
use App\Models\User;
use App\Support\Feature;
use App\Support\XlsxReader;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Tests\Support\XlsxFixture;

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
    $this->actingAs($inactiveUser)->get('/sales-executive')->assertRedirect(route('login'));
    $this->assertGuest();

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

    // "Submit for approval" on the form saves the draft and opens the
    // approver dialog: nothing is submitted without a chosen approver (D13).
    $response = $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'submit' => true,
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ]);

    $second = Quotation::query()->orderByDesc('id')->firstOrFail();
    $response->assertRedirect(route('sales-executive.quotations.show', ['quotation' => $second, 'submit' => 1]));

    $statuses = Quotation::query()->orderBy('id')->pluck('status')->all();
    expect($statuses)->toBe([Quotation::STATUS_DRAFT, Quotation::STATUS_DRAFT]);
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
    $approver = seExecutive($department, Role::DEPARTMENT_ADMIN);

    $this->actingAs($executive)
        ->post("/sales-executive/quotations/{$quotation->id}/submit", ['approver_id' => $approver->id])
        ->assertRedirect();
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_PENDING_APPROVAL);

    // Submitting twice is not allowed from pending approval.
    $this->actingAs($executive)
        ->post("/sales-executive/quotations/{$quotation->id}/submit", ['approver_id' => $approver->id])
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
        ->put("/sales-executive/customers/{$own->id}", ['name' => 'Renamed', 'email' => $own->email, 'phone' => '+1 555 010 2030'])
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

// ---------------- Manage Quotations ----------------

test('manage quotations lists only the department quotations with counts', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    seQuotation($department, $customer, Quotation::STATUS_DRAFT, 100);
    seQuotation($department, $customer, Quotation::STATUS_SENT, 200);

    $other = seDepartment('Other');
    seQuotation($other, seCustomer($other, 'Other Co'), Quotation::STATUS_DRAFT, 999);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.index'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/quotations/index')
            ->has('quotations.data', 2)
            ->where('totalCount', 2)
            ->where('counts.draft', 1)
            ->where('counts.sent', 1)
            ->where('quotations.data.0.customer', $customer->name)
            ->where('filters.sort', 'updated')
            ->where('filters.direction', 'desc'));
});

test('manage quotations search matches number title and customer', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $acme = seCustomer($department, 'Acme Corp');
    $zenith = seCustomer($department, 'Zenith Labs');
    $first = seQuotation($department, $acme);
    $first->forceFill(['title' => 'Laser cutter offer'])->save();
    $second = seQuotation($department, $zenith);

    $search = fn (string $term) => $this->actingAs($executive)
        ->get(route('sales-executive.quotations.index', ['search' => $term]));

    $search('laser cutter')->assertInertia(fn (AssertableInertia $page) => $page
        ->has('quotations.data', 1)
        ->where('quotations.data.0.id', $first->id));

    $search('Zenith')->assertInertia(fn (AssertableInertia $page) => $page
        ->has('quotations.data', 1)
        ->where('quotations.data.0.id', $second->id));

    $search($second->quotation_number)->assertInertia(fn (AssertableInertia $page) => $page
        ->has('quotations.data', 1)
        ->where('quotations.data.0.id', $second->id));
});

test('manage quotations filters by status expired owner and issue date', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $colleague = seExecutive($department);
    $customer = seCustomer($department);

    $mine = seQuotation($department, $customer, Quotation::STATUS_SENT);
    $mine->forceFill(['created_by' => $executive->id, 'valid_until' => now()->subDay()->toDateString()])->save();

    $acceptedOld = seQuotation($department, $customer, Quotation::STATUS_ACCEPTED);
    $acceptedOld->forceFill(['created_by' => $colleague->id, 'valid_until' => now()->subDays(5)->toDateString()])->save();

    $current = seQuotation($department, $customer, Quotation::STATUS_DRAFT);
    $current->forceFill([
        'created_by' => $colleague->id,
        'valid_until' => now()->addDays(10)->toDateString(),
        'issue_date' => now()->subDays(40)->toDateString(),
    ])->save();

    $get = fn (array $query) => $this->actingAs($executive)
        ->get(route('sales-executive.quotations.index', $query));

    // Expired: past valid_until and not yet accepted or rejected.
    $get(['status' => 'expired'])->assertInertia(fn (AssertableInertia $page) => $page
        ->has('quotations.data', 1)
        ->where('quotations.data.0.id', $mine->id)
        ->where('quotations.data.0.expired', true)
        ->where('counts.expired', 1));

    $get(['status' => 'draft'])->assertInertia(fn (AssertableInertia $page) => $page
        ->has('quotations.data', 1)
        ->where('quotations.data.0.id', $current->id)
        ->where('quotations.data.0.expired', false));

    $get(['owner' => 'mine'])->assertInertia(fn (AssertableInertia $page) => $page
        ->has('quotations.data', 1)
        ->where('quotations.data.0.id', $mine->id)
        ->where('filters.owner', 'mine'));

    $get(['to' => now()->subDays(30)->toDateString()])->assertInertia(fn (AssertableInertia $page) => $page
        ->has('quotations.data', 1)
        ->where('quotations.data.0.id', $current->id));

    // Unknown values are ignored, not trusted.
    $get(['status' => 'bogus', 'from' => 'not-a-date', 'owner' => 'everyone'])->assertInertia(fn (AssertableInertia $page) => $page
        ->has('quotations.data', 3)
        ->where('filters.status', '')
        ->where('filters.from', '')
        ->where('filters.owner', 'all'));
});

test('manage quotations sorts by a whitelisted column only', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $small = seQuotation($department, $customer, Quotation::STATUS_DRAFT, 50);
    $large = seQuotation($department, $customer, Quotation::STATUS_DRAFT, 900);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.index', ['sort' => 'total', 'direction' => 'asc']))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotations.data.0.id', $small->id)
            ->where('quotations.data.1.id', $large->id));

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.index', ['sort' => 'total', 'direction' => 'desc']))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotations.data.0.id', $large->id));

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.index', ['sort' => 'password; drop table quotations']))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->where('filters.sort', 'updated'));
});

test('manage quotations row actions follow status and the create feature', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    seQuotation($department, $customer, Quotation::STATUS_DRAFT);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotations.data.0.actions.edit', true)
            ->where('quotations.data.0.actions.delete', true)
            ->where('quotations.data.0.actions.duplicate', true)
            ->where('abilities.createQuotation', true));

    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotations.data.0.actions.duplicate', false)
            ->where('abilities.createQuotation', false));
});

test('manage quotations is denied to guests, other roles and inactive departments', function () {
    $this->get('/sales-executive/quotations')->assertRedirect(route('login'));

    $department = seDepartment();
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    // A Department Admin may open Manage Quotations (and only that section).
    $this->actingAs($admin)->get('/sales-executive/quotations')->assertOk();
    $this->actingAs($admin)->get('/sales-executive/leads')->assertForbidden();

    $closed = seDepartment('Closed', Department::STATUS_INACTIVE);
    $member = seExecutive($closed);
    $this->actingAs($member)->get('/sales-executive/quotations')->assertForbidden();
});

test('deleting a draft from manage quotations returns to the list', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $fromList = seQuotation($department, $customer);
    $fromDashboard = seQuotation($department, $customer);

    $this->actingAs($executive)
        ->delete("/sales-executive/quotations/{$fromList->id}", ['return_to' => 'manage'])
        ->assertRedirect(route('sales-executive.quotations.index'));

    $this->actingAs($executive)
        ->delete("/sales-executive/quotations/{$fromDashboard->id}")
        ->assertRedirect(route('sales-executive.dashboard'));

    expect(Quotation::query()->whereKey([$fromList->id, $fromDashboard->id])->count())->toBe(0);
});

// ---------------- Custom (typed) lines ----------------

function seCustomLine(array $overrides = []): array
{
    return [
        'line_type' => 'custom',
        'name' => 'Steel water bottle 1 L',
        'description' => 'Brushed finish',
        'unit' => 'pcs',
        'quantity' => 4,
        'unit_price' => 250,
        'tax_rate' => 18,
        'discount_percent' => 0,
        ...$overrides,
    ];
}

test('custom lines keep their own name unit price and tax while the server recomputes totals', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'currency' => 'INR',
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine([
            'discount_percent' => 10,
            // Client totals are never trusted.
            'line_total' => 1,
            'line_subtotal' => 1,
        ])],
    ])->assertRedirect()->assertSessionHasNoErrors();

    $quotation = Quotation::query()->with('items')->sole();
    $line = $quotation->items->sole();

    expect($line->line_type)->toBe('custom')
        ->and($line->product_id)->toBeNull()
        ->and($line->name)->toBe('Steel water bottle 1 L')
        ->and($line->description)->toBe('Brushed finish')
        ->and($line->unit)->toBe('pcs')
        ->and($line->currency)->toBe('INR')
        ->and((float) $line->unit_price)->toBe(250.0)
        ->and((float) $line->line_subtotal)->toBe(1000.0)
        ->and((float) $line->line_discount)->toBe(100.0)
        ->and((float) $line->line_tax)->toBe(162.0)
        ->and((float) $line->line_total)->toBe(1062.0)
        ->and((float) $quotation->total)->toBe(1062.0);
});

test('catalog and custom lines mix with each type keeping its own discount limit', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department, 'Widget', 100, 10);

    $payload = fn (array $items) => [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => $items,
    ];

    // Catalog lines are still capped at 25%.
    $this->actingAs($executive)
        ->post(route('sales-executive.quotations.store'), $payload([
            ['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 30],
        ]))
        ->assertSessionHasErrors('items.0.discount_percent');

    // A custom line may go up to 100%; the catalog line keeps catalog values.
    $this->actingAs($executive)
        ->post(route('sales-executive.quotations.store'), $payload([
            ['product_id' => $product->id, 'quantity' => 2, 'discount_percent' => 25, 'unit_price' => 1],
            seCustomLine(['quantity' => 1, 'unit_price' => 50, 'tax_rate' => 0, 'discount_percent' => 60]),
        ]))
        ->assertSessionHasNoErrors();

    $items = Quotation::query()->with('items')->sole()->items->sortBy('id')->values();

    expect($items[0]->line_type)->toBe('catalog')
        ->and((float) $items[0]->unit_price)->toBe(100.0)
        ->and((float) $items[0]->line_total)->toBe(165.0)
        ->and($items[1]->line_type)->toBe('custom')
        ->and((float) $items[1]->line_total)->toBe(20.0);
});

test('custom lines are validated on the server', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    $post = fn (array $line) => $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [$line],
    ]);

    $post(seCustomLine(['name' => '  ']))->assertSessionHasErrors('items.0.name');
    $post(seCustomLine(['unit_price' => 0]))->assertSessionHasErrors('items.0.unit_price');
    $post(seCustomLine(['unit_price' => null]))->assertSessionHasErrors('items.0.unit_price');
    $post(seCustomLine(['tax_rate' => 150]))->assertSessionHasErrors('items.0.tax_rate');
    $post(seCustomLine(['discount_percent' => 101]))->assertSessionHasErrors('items.0.discount_percent');
    $post(seCustomLine(['quantity' => 0]))->assertSessionHasErrors('items.0.quantity');
    $post(seCustomLine(['line_type' => 'free']))->assertSessionHasErrors('items.0.line_type');

    expect(Quotation::query()->count())->toBe(0);
});

test('a custom line never links to a product even when a product id is sent', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $other = seDepartment('Other');
    $foreign = seProduct($other, 'Foreign', 999, 0);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine(['product_id' => $foreign->id])],
    ])->assertSessionHasNoErrors();

    $line = Quotation::query()->with('items')->sole()->items->sole();

    expect($line->product_id)->toBeNull()
        ->and($line->name)->toBe('Steel water bottle 1 L')
        ->and((float) $line->unit_price)->toBe(250.0);
});

test('custom lines survive edit and duplicate', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine()],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->sole();

    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine(['name' => 'Laptop 14 inch', 'unit' => 'nos', 'unit_price' => 55000, 'quantity' => 1])],
    ])->assertSessionHasNoErrors();

    $line = $quotation->refresh()->items()->sole();
    expect($line->name)->toBe('Laptop 14 inch')
        ->and($line->line_type)->toBe('custom')
        ->and((float) $quotation->total)->toBe(64900.0);

    $this->actingAs($executive)->post(route('sales-executive.quotations.duplicate', $quotation))->assertRedirect();

    $copy = Quotation::query()->whereKeyNot($quotation->id)->sole();
    expect($copy->items()->sole()->line_type)->toBe('custom')
        ->and($copy->items()->sole()->name)->toBe('Laptop 14 inch');

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.items.0.line_type', 'custom'));
});

// ---------------- Groups ----------------

test('groups save their lines together with a server subtotal and never change the total', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'groups' => [['key' => 'g1', 'name' => 'Phones'], ['key' => 'g2', 'name' => 'Unused']],
        'items' => [
            seCustomLine(['name' => 'Installation', 'quantity' => 1, 'unit_price' => 100, 'tax_rate' => 0]),
            seCustomLine(['name' => 'MI phone', 'quantity' => 1, 'unit_price' => 200, 'tax_rate' => 0, 'group_key' => 'g1']),
            seCustomLine(['name' => 'Cable', 'quantity' => 1, 'unit_price' => 10, 'tax_rate' => 0]),
            seCustomLine(['name' => 'Redmi phone', 'quantity' => 2, 'unit_price' => 150, 'tax_rate' => 0, 'group_key' => 'g1']),
        ],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->with(['items', 'groups'])->sole();

    // The group's lines sit together where its first line was; the empty group is dropped.
    expect($quotation->items->pluck('name')->all())->toBe(['Installation', 'MI phone', 'Redmi phone', 'Cable'])
        ->and($quotation->groups->pluck('name')->all())->toBe(['Phones'])
        ->and((float) $quotation->total)->toBe(610.0)
        ->and($quotation->groupSubtotals())->toBe([$quotation->groups->first()->id => 500.0]);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('quotation.groups', 1)
            ->where('quotation.groups.0.name', 'Phones')
            ->where('quotation.groups.0.subtotal', 500)
            ->where('quotation.items.1.group_id', $quotation->groups->first()->id)
            ->where('quotation.items.0.group_id', null));
});

test('group input is validated', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    $post = fn (array $extra) => $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine(['group_key' => 'g1'])],
        ...$extra,
    ]);

    $post(['groups' => []])->assertSessionHasErrors('items.0.group_key');
    $post(['groups' => [['key' => 'g1', 'name' => '']]])->assertSessionHasErrors('groups.0.name');
    $post(['groups' => [['key' => 'g1', 'name' => 'A'], ['key' => 'g1', 'name' => 'B']]])->assertSessionHasErrors('groups.0.key');
    $post(['groups' => collect(range(1, 21))->map(fn ($n) => ['key' => "g$n", 'name' => "G$n"])->all()])
        ->assertSessionHasErrors('groups');

    expect(Quotation::query()->count())->toBe(0);
});

test('groups are replaced on edit, copied on duplicate, and printed in every design', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'groups' => [['key' => 'a', 'name' => 'Phones']],
        'items' => [seCustomLine(['name' => 'MI phone', 'group_key' => 'a'])],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->sole();

    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'groups' => [['key' => 'b', 'name' => 'Laptops']],
        'items' => [seCustomLine(['name' => 'Laptop 14 inch', 'unit_price' => 1000, 'quantity' => 1, 'tax_rate' => 0, 'group_key' => 'b'])],
    ])->assertSessionHasNoErrors();

    $quotation->refresh()->load(['groups', 'items']);
    expect($quotation->groups->pluck('name')->all())->toBe(['Laptops'])
        ->and(QuotationGroup::query()->count())->toBe(1)
        ->and($quotation->items->sole()->group_id)->toBe($quotation->groups->sole()->id);

    $this->actingAs($executive)->post(route('sales-executive.quotations.duplicate', $quotation));
    $copy = Quotation::query()->whereKeyNot($quotation->id)->with(['groups', 'items'])->sole();
    expect($copy->groups->sole()->name)->toBe('Laptops')
        ->and($copy->items->sole()->group_id)->toBe($copy->groups->sole()->id);

    // PDF (Blade) design
    $html = view('pdf.quotation', [
        'quotation' => $quotation,
        'company' => app(CompanyProfile::class)->get(),
        'department' => $department,
        'generatedAt' => now(),
    ])->render();
    expect($html)->toContain('Laptops</td>')->toContain('Laptops subtotal')->toContain('1,000.00');

    // Print page and public link carry the groups too.
    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.print', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.groups.0.name', 'Laptops'));

    QuotationLink::create([
        'quotation_id' => $quotation->id,
        'token' => hash('sha256', 'grouped-link'),
        'expires_at' => now()->addDays(15),
    ]);
    $this->get('/q/grouped-link')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.groups.0.name', 'Laptops')
            ->where('quotation.groups.0.subtotal', 1000)
            ->where('quotation.items.0.group_id', $quotation->groups->sole()->id));
});

test('validity in days sets valid until on the server and shows in every design', function () {
    $this->travelTo(now()->setDate(2026, 12, 10)->startOfDay());
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    // validity_days wins over a sent valid_until, counted from the issue date.
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => '2026-12-10',
        'valid_until' => '2026-12-11',
        'validity_days' => 15,
        'terms' => 'Prices exclude installation.',
        'items' => [seCustomLine()],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->sole();
    expect($quotation->valid_until?->toDateString())->toBe('2026-12-25')
        ->and($quotation->validityDays())->toBe(15)
        ->and($quotation->terms)->toBe('Prices exclude installation.');

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.validity_days', 15));
    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.print', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.validity_days', 15));

    QuotationLink::create([
        'quotation_id' => $quotation->id,
        'token' => hash('sha256', 'validity-link'),
        'expires_at' => now()->addDays(15),
    ]);
    $this->get('/q/validity-link')
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.validity_days', 15)
            ->where('quotation.valid_until', '2026-12-25'));

    $html = view('pdf.quotation', [
        'quotation' => $quotation,
        'company' => app(CompanyProfile::class)->get(),
        'department' => $department,
        'generatedAt' => now(),
    ])->render();
    expect($html)->toContain('Dec 25, 2026 (15 days)')
        ->toContain('15 days from the issue date (until Dec 25, 2026)')
        ->toContain('Prices exclude installation.');
});

test('validity days are validated and a quotation without an expiry has none', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    foreach ([0, 366, 1.5, 'soon'] as $bad) {
        $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
            'customer_id' => $customer->id,
            'issue_date' => now()->toDateString(),
            'validity_days' => $bad,
            'items' => [seCustomLine()],
        ])->assertSessionHasErrors('validity_days');
    }
    expect(Quotation::query()->count())->toBe(0);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine()],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->sole();
    expect($quotation->valid_until)->toBeNull()
        ->and($quotation->validityDays())->toBeNull();

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.validity_days', null));

    $html = view('pdf.quotation', [
        'quotation' => $quotation,
        'company' => app(CompanyProfile::class)->get(),
        'department' => $department,
        'generatedAt' => now(),
    ])->render();
    expect($html)->not->toContain('from the issue date');
});

test('duplicate keeps the validity period counted from today and the other terms', function () {
    $this->travelTo(now()->setDate(2026, 12, 10)->startOfDay());
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => '2026-12-01',
        'validity_days' => 30,
        'terms' => 'Freight extra.',
        'items' => [seCustomLine()],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->sole();
    $this->actingAs($executive)->post(route('sales-executive.quotations.duplicate', $quotation));

    $copy = Quotation::query()->whereKeyNot($quotation->id)->sole();
    expect($copy->issue_date->toDateString())->toBe('2026-12-10')
        ->and($copy->valid_until?->toDateString())->toBe('2027-01-09')
        ->and($copy->validityDays())->toBe(30)
        ->and($copy->terms)->toBe('Freight extra.');
});

test('auto-save creates one draft then updates it with server-computed money', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department, 'Widget', 100, 10);

    $first = $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        // Client price, tax and totals are ignored for catalog lines.
        'items' => [['product_id' => $product->id, 'quantity' => 2, 'discount_percent' => 0, 'unit_price' => 1, 'tax_rate' => 0]],
        'total' => 1,
        'submit' => true,
        'generate_link' => true,
    ])->assertCreated()
        ->assertJsonPath('status', Quotation::STATUS_DRAFT)
        ->assertJsonPath('total', 220);

    $quotation = Quotation::query()->sole();
    expect($first->json('id'))->toBe($quotation->id)
        ->and($first->json('number'))->toBe($quotation->quotation_number)
        ->and($quotation->status)->toBe(Quotation::STATUS_DRAFT)
        ->and($quotation->links()->count())->toBe(0)
        ->and(AuditLog::query()->where('action', 'quotation.created')->sole()->metadata['autosave'] ?? null)->toBeTrue();

    $this->actingAs($executive)->putJson(route('sales-executive.quotations.autosave.update', $quotation), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'title' => 'Bottles for Acme',
        'groups' => [['key' => 'g', 'name' => 'Bottles']],
        'items' => [
            ['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0],
            seCustomLine(['group_key' => 'g', 'quantity' => 2, 'unit_price' => 50, 'tax_rate' => 0]),
        ],
    ])->assertOk()
        ->assertJsonPath('id', $quotation->id)
        ->assertJsonPath('total', 210);

    $quotation->refresh()->load(['items', 'groups']);
    expect(Quotation::query()->count())->toBe(1)
        ->and($quotation->title)->toBe('Bottles for Acme')
        ->and($quotation->items)->toHaveCount(2)
        ->and($quotation->groups->sole()->name)->toBe('Bottles')
        ->and($quotation->status)->toBe(Quotation::STATUS_DRAFT)
        // Later auto-saves are not audited one by one.
        ->and(AuditLog::query()->where('action', 'quotation.updated')->count())->toBe(0);
});

test('a customer typed on the form stays on the quotation and is never added to customers by a save', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $payload = fn (array $customer, array $items = []) => [
        'customer_id' => '',
        'new_customer' => $customer,
        'issue_date' => now()->toDateString(),
        'items' => $items === [] ? [seCustomLine()] : $items,
    ];
    $typed = ['name' => 'Ravi Kumar', 'phone' => '+91 98765 11111', 'company' => 'Ravi Traders', 'email' => 'ravi@example.com', 'city' => 'Pune', 'state' => ''];

    // Nothing typed: the usual customer error. A bad phone or a bad line: nothing is saved.
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), $payload(['name' => '', 'phone' => ' ']))
        ->assertUnprocessable()->assertJsonValidationErrors(['customer_id']);
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), $payload(['name' => 'Ravi', 'phone' => '12']))
        ->assertUnprocessable()->assertJsonValidationErrors(['new_customer.phone']);
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), $payload($typed, [seCustomLine(['name' => ''])]))
        ->assertUnprocessable()->assertJsonValidationErrors(['items.0.name']);
    expect(Quotation::query()->count())->toBe(0);

    // Auto-save and Save draft keep the details on the quotation only.
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), $payload($typed))->assertCreated();
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload($typed))->assertSessionHasNoErrors();
    expect(Customer::query()->count())->toBe(0)
        ->and(Quotation::query()->count())->toBe(2);
    $quotation = Quotation::query()->oldest('id')->first();
    expect($quotation?->customer_id)->toBeNull()
        ->and($quotation?->customer_name)->toBe('Ravi Kumar')
        ->and($quotation?->customer_company)->toBe('Ravi Traders')
        ->and($quotation?->customer_city)->toBe('Pune')
        ->and($quotation?->customer_state)->toBeNull();

    // The Edit page gets the details back; the show page and PDF print them.
    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.customer.id', null)->where('quotation.customer.name', 'Ravi Kumar'));
    $this->actingAs($executive)->get(route('sales-executive.quotations.show', $quotation))->assertOk();
    $this->actingAs($executive)->get(route('sales-executive.quotations.pdf', $quotation))->assertOk();

    // A picked customer links the quotation and replaces the typed details.
    $other = seCustomer($department, 'Picked Ltd');
    $this->actingAs($executive)->putJson(route('sales-executive.quotations.autosave.update', $quotation), [
        ...$payload(['name' => 'Ignored', 'phone' => '1112223334']),
        'customer_id' => $other->id,
    ])->assertOk();
    expect($quotation->refresh()->customer_id)->toBe($other->id)
        ->and($quotation->customer_name)->toBe('Picked Ltd');

    // Typing needs no right to add customers; Save customer (customers/json) does.
    $create = Permission::query()->where('slug', SalesExecutivePermissions::CUSTOMERS_CREATE)->sole();
    Role::query()->where('slug', Role::SALES_EXECUTIVE)->sole()->permissions()->detach($create->id);
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), $payload(['name' => 'New Co', 'phone' => '5550001111']))
        ->assertCreated();
    $this->actingAs($executive)->postJson(route('sales-executive.customers.store.json'), ['name' => 'New Co', 'phone' => '5550001111'])
        ->assertForbidden();
    expect(Customer::query()->where('name', 'New Co')->exists())->toBeFalse();
});

test('auto-save answers validation errors as json and saves nothing', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $other = seCustomer(seDepartment('Other'), 'Not ours');

    $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine(['name' => '', 'unit_price' => null])],
    ])->assertUnprocessable()->assertJsonValidationErrors(['items.0.name', 'items.0.unit_price']);

    $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), [
        'customer_id' => $other->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine()],
    ])->assertUnprocessable()->assertJsonValidationErrors(['customer_id']);

    expect(Quotation::query()->count())->toBe(0);
});

test('auto-save never touches a non-draft, another department, or a disabled feature', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $payload = fn (string $title) => [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'title' => $title,
        'items' => [seCustomLine()],
    ];

    $this->postJson(route('sales-executive.quotations.autosave.store'), $payload('Guest'))
        ->assertUnauthorized();

    $pending = seQuotation($department, $customer, Quotation::STATUS_PENDING_APPROVAL);
    $this->actingAs($executive)
        ->putJson(route('sales-executive.quotations.autosave.update', $pending), $payload('Changed'))
        ->assertStatus(409)
        ->assertJsonPath('status', Quotation::STATUS_PENDING_APPROVAL);
    expect($pending->refresh()->title)->not->toBe('Changed');

    $otherDepartment = seDepartment('Other');
    $foreign = seQuotation($otherDepartment, seCustomer($otherDepartment, 'Theirs'));
    $this->actingAs($executive)
        ->putJson(route('sales-executive.quotations.autosave.update', $foreign), $payload('Changed'))
        ->assertNotFound();
    expect($foreign->refresh()->title)->not->toBe('Changed');

    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    $this->actingAs($executive)
        ->postJson(route('sales-executive.quotations.autosave.store'), $payload('Off'))
        ->assertForbidden();
    $draft = seQuotation($department, $customer);
    $this->actingAs($executive)
        ->putJson(route('sales-executive.quotations.autosave.update', $draft), $payload('Off'))
        ->assertForbidden();

    expect(Quotation::query()->whereIn('title', ['Off', 'Guest'])->count())->toBe(0);
});

test('create and edit pages carry what the live preview needs', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $draft = seQuotation($department, $customer);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('company.name')
            ->has('company.logo_url')
            ->where('department.name', $department->name));

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.edit', $draft))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('company.name')
            ->where('quotation.number', $draft->quotation_number));
});

test('the pdf follows the shared document: locality, signatures and readable dates', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $customer->forceFill(['city' => 'Pune', 'state' => 'Maharashtra', 'postal_code' => '411001', 'country' => 'India'])->save();

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => '2026-12-10',
        'validity_days' => 7,
        'items' => [seCustomLine()],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->sole();
    $html = view('pdf.quotation', [
        'quotation' => $quotation,
        'company' => app(CompanyProfile::class)->get(),
        'department' => $department,
        'generatedAt' => now(),
    ])->render();

    expect($html)->toContain('Pune, Maharashtra, 411001, India')
        ->toContain('Customer acceptance: name, signature and date')
        ->toContain('authorised signatory')
        ->toContain(e($executive->name))
        ->toContain('Dec 10, 2026')
        ->toContain('Dec 17, 2026 (7 days)');
});

test('line import reads a csv file into catalog, new, attention and skipped rows', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::CSV_IMPORT);
    $laser = seProduct($department, 'Fiber Laser', 500000, 18);
    seProduct(seDepartment('Other'), 'Chiller', 1, 0); // another department's product never matches

    $csv = "\xEF\xBB\xBF"."Item,Model,Qty,Unit,Rate,Disc %,GST %\n"
        ."Anything,FIBER-LASER,1,nos,\"1,00,000\",40%,5\n"   // SKU match: catalog price kept, discount capped at 25
        ."Steel bottle,,2 nos,,\"₹ 1,25,000.00\",,18\n"
        ."Chiller,,1,,1.25 L,,\n"
        ."Cable,,,m,50,,\n"                                    // no quantity
        ."Gasket,,abc,,50,,\n"
        ."Total,,,,\"6,25,000\",,\n";
    $file = UploadedFile::fake()->createWithContent('enquiry.csv', $csv);

    $response = $this->actingAs($executive)
        ->postJson(route('sales-executive.quotations.import-lines'), ['file' => $file])
        ->assertOk()
        ->assertJsonPath('has_header', true)
        ->assertJsonPath('source', 'enquiry.csv')
        ->assertJsonPath('counts', ['catalog' => 1, 'item' => 0, 'new' => 2, 'attention' => 2, 'skipped' => 1]);

    $rows = collect($response->json('rows'));
    $catalog = $rows->firstWhere('status', 'catalog');
    expect($catalog['line'])->toMatchArray([
        'line_type' => 'catalog',
        'product_id' => $laser->id,
        'unit_price' => 500000,
        'discount_percent' => 25,
    ])->and($catalog['reason'])->toBe('Catalog price kept; discount limited to 25%');

    $bottle = $rows->firstWhere('label', 'Steel bottle');
    expect($bottle['status'])->toBe('new')
        ->and($bottle['line'])->toMatchArray(['line_type' => 'custom', 'quantity' => 2, 'unit' => 'nos', 'unit_price' => 125000, 'tax_rate' => 18]);

    $chiller = $rows->firstWhere('label', 'Chiller');
    expect($chiller['status'])->toBe('new')
        ->and($chiller['line']['unit_price'])->toEqual(125000)
        ->and($rows->firstWhere('label', 'Cable')['reason'])->toBe('No quantity')
        ->and($rows->firstWhere('label', 'Gasket')['reason'])->toBe('The quantity "abc" is not a number')
        ->and($rows->firstWhere('label', 'Total')['status'])->toBe('skipped');

    // Nothing was saved.
    expect(Quotation::query()->count())->toBe(0);
});

test('line import reads pasted rows without headings and honours chosen columns', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::CSV_IMPORT);

    // Pasted from a spreadsheet: tab separated, no heading row.
    $text = "Café table\t3\tpcs\t1250\n=SUM(A1)\t1\tnos\t10\n";

    // An older Windows-encoded file is read as well.
    $this->actingAs($executive)
        ->postJson(route('sales-executive.quotations.import-lines'), [
            'file' => UploadedFile::fake()->createWithContent('old.csv', "Item,Qty,Rate\nCaf\xE9 table,3,1250\n"),
        ])
        ->assertOk()
        ->assertJsonPath('rows.0.line.name', 'Café table');

    $guessed = $this->actingAs($executive)
        ->postJson(route('sales-executive.quotations.import-lines'), ['text' => $text])
        ->assertOk()
        ->assertJsonPath('has_header', false)
        ->assertJsonPath('columns.0.field', 'name')
        ->assertJsonPath('columns.3.field', 'unit_price');

    $first = $guessed->json('rows.0');
    expect($first['line'])->toMatchArray(['name' => 'Café table', 'quantity' => 3, 'unit' => 'pcs', 'unit_price' => 1250])
        // A cell that looks like a formula stays plain text.
        ->and($guessed->json('rows.1.line.name'))->toBe('=SUM(A1)');

    // The user says column 3 is the tax and there is no price: rows need attention.
    $this->actingAs($executive)
        ->postJson(route('sales-executive.quotations.import-lines'), [
            'text' => $text,
            'columns' => ['name', 'quantity', null, 'tax_rate'],
        ])
        ->assertOk()
        ->assertJsonPath('columns.2.field', null)
        ->assertJsonPath('rows.0.status', 'attention')
        ->assertJsonPath('rows.0.reason', 'No price');
});

test('line import needs the csv import feature and refuses excel files and empty input', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $url = route('sales-executive.quotations.import-lines');

    $this->postJson($url, ['text' => "Bottle\t1\tnos\t10"])->assertUnauthorized();

    // CSV import is off by default.
    $this->actingAs($executive)->postJson($url, ['text' => "Bottle\t1\tnos\t10"])->assertForbidden();
    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('abilities.importLines', false));

    seEnable($department, Feature::CSV_IMPORT);
    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('abilities.importLines', true));

    // A file named .xlsx that is not a workbook, and an old .xls, are refused plainly.
    $this->actingAs($executive)
        ->postJson($url, ['file' => UploadedFile::fake()->create('items.xlsx', 10)])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['file' => 'not an Excel .xlsx workbook']);
    $this->actingAs($executive)
        ->postJson($url, ['file' => UploadedFile::fake()->create('items.xls', 10)])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['file' => 'Old Excel .xls']);
    $this->actingAs($executive)->postJson($url, [])
        ->assertUnprocessable()->assertJsonValidationErrors(['text']);
    $this->actingAs($executive)->postJson($url, ['text' => "\n\n , ,\n"])
        ->assertUnprocessable()->assertJsonValidationErrors(['text' => 'No rows were found']);

    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    $this->actingAs($executive)->postJson($url, ['text' => "Bottle\t1\tnos\t10"])->assertForbidden();
});

function seUploadPicture(User $executive, int $width = 120, int $height = 80): QuotationImage
{
    test()->actingAs($executive)
        ->post(route('sales-executive.quotation-images.store'), [
            'image' => UploadedFile::fake()->image('photo.png', $width, $height),
        ], ['Accept' => 'application/json'])
        ->assertCreated();

    return QuotationImage::query()->latest('id')->firstOrFail();
}

test('a picture upload is checked, shrunk to 800 px and stored as png for the department', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);
    $url = route('sales-executive.quotation-images.store');

    $this->postJson($url, ['image' => UploadedFile::fake()->image('a.png')])->assertUnauthorized();

    $response = $this->actingAs($executive)
        ->postJson($url, ['image' => UploadedFile::fake()->image('wide.png', 1600, 1200)])
        ->assertCreated();
    $image = QuotationImage::query()->sole();

    expect($image->department_id)->toBe($department->id)
        ->and($image->uploaded_by)->toBe($executive->id)
        ->and([$image->width, $image->height])->toBe([800, 600])
        ->and($response->json('url'))->toBe(route('sales-executive.quotation-images.show', $image));
    Storage::disk('local')->assertExists($image->path);
    expect(substr((string) Storage::disk('local')->get($image->path), 0, 8))->toBe("\x89PNG\r\n\x1a\n");

    // Text pretending to be a picture, a JPEG the server cannot read, and nothing at all.
    $this->actingAs($executive)
        ->postJson($url, ['image' => UploadedFile::fake()->createWithContent('fake.png', 'not a picture')])
        ->assertUnprocessable()->assertJsonValidationErrors(['image' => 'not a picture that can be read']);
    $this->actingAs($executive)
        ->postJson($url, ['image' => UploadedFile::fake()->createWithContent('photo.jpg', "\xFF\xD8\xFF\xE0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00")])
        ->assertUnprocessable()->assertJsonValidationErrors(['image']);
    $this->actingAs($executive)->postJson($url, [])->assertUnprocessable()->assertJsonValidationErrors(['image']);
    expect(QuotationImage::query()->count())->toBe(1);

    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    $this->actingAs($executive)
        ->postJson($url, ['image' => UploadedFile::fake()->image('a.png')])
        ->assertForbidden();
});

test('pictures are served only to their own department', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);
    $image = seUploadPicture($executive);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotation-images.show', $image))
        ->assertOk()
        ->assertHeader('content-type', 'image/png')
        ->assertHeader('x-content-type-options', 'nosniff');

    $other = seDepartment('Other');
    $stranger = seExecutive($other);
    $this->actingAs($stranger)->get(route('sales-executive.quotation-images.show', $image))->assertNotFound();

    auth()->logout();
    $this->get(route('sales-executive.quotation-images.show', $image))->assertRedirect();
});

test('lines and groups keep their pictures through save, edit and duplicate', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $linePicture = seUploadPicture($executive);
    $groupPicture = seUploadPicture($executive);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'groups' => [['key' => 'a', 'name' => 'Phones', 'image_id' => $groupPicture->id]],
        'items' => [
            seCustomLine(['name' => 'MI phone', 'group_key' => 'a', 'image_id' => $linePicture->id]),
            seCustomLine(['name' => 'Charger']),
        ],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->with(['items', 'groups'])->sole();
    expect($quotation->items->pluck('image_id')->all())->toBe([$linePicture->id, null])
        ->and($quotation->groups->sole()->image_id)->toBe($groupPicture->id)
        ->and($quotation->hide_images)->toBeFalse();

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.edit', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.items.0.image_id', $linePicture->id)
            ->where('quotation.items.0.image_url', route('sales-executive.quotation-images.show', $linePicture))
            ->where('quotation.groups.0.image_id', $groupPicture->id)
            ->where('quotation.hide_images', false));

    // Editing moves the picture to the second line and hides pictures.
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'hide_images' => true,
        'items' => [
            seCustomLine(['name' => 'MI phone']),
            seCustomLine(['name' => 'Charger', 'image_id' => $linePicture->id]),
        ],
    ])->assertSessionHasNoErrors();

    $quotation->refresh()->load('items');
    expect($quotation->items->pluck('image_id')->all())->toBe([null, $linePicture->id])
        ->and($quotation->hide_images)->toBeTrue();

    $this->actingAs($executive)->post(route('sales-executive.quotations.duplicate', $quotation));
    $copy = Quotation::query()->whereKeyNot($quotation->id)->with('items')->sole();
    expect($copy->items->pluck('image_id')->all())->toBe([null, $linePicture->id])
        ->and($copy->hide_images)->toBeTrue();
});

test('a picture from another department cannot be put on a quotation', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);
    $other = seDepartment('Other');
    $foreignPicture = seUploadPicture(seExecutive($other));

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => seCustomer($department)->id,
        'issue_date' => now()->toDateString(),
        'groups' => [['key' => 'a', 'name' => 'Phones', 'image_id' => $foreignPicture->id]],
        'items' => [seCustomLine(['group_key' => 'a', 'image_id' => $foreignPicture->id])],
    ])->assertSessionHasErrors([
        'items.0.image_id' => 'This picture is not available. Add it again.',
        'groups.0.image_id' => 'This picture is not available. Add it again.',
    ]);

    expect(Quotation::query()->count())->toBe(0);
});

test('the public link and the pdf show pictures unless they are hidden', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);
    $picture = seUploadPicture($executive);
    $unused = seUploadPicture($executive);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => seCustomer($department)->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine(['name' => 'MI phone', 'image_id' => $picture->id])],
    ])->assertSessionHasNoErrors();
    $quotation = Quotation::query()->sole();
    auth()->logout();

    QuotationLink::create([
        'quotation_id' => $quotation->id,
        'token' => hash('sha256', 'picture-link'),
        'expires_at' => now()->addDays(15),
    ]);
    $publicUrl = route('quotations.public.image', ['token' => 'picture-link', 'image' => $picture->id]);

    $this->get('/q/picture-link')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('quotation.items.0.image_url', $publicUrl)
        ->where('quotation.hide_images', false)
        ->missing('quotation.items.0.image_id'));
    $this->get($publicUrl)->assertOk()->assertHeader('content-type', 'image/png');
    expect($this->get($publicUrl)->headers->get('cache-control'))->toContain('no-cache');

    // Only pictures on this quotation, only with a working link.
    $this->get(route('quotations.public.image', ['token' => 'picture-link', 'image' => $unused->id]))->assertNotFound();
    $this->get(route('quotations.public.image', ['token' => 'wrong-link', 'image' => $picture->id]))->assertNotFound();

    $quotation->load('items.image', 'groups.image');
    $render = fn (): string => view('pdf.quotation', [
        'quotation' => $quotation,
        'company' => app(CompanyProfile::class)->get(),
        'department' => $department,
        'generatedAt' => now(),
    ])->render();
    expect($render())->toContain('src="data:image/png;base64,');

    $quotation->forceFill(['hide_images' => true])->save();
    expect($render())->not->toContain('data:image/png;base64,');
    $this->get('/q/picture-link')->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.hide_images', true));
    $this->get($publicUrl)->assertNotFound();

    QuotationLink::query()->update(['expires_at' => now()->subDay()]);
    $quotation->forceFill(['hide_images' => false])->save();
    $this->get($publicUrl)->assertNotFound();
});

/** @return array<string, mixed> */
function seLayoutInput(array $overrides = []): array
{
    return [
        'title' => 'Detailed',
        'heading' => 'TECHNO-COMMERCIAL OFFER',
        'accent_color' => '#0f766e',
        'sections' => array_map(fn (string $key): array => ['key' => $key, 'enabled' => true], array_keys(QuotationLayout::SECTIONS)),
        'columns' => ['item', 'description', 'qty', 'unit_price', 'amount'],
        ...$overrides,
    ];
}

test('layouts are saved per department, the first becomes the default, and input is checked', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $this->actingAs($executive)->get(route('sales-executive.layouts.index'))->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->component('sales-executive/layouts/index')->has('layouts', 0));

    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput())
        ->assertSessionHasNoErrors()->assertRedirect(route('sales-executive.layouts.index'));
    $layout = QuotationLayout::query()->sole();
    expect($layout->department_id)->toBe($department->id)
        ->and($layout->is_default)->toBeTrue()
        ->and($layout->version)->toBe(1)
        ->and($layout->columns)->toBe(['item', 'description', 'qty', 'unit_price', 'amount'])
        ->and(AuditLog::query()->where('action', 'quotation_layout.created')->count())->toBe(1);

    // Same title (any case), item table off, wrong column ends, unknown column, bad colour.
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['title' => 'DETAILED']))
        ->assertSessionHasErrors(['title' => 'Another layout already has this title.']);
    $sections = seLayoutInput()['sections'];
    $sections[2]['enabled'] = false;
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['title' => 'B', 'sections' => $sections]))
        ->assertSessionHasErrors(['sections']);
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['title' => 'C', 'columns' => ['qty', 'item', 'amount']]))
        ->assertSessionHasErrors(['columns']);
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['title' => 'D', 'columns' => ['item', 'price_hack', 'amount']]))
        ->assertSessionHasErrors(['columns.1']);
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['title' => 'E', 'accent_color' => 'red;}body{']))
        ->assertSessionHasErrors(['accent_color']);
    expect(QuotationLayout::query()->count())->toBe(1);

    // Changing only the title keeps the version; changing the design adds one.
    $this->actingAs($executive)->put(route('sales-executive.layouts.update', $layout), seLayoutInput(['title' => 'Detailed GST']))->assertSessionHasNoErrors();
    expect($layout->refresh()->version)->toBe(1);
    $this->actingAs($executive)->put(route('sales-executive.layouts.update', $layout), seLayoutInput(['title' => 'Detailed GST', 'heading' => 'OFFER']))->assertSessionHasNoErrors();
    expect($layout->refresh()->version)->toBe(2)->and($layout->heading)->toBe('OFFER');

    // Another department cannot see or change it.
    $other = seExecutive(seDepartment('Other'));
    $this->actingAs($other)->get(route('sales-executive.layouts.edit', $layout))->assertNotFound();
    $this->actingAs($other)->put(route('sales-executive.layouts.update', $layout), seLayoutInput())->assertNotFound();
    $this->actingAs($other)->delete(route('sales-executive.layouts.destroy', $layout))->assertNotFound();

    // Manual quotation creation off: the list still opens, changes are refused.
    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    $this->actingAs($executive)->get(route('sales-executive.layouts.index'))->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->where('abilities.manage', false));
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['title' => 'F']))->assertForbidden();
});

test('layouts can be duplicated, made default, deleted and restored', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['title' => 'A']));
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['title' => 'B']));
    [$a, $b] = QuotationLayout::query()->orderBy('id')->get()->all();
    expect($a->is_default)->toBeTrue()->and($b->is_default)->toBeFalse();

    $this->actingAs($executive)->post(route('sales-executive.layouts.default', $b));
    expect($a->refresh()->is_default)->toBeFalse()->and($b->refresh()->is_default)->toBeTrue();

    $this->actingAs($executive)->post(route('sales-executive.layouts.duplicate', $b));
    $copy = QuotationLayout::query()->latest('id')->first();
    expect($copy->title)->toBe('B (copy)')->and($copy->is_default)->toBeFalse()->and($copy->heading)->toBe($b->heading);

    // Deleting the default archives it and moves the default.
    $this->actingAs($executive)->delete(route('sales-executive.layouts.destroy', $b));
    expect($b->refresh()->archived_at)->not->toBeNull()->and($b->is_default)->toBeFalse()
        ->and(QuotationLayout::query()->where('is_default', true)->count())->toBe(1);

    // Restore is refused while an active layout has the same title.
    $this->actingAs($executive)->put(route('sales-executive.layouts.update', $a), seLayoutInput(['title' => 'B']))->assertSessionHasNoErrors();
    $this->actingAs($executive)->post(route('sales-executive.layouts.restore', $b))->assertSessionHasErrors(['layout']);
    $this->actingAs($executive)->put(route('sales-executive.layouts.update', $a), seLayoutInput(['title' => 'A']));
    $this->actingAs($executive)->post(route('sales-executive.layouts.restore', $b))->assertSessionHasNoErrors();
    expect($b->refresh()->archived_at)->toBeNull();
});

test('quotations keep a snapshot of their layout and print with it everywhere', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['is_default' => true]));
    $layout = QuotationLayout::query()->sole();
    $payload = fn (array $extra = []): array => [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine(['name' => 'Cutting head', 'description' => 'Fits the 3 kW head'])],
        ...$extra,
    ];

    // No layout sent: the department default.
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload())->assertSessionHasNoErrors();
    $quotation = Quotation::query()->sole();
    expect($quotation->layout_id)->toBe($layout->id)
        ->and($quotation->layout_snapshot['heading'])->toBe('TECHNO-COMMERCIAL OFFER')
        ->and($quotation->layout_snapshot['version'])->toBe(1);

    // The layout changes; the saved quotation keeps its copy.
    $this->actingAs($executive)->put(route('sales-executive.layouts.update', $layout), seLayoutInput(['heading' => 'OFFER', 'accent_color' => '#7c2d12']));
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), $payload(['layout_id' => $layout->id]))->assertSessionHasNoErrors();
    expect($quotation->refresh()->layoutDesign()['heading'])->toBe('TECHNO-COMMERCIAL OFFER');

    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.layout.version', 1)
            ->where('layouts.options.0.version', 2)
            ->where('layouts.default_id', $layout->id));

    // "Use the latest version" takes version 2.
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), $payload(['layout_id' => $layout->id, 'refresh_layout' => true]))->assertSessionHasNoErrors();
    $design = $quotation->refresh()->layoutDesign();
    expect($design['heading'])->toBe('OFFER')->and($design['version'])->toBe(2)->and($design['accent_color'])->toBe('#7c2d12');

    // The PDF follows the heading, colour and columns.
    $html = view('pdf.quotation', [
        'quotation' => $quotation->load(['items', 'groups', 'additionalCharges', 'assignedExecutive']),
        'company' => app(CompanyProfile::class)->get(),
        'department' => $department,
        'generatedAt' => now(),
    ])->render();
    expect($html)->toContain('<h1>OFFER</h1>')->toContain('#7c2d12')
        ->toContain('<th>Description</th>')->not->toContain('<th class="num">Disc.</th>')
        ->toContain('<td class="spec">Fits the 3 kW head</td>');

    // Print page and public link carry the same design.
    $this->actingAs($executive)->get(route('sales-executive.quotations.print', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.layout.heading', 'OFFER'));
    QuotationLink::create(['quotation_id' => $quotation->id, 'token' => hash('sha256', 'layout-link'), 'expires_at' => now()->addDays(15)]);
    $this->get('/q/layout-link')->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.layout.columns', ['item', 'description', 'qty', 'unit_price', 'amount']));

    // Duplicate copies the snapshot; an empty layout means the built-in design.
    $this->actingAs($executive)->post(route('sales-executive.quotations.duplicate', $quotation));
    $copy = Quotation::query()->whereKeyNot($quotation->id)->sole();
    expect($copy->layout_snapshot)->toBe($quotation->layout_snapshot);
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $copy), $payload(['layout_id' => '']))->assertSessionHasNoErrors();
    expect($copy->refresh()->layout_id)->toBeNull()->and($copy->layoutDesign()['heading'])->toBe('QUOTATION');
});

test('a quotation cannot use another department or a deleted layout, but keeps its own deleted one', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $otherExecutive = seExecutive(seDepartment('Other'));
    $this->actingAs($otherExecutive)->post(route('sales-executive.layouts.store'), seLayoutInput());
    $foreign = QuotationLayout::query()->sole();
    $payload = fn (array $extra = []): array => [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine()],
        ...$extra,
    ];

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload(['layout_id' => $foreign->id]))
        ->assertSessionHasErrors(['layout_id' => 'This layout is not available. Choose another one.']);
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), $payload(['layout_id' => $foreign->id]))
        ->assertUnprocessable()->assertJsonValidationErrors(['layout_id']);

    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput());
    $own = QuotationLayout::query()->where('department_id', $department->id)->sole();
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload(['layout_id' => $own->id]))->assertSessionHasNoErrors();
    $quotation = Quotation::query()->sole();

    $this->actingAs($executive)->delete(route('sales-executive.layouts.destroy', $own));
    // The draft keeps its own (now deleted) layout...
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), $payload(['layout_id' => $own->id]))->assertSessionHasNoErrors();
    expect($quotation->refresh()->layout_id)->toBe($own->id);
    // ...but a new quotation cannot pick it.
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload(['layout_id' => $own->id]))
        ->assertSessionHasErrors(['layout_id']);
});

test('old or partial layout snapshots are completed in a sensible order', function () {
    $design = QuotationLayout::normalize([
        'sections' => [['key' => 'items', 'enabled' => false], ['key' => 'header', 'enabled' => false], ['key' => 'bogus', 'enabled' => true]],
        'columns' => ['amount', 'tax', 'qty', 'tax', 'nope'],
        'accent_color' => 'javascript:alert(1)',
        'heading' => '   ',
    ]);

    // Each missing section goes right after its usual neighbour.
    expect(array_column($design['sections'], 'key'))->toBe(['items', 'totals', 'terms', 'signature', 'header', 'customer'])
        ->and($design['sections'][0]['enabled'])->toBeTrue()
        ->and($design['sections'][4]['enabled'])->toBeFalse()
        ->and($design['columns'])->toBe(['item', 'tax', 'qty', 'amount'])
        ->and($design['accent_color'])->toBe(QuotationLayout::DEFAULT_COLOR)
        ->and($design['heading'])->toBe('QUOTATION');
});

function seUploadDesignPage(User $executive, int $width = 1240, int $height = 1754): QuotationImage
{
    test()->actingAs($executive)
        ->post(route('sales-executive.quotation-images.store'), [
            'image' => UploadedFile::fake()->image('page.png', $width, $height),
            'purpose' => QuotationImage::PURPOSE_DESIGN_PAGE,
        ], ['Accept' => 'application/json'])
        ->assertCreated();

    return QuotationImage::query()->latest('id')->firstOrFail();
}

test('letterhead pages are stored as larger design pictures and checked on the layout', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);

    $page = seUploadDesignPage($executive, 2000, 2828);
    expect($page->purpose)->toBe(QuotationImage::PURPOSE_DESIGN_PAGE)
        ->and([$page->width, $page->height])->toBe([1240, 1754]);
    $photo = seUploadPicture($executive);
    $foreign = seUploadDesignPage(seExecutive(seDepartment('Other')));

    $design = fn (int $id, array $extra = []): array => ['design' => [
        'pages' => [['image_id' => $id, 'use' => 'all']],
        'margins' => ['top' => 45, 'right' => 18, 'bottom' => 25, 'left' => 18],
        'print_company' => false,
        ...$extra,
    ]];

    // A photo, another department's page, a bad use and an impossible margin are refused.
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput($design($photo->id)))
        ->assertSessionHasErrors(['design']);
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput($design($foreign->id)))
        ->assertSessionHasErrors(['design']);
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput(['design' => ['pages' => [['image_id' => $page->id, 'use' => 'everywhere']]]]))
        ->assertSessionHasErrors(['design.pages.0.use']);
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput($design($page->id, ['margins' => ['top' => 500]])))
        ->assertSessionHasErrors(['design.margins.top']);
    expect(QuotationLayout::query()->count())->toBe(0);

    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput($design($page->id)))->assertSessionHasNoErrors();
    $layout = QuotationLayout::query()->sole();
    expect($layout->snapshot()['design'])->toBe([
        'pages' => [['image_id' => $page->id, 'use' => 'all']],
        'margins' => ['top' => 45.0, 'right' => 18.0, 'bottom' => 25.0, 'left' => 18.0],
        'print_company' => false,
    ]);

    // The editor gets each page with a URL; changing the margins is a new version.
    $this->actingAs($executive)->get(route('sales-executive.layouts.edit', $layout))
        ->assertInertia(fn (AssertableInertia $p) => $p->where('layout.design.pages.0.url', route('sales-executive.quotation-images.show', $page)));
    $this->actingAs($executive)->put(route('sales-executive.layouts.update', $layout), seLayoutInput($design($page->id, ['margins' => ['top' => 50, 'right' => 18, 'bottom' => 25, 'left' => 18]])));
    expect($layout->refresh()->version)->toBe(2);

    // A design page cannot be used as a line photo.
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => seCustomer($department)->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine(['image_id' => $page->id])],
    ])->assertSessionHasErrors(['items.0.image_id']);
});

test('a quotation on its own format prints the letterhead in the pdf and shares its pages', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);
    $first = seUploadDesignPage($executive);
    $rest = seUploadDesignPage($executive);
    $terms = seUploadDesignPage($executive);
    $this->actingAs($executive)->post(route('sales-executive.layouts.store'), seLayoutInput([
        'is_default' => true,
        'design' => [
            'pages' => [
                ['image_id' => $first->id, 'use' => 'first'],
                ['image_id' => $rest->id, 'use' => 'rest'],
                ['image_id' => $terms->id, 'use' => 'append'],
            ],
            'margins' => ['top' => 45, 'right' => 18, 'bottom' => 25, 'left' => 18],
            'print_company' => false,
        ],
    ]))->assertSessionHasNoErrors();

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => seCustomer($department)->id,
        'issue_date' => now()->toDateString(),
        'hide_images' => true,
        'items' => [seCustomLine()],
    ])->assertSessionHasNoErrors();
    $quotation = Quotation::query()->sole();

    $html = view('pdf.quotation', [
        'quotation' => $quotation->load(['items', 'groups', 'additionalCharges', 'assignedExecutive']),
        'company' => app(CompanyProfile::class)->get(),
        'department' => $department,
        'generatedAt' => now(),
    ])->render();
    expect($html)->toContain('@page { margin: 45mm 18mm 25mm 18mm; }')
        ->toContain('<img class="design-rest" src="data:image/png;base64,')
        ->toContain('<img class="design" src="data:image/png;base64,')
        ->toContain('<div class="design-append">')
        ->not->toContain('<div class="brand">');

    $pdf = $this->actingAs($executive)->get(route('sales-executive.quotations.pdf', $quotation));
    $pdf->assertOk();
    expect(str_starts_with($pdf->getContent(), '%PDF'))->toBeTrue();

    // The public link serves the design pages even with photos hidden, and nothing else.
    auth()->logout();
    QuotationLink::create(['quotation_id' => $quotation->id, 'token' => hash('sha256', 'design-link'), 'expires_at' => now()->addDays(15)]);
    $this->get('/q/design-link')->assertInertia(fn (AssertableInertia $p) => $p
        ->where('quotation.layout.design.pages.0.url', route('quotations.public.image', ['token' => 'design-link', 'image' => $first->id])));
    $this->get(route('quotations.public.image', ['token' => 'design-link', 'image' => $terms->id]))->assertOk();
    $stray = QuotationImage::create(['department_id' => $department->id, 'purpose' => QuotationImage::PURPOSE_DESIGN_PAGE, 'path' => 'x.png', 'width' => 1, 'height' => 1, 'size' => 1]);
    $this->get(route('quotations.public.image', ['token' => 'design-link', 'image' => $stray->id]))->assertNotFound();
});

// ---------------- Phase 4, step 9: approval and revisions ----------------

test('submit for approval offers department approvers, never the creator, and remembers the last one', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $approver = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $inactive = seExecutive($department, Role::DEPARTMENT_ADMIN, User::STATUS_INACTIVE);
    seExecutive($department); // a colleague without the approval permission
    $other = seDepartment('Other');
    $foreignAdmin = seExecutive($other, Role::DEPARTMENT_ADMIN);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_DRAFT, 10);
    $quotation->forceFill(['created_by' => $executive->id])->save();

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('approval.approvers', 1)
            ->where('approval.approvers.0.id', $approver->id)
            ->where('approval.last_approver_id', $approver->id)
            ->where('quotation.actions.submit', true));

    // No approver, a foreign admin, an inactive admin or yourself: refused.
    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation))
        ->assertSessionHasErrors('approver_id');
    foreach ([$foreignAdmin->id, $inactive->id, $executive->id, 999999] as $id) {
        $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), ['approver_id' => $id])
            ->assertSessionHasErrors('approver_id');
    }
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_DRAFT);

    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), [
        'approver_id' => $approver->id,
        'message' => str_repeat('x', 2001),
    ])->assertSessionHasErrors('message');

    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), [
        'approver_id' => $approver->id,
        'message' => 'Please review.',
    ])->assertSessionHasNoErrors();

    $quotation->refresh();
    expect($quotation->status)->toBe(Quotation::STATUS_PENDING_APPROVAL)
        ->and($quotation->approver_id)->toBe($approver->id)
        ->and($quotation->submitted_by)->toBe($executive->id)
        ->and($quotation->submit_message)->toBe('Please review.')
        ->and(AuditLog::query()->where('action', 'quotation.submitted')->sole()->metadata['approver_id'])->toBe($approver->id);

    // The approver chosen last time is preselected on the next quotation.
    $second = seQuotation($department, seCustomer($department, 'Second'), Quotation::STATUS_DRAFT, 10);
    seExecutive($department, Role::DEPARTMENT_ADMIN)->forceFill(['name' => 'Aaron First'])->save();
    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $second))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('approval.approvers', 2)
            ->where('approval.approvers.0.name', 'Aaron First')
            ->where('approval.last_approver_id', $approver->id));
});

test('approvers cannot approve or return their own quotation', function () {
    $department = seDepartment();
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_PENDING_APPROVAL, 10);
    $quotation->forceFill(['created_by' => $admin->id])->save();

    $this->actingAs($admin)->post(route('sales-executive.quotations.approve', $quotation))
        ->assertSessionHasErrors(['status' => 'You created this quotation, so you cannot approve it.']);
    $this->actingAs($admin)->post(route('sales-executive.quotations.return', $quotation), ['comment' => 'No'])
        ->assertSessionHasErrors('status');
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_PENDING_APPROVAL);

    $this->actingAs($admin)
        ->get(route('department-admin.quotations.show', $quotation))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('department-admin/quotations/show')
            ->where('quotation.actions.approve', false)
            ->where('quotation.actions.return', false)
            ->where('quotation.actions.own_approval_blocked', true));
});

test('return with comment sends a quotation back to draft with the comment shown', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_DRAFT, 10);
    $quotation->forceFill(['created_by' => $executive->id])->save();
    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), ['approver_id' => $admin->id]);

    // A salesman cannot return or approve; an empty comment is refused.
    $this->actingAs($executive)->post(route('sales-executive.quotations.return', $quotation), ['comment' => 'x'])->assertForbidden();
    $this->actingAs($admin)->post(route('sales-executive.quotations.return', $quotation), ['comment' => '   '])
        ->assertSessionHasErrors('comment');

    $this->actingAs($admin)->post(route('sales-executive.quotations.return', $quotation), ['comment' => 'Add the chiller.'])
        ->assertSessionHasNoErrors();

    $quotation->refresh();
    expect($quotation->status)->toBe(Quotation::STATUS_DRAFT)
        ->and($quotation->return_comment)->toBe('Add the chiller.')
        ->and($quotation->returned_by)->toBe($admin->id)
        ->and(AuditLog::query()->where('action', 'quotation.returned')->sole()->metadata['comment'])->toBe('Add the chiller.');

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.edit', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.approval.return_comment', 'Add the chiller.')
            ->where('quotation.approval.returned_by', $admin->name));

    // Submitting again clears the comment; then the approver approves.
    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), ['approver_id' => $admin->id]);
    expect($quotation->refresh()->return_comment)->toBeNull();

    $this->actingAs($admin)->post(route('sales-executive.quotations.approve', $quotation))->assertSessionHasNoErrors();
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_APPROVED)
        ->and($quotation->approved_by)->toBe($admin->id);
});

test('department admins review department quotations read-only with pictures and PDF', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_DRAFT, 10);
    $quotation->forceFill(['created_by' => $executive->id])->save();
    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), ['approver_id' => $admin->id]);
    $own = seQuotation($department, seCustomer($department, 'Mine'), Quotation::STATUS_PENDING_APPROVAL, 5);
    $own->forceFill(['created_by' => $admin->id])->save();

    $other = seDepartment('Other');
    $foreign = seQuotation($other, seCustomer($other, 'Foreign'), Quotation::STATUS_PENDING_APPROVAL, 10);

    Storage::disk('local')->put('quotation-images/a.png', 'png');
    $picture = QuotationImage::create(['department_id' => $department->id, 'path' => 'quotation-images/a.png', 'width' => 1, 'height' => 1, 'size' => 3]);
    $quotation->items()->create([
        'line_type' => 'custom', 'name' => 'Pictured', 'image_id' => $picture->id, 'currency' => 'USD',
        'unit_price' => 10, 'quantity' => 1, 'discount_percent' => 0, 'tax_rate' => 0,
        'line_subtotal' => 10, 'line_discount' => 0, 'line_tax' => 0, 'line_total' => 10,
    ]);
    $stray = QuotationImage::create(['department_id' => $department->id, 'path' => 'quotation-images/a.png', 'width' => 1, 'height' => 1, 'size' => 3]);

    $this->actingAs($admin)
        ->get(route('department-admin.quotations'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('department-admin/quotations/index')
            ->has('pending', 2)
            ->where('pending.0.id', $quotation->id)
            ->where('pending.0.for_you', true)
            ->where('pending.1.own', true));

    $this->actingAs($admin)
        ->get(route('department-admin.quotations.show', $quotation))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.actions.approve', true)
            ->where('quotation.actions.return', true)
            ->where('quotation.actions.edit', false)
            ->where('quotation.actions.submit', false)
            ->where('quotation.actions.duplicate', false)
            ->where('quotation.items.0.image_url', route('department-admin.quotations.image', [$quotation->id, $picture->id]))
            ->where('basePath', '/department-admin/quotations'));

    $this->actingAs($admin)->get(route('department-admin.quotations.image', [$quotation->id, $picture->id]))->assertOk();
    $this->actingAs($admin)->get(route('department-admin.quotations.image', [$quotation->id, $stray->id]))->assertNotFound();
    $this->actingAs($admin)->get(route('department-admin.quotations.pdf', $quotation))->assertOk()->assertHeader('Content-Type', 'application/pdf');
    $this->actingAs($admin)->get(route('department-admin.quotations.show', $foreign))->assertNotFound();
    $this->actingAs($admin)->get(route('department-admin.quotations.pdf', $foreign))->assertNotFound();

    // Sales executives cannot use the review pages.
    $this->actingAs($executive)->get(route('department-admin.quotations'))->assertForbidden();
    $this->actingAs($executive)->get(route('department-admin.quotations.show', $quotation))->assertForbidden();

    // An employee override that removes approval closes the pages.
    $permission = Permission::query()->where('slug', 'department_admin.quotations.approve')->firstOrFail();
    $adminRole = Role::query()->where('slug', Role::DEPARTMENT_ADMIN)->firstOrFail();
    $adminRole->permissions()->detach($permission->id);
    $this->actingAs($admin)->get(route('department-admin.quotations'))->assertForbidden();
});

test('edit on pending or approved unlocks to draft and edit on sent creates a revision', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $quotation = seQuotation($department, $customer, Quotation::STATUS_APPROVED, 10);
    $quotation->forceFill(['approved_at' => now(), 'created_by' => $executive->id, 'terms' => 'Net 30'])->save();

    $this->actingAs($executive)->post(route('sales-executive.quotations.unlock', $quotation))
        ->assertRedirect(route('sales-executive.quotations.edit', $quotation));
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_DRAFT)
        ->and($quotation->approved_at)->toBeNull();
    $this->actingAs($executive)->post(route('sales-executive.quotations.unlock', $quotation))->assertSessionHasErrors('status');

    // Sent → revision R1 with everything copied, the sent version unchanged.
    $picture = QuotationImage::create(['department_id' => $department->id, 'path' => 'quotation-images/a.png', 'width' => 1, 'height' => 1, 'size' => 3]);
    $quotation->items()->create([
        'line_type' => 'custom', 'name' => 'Pictured', 'image_id' => $picture->id, 'currency' => 'USD',
        'unit_price' => 10, 'quantity' => 1, 'discount_percent' => 0, 'tax_rate' => 0,
        'line_subtotal' => 10, 'line_discount' => 0, 'line_tax' => 0, 'line_total' => 10,
    ]);
    $quotation->forceFill([
        'status' => Quotation::STATUS_SENT,
        'issue_date' => now()->subDays(5)->toDateString(),
        'return_comment' => 'old comment',
    ])->save();
    $quotation->links()->create(['token' => hash('sha256', 'sent-link'), 'expires_at' => now()->addDays(15), 'created_by' => $executive->id]);

    $this->actingAs($executive)->post(route('sales-executive.quotations.unlock', $quotation))->assertSessionHasErrors('status');

    $response = $this->actingAs($executive)->post(route('sales-executive.quotations.revise', $quotation));
    $revision = Quotation::query()->where('revision_of', $quotation->id)->sole();
    $response->assertRedirect(route('sales-executive.quotations.edit', $revision));

    expect($revision->quotation_number)->toBe($quotation->quotation_number.'-R1')
        ->and($revision->revision)->toBe(1)
        ->and($revision->status)->toBe(Quotation::STATUS_DRAFT)
        ->and($revision->issue_date->toDateString())->toBe(now()->toDateString())
        ->and($revision->terms)->toBe('Net 30')
        ->and($revision->return_comment)->toBeNull()
        ->and($revision->links()->count())->toBe(0)
        ->and($revision->items()->sole()->image_id)->toBe($picture->id)
        ->and($quotation->refresh()->status)->toBe(Quotation::STATUS_SENT)
        ->and(AuditLog::query()->where('action', 'quotation.revised')->count())->toBe(1);

    // Editing the sent version again opens the open revision instead of a second one.
    $this->actingAs($executive)->post(route('sales-executive.quotations.revise', $quotation))
        ->assertRedirect(route('sales-executive.quotations.edit', $revision));
    expect(Quotation::query()->where('revision_of', $quotation->id)->count())->toBe(1);

    // Once R1 is sent too, editing it makes R2 from the same root number.
    $revision->forceFill(['status' => Quotation::STATUS_SENT])->save();
    $this->actingAs($executive)->post(route('sales-executive.quotations.revise', $revision));
    expect(Quotation::query()->where('revision_of', $quotation->id)->orderBy('revision')->pluck('quotation_number')->all())
        ->toBe([$quotation->quotation_number.'-R1', $quotation->quotation_number.'-R2']);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('quotation.versions', 3)
            ->where('quotation.versions.0.current', true)
            ->where('quotation.versions.2.revision', 2));

    // Only sent quotations get revisions; another department gets a 404.
    $draft = seQuotation($department, $customer, Quotation::STATUS_DRAFT, 10);
    $this->actingAs($executive)->post(route('sales-executive.quotations.revise', $draft))->assertSessionHasErrors('status');
    $other = seDepartment('Other');
    $foreign = seQuotation($other, seCustomer($other, 'Foreign'), Quotation::STATUS_SENT, 10);
    $this->actingAs($executive)->post(route('sales-executive.quotations.revise', $foreign))->assertNotFound();
});

test('submit for approval goes to several approvers and copies to other addresses', function () {
    Mail::fake();
    $department = seDepartment();
    $executive = seExecutive($department);
    $first = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $second = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $colleague = seExecutive($department); // cannot approve
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_DRAFT, 10);
    $quotation->forceFill(['created_by' => $executive->id])->save();
    $submit = fn (array $data) => $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), $data);

    // Any email address may be typed, with or without the Quotation Email feature.
    $this->actingAs($executive)->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('approval.approvers', 2)->where('approval.can_copy', true));

    // Someone who cannot approve, an empty list or a bad address: refused.
    $submit(['approver_ids' => [$first->id, $colleague->id]])->assertSessionHasErrors('approver_id');
    $submit(['approver_ids' => []])->assertSessionHasErrors('approver_id');
    $submit(['approver_ids' => [$first->id], 'cc' => ['not-an-email']])->assertSessionHasErrors('cc.0');
    $submit(['approver_ids' => [$first->id], 'cc' => array_map(fn ($i) => "c{$i}@example.com", range(1, 11))])->assertSessionHasErrors('cc');
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_DRAFT)
        ->and(QuotationEmail::query()->count())->toBe(0);

    $submit([
        'approver_ids' => [$second->id, $first->id],
        'cc' => ['boss@example.com', strtoupper($first->email)],
        'message' => 'Please check.',
    ])->assertSessionHasNoErrors();

    $quotation->refresh();
    expect($quotation->status)->toBe(Quotation::STATUS_PENDING_APPROVAL)
        ->and($quotation->approver_id)->toBe($second->id);
    $requests = QuotationEmail::query()->where('kind', QuotationEmail::KIND_APPROVAL_REQUEST)->pluck('to_email')->all();
    expect($requests)->toEqualCanonicalizing([$first->email, $second->email]);
    // The approver's own address is not copied twice.
    $copy = QuotationEmail::query()->where('kind', QuotationEmail::KIND_APPROVAL_COPY)->sole();
    expect($copy->to_email)->toBe('boss@example.com')
        ->and($copy->attachment)->toBe(QuotationEmail::ATTACH_PDF)
        ->and($copy->message)->toContain('This copy is for your information.')
        ->and($copy->message)->toContain('Please check.');
    Mail::assertSent(QuotationMail::class, fn (QuotationMail $mail) => $mail->hasTo('boss@example.com') && $mail->actionUrl === null);

    // Either approver can approve.
    $this->actingAs($first)->post(route('sales-executive.quotations.approve', $quotation))->assertSessionHasNoErrors();
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_APPROVED);
});

test('submit for approval can go to typed addresses only, and an approver typed by email becomes an approver', function () {
    Mail::fake();
    $department = seDepartment();
    $executive = seExecutive($department);
    $approver = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_DRAFT, 10);
    $quotation->forceFill(['created_by' => $executive->id])->save();
    $submit = fn (array $data) => $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), $data);

    // Nobody at all: refused.
    $submit(['approver_ids' => [], 'cc' => []])->assertSessionHasErrors('approver_id');

    // Only a typed address: sent for approval; any department approver can approve.
    $submit(['cc' => ['outside@example.com']])->assertSessionHasNoErrors();
    $quotation->refresh();
    expect($quotation->status)->toBe(Quotation::STATUS_PENDING_APPROVAL)
        ->and($quotation->approver_id)->toBeNull()
        ->and(QuotationEmail::query()->where('kind', QuotationEmail::KIND_APPROVAL_COPY)->sole()->to_email)->toBe('outside@example.com')
        ->and(QuotationEmail::query()->where('kind', QuotationEmail::KIND_APPROVAL_REQUEST)->count())->toBe(0);
    $this->actingAs($approver)->post(route('sales-executive.quotations.return', $quotation), ['comment' => 'Again please.']);
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_DRAFT);

    // The approver's address typed in To makes them the approver, with the review link.
    $submit(['cc' => [strtoupper($approver->email)]])->assertSessionHasNoErrors();
    expect($quotation->refresh()->approver_id)->toBe($approver->id)
        ->and(QuotationEmail::query()->where('kind', QuotationEmail::KIND_APPROVAL_REQUEST)->sole()->to_email)->toBe($approver->email)
        ->and(QuotationEmail::query()->where('kind', QuotationEmail::KIND_APPROVAL_COPY)->count())->toBe(1);
});

test('the dashboard lists quotations waiting for an approver and nothing for a salesman', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seQuotation($department, seCustomer($department), Quotation::STATUS_PENDING_APPROVAL, 10);

    $this->actingAs($executive)
        ->get(route('sales-executive.dashboard'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('approvals', null));
});

// ---------------- Phase 4, step 10: email ----------------

test('the approval workflow queues and records emails to the approver and the salesman', function () {
    Mail::fake();
    $department = seDepartment();
    $executive = seExecutive($department);
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_DRAFT, 10);
    $quotation->forceFill(['created_by' => $executive->id])->save();

    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), [
        'approver_id' => $admin->id,
        'message' => 'Please check <b>the price</b>.',
        'attach_pdf' => true,
    ])->assertSessionHasNoErrors();

    $request = QuotationEmail::query()->where('kind', QuotationEmail::KIND_APPROVAL_REQUEST)->sole();
    expect($request->to_email)->toBe($admin->email)
        ->and($request->status)->toBe(QuotationEmail::STATUS_SENT)
        ->and($request->attachment)->toBe(QuotationEmail::ATTACH_PDF)
        ->and($request->department_id)->toBe($department->id);
    Mail::assertSent(QuotationMail::class, fn (QuotationMail $mail) => $mail->hasTo($admin->email)
        && $mail->actionUrl === route('department-admin.quotations.show', $quotation)
        && count($mail->attachments()) === 1
        && $mail->hasReplyTo($executive->email));

    // The person's message is escaped in the HTML email.
    $html = (new QuotationMail($request, null, null))->render();
    expect($html)->toContain('Please check &lt;b&gt;the price&lt;/b&gt;.')
        ->not->toContain('<b>the price</b>');

    $this->actingAs($admin)->post(route('sales-executive.quotations.return', $quotation), ['comment' => 'Fix the freight.']);
    $returned = QuotationEmail::query()->where('kind', QuotationEmail::KIND_RETURNED)->sole();
    expect($returned->to_email)->toBe($executive->email)
        ->and($returned->message)->toContain('Fix the freight.');

    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), ['approver_id' => $admin->id, 'attach_pdf' => false]);
    expect(QuotationEmail::query()->where('kind', QuotationEmail::KIND_APPROVAL_REQUEST)->latest('id')->first()?->attachment)->toBe(QuotationEmail::ATTACH_NONE);

    $this->actingAs($admin)->post(route('sales-executive.quotations.approve', $quotation));
    expect(QuotationEmail::query()->where('kind', QuotationEmail::KIND_APPROVED)->sole()->to_email)->toBe($executive->email);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('quotation.emails', 4)
            ->where('quotation.emails.0.kind', QuotationEmail::KIND_APPROVED)
            ->where('customerEmail', null));
});

test('send to customer is feature gated, validated and emails the PDF or a secure link', function () {
    Mail::fake();
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $quotation = seQuotation($department, $customer, Quotation::STATUS_APPROVED, 10);
    $quotation->forceFill(['customer_email' => 'buyer@example.com', 'customer_name' => 'Buyer'])->save();
    $quotation->items()->create([
        'line_type' => 'custom', 'name' => 'Line', 'currency' => 'USD',
        'unit_price' => 10, 'quantity' => 1, 'discount_percent' => 0, 'tax_rate' => 0,
        'line_subtotal' => 10, 'line_discount' => 0, 'line_tax' => 0, 'line_total' => 10,
    ]);
    $payload = ['to' => 'buyer@example.com', 'message' => 'Dear Buyer', 'attachment' => 'pdf'];

    // The feature is off by default.
    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $quotation), $payload)->assertForbidden();
    seEnable($department, Feature::QUOTATION_EMAIL);

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('customerEmail.to', 'buyer@example.com')
            ->where('customerEmail.links', false));

    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $quotation), ['to' => "x@example.com\r\nBcc: evil@example.com", 'message' => 'Hi', 'attachment' => 'pdf'])
        ->assertSessionHasErrors('to');
    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $quotation), [...$payload, 'attachment' => 'zip'])
        ->assertSessionHasErrors('attachment');
    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $quotation), [...$payload, 'message' => ''])
        ->assertSessionHasErrors('message');
    // A link needs the secure links feature.
    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $quotation), [...$payload, 'attachment' => 'link'])
        ->assertForbidden();
    Mail::assertNothingSent();

    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $quotation), $payload)->assertSessionHasNoErrors();
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_SENT);
    $email = QuotationEmail::query()->where('kind', QuotationEmail::KIND_CUSTOMER)->sole();
    expect($email->status)->toBe(QuotationEmail::STATUS_SENT)
        ->and($email->attachment)->toBe(QuotationEmail::ATTACH_PDF)
        ->and($email->sent_by)->toBe($executive->id)
        ->and(AuditLog::query()->where('action', 'quotation.emailed')->sole()->metadata['to'])->toBe('buyer@example.com')
        ->and(AuditLog::query()->where('action', 'quotation.sent')->count())->toBe(1);
    Mail::assertSent(QuotationMail::class, fn (QuotationMail $mail) => $mail->hasTo('buyer@example.com')
        && count($mail->attachments()) === 1
        && $mail->hasReplyTo($executive->email));

    // Emailing again with a 15-day link keeps the status and stores only the hash.
    seEnable($department, Feature::SECURE_QUOTATION_LINKS);
    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $quotation), [...$payload, 'attachment' => 'link'])
        ->assertSessionHasNoErrors();
    $linkEmail = QuotationEmail::query()->where('kind', QuotationEmail::KIND_CUSTOMER)->latest('id')->firstOrFail();
    $link = QuotationLink::query()->findOrFail($linkEmail->link_id);
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_SENT)
        ->and($linkEmail->attachment)->toBe(QuotationEmail::ATTACH_LINK);
    Mail::assertSent(QuotationMail::class, function (QuotationMail $mail) use ($link): bool {
        if ($mail->actionUrl === null) {
            return false;
        }
        $token = basename($mail->actionUrl);

        return hash('sha256', $token) === $link->token && $mail->attachments() === [];
    });

    // Drafts cannot be emailed; another department's quotation is a 404.
    $draft = seQuotation($department, $customer, Quotation::STATUS_DRAFT, 10);
    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $draft), $payload)->assertSessionHasErrors('status');
    $other = seDepartment('Other');
    seEnable($other, Feature::QUOTATION_EMAIL);
    $foreign = seQuotation($other, seCustomer($other, 'Foreign'), Quotation::STATUS_APPROVED, 10);
    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $foreign), $payload)->assertNotFound();

    // An employee override can take the feature away.
    EmployeeFeaturePermission::create(['user_id' => $executive->id, 'department_id' => $department->id, 'feature_key' => Feature::QUOTATION_EMAIL, 'enabled' => false]);
    $this->actingAs($executive)->post(route('sales-executive.quotations.email', $quotation), $payload)->assertForbidden();
});

test('a failed email is recorded as failed without breaking the request and the job is encrypted', function () {
    $department = seDepartment();
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_APPROVED, 10);
    $email = QuotationEmail::create([
        'department_id' => $department->id, 'quotation_id' => $quotation->id, 'kind' => QuotationEmail::KIND_CUSTOMER,
        'to_email' => 'buyer@example.com', 'subject' => 'Quotation', 'attachment' => QuotationEmail::ATTACH_NONE,
    ]);

    Mail::shouldReceive('to')->andThrow(new RuntimeException('SMTP is down'));
    (new SendQuotationEmail($email->id))->handle();

    expect($email->refresh()->status)->toBe(QuotationEmail::STATUS_FAILED)
        ->and($email->error)->toBe('RuntimeException')
        ->and(new SendQuotationEmail($email->id))->toBeInstanceOf(ShouldBeEncrypted::class);
});

test('the quotation page shows its history from the audit log without views or other quotations', function () {
    Mail::fake();
    $department = seDepartment();
    $executive = seExecutive($department);
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $quotation = seQuotation($department, seCustomer($department), Quotation::STATUS_DRAFT, 10);
    $quotation->forceFill(['created_by' => $executive->id])->save();
    $other = seQuotation($department, seCustomer($department, 'Other'), Quotation::STATUS_DRAFT, 10);

    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $quotation), ['approver_id' => $admin->id]);
    $this->actingAs($admin)->post(route('sales-executive.quotations.return', $quotation), ['comment' => 'Add <freight>.']);
    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $other), ['approver_id' => $admin->id]);
    $this->actingAs($executive)->get(route('sales-executive.quotations.pdf', $quotation))->assertOk();

    $this->actingAs($executive)
        ->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('quotation.history', 2)
            ->where('quotation.history.0.text', 'Returned with a comment: "Add <freight>."')
            ->where('quotation.history.0.by', $admin->name)
            ->where('quotation.history.1.text', 'Submitted for approval to '.$admin->name));
});

// ---------------- Step 12a: Items library ----------------

function seItemPayload(array $overrides = []): array
{
    return [
        'name' => 'Future X 3 kW',
        'code' => 'FX-3015-3',
        'category' => 'Laser cutting machine',
        'item_type' => 'product',
        'unit' => 'nos',
        'price' => 2850000,
        'tax_rate' => 18,
        'spec_rows' => [
            ['section' => 'Laser source', 'name' => 'Laser power', 'value' => '3', 'unit' => 'kW', 'is_key' => true, 'is_printed' => true],
            ['section' => '', 'name' => 'Laser source make', 'value' => 'Raycus', 'is_key' => true],
            ['section' => 'Machine', 'name' => 'Max cutting thickness (MS)', 'value' => '12', 'unit' => 'mm'],
            ['section' => '', 'name' => '', 'value' => '', 'unit' => ''],
        ],
        'sub_products' => [
            ['name' => 'Water chiller 3 kW', 'role' => 'included', 'label' => 'accessory', 'quantity' => 1, 'price' => 999],
            ['name' => 'Servo stabiliser', 'role' => 'optional', 'label' => 'accessory', 'quantity' => 1, 'price' => 185000, 'tax_rate' => 18, 'default_on' => true],
        ],
        ...$overrides,
    ];
}

test('items are saved with specs and sub-products under the save rules', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload())->assertSessionHasNoErrors();
    $item = Item::query()->with(['specRows', 'subProducts'])->sole();
    expect($item->department_id)->toBe($department->id)
        ->and($item->version)->toBe(1)
        ->and($item->specRows)->toHaveCount(3)
        ->and($item->keySpecs())->toBe('3 kW · Raycus')
        ->and((float) $item->subProducts[0]->price)->toBe(0.0) // included never has a price
        ->and($item->subProducts[1]->default_on)->toBeTrue();

    // Duplicate name or code, value without a parameter, repeated parameter in a continued section, too many key specs.
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload(['code' => 'OTHER']))->assertSessionHasErrors('name');
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload(['name' => 'Other']))->assertSessionHasErrors('code');
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload(['name' => 'A', 'code' => 'A', 'spec_rows' => [['name' => '', 'value' => '5']]]))
        ->assertSessionHasErrors('spec_rows.0');
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload(['name' => 'B', 'code' => 'B', 'spec_rows' => [
        ['section' => 'Machine', 'name' => 'Weight', 'value' => '1'], ['section' => '', 'name' => 'weight', 'value' => '2'],
    ]]))->assertSessionHasErrors('spec_rows.1');
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload(['name' => 'C', 'code' => 'C', 'spec_rows' => array_map(
        fn (int $i) => ['name' => 'P'.$i, 'value' => '1', 'is_key' => true], range(1, 5),
    )]))->assertSessionHasErrors('spec_rows');
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload(['name' => '', 'code' => 'D']))->assertSessionHasErrors('name');
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload(['name' => 'E', 'code' => 'E', 'price' => 'abc']))->assertSessionHasErrors('price');

    // Loops: an item inside itself, and two items inside each other.
    $this->actingAs($executive)->post(route('sales-executive.items.store'), ['name' => 'Chiller', 'sub_products' => [['child_item_id' => $item->id, 'role' => 'included']]])
        ->assertSessionHasNoErrors();
    $chiller = Item::query()->where('name', 'Chiller')->sole();
    $this->actingAs($executive)->put(route('sales-executive.items.update', $item), seItemPayload(['sub_products' => [['child_item_id' => $chiller->id, 'role' => 'included']]]))
        ->assertSessionHasErrors('sub_products.0');
    $this->actingAs($executive)->put(route('sales-executive.items.update', $item), seItemPayload(['sub_products' => [['child_item_id' => $item->id]]]))
        ->assertSessionHasErrors('sub_products.0');

    // Another department's item or product cannot be a sub-product.
    $other = seDepartment('Other');
    $foreignItem = Item::create(['department_id' => $other->id, 'name' => 'Foreign']);
    $this->actingAs($executive)->put(route('sales-executive.items.update', $item), seItemPayload(['sub_products' => [['child_item_id' => $foreignItem->id]]]))
        ->assertSessionHasErrors('sub_products.0');
    $this->actingAs($executive)->get(route('sales-executive.items.edit', $foreignItem))->assertNotFound();
    $this->actingAs($executive)->put(route('sales-executive.items.update', $foreignItem), seItemPayload())->assertNotFound();

    // Saving with no change keeps the version; a change makes version 2.
    $this->actingAs($executive)->put(route('sales-executive.items.update', $item), seItemPayload());
    expect($item->refresh()->version)->toBe(1);
    $this->actingAs($executive)->put(route('sales-executive.items.update', $item), seItemPayload(['price' => 2900000]));
    expect($item->refresh()->version)->toBe(2)
        ->and(AuditLog::query()->where('action', 'item.updated')->count())->toBe(2);
});

test('only an approver can set or change a fixed-price item', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    // A sales executive who also holds the approval permission (through a user role).
    $admin = seExecutive($department);
    $approverRole = Role::create(['slug' => 'quotation-approver', 'name' => 'Quotation approver']);
    $approverRole->permissions()->attach(Permission::query()->where('slug', 'department_admin.quotations.approve')->value('id'));
    $admin->forceFill(['role_id' => $approverRole->id])->save();

    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload(['fixed_price' => true, 'max_discount_percent' => 5]))
        ->assertSessionHasErrors('fixed_price');

    $this->actingAs($admin)->post(route('sales-executive.items.store'), seItemPayload(['fixed_price' => true, 'max_discount_percent' => 30]))
        ->assertSessionHasErrors('max_discount_percent');
    $this->actingAs($admin)->post(route('sales-executive.items.store'), seItemPayload(['fixed_price' => true, 'max_discount_percent' => 5]))
        ->assertSessionHasNoErrors();
    $item = Item::query()->sole();
    expect($item->fixed_price)->toBeTrue();

    // A salesman may change the specs but not the fixed price.
    $this->actingAs($executive)->put(route('sales-executive.items.update', $item), seItemPayload(['fixed_price' => true, 'max_discount_percent' => 5, 'price' => 1]))
        ->assertSessionHasErrors('fixed_price');
    $this->actingAs($executive)->put(route('sales-executive.items.update', $item), seItemPayload(['fixed_price' => true, 'max_discount_percent' => 5, 'description' => 'Updated']))
        ->assertSessionHasNoErrors();
    $this->actingAs($executive)->put(route('sales-executive.items.update', $item), seItemPayload(['fixed_price' => false]))
        ->assertSessionHasErrors('fixed_price');
});

test('items can be archived, deleted with undo, varied and found by spec', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload());
    $three = Item::query()->sole();
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload([
        'name' => 'Future X 6 kW', 'code' => 'FX-3015-6', 'variant_of' => $three->id,
        'spec_rows' => [['section' => 'Laser source', 'name' => 'Laser power', 'value' => '6', 'unit' => 'kW', 'is_key' => true], ['name' => 'Max cutting thickness (MS)', 'value' => '20', 'unit' => 'mm']],
    ]))->assertSessionHasNoErrors();
    $six = Item::query()->where('code', 'FX-3015-6')->sole();
    expect($six->family_id)->toBe($three->id)->and($three->refresh()->family_id)->toBe($three->id);

    $search = fn (string $q) => $this->actingAs($executive)->getJson(route('sales-executive.items.search', ['q' => $q]))->json('items.*.name');
    expect($search('power >= 5 kw'))->toBe(['Future X 6 kW'])
        ->and($search('power < 5 kw'))->toBe(['Future X 3 kW'])
        ->and($search('15 mm'))->toBe(['Future X 6 kW']) // "Max …" means at least
        ->and($search('raycus'))->toBe(['Future X 3 kW'])
        ->and($search('future'))->toBe(['Future X 3 kW', 'Future X 6 kW']);

    $this->actingAs($executive)->get(route('sales-executive.items.index', ['search' => 'power >= 5 kw']))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('items', 1)->where('specFilters.0', 'power >= 5 kw'));

    // Archive hides it from search; restore brings it back.
    $this->actingAs($executive)->post(route('sales-executive.items.archive', $six));
    expect($search('future'))->toBe(['Future X 3 kW']);
    $this->actingAs($executive)->post(route('sales-executive.items.restore', $six));
    expect($search('future'))->toHaveCount(2);

    // A deleted sub-product item reads as a typed line; undo restores it.
    $this->actingAs($executive)->post(route('sales-executive.items.store'), ['name' => 'Bundle', 'sub_products' => [['child_item_id' => $six->id, 'role' => 'optional', 'price' => 10]]]);
    $bundle = Item::query()->where('name', 'Bundle')->sole();
    $this->actingAs($executive)->post(route('sales-executive.items.destroy'), ['ids' => [$six->id]])->assertSessionHasNoErrors();
    expect(Item::query()->find($six->id))->toBeNull();
    $this->actingAs($executive)->getJson(route('sales-executive.items.json', $bundle))
        ->assertJsonPath('sub_products.0.child_item_id', null)
        ->assertJsonPath('sub_products.0.name', 'Future X 6 kW');
    $this->actingAs($executive)->post(route('sales-executive.items.undo-delete'), ['ids' => [$six->id]]);
    $this->actingAs($executive)->getJson(route('sales-executive.items.json', $bundle))->assertJsonPath('sub_products.0.child_item_id', $six->id);

    // The list counts where an item is a sub-product, for the delete warning.
    $this->actingAs($executive)->get(route('sales-executive.items.index', ['search' => 'FX-3015-6']))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('items.0.in_items', 1));

    // The editor opens a variant prefilled from its source, only within the department.
    $this->actingAs($executive)->get(route('sales-executive.items.create', ['variant_of' => $six->id]))
        ->assertInertia(fn (AssertableInertia $page) => $page->component('sales-executive/items/edit')->where('variantOf.id', $six->id)->where('item', null));

    // Another department's ids are ignored.
    $other = seDepartment('Other');
    $foreign = Item::create(['department_id' => $other->id, 'name' => 'Foreign']);
    $this->actingAs($executive)->post(route('sales-executive.items.destroy'), ['ids' => [$foreign->id]])->assertNotFound();
    expect($foreign->refresh()->deleted_at)->toBeNull();
    $this->actingAs($executive)->get(route('sales-executive.items.create', ['variant_of' => $foreign->id]))->assertNotFound();
});

test('spec templates and fields are department scoped and feature gated', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $this->actingAs($executive)->post(route('sales-executive.spec-templates.starters'))->assertSessionHasNoErrors();
    expect(SpecTemplate::query()->where('department_id', $department->id)->count())->toBe(3);
    $this->actingAs($executive)->post(route('sales-executive.spec-templates.starters'));
    expect(SpecTemplate::query()->count())->toBe(3);

    $this->actingAs($executive)->post(route('sales-executive.spec-templates.store'), ['name' => 'Chiller', 'category' => 'Chiller', 'rows' => [
        ['section' => 'Cooling', 'name' => 'Capacity', 'unit' => 'kW', 'is_key' => true], ['name' => 'capacity'],
    ]])->assertSessionHasErrors('rows.1');
    $this->actingAs($executive)->post(route('sales-executive.spec-templates.store'), ['name' => 'Chiller', 'rows' => []])->assertSessionHasErrors('rows');
    $this->actingAs($executive)->post(route('sales-executive.spec-templates.store'), ['name' => 'laser CUTTING machine', 'rows' => [['name' => 'X']]])->assertSessionHasErrors('name');
    $this->actingAs($executive)->post(route('sales-executive.spec-templates.store'), ['name' => 'Chiller', 'category' => 'Chiller', 'rows' => [['section' => 'Cooling', 'name' => 'Capacity', 'unit' => 'kW']]])
        ->assertSessionHasNoErrors();

    $this->actingAs($executive)->post(route('sales-executive.spec-fields.store'), ['name' => 'Material', 'type' => 'text', 'keywords' => 'mat'])->assertSessionHasNoErrors();
    $field = SpecField::query()->sole();
    $this->actingAs($executive)->post(route('sales-executive.spec-fields.values.store', $field), ['value' => 'Mild steel', 'keywords' => 'ms'])->assertSessionHasNoErrors();
    $this->actingAs($executive)->post(route('sales-executive.spec-fields.values.store', $field), ['value' => 'mild STEEL'])->assertSessionHasErrors('value');
    $this->actingAs($executive)->post(route('sales-executive.spec-fields.archive', $field));
    expect($field->refresh()->archived_at)->not->toBeNull();

    $this->actingAs($executive)->get(route('sales-executive.items.fields'))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('fields', 1)->where('fields.0.values.0.value', 'Mild steel'));
    $this->actingAs($executive)->get(route('sales-executive.items.templates'))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('templates', 4)->where('missingStarters', []));

    $other = seDepartment('Other');
    $foreignField = SpecField::create(['department_id' => $other->id, 'name' => 'Power']);
    $this->actingAs($executive)->put(route('sales-executive.spec-fields.update', $foreignField), ['name' => 'X', 'type' => 'text'])->assertNotFound();

    // Without manual quotation creation, the lists stay readable but nothing can change.
    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    $this->actingAs($executive)->get(route('sales-executive.items.index'))->assertOk();
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload())->assertForbidden();
    $this->actingAs($executive)->post(route('sales-executive.spec-fields.store'), ['name' => 'Y', 'type' => 'text'])->assertForbidden();
});

function seItemLine(Item $item, array $overrides = []): array
{
    return [
        'line_type' => 'item',
        'item_id' => $item->id,
        'item_version' => $item->version,
        'name' => $item->name,
        'quantity' => 2,
        'unit_price' => 1000,
        'tax_rate' => 18,
        'discount_percent' => 0,
        'spec_rows' => [
            ['section' => 'Laser source', 'name' => 'Laser power', 'value' => '6', 'unit' => 'kW', 'is_key' => true],
            ['section' => '', 'name' => 'Laser source make', 'value' => 'Raycus', 'is_key' => true],
            ['section' => 'Machine', 'name' => 'Max cutting thickness (MS)', 'value' => '12', 'unit' => 'mm'],
        ],
        'included' => [['name' => 'Water chiller 3 kW', 'per_main' => 1, 'follows_main' => true, 'label' => 'accessory', 'unit_price' => 999]],
        'extras' => [
            ['name' => 'Servo stabiliser', 'per_main' => 1, 'follows_main' => true, 'unit_price' => 100, 'tax_rate' => 18, 'chosen' => true],
            ['name' => 'Nozzle kit', 'per_main' => 3, 'follows_main' => false, 'unit_price' => 50, 'tax_rate' => 18, 'chosen' => false],
        ],
        ...$overrides,
    ];
}

test('item lines price like typed lines, never count included supply, and keep their own spec copy', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload());
    $item = Item::query()->sole();

    $payload = fn (array $items) => ['customer_id' => $customer->id, 'currency' => 'INR', 'issue_date' => now()->toDateString(), 'items' => $items];
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload([seItemLine($item, ['line_total' => 1])]))
        ->assertSessionHasNoErrors();

    $quotation = Quotation::query()->with('items')->sole();
    [$main, $chiller, $stabiliser, $nozzle] = $quotation->items->all();
    expect($quotation->items)->toHaveCount(4)
        ->and($main->line_type)->toBe('item')->and($main->line_role)->toBe('main')
        ->and($main->item_id)->toBe($item->id)->and($main->item_version)->toBe(1)
        ->and($main->sku)->toBe('FX-3015-3')
        ->and((float) $main->line_total)->toBe(2360.0)
        // Changed value (3 → 6 kW) and the standard comes from the item, not the form.
        ->and($main->spec_changes)->toBe(1)
        ->and($main->spec_standard[0]['value'])->toBe('3')
        ->and($chiller->line_role)->toBe('included')->and($chiller->parent_id)->toBe($main->id)
        ->and($chiller->quantity)->toBe(2)->and((float) $chiller->unit_price)->toBe(0.0)->and((float) $chiller->line_total)->toBe(0.0)
        ->and($stabiliser->line_role)->toBe('optional')->and($stabiliser->is_chosen)->toBeTrue()
        ->and((float) $stabiliser->line_total)->toBe(236.0)
        // Not chosen: printed only if the layout asks; never in the total. Fixed quantity 3.
        ->and($nozzle->is_chosen)->toBeFalse()->and($nozzle->quantity)->toBe(3)->and((float) $nozzle->line_total)->toBe(0.0)
        ->and((float) $quotation->total)->toBe(2596.0);

    // The item changes later: the draft keeps comparing with version 1 until Update this line.
    $this->actingAs($executive)->put(route('sales-executive.items.update', $item), seItemPayload(['spec_rows' => [
        ['section' => 'Laser source', 'name' => 'Laser power', 'value' => '6', 'unit' => 'kW', 'is_key' => true],
    ]]));
    expect($item->refresh()->version)->toBe(2);
    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.items.0.item_version', 1)->where('quotation.items.0.item_current_version', 2));
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), $payload([seItemLine($item, ['item_version' => 1])]))
        ->assertSessionHasNoErrors();
    $main = $quotation->refresh()->items->first();
    expect($main->item_version)->toBe(1)->and($main->spec_standard[0]['value'])->toBe('3');
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), $payload([seItemLine($item, ['item_version' => 2])]));
    $main = $quotation->refresh()->items->first();
    expect($main->item_version)->toBe(2)->and($main->spec_standard)->toHaveCount(1)->and($main->spec_changes)->toBe(2);

    // A copy keeps the sub-lines under their own main line.
    $this->actingAs($executive)->post(route('sales-executive.quotations.duplicate', $quotation));
    $copy = Quotation::query()->whereKeyNot($quotation->id)->with('items')->sole();
    expect($copy->items)->toHaveCount(4)->and($copy->items[1]->parent_id)->toBe($copy->items[0]->id);

    // Another department's item is refused; a deleted item unlinks and keeps the copy.
    $foreign = Item::create(['department_id' => seDepartment('Other')->id, 'name' => 'Foreign', 'price' => 5]);
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), $payload([seItemLine($foreign)]))
        ->assertSessionHasErrors('items.0.item_id');
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), $payload([seItemLine($item, ['extras' => [['child_item_id' => $foreign->id, 'chosen' => true, 'unit_price' => 1]]])]))
        ->assertSessionHasErrors('items.0.extras.0');
    $this->actingAs($executive)->post(route('sales-executive.items.destroy'), ['ids' => [$item->id]]);
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), $payload([seItemLine($item)]))
        ->assertSessionHasNoErrors();
    expect($quotation->refresh()->items->first()->item_id)->toBeNull()->and($quotation->items->first()->name)->toBe('Future X 3 kW');
});

test('fixed-price items take the item price and cap the discount on quotations', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $item = Item::create(['department_id' => $department->id, 'name' => 'Lens pack', 'price' => 500, 'tax_rate' => 18, 'fixed_price' => true, 'max_discount_percent' => 5]);
    $payload = fn (array $line) => ['customer_id' => $customer->id, 'issue_date' => now()->toDateString(), 'items' => [[
        'line_type' => 'item', 'item_id' => $item->id, 'quantity' => 1, 'name' => 'Lens pack', ...$line,
    ]]];

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload(['unit_price' => 1, 'tax_rate' => 0, 'discount_percent' => 6]))
        ->assertSessionHasErrors('items.0.discount_percent');
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload(['unit_price' => 1, 'tax_rate' => 0, 'discount_percent' => 5]))
        ->assertSessionHasNoErrors();
    $line = QuotationItem::query()->sole();
    expect((float) $line->unit_price)->toBe(500.0)->and((float) $line->tax_rate)->toBe(18.0)->and($line->fixed_price)->toBeTrue()
        ->and((float) $line->line_total)->toBe(560.5);
});

test('item lines print sub-lines, key specs and spec tables in the PDF and public link, never hidden rows', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload());
    $item = Item::query()->sole();
    $line = seItemLine($item);
    $line['spec_rows'][] = ['section' => 'Internal', 'name' => 'Dealer margin', 'value' => 'SECRET-42', 'is_printed' => false];
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(), 'items' => [$line],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->sole();
    $layout = QuotationLayout::builtIn();
    $layout['options']['unchosen_extras'] = true;
    $quotation->forceFill(['layout_snapshot' => $layout])->save();

    $html = view('pdf.quotation', [
        'quotation' => $quotation->refresh(),
        'company' => app(CompanyProfile::class)->get(),
        'department' => $department,
        'generatedAt' => now(),
    ])->render();
    expect($html)->toContain('6 kW · Raycus')
        ->toContain('<strong>Included:</strong> Water chiller 3 kW (2)')
        ->toContain('<span class="sub-number">1.1</span>')
        ->toContain('Optional extras (not included in the total)')
        ->toContain('Nozzle kit')
        ->toContain('Technical specifications')
        ->toContain('Item 1 – Future X 3 kW (FX-3015-3)')
        ->not->toContain('SECRET-42');

    // Under each item instead of a section.
    $layout['options']['spec_placement'] = 'under_item';
    $quotation->forceFill(['layout_snapshot' => $layout])->save();
    $html = view('pdf.quotation', ['quotation' => $quotation->refresh(), 'company' => app(CompanyProfile::class)->get(), 'department' => $department, 'generatedAt' => now()])->render();
    expect($html)->not->toContain('Technical specifications')->toContain('Max cutting thickness (MS)');

    // The customer's link gets printed rows only, positions instead of ids, and no standard.
    QuotationLink::create(['quotation_id' => $quotation->id, 'token' => hash('sha256', 'item-token'), 'expires_at' => now()->addDays(15)]);
    $this->get('/q/item-token')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
        ->where('quotation.items.0.id', 0)
        ->where('quotation.items.1.parent_id', 0)
        ->where('quotation.items.1.line_role', 'included')
        ->has('quotation.items.0.spec_rows', 3)
        ->missing('quotation.items.0.spec_standard')
        ->missing('quotation.items.0.item_id'));
    expect(json_encode($this->get('/q/item-token')->viewData('page')))->not->toContain('SECRET-42');
});

test('use on the items list starts a quotation with the item, and the editor counts quotations using it', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload());
    $item = Item::query()->sole();

    $this->actingAs($executive)->get(route('sales-executive.items.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('abilities.quote', true));
    $this->actingAs($executive)->get(route('sales-executive.quotations.create', ['item' => $item->id]))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('startItem.id', $item->id)->where('startItem.spec_rows.0.name', 'Laser power'));

    // Another department's item or an archived one starts an ordinary quotation.
    $foreign = Item::create(['department_id' => seDepartment('Other')->id, 'name' => 'Foreign']);
    $this->actingAs($executive)->get(route('sales-executive.quotations.create', ['item' => $foreign->id]))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('startItem', null));

    $this->actingAs($executive)->get(route('sales-executive.items.edit', $item))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('usedIn', 0));
    foreach ([1, 2] as $copy) {
        $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
            'customer_id' => $customer->id, 'issue_date' => now()->toDateString(), 'items' => [seItemLine($item)],
        ])->assertSessionHasNoErrors();
    }
    $this->actingAs($executive)->get(route('sales-executive.items.edit', $item))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('usedIn', 2));

    $this->actingAs($executive)->post(route('sales-executive.items.archive', $item));
    $this->actingAs($executive)->get(route('sales-executive.quotations.create', ['item' => $item->id]))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('startItem', null));
});

test('item lines compare side by side by category and print ticked datasheet pages after the quotation', function () {
    Storage::fake(QuotationImage::DISK);
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    Storage::disk(QuotationImage::DISK)->put('quotation-images/sheet.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='));
    $sheet = QuotationImage::create(['department_id' => $department->id, 'purpose' => QuotationImage::PURPOSE_DESIGN_PAGE, 'path' => 'quotation-images/sheet.png', 'width' => 1, 'height' => 1, 'size' => 1]);
    $first = Item::create(['department_id' => $department->id, 'name' => 'Cutter 6', 'category' => 'Laser cutting machine', 'price' => 10, 'datasheet' => [$sheet->id]]);
    $second = Item::create(['department_id' => $department->id, 'name' => 'Cutter 8', 'category' => 'Laser cutting machine', 'price' => 10]);
    $eight = seItemLine($second, ['attach_datasheet' => true, 'included' => [], 'extras' => []]);
    $eight['spec_rows'][0]['value'] = '8';

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(), 'show_comparison' => true, 'hide_images' => true,
        'items' => [seItemLine($first, ['attach_datasheet' => true, 'included' => [], 'extras' => []]), $eight],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->with('items')->sole();
    // The datasheet comes from the item: a line without one cannot be ticked.
    expect($quotation->show_comparison)->toBeTrue()
        ->and($quotation->items[0]->attach_datasheet)->toBeTrue()
        ->and($quotation->items[0]->datasheet)->toBe([$sheet->id])
        ->and($quotation->items[0]->item_category)->toBe('Laser cutting machine')
        ->and($quotation->items[1]->attach_datasheet)->toBeFalse();

    $comparison = $quotation->comparisons();
    expect($comparison)->toHaveCount(1)
        ->and($comparison[0]['rows'][0])->toMatchArray(['name' => 'Laser power', 'values' => ['6 kW', '8 kW'], 'differs' => true])
        ->and($comparison[0]['rows'][1]['differs'])->toBeFalse()
        ->and($comparison[0]['rows'][2]['values'])->toBe(['12 mm', '12 mm']);

    $html = view('pdf.quotation', ['quotation' => $quotation, 'company' => app(CompanyProfile::class)->get(), 'department' => $department, 'generatedAt' => now()])->render();
    expect($html)->toContain('Comparison – Laser cutting machine')
        ->toContain('class="differs"')
        ->toContain('<div class="datasheet-page"><img src="data:image/png;base64,');

    // The customer's link: the page is reachable even with pictures hidden, and only while ticked.
    QuotationLink::create(['quotation_id' => $quotation->id, 'token' => hash('sha256', 'sheet-token'), 'expires_at' => now()->addDays(15)]);
    $url = route('quotations.public.image', ['token' => 'sheet-token', 'image' => $sheet->id]);
    $this->get('/q/sheet-token')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('quotation.show_comparison', true)
        ->where('quotation.items.0.datasheet_urls', [$url])
        ->where('quotation.items.1.datasheet_urls', []));
    $this->get($url)->assertOk();
    $quotation->items[0]->update(['attach_datasheet' => false]);
    $this->get($url)->assertNotFound();

    // Switched off, no comparison prints.
    $quotation->update(['show_comparison' => false]);
    expect($quotation->refresh()->comparisons())->toBe([]);
});

test('the quotation profile is the salesman own, fills from the login, and its default terms start new quotations', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $other = seExecutive($department);

    // New: filled from the login, not saved yet.
    $this->actingAs($executive)->get(route('sales-executive.quotation-profile'))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('sales-executive/quotation-profile/index')
            ->where('saved', false)
            ->where('profile.display_name', $executive->name)
            ->where('profile.contact_email', $executive->email)
            ->where('abilities.update', true));

    $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), [
        'display_name' => 'Asha Rao', 'designation' => 'Sales Manager', 'contact_email' => 'not-an-email', 'phone' => '<script>',
        'default_validity_days' => 400,
    ])->assertSessionHasErrors(['contact_email', 'phone', 'default_validity_days']);

    $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), [
        'display_name' => 'Asha Rao', 'designation' => 'Sales Manager', 'contact_email' => 'asha@example.test', 'phone' => '+91 98765 43210',
        'company_name' => 'Demo Forge', 'default_payment_terms' => '100% advance', 'default_validity_days' => 30,
        // Never taken from the client.
        'user_id' => $other->id, 'department_id' => 999,
    ])->assertSessionHasNoErrors()->assertRedirect(route('sales-executive.quotation-profile'));

    $profile = SalesProfile::query()->sole();
    expect($profile->user_id)->toBe($executive->id)
        ->and($profile->department_id)->toBe($department->id)
        ->and($profile->designation)->toBe('Sales Manager')
        ->and($executive->refresh()->name)->not->toBe('Asha Rao');
    expect(AuditLog::query()->where('action', 'sales_executive.quotation_profile_updated')->exists())->toBeTrue();

    // "Save as my default" on the Create page writes only the terms.
    $this->actingAs($executive)->putJson(route('sales-executive.quotation-profile.terms'), [
        'default_payment_terms' => '50% advance, balance before dispatch',
        'default_delivery_terms' => '4–6 weeks from purchase order',
        'default_validity_days' => 15,
        'display_name' => 'Ignored',
    ])->assertOk()->assertJsonPath('terms.validity_days', 15);
    expect($profile->refresh()->display_name)->toBe('Asha Rao')
        ->and($profile->default_delivery_terms)->toBe('4–6 weeks from purchase order');

    $this->actingAs($executive)->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('defaults.payment_terms', '50% advance, balance before dispatch')
            ->where('defaults.valid_until', now()->addDays(15)->toDateString())
            ->where('abilities.saveDefaultTerms', true));

    // Another salesman starts from their own (empty) terms.
    $this->actingAs($other)->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('defaults.payment_terms', '')
            ->where('defaults.valid_until', now()->addDays(14)->toDateString()));

    // Writes stop when manual quotation creation is off; reading still works.
    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    $this->actingAs($executive)->putJson(route('sales-executive.quotation-profile.terms'), ['default_validity_days' => 7])->assertForbidden();
    $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), ['display_name' => 'X'])->assertForbidden();
    $this->actingAs($executive)->get(route('sales-executive.quotation-profile'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('abilities.update', false));

    auth()->logout();
    $this->getJson(route('sales-executive.quotation-profile'))->assertUnauthorized();
});

test('quotations copy the quotation profile when made, print it with the signature, and keep it after the profile changes', function () {
    Storage::fake(QuotationImage::DISK);
    $department = seDepartment();
    $executive = seExecutive($department);
    $colleague = seExecutive($department);
    $customer = seCustomer($department);
    Storage::disk(QuotationImage::DISK)->put('quotation-images/sign.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='));
    $signature = QuotationImage::create(['department_id' => $department->id, 'uploaded_by' => $executive->id, 'path' => 'quotation-images/sign.png', 'width' => 1, 'height' => 1, 'size' => 1]);
    $theirs = QuotationImage::create(['department_id' => $department->id, 'uploaded_by' => $colleague->id, 'path' => 'quotation-images/sign.png', 'width' => 1, 'height' => 1, 'size' => 1]);

    // Someone else's picture cannot become my signature.
    $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), ['signature_image_id' => $theirs->id])
        ->assertSessionHasErrors('signature_image_id');
    $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), [
        'display_name' => 'Asha Rao', 'designation' => 'Sales Manager', 'phone' => '+91 98765 43210', 'contact_email' => 'asha@example.test',
        'company_name' => 'Demo Forge Pvt Ltd', 'company_gst' => '24ABCDE1234F1Z5', 'signature_image_id' => $signature->id,
    ])->assertSessionHasNoErrors();

    $this->actingAs($executive)->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('from.name', 'Asha Rao')
            ->where('from.company_gst', '24ABCDE1234F1Z5')
            ->where('from.profile_signature_url', route('sales-executive.quotation-images.show', $signature)));

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(),
        'items' => [['line_type' => 'custom', 'name' => 'Service visit', 'quantity' => 1, 'unit_price' => 100, 'tax_rate' => 0, 'discount_percent' => 0]],
    ])->assertSessionHasNoErrors();
    $quotation = Quotation::query()->sole();
    expect($quotation->profile_snapshot['designation'])->toBe('Sales Manager')->and($quotation->signature_on)->toBeTrue();

    // Editing the profile later never changes the quotation.
    $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), ['display_name' => 'Someone Else', 'company_name' => 'Other Co']);
    $html = view('pdf.quotation', ['quotation' => $quotation->refresh(), 'company' => app(CompanyProfile::class)->get(), 'department' => $department, 'generatedAt' => now()])->render();
    expect($html)->toContain('Demo Forge Pvt Ltd')->toContain('GSTIN: 24ABCDE1234F1Z5')->toContain('Asha Rao')
        ->toContain('Sales Manager')->toContain('<img class="signature" src="data:image/png;base64,')
        ->not->toContain('Someone Else');

    // The customer's link prints the same and can load the signature only while it is on.
    QuotationLink::create(['quotation_id' => $quotation->id, 'token' => hash('sha256', 'from-token'), 'expires_at' => now()->addDays(15)]);
    $url = route('quotations.public.image', ['token' => 'from-token', 'image' => $signature->id]);
    $this->get('/q/from-token')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('quotation.from.name', 'Asha Rao')
        ->where('quotation.from.signature_url', $url)
        ->missing('quotation.profile_snapshot'));
    $this->get($url)->assertOk();

    $quotation->update(['signature_on' => false]);
    $this->get($url)->assertNotFound();
    $html = view('pdf.quotation', ['quotation' => $quotation->refresh(), 'company' => app(CompanyProfile::class)->get(), 'department' => $department, 'generatedAt' => now()])->render();
    expect($html)->not->toContain('<img class="signature"');

    // The draft form saves the switch; a revision keeps the copy; Duplicate takes the current profile.
    $this->actingAs($executive)->post(route('sales-executive.quotations.duplicate', $quotation))->assertRedirect();
    $copy = Quotation::query()->whereKeyNot($quotation->id)->sole();
    expect($copy->profile_snapshot['display_name'])->toBe('Someone Else');
});

test('save to items turns a typed quotation line into a department item, taking only its basic fields', function () {
    $department = seDepartment();
    $executive = seExecutive($department);

    $this->actingAs($executive)->postJson(route('sales-executive.items.from-line'), ['name' => '', 'price' => 5])
        ->assertUnprocessable()->assertJsonValidationErrors('name');

    $this->actingAs($executive)->postJson(route('sales-executive.items.from-line'), [
        'name' => 'Glass bottle 500 ml', 'unit' => 'pcs', 'price' => 42.5, 'tax_rate' => 18, 'description' => 'Clear',
        // Never taken from a line.
        'fixed_price' => true, 'max_discount_percent' => 0, 'department_id' => 999,
    ])->assertCreated()
        ->assertJsonPath('item.name', 'Glass bottle 500 ml')
        ->assertJsonPath('item.price', 42.5)
        ->assertJsonPath('item.fixed_price', false);

    $item = Item::query()->sole();
    expect($item->department_id)->toBe($department->id)->and($item->unit)->toBe('pcs');
    expect(AuditLog::query()->where('action', 'item.created')->exists())->toBeTrue();

    $this->actingAs($executive)->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('abilities.saveToItems', true));

    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    $this->actingAs($executive)->postJson(route('sales-executive.items.from-line'), ['name' => 'X'])->assertForbidden();
});

test('price memory and repeat past items read only this department, this customer first', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $other = seCustomer($department, 'Other buyer');
    $product = seProduct($department);
    $store = fn (Customer $for, float $price, string $date) => $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $for->id, 'issue_date' => $date,
        'items' => [
            ['line_type' => 'custom', 'name' => 'Glass Bottle 500 ml', 'quantity' => 3, 'unit' => 'pcs', 'unit_price' => $price, 'tax_rate' => 18, 'discount_percent' => 0],
            ['line_type' => 'catalog', 'product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0],
        ],
    ])->assertSessionHasNoErrors();
    $store($customer, 40, now()->subDays(5)->toDateString());
    $store($other, 55, now()->subDay()->toDateString());

    // A foreign department's quotation is never read.
    $foreign = seDepartment('Foreign');
    Quotation::create(['department_id' => $foreign->id, 'created_by' => $executive->id, 'quotation_number' => 'QTN-FOREIGN-1', 'status' => Quotation::STATUS_DRAFT, 'issue_date' => now(), 'customer_name' => 'X', 'customer_id' => seCustomer($foreign, 'Foreign buyer')->id])
        ->items()->create(['line_type' => 'custom', 'name' => 'Glass bottle 500 ml', 'quantity' => 1, 'unit_price' => 1, 'tax_rate' => 0, 'discount_percent' => 0, 'line_subtotal' => 1, 'line_discount' => 0, 'line_tax' => 0, 'line_total' => 1]);

    $this->actingAs($executive)->getJson(route('sales-executive.quotations.price-memory', ['name' => 'glass bottle 500 ML', 'customer_id' => $customer->id]))
        ->assertOk()->assertJsonPath('memory.unit_price', 40)->assertJsonPath('memory.same_customer', true);
    $this->actingAs($executive)->getJson(route('sales-executive.quotations.price-memory', ['name' => 'Glass bottle 500 ml']))
        ->assertJsonPath('memory.unit_price', 55)->assertJsonPath('memory.same_customer', false);
    $this->actingAs($executive)->getJson(route('sales-executive.quotations.price-memory', ['name' => 'Nothing like this']))
        ->assertJsonPath('memory', null);

    $first = Quotation::query()->where('customer_id', $customer->id)->sole();
    $this->actingAs($executive)->getJson(route('sales-executive.quotations.repeat-sources', ['customer_id' => $customer->id]))
        ->assertOk()
        ->assertJsonCount(2, 'quotations')
        ->assertJsonPath('quotations.0.id', $first->id)
        ->assertJsonPath('quotations.0.same_customer', true)
        ->assertJsonPath('quotations.0.line_count', 2);

    // Lines come back in the Edit page's shape; a catalog line whose product left the catalog is dropped.
    $product->update(['status' => Product::STATUS_INACTIVE]);
    $this->actingAs($executive)->getJson(route('sales-executive.quotations.repeat-lines', $first))
        ->assertOk()
        ->assertJsonCount(1, 'items')
        ->assertJsonPath('items.0.name', 'Glass Bottle 500 ml')
        ->assertJsonPath('items.0.unit_price', 40)
        ->assertJsonPath('dropped', 1)
        ->assertJsonPath('customer_id', $customer->id);
    expect(Quotation::query()->where('department_id', $department->id)->count())->toBe(2);

    $foreignQuotation = Quotation::query()->where('department_id', $foreign->id)->sole();
    $this->actingAs($executive)->getJson(route('sales-executive.quotations.repeat-lines', $foreignQuotation))->assertNotFound();

    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    $this->actingAs($executive)->getJson(route('sales-executive.quotations.price-memory', ['name' => 'Glass bottle 500 ml']))->assertForbidden();
});

test('a new customer with a saved phone reuses that customer, and the dashboard offers the latest own draft', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $saved = Customer::create(['department_id' => $department->id, 'name' => 'Ravi Patel', 'phone' => '+91 98765-43210']);
    Customer::create(['department_id' => seDepartment('Other')->id, 'name' => 'Elsewhere', 'phone' => '9988776655']);

    $this->actingAs($executive)->post(route('sales-executive.customers.store'), ['name' => 'R. Patel', 'phone' => '919876543210'])
        ->assertSessionHasNoErrors();
    expect(Customer::query()->where('department_id', $department->id)->count())->toBe(1);

    $this->actingAs($executive)->postJson(route('sales-executive.customers.store.json'), ['name' => 'Ravi', 'phone' => '(91) 98765 43210'])
        ->assertOk()->assertJsonPath('matched', true)->assertJsonPath('data.id', $saved->id);

    // Another department's phone does not match; too few digits never match.
    $this->actingAs($executive)->postJson(route('sales-executive.customers.store.json'), ['name' => 'New one', 'phone' => '9988776655'])->assertCreated();
    $this->actingAs($executive)->postJson(route('sales-executive.customers.store.json'), ['name' => 'Short', 'phone' => '123'])->assertCreated();
    $this->actingAs($executive)->postJson(route('sales-executive.customers.store.json'), ['name' => 'Short two', 'phone' => '123'])->assertCreated();

    $this->actingAs($executive)->get(route('sales-executive.dashboard'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('continueDraft', null));
    $older = seQuotation($department, $saved);
    $older->forceFill(['created_by' => $executive->id, 'updated_at' => now()->subDay()])->save();
    $latest = seQuotation($department, $saved);
    $latest->forceFill(['created_by' => $executive->id])->save();
    $someoneElse = seQuotation($department, $saved);
    $someoneElse->forceFill(['created_by' => seExecutive($department)->id, 'updated_at' => now()->addMinute()])->save();

    $this->actingAs($executive)->get(route('sales-executive.dashboard'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('continueDraft.id', $latest->id));
});

test('a quotation uses one currency: catalog lines in another currency are refused, and new quotations start in the catalog currency', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $euro = seProduct($department, 'Euro lens');
    $euro->update(['currency' => 'EUR']);

    $this->actingAs($executive)->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('defaults.currency', 'EUR'));

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id, 'currency' => 'USD', 'issue_date' => now()->toDateString(),
        'items' => [['line_type' => 'catalog', 'product_id' => $euro->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertSessionHasErrors(['items.0.product_id' => 'Euro lens is priced in EUR, but this quotation is in USD. Use one currency per quotation.']);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id, 'currency' => 'EUR', 'issue_date' => now()->toDateString(),
        'items' => [['line_type' => 'catalog', 'product_id' => $euro->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertSessionHasNoErrors();
    expect(Quotation::query()->sole()->currency)->toBe('EUR');
});

test('paste customer message reads the phone, email, saved customer and product points from this department only', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $saved = Customer::create(['department_id' => $department->id, 'name' => 'Ravi Patel', 'company' => 'Shree Fab Works', 'phone' => '+91 98765 43210']);
    Customer::create(['department_id' => seDepartment('Other')->id, 'name' => 'Elsewhere', 'phone' => '+91 98765 11111']);
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload())->assertSessionHasNoErrors();
    $this->actingAs($executive)->post(route('sales-executive.items.store'), seItemPayload(['name' => 'Future X 6 kW', 'code' => 'FX-3015-6', 'spec_rows' => [
        ['section' => '', 'name' => 'Laser power', 'value' => '6', 'unit' => 'kW'],
        ['section' => '', 'name' => 'Max cutting thickness (MS)', 'value' => '20', 'unit' => 'mm'],
    ]]))->assertSessionHasNoErrors();
    $three = Item::query()->where('name', 'Future X 3 kW')->sole();
    $six = Item::query()->where('name', 'Future X 6 kW')->sole();
    $chiller = seProduct($department, 'Water Chiller CW5200');
    // Generic words in a SKU ("LASER-CUTTING-SYSTEM") name nothing on their own.
    seProduct($department, 'Laser Cutting System');
    seProduct(seDepartment('Foreign'), 'Foreign Chiller CW5200');
    $field = SpecField::create(['department_id' => $department->id, 'name' => 'Material', 'type' => 'text']);
    $field->values()->create(['value' => 'Mild steel', 'keywords' => 'ms']);

    $message = "Hi, this is Ravi from Shree Fab. Call 98765 43210 or ravi@shreefab.in\n"
        ."- 2 nos laser 6 kW for up to 10 mm MS\n"
        ."- chiller qty 3\n"
        .'also need three FX-3015-3';

    $read = $this->actingAs($executive)->postJson(route('sales-executive.quotations.read-message'), ['text' => $message])
        ->assertOk()
        ->assertJsonPath('phone', '98765 43210')
        ->assertJsonPath('email', 'ravi@shreefab.in')
        ->assertJsonPath('customer.id', $saved->id)
        ->assertJsonCount(3, 'points')
        ->json('points');

    // "6 kW, up to 10 mm" suggests the 6 kW item; the material comes from the department's spec values.
    expect($read[0]['item']['id'])->toBe($six->id)
        ->and($read[0]['quantity'])->toBe(2)
        ->and($read[0]['quantity_given'])->toBeTrue()
        ->and(collect($read[0]['asks'])->pluck('label')->all())->toBe(['6 kW', '10 mm', 'Mild steel'])
        ->and($read[0]['asks'][1]['at_least'])->toBeTrue()
        ->and($read[1]['product']['id'])->toBe($chiller->id)
        ->and($read[1]['quantity'])->toBe(3)
        ->and($read[2]['item']['id'])->toBe($three->id)
        ->and($read[2]['quantity'])->toBe(3);

    // A saved customer is found by the company written in the text too; nothing is saved.
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.read-message'), ['text' => 'Shree Fab Works wants a quote'])
        ->assertJsonPath('customer.id', $saved->id)->assertJsonPath('points', []);
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.read-message'), ['text' => 'Call +91 98765 11111'])
        ->assertJsonPath('customer', null);
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.read-message'), ['text' => str_repeat('a', 4001)])
        ->assertUnprocessable();
    expect(Quotation::query()->count())->toBe(0);

    seEnable($department, Feature::MANUAL_QUOTATION_CREATION, false);
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.read-message'), ['text' => $message])->assertForbidden();
});

test('a quotation keeps the customer requirement, shows its points to the salesman and the approver, and never prints it', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department, 'Water Chiller CW5200');

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(),
        'requirement_text' => "  Need 2 chiller CW5200\n  ", 'requirement_source' => 'pasted',
        'items' => [['line_type' => 'catalog', 'product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertSessionHasNoErrors();
    $quotation = Quotation::query()->sole();
    expect($quotation->requirement_text)->toBe('Need 2 chiller CW5200')
        ->and($quotation->requirement_source)->toBe('pasted');

    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.requirement_text', 'Need 2 chiller CW5200')
            ->where('requirement.source', 'pasted')
            ->where('requirement.points.0.product.id', $product->id)
            ->where('requirement.points.0.quantity', 2));
    $this->actingAs($executive)->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('requirement.points.0.product.id', $product->id));

    // Never printed: not in the PDF, the print page or the public link.
    $fresh = $quotation->fresh()->load(['customer', 'items', 'groups', 'additionalCharges', 'department']);
    $html = view('pdf.quotation', ['quotation' => $fresh, 'company' => app(CompanyProfile::class)->get(), 'department' => $fresh->department, 'generatedAt' => now()])->render();
    expect($html)->toContain('Water Chiller CW5200')->not->toContain('Need 2 chiller');
    $this->actingAs($executive)->get(route('sales-executive.quotations.print', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->missing('requirement'));

    // Unknown sources are refused; an empty text clears it; a duplicate keeps it.
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(), 'requirement_text' => 'x', 'requirement_source' => 'robot',
        'items' => [['line_type' => 'catalog', 'product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertSessionHasErrors('requirement_source');
    $this->actingAs($executive)->post(route('sales-executive.quotations.duplicate', $quotation))->assertSessionHasNoErrors();
    expect(Quotation::query()->latest('id')->first()->requirement_text)->toBe('Need 2 chiller CW5200');
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(), 'requirement_text' => '   ',
        'items' => [['line_type' => 'catalog', 'product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertSessionHasNoErrors();
    expect($quotation->fresh()->requirement_text)->toBeNull()->and($quotation->fresh()->requirement_source)->toBeNull();

    // The approver sees the same points, read-only.
    $copy = Quotation::query()->latest('id')->first();
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $copy), ['approver_id' => $admin->id])->assertSessionHasNoErrors();
    $this->actingAs($admin)->get(route('department-admin.quotations.show', $copy))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('requirement.points.0.product.id', $product->id)->where('abilities.update', false));
});

test('leads are department-wide: saved with a new or matched customer, filtered, and closed to other departments', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $colleague = seExecutive($department);
    $saved = Customer::create(['department_id' => $department->id, 'name' => 'Ravi Patel', 'phone' => '+91 98765 43210']);

    // A typed phone that belongs to a saved customer uses that customer.
    $this->actingAs($executive)->post(route('sales-executive.leads.store'), [
        'customer_name' => 'R Patel', 'customer_phone' => '+91 98765-43210', 'requirement' => 'Need 2 laser 6 kW', 'source' => 'whatsapp',
    ])->assertSessionHasNoErrors()->assertRedirect(route('sales-executive.leads.index', ['open' => Lead::query()->max('id')]));
    $first = Lead::query()->sole();
    expect($first->customer_id)->toBe($saved->id)
        ->and($first->assigned_to)->toBe($executive->id)
        ->and($first->status)->toBe(Lead::STATUS_NEW)
        ->and(Customer::query()->count())->toBe(1);

    // Otherwise a new customer is added, and the lead can be given to a colleague.
    $this->actingAs($executive)->post(route('sales-executive.leads.store'), [
        'customer_name' => 'New Buyer', 'customer_phone' => '0300 1234567', 'customer_company' => 'Buyer Ltd',
        'requirement' => 'Chiller for 3 kW', 'source' => 'phone', 'priority' => 'high', 'assigned_to' => $colleague->id,
    ])->assertSessionHasNoErrors();
    $second = Lead::query()->latest('id')->first();
    expect($second->customer->company)->toBe('Buyer Ltd')->and($second->assigned_to)->toBe($colleague->id)->and($second->priority)->toBe('high');

    // Validation: requirement, source, a member of this department, no foreign customer.
    $foreign = seDepartment('Foreign');
    $outsider = seExecutive($foreign);
    $this->actingAs($executive)->post(route('sales-executive.leads.store'), ['customer_id' => $saved->id, 'requirement' => '', 'source' => 'fax'])
        ->assertSessionHasErrors(['requirement', 'source']);
    $this->actingAs($executive)->post(route('sales-executive.leads.store'), ['customer_id' => seCustomer($foreign)->id, 'requirement' => 'x', 'source' => 'email'])
        ->assertSessionHasErrors('customer_id');
    $this->actingAs($executive)->post(route('sales-executive.leads.store'), ['customer_id' => $saved->id, 'requirement' => 'x', 'source' => 'email', 'assigned_to' => $outsider->id])
        ->assertSessionHasErrors('assigned_to');

    // The list starts on "Mine"; "all" shows the department; search and status filter.
    $this->actingAs($executive)->get(route('sales-executive.leads.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->component('sales-executive/leads/index')
            ->where('leads.total', 1)->where('counts.new', 2)->where('filters.owner', 'mine'));
    $this->actingAs($executive)->get(route('sales-executive.leads.index', ['owner' => 'all', 'search' => 'chiller']))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('leads.total', 1)->where('leads.data.0.id', $second->id));
    $this->actingAs($colleague)->getJson(route('sales-executive.leads.show', $first))
        ->assertOk()->assertJsonPath('lead.customer.name', 'Ravi Patel')->assertJsonPath('lead.activities.0.body', 'Lead saved (WhatsApp)');

    // Another department never sees or changes it.
    $this->actingAs($outsider)->getJson(route('sales-executive.leads.show', $first))->assertNotFound();
    $this->actingAs($outsider)->post(route('sales-executive.leads.activities', $first), ['type' => 'note', 'body' => 'x'])->assertNotFound();
    $this->actingAs($outsider)->get(route('sales-executive.leads.index', ['owner' => 'all']))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('leads.total', 0));

    // Without leads.manage nothing can be changed; without leads.view nothing is shown.
    $manage = Permission::query()->where('slug', SalesExecutivePermissions::LEADS_MANAGE)->sole();
    Role::query()->where('slug', Role::SALES_EXECUTIVE)->sole()->permissions()->detach($manage->id);
    $this->actingAs($executive)->post(route('sales-executive.leads.status', $first), ['status' => 'won'])->assertForbidden();
    $view = Permission::query()->where('slug', SalesExecutivePermissions::LEADS_VIEW)->sole();
    Role::query()->where('slug', Role::SALES_EXECUTIVE)->sole()->permissions()->detach($view->id);
    $this->actingAs($executive)->get(route('sales-executive.leads.index'))->assertForbidden();
});

test('a lead follows its quotations, keeps hand-set statuses, and records follow-ups and activity', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department, 'Water Chiller CW5200');
    $lead = Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'created_by' => $executive->id, 'assigned_to' => $executive->id, 'requirement' => 'Need 2 chiller CW5200', 'source' => 'email']);

    // Create quotation from the lead: customer, requirement and points come with it.
    $this->actingAs($executive)->get(route('sales-executive.quotations.create', ['lead' => $lead->id]))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('lead.id', $lead->id)->where('lead.customer_id', $customer->id)
            ->where('lead.points.0.product.id', $product->id)->where('lead.points.0.quantity', 2));
    $foreignLead = Lead::create(['department_id' => ($other = seDepartment('Other'))->id, 'customer_id' => seCustomer($other)->id, 'requirement' => 'x', 'source' => 'email']);
    $this->actingAs($executive)->get(route('sales-executive.quotations.create', ['lead' => $foreignLead->id]))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('lead', null));

    $payload = [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(), 'lead_id' => $lead->id,
        'requirement_text' => $lead->requirement, 'requirement_source' => 'lead',
        'items' => [['line_type' => 'catalog', 'product_id' => $product->id, 'quantity' => 2, 'discount_percent' => 0]],
    ];
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [...$payload, 'lead_id' => $foreignLead->id])->assertSessionHasErrors('lead_id');
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload)->assertSessionHasNoErrors();
    $quotation = Quotation::query()->sole();
    expect($quotation->lead_id)->toBe($lead->id)->and($lead->fresh()->status)->toBe(Lead::STATUS_DRAFT);
    $this->actingAs($executive)->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.lead.id', $lead->id)->where('quotation.lead.source_label', 'Email'));

    // Sent → Complete (with the date sent); a hand-set Follow-up is kept; accepted → Won.
    $quotation->forceFill(['status' => Quotation::STATUS_SENT])->save();
    expect($lead->fresh()->status)->toBe(Lead::STATUS_COMPLETE)->and($quotation->fresh()->sent_at)->not->toBeNull();
    $this->actingAs($executive)->post(route('sales-executive.leads.status', $lead), ['status' => 'follow_up'])->assertSessionHasNoErrors();
    $quotation->forceFill(['updated_at' => now()->addSecond(), 'status' => Quotation::STATUS_SENT])->save();
    expect($lead->fresh()->status)->toBe(Lead::STATUS_FOLLOW_UP);
    $quotation->forceFill(['status' => Quotation::STATUS_ACCEPTED])->save();
    expect($lead->fresh()->status)->toBe(Lead::STATUS_WON)->and($lead->fresh()->closed_at)->not->toBeNull();
    $this->actingAs($executive)->get(route('sales-executive.leads.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('counts.won_month', 1)->where('counts.sent_month', 1));

    // Lost needs a reason; Reopen lets the quotations decide again.
    $this->actingAs($executive)->post(route('sales-executive.leads.status', $lead), ['status' => 'lost'])->assertSessionHasErrors('reason');
    $this->actingAs($executive)->post(route('sales-executive.leads.status', $lead), ['status' => 'lost', 'reason' => 'Price too high'])->assertSessionHasNoErrors();
    expect($lead->fresh()->status)->toBe(Lead::STATUS_LOST)->and($lead->fresh()->lost_reason)->toBe('Price too high');
    $quotation->delete();
    expect($lead->fresh()->status)->toBe(Lead::STATUS_LOST);
    $this->actingAs($executive)->post(route('sales-executive.leads.status', $lead), ['status' => 'reopen'])->assertSessionHasNoErrors();
    expect($lead->fresh()->status)->toBe(Lead::STATUS_NEW)->and($lead->fresh()->lost_reason)->toBeNull();

    // Follow-up: set, then done adds "Follow-up done: {note}" and clears it.
    $this->actingAs($executive)->post(route('sales-executive.leads.follow-up', $lead), ['next_follow_up_at' => now()->subDay()->toDateString()])->assertSessionHasErrors('next_follow_up_at');
    $this->actingAs($executive)->post(route('sales-executive.leads.follow-up', $lead), ['next_follow_up_at' => now()->addDays(2)->toDateString(), 'note' => 'Call about the price'])->assertSessionHasNoErrors();
    $this->actingAs($executive)->post(route('sales-executive.leads.follow-up.done', $lead))->assertSessionHasNoErrors();
    expect($lead->fresh()->next_follow_up_at)->toBeNull();
    $this->actingAs($executive)->post(route('sales-executive.leads.activities', $lead), ['type' => 'call', 'body' => 'Asked for a demo'])->assertSessionHasNoErrors();
    $this->actingAs($executive)->post(route('sales-executive.leads.activities', $lead), ['type' => 'status', 'body' => 'forged'])->assertSessionHasErrors('type');
    $bodies = $lead->activities()->orderBy('id')->pluck('body')->all();
    expect($bodies)->toContain('Follow-up done: Call about the price')
        ->toContain('Asked for a demo')
        ->toContain('Status: Lost → New')
        ->and(collect($bodies)->first(fn (string $body) => str_starts_with($body, 'Quotation '.$quotation->quotation_number.' made')))->not->toBeNull();
    expect(AuditLog::query()->where('action', 'lead.status')->count())->toBe(3);
});

test('also save it as a lead makes one lead from a pasted message when the quotation is first saved', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $payload = [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(),
        'requirement_text' => 'Need a chiller', 'requirement_source' => 'pasted', 'save_as_lead' => true, 'lead_source' => 'whatsapp',
        'items' => [['line_type' => 'custom', 'name' => 'Chiller', 'quantity' => 1, 'unit_price' => 10, 'tax_rate' => 0, 'discount_percent' => 0]],
    ];

    $id = $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), $payload)->assertCreated()->json('id');
    $this->actingAs($executive)->putJson(route('sales-executive.quotations.autosave.update', $id), $payload)->assertOk();
    $lead = Lead::query()->sole();
    expect($lead->requirement)->toBe('Need a chiller')
        ->and($lead->source)->toBe('whatsapp')
        ->and($lead->customer_id)->toBe($customer->id)
        ->and($lead->status)->toBe(Lead::STATUS_DRAFT)
        ->and(Quotation::query()->find($id)->lead_id)->toBe($lead->id);

    $manage = Permission::query()->where('slug', SalesExecutivePermissions::LEADS_MANAGE)->sole();
    Role::query()->where('slug', Role::SALES_EXECUTIVE)->sole()->permissions()->detach($manage->id);
    $this->actingAs($executive)->postJson(route('sales-executive.quotations.autosave.store'), $payload)->assertUnprocessable()->assertJsonValidationErrors('save_as_lead');
});

test('follow-ups list lead and quotation follow-ups as overdue, today and upcoming, in this department only', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $customer->forceFill(['phone' => '+1 415 555 0142'])->save();
    $overdueLead = Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'created_by' => $executive->id, 'assigned_to' => $executive->id, 'requirement' => 'Two chillers', 'source' => 'phone', 'next_follow_up_at' => now()->subDays(2)->toDateString(), 'follow_up_note' => 'Call back']);
    Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'requirement' => 'Won one', 'source' => 'phone', 'status' => Lead::STATUS_WON, 'next_follow_up_at' => now()->subDay()->toDateString()]);
    Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'requirement' => 'Archived', 'source' => 'phone', 'archived_at' => now(), 'next_follow_up_at' => now()->subDay()->toDateString()]);
    Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'requirement' => 'No date', 'source' => 'phone']);
    $quotation = seQuotation($department, $customer, Quotation::STATUS_SENT);
    $accepted = seQuotation($department, $customer, Quotation::STATUS_ACCEPTED);
    QuotationFollowUp::create(['quotation_id' => $accepted->id, 'department_id' => $department->id, 'user_id' => $executive->id, 'note' => 'closed', 'follow_up_at' => now()->subDay(), 'status' => 'pending']);
    $other = seDepartment('Other');
    $otherCustomer = seCustomer($other);
    Lead::create(['department_id' => $other->id, 'customer_id' => $otherCustomer->id, 'requirement' => 'Foreign', 'source' => 'phone', 'next_follow_up_at' => now()->subDay()->toDateString()]);
    $foreignFollowUp = QuotationFollowUp::create(['quotation_id' => seQuotation($other, $otherCustomer, Quotation::STATUS_SENT)->id, 'department_id' => $other->id, 'user_id' => $executive->id, 'note' => 'x', 'follow_up_at' => now()->subDay(), 'status' => 'pending']);

    // Record a quotation follow-up for today with a type and a time.
    $this->actingAs($executive)->post(route('sales-executive.follow-ups.store'), [
        'quotation_id' => $quotation->id, 'note' => 'Ask about the order', 'type' => 'meeting',
        'follow_up_at' => now()->toDateString(), 'follow_up_time' => '15:30',
    ])->assertSessionHasNoErrors();
    $this->actingAs($executive)->post(route('sales-executive.follow-ups.store'), [
        'quotation_id' => $quotation->id, 'note' => 'x', 'type' => 'fax', 'follow_up_at' => now()->toDateString(),
    ])->assertSessionHasErrors('type');
    $followUp = QuotationFollowUp::query()->where('quotation_id', $quotation->id)->sole();
    expect($followUp->type)->toBe('meeting')->and($followUp->follow_up_at->format('H:i'))->toBe('15:30');

    $this->actingAs($executive)->get(route('sales-executive.follow-ups.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('due', 2)
            ->where('dueCounts', ['overdue' => 1, 'today' => 1, 'upcoming' => 0])
            ->where('due.0.kind', 'lead')->where('due.0.id', $overdueLead->id)->where('due.0.when', 'overdue')
            ->where('due.0.phone', '+1 415 555 0142')->where('due.0.note', 'Call back')
            ->where('due.1.kind', 'quotation')->where('due.1.time', '15:30')->where('due.1.type_label', 'Meeting')->where('due.1.when', 'today')
            ->where('followUpsOverdue', 1));

    // Reschedule: not into the past, never another department's.
    $this->actingAs($executive)->post(route('sales-executive.follow-ups.reschedule', $followUp), ['follow_up_at' => now()->subDay()->toDateString()])
        ->assertSessionHasErrors('follow_up_at');
    $this->actingAs($executive)->post(route('sales-executive.follow-ups.reschedule', $foreignFollowUp), ['follow_up_at' => now()->addDay()->toDateString()])
        ->assertNotFound();
    $this->actingAs($executive)->post(route('sales-executive.follow-ups.reschedule', $followUp), ['follow_up_at' => now()->addDays(3)->toDateString(), 'follow_up_time' => '09:00'])
        ->assertSessionHasNoErrors();
    expect($followUp->fresh()->follow_up_at->format('Y-m-d H:i'))->toBe(now()->addDays(3)->format('Y-m-d').' 09:00')
        ->and(AuditLog::query()->where('action', 'quotation.follow_up_rescheduled')->count())->toBe(1);

    // Done on both kinds: the lead loses its date, the follow-up is completed with a time.
    $this->actingAs($executive)->post(route('sales-executive.leads.follow-up.done', $overdueLead))->assertSessionHasNoErrors();
    $this->actingAs($executive)->post(route('sales-executive.follow-ups.complete', $followUp))->assertSessionHasNoErrors();
    $this->actingAs($executive)->post(route('sales-executive.follow-ups.complete', $followUp))->assertSessionHasErrors('follow_up');
    $this->actingAs($executive)->post(route('sales-executive.follow-ups.reschedule', $followUp), ['follow_up_at' => now()->addDay()->toDateString()])
        ->assertSessionHasErrors('follow_up_at');
    expect($overdueLead->fresh()->next_follow_up_at)->toBeNull()->and($followUp->fresh()->completed_at)->not->toBeNull();
    $this->actingAs($executive)->get(route('sales-executive.follow-ups.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('due', 0)->where('followUpsOverdue', 0));
});

test('follow-ups leave lead rows out without leads.view, and the menu badge counts only what the user may see', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'requirement' => 'Lead', 'source' => 'phone', 'next_follow_up_at' => now()->subDay()->toDateString()]);
    $role = Role::query()->where('slug', Role::SALES_EXECUTIVE)->sole();
    $role->permissions()->detach(Permission::query()->where('slug', SalesExecutivePermissions::LEADS_VIEW)->pluck('id'));

    $this->actingAs($executive)->get(route('sales-executive.follow-ups.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('due', 0)->where('abilities.leads', false)->where('followUpsOverdue', 0));
});

test('edit manually keeps only clean text runs, locks the form, and prints the typed page', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department, 'Water Chiller CW5200', 100, 10);
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(), 'notes' => 'Thanks',
        'items' => [['line_type' => 'catalog', 'product_id' => $product->id, 'quantity' => 2, 'discount_percent' => 0]],
    ])->assertSessionHasNoErrors();
    $quotation = Quotation::query()->sole();
    $url = route('sales-executive.quotations.hand-edits.save', $quotation);

    // Bad shapes are refused: unknown keys, rows not on the quotation, too long, nothing typed.
    $this->actingAs($executive)->put($url, ['manual' => ['text' => ['T.Grand!' => [['t' => 'x']]]]])->assertSessionHasErrors('manual');
    $this->actingAs($executive)->put($url, ['manual' => ['hide' => ['r5']]])->assertSessionHasErrors('manual');
    $this->actingAs($executive)->put($url, ['manual' => ['add' => ['r0' => 21]]])->assertSessionHasErrors('manual');
    $this->actingAs($executive)->put($url, ['manual' => ['text' => ['t.grand' => [['t' => str_repeat('9', 4001)]]]]])->assertSessionHasErrors('manual');
    $this->actingAs($executive)->put($url, ['manual' => ['text' => []]])->assertSessionHasErrors('manual');
    expect($quotation->fresh()->manual_edits)->toBeNull();

    $this->actingAs($executive)->put($url, ['manual' => [
        'text' => [
            't.grand' => [['t' => '$199.00', 'b' => true, 'style' => 'color:red']],
            'r0.name' => [['t' => '<script>alert(1)</script> Chiller', 'i' => true, 'onclick' => 'x']],
            'terms.notes' => [['t' => "Line1\r\nLine2", 'u' => true], ['t' => "\u{0007}"]],
            'a.r0.1.name' => [['t' => 'Install']],
            'a.r0.1.amount' => [['t' => '50.00']],
        ],
        'add' => ['r0' => 1],
        'evil' => '<img onerror=alert(1)>',
    ]])->assertRedirect(route('sales-executive.quotations.show', $quotation));

    $quotation->refresh();
    expect($quotation->manual_edits)->toBe([
        'text' => [
            'a.r0.1.amount' => [['t' => '50.00']],
            'a.r0.1.name' => [['t' => 'Install']],
            'r0.name' => [['t' => '<script>alert(1)</script> Chiller', 'i' => true]],
            't.grand' => [['t' => '$199.00', 'b' => true]],
            'terms.notes' => [['t' => "Line1\nLine2", 'u' => true]],
        ],
        'hide' => [],
        'add' => ['r0' => 1],
    ])->and($quotation->manual_edited_by)->toBe($executive->id)
        ->and((float) $quotation->total)->toBe(220.0);

    // The form is locked; the page shows the edits, marked, with history.
    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))->assertRedirect(route('sales-executive.quotations.show', $quotation));
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(),
        'items' => [['line_type' => 'catalog', 'product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertStatus(409);
    $this->actingAs($executive)->putJson(route('sales-executive.quotations.autosave.update', $quotation), [
        'customer_id' => $customer->id, 'issue_date' => now()->toDateString(),
        'items' => [['line_type' => 'catalog', 'product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ])->assertStatus(409);
    $this->actingAs($executive)->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.actions.edit', false)->where('quotation.actions.hand_edit', true)
            ->where('quotation.manual.add.r0', 1)->where('quotation.manual_edited.by', $executive->name)
            ->where('quotation.history.0.text', 'Edited by hand'));
    $this->actingAs($executive)->get(route('sales-executive.quotations.print', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.manual.add.r0', 1));
    $this->actingAs($executive)->get(route('sales-executive.dashboard'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotations.data.0.hand_edited', true)->where('quotations.data.0.actions.edit', false));

    // The PDF prints the typed page, escaped, with only the three marks.
    $html = view('pdf.quotation', ['quotation' => $quotation, 'company' => app(CompanyProfile::class)->get(), 'department' => $department, 'generatedAt' => now()])->render();
    expect($html)->toContain('<strong>$199.00</strong>')
        ->toContain('<em>&lt;script&gt;alert(1)&lt;/script&gt; Chiller</em>')
        ->toContain('<u>Line1<br />')
        ->toContain('Install')->toContain('50.00')
        ->not->toContain('<script>alert(1)')->not->toContain('onerror');
    $this->actingAs($executive)->get(route('sales-executive.quotations.pdf', $quotation))->assertOk();

    // Duplicate starts from the form again.
    $this->actingAs($executive)->post(route('sales-executive.quotations.duplicate', $quotation))->assertRedirect();
    expect(Quotation::query()->latest('id')->first()->manual_edits)->toBeNull();

    // Back to the form removes everything and opens the form.
    $this->actingAs($executive)->delete(route('sales-executive.quotations.hand-edits.drop', $quotation))
        ->assertRedirect(route('sales-executive.quotations.edit', $quotation));
    expect($quotation->fresh()->manual_edits)->toBeNull()
        ->and(AuditLog::query()->where('action', 'quotation.hand_edited')->count())->toBe(1)
        ->and(AuditLog::query()->where('action', 'quotation.hand_edits_removed')->count())->toBe(1);
    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))->assertOk();
});

test('edit manually is for drafts of this department only, and the approver sees it marked', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $customer = seCustomer($department);
    $pending = seQuotation($department, $customer, Quotation::STATUS_DRAFT);
    $pending->forceFill(['created_by' => $executive->id])->save();
    $this->actingAs($executive)->post(route('sales-executive.quotations.submit', $pending), ['approver_id' => $admin->id])->assertSessionHasNoErrors();
    expect($pending->refresh()->status)->toBe(Quotation::STATUS_PENDING_APPROVAL);
    $other = seDepartment('Other');
    $foreign = seQuotation($other, seCustomer($other));
    $manual = ['text' => ['t.grand' => [['t' => '1.00']]]];

    $this->actingAs($executive)->put(route('sales-executive.quotations.hand-edits.save', $pending), ['manual' => $manual])->assertSessionHasErrors('manual');
    $this->actingAs($executive)->delete(route('sales-executive.quotations.hand-edits.drop', $pending))->assertSessionHasErrors('manual');
    $this->actingAs($executive)->put(route('sales-executive.quotations.hand-edits.save', $foreign), ['manual' => $manual])->assertNotFound();
    expect($pending->fresh()->manual_edits)->toBeNull()->and($foreign->fresh()->manual_edits)->toBeNull();

    // Stored rubbish is never served: it reads back as no edits.
    $pending->forceFill(['manual_edits' => ['text' => ['t.grand' => '<b>x</b>']]])->save();
    expect($pending->fresh()->handEdits()->isEmpty())->toBeTrue();

    // A hand-typed quotation waiting for approval is flagged in the approver's list.
    $pending->forceFill(['manual_edits' => ['text' => ['t.grand' => [['t' => '1.00']]], 'hide' => [], 'add' => []]])->save();
    $this->actingAs($admin)->get(route('department-admin.quotations'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('pending.0.id', $pending->id)->where('pending.0.hand_edited', true));
    $this->actingAs($admin)->get(route('department-admin.quotations.show', $pending))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.manual.text', ['t.grand' => [['t' => '1.00']]])
            ->where('quotation.actions.approve', true));
    $this->actingAs($executive)->get(route('sales-executive.quotations.show', $pending))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.actions.hand_edit', false));
});

test('customers page: notes, archive and restore, filters, strict phone and safe export', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::CSV_EXPORT);
    $apex = Customer::create(['department_id' => $department->id, 'name' => 'Apex', 'company' => 'Apex Works', 'phone' => '+91 98765 43210', 'city' => 'Pune']);
    $other = seDepartment('Other');
    $foreign = Customer::create(['department_id' => $other->id, 'name' => 'Foreign', 'phone' => '+91 90000 00000']);

    // Add from the Customers page: phone required (7–15 digits), not used by an active customer.
    $this->actingAs($executive)->post(route('sales-executive.customers.store'), ['directory' => true, 'name' => 'No phone'])->assertSessionHasErrors('phone');
    $this->actingAs($executive)->post(route('sales-executive.customers.store'), ['directory' => true, 'name' => 'Short', 'phone' => '12345'])->assertSessionHasErrors('phone');
    $this->actingAs($executive)->post(route('sales-executive.customers.store'), ['directory' => true, 'name' => 'Dup', 'phone' => '919876543210'])
        ->assertSessionHasErrors(['phone' => 'Already used by Apex (Apex Works).']);
    $this->actingAs($executive)->post(route('sales-executive.customers.store'), [
        'directory' => true, 'name' => 'Meridian', 'phone' => '+1 617 555 0187', 'city' => 'Boston', 'state' => 'MA',
        'tax_number' => 'GST-1', 'notes' => '=HYPERLINK("http://x")',
    ])->assertSessionHasNoErrors();
    $meridian = Customer::query()->where('name', 'Meridian')->sole();
    expect($meridian->notes)->toBe('=HYPERLINK("http://x")');

    // Edit: the same rule, but its own phone is fine.
    $this->actingAs($executive)->put(route('sales-executive.customers.update', $meridian), ['name' => 'Meridian', 'phone' => '+91 98765-43210'])
        ->assertSessionHasErrors('phone');
    $this->actingAs($executive)->put(route('sales-executive.customers.update', $meridian), ['name' => 'Meridian Med', 'phone' => '+1 617 555 0187', 'city' => 'Boston', 'state' => 'MA', 'notes' => 'Prefers email'])
        ->assertSessionHasNoErrors();
    expect($meridian->fresh()->notes)->toBe('Prefers email');

    // Archive hides from search, the phone match and the quotation form; old data stays.
    $quotation = seQuotation($department, $apex);
    $this->actingAs($executive)->post(route('sales-executive.customers.archive', $foreign))->assertNotFound();
    $this->actingAs($executive)->post(route('sales-executive.customers.archive', $apex))->assertSessionHasNoErrors();
    expect($apex->fresh()->archived_at)->not->toBeNull();
    $this->actingAs($executive)->getJson(route('sales-executive.customers.search', ['search' => 'Apex']))->assertJsonCount(0, 'data');
    expect(Customer::withSamePhone($department->id, '+91 98765 43210'))->toBeNull();
    $this->actingAs($executive)->get(route('sales-executive.customers.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('customers.data', 1)->where('counts', ['active' => 1, 'archived' => 1]));
    $this->actingAs($executive)->get(route('sales-executive.customers.index', ['status' => 'archived']))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('customers.data', 1)->where('customers.data.0.archived', true)->where('customers.data.0.quotations_count', 1));
    $this->actingAs($executive)->get(route('sales-executive.customers.index', ['status' => 'all', 'search' => 'Boston']))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('customers.data', 1)->where('customers.data.0.notes', 'Prefers email'));
    $this->actingAs($executive)->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('customers', 1));
    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('customers', 2));

    // Restore is refused while an active customer has the phone.
    $taker = Customer::create(['department_id' => $department->id, 'name' => 'Taker', 'phone' => '+91 98765 43210']);
    $this->actingAs($executive)->post(route('sales-executive.customers.restore', $apex))->assertSessionHasErrors(['restore' => 'Already used by Taker.']);
    $taker->delete();
    $this->actingAs($executive)->post(route('sales-executive.customers.restore', $apex))->assertSessionHasNoErrors();
    expect($apex->fresh()->archived_at)->toBeNull()
        ->and(AuditLog::query()->whereIn('action', ['customer.archived', 'customer.restored'])->count())->toBe(2);

    // Export: the prototype columns; formulas are written as text.
    $csv = $this->actingAs($executive)->get(route('sales-executive.customers.export'))->streamedContent();
    expect($csv)->toStartWith('Name,Company,Phone,Email,Address,City,State,GST,Notes,Status')
        ->toContain('Meridian Med')->toContain('Prefers email')->toContain(',Active,')
        ->not->toContain('Foreign');
    $meridian->fresh()->forceFill(['notes' => '=HYPERLINK("http://x")', 'company' => '+cmd'])->save();
    $csv = $this->actingAs($executive)->get(route('sales-executive.customers.export'))->streamedContent();
    expect($csv)->toContain("'=HYPERLINK")->toContain("'+cmd");

    // The quotation form's quick add keeps D11: the saved customer is reused, no error.
    $this->actingAs($executive)->post(route('sales-executive.customers.store'), ['name' => 'R', 'phone' => '+1 (617) 555-0187'])->assertSessionHasNoErrors();
    expect(Customer::query()->where('department_id', $department->id)->count())->toBe(2);
});

test('reports count revisions once and show the pipeline, leads by source, win rate and by salesman', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $other = seExecutive($department);
    $customer = seCustomer($department);
    seEnable($department, Feature::CSV_EXPORT);

    // A sent quotation revised once: only the revision (accepted, 500) counts.
    $first = seQuotation($department, $customer, Quotation::STATUS_SENT, 400);
    $first->forceFill(['assigned_to' => $executive->id, 'created_by' => $executive->id])->save();
    $revision = seQuotation($department, $customer, Quotation::STATUS_ACCEPTED, 500);
    $revision->forceFill(['revision_of' => $first->id, 'revision' => 1, 'assigned_to' => $executive->id, 'created_by' => $executive->id])->save();
    $pending = seQuotation($department, $customer, Quotation::STATUS_PENDING_APPROVAL, 200);
    $pending->forceFill(['assigned_to' => $other->id, 'created_by' => $other->id])->save();
    $foreign = seDepartment('Other');
    seQuotation($foreign, seCustomer($foreign), Quotation::STATUS_ACCEPTED, 9000);

    $lead = fn (string $source, string $status) => Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'requirement' => 'x', 'source' => $source, 'status' => $status]);
    $lead('phone', Lead::STATUS_WON);
    $lead('phone', Lead::STATUS_LOST);
    $lead('email', Lead::STATUS_WON);
    $lead('whatsapp', Lead::STATUS_NEW);
    Lead::create(['department_id' => $foreign->id, 'customer_id' => seCustomer($foreign)->id, 'requirement' => 'x', 'source' => 'phone', 'status' => Lead::STATUS_WON]);

    $this->actingAs($executive)->get(route('sales-executive.reports.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('summary.totalQuotations', 2)
            ->where('summary.withRevisions', 3)
            ->where('summary.acceptedValue', 500)
            ->where('summary.pipelineValue', 200)
            ->where('summary.pipelineCount', 1)
            ->where('summary.leadWinRate', 66.7)
            ->where('byStatus', fn ($rows) => collect($rows)->firstWhere('status', 'accepted')['value'] == 500
                && collect($rows)->firstWhere('status', 'sent')['count'] === 0)
            ->where('leadsBySource.0', ['source' => 'phone', 'label' => 'Phone', 'leads' => 2, 'won' => 1])
            ->where('salesPerformance.0.user_id', $executive->id)
            ->where('salesPerformance.0.quotations_count', 1)
            ->where('salesPerformance.0.sent_count', 1)
            ->where('salesPerformance.0.accepted_value', 500)
            ->where('salesPerformance.1.user_id', $other->id));

    $csv = $this->actingAs($executive)->get(route('sales-executive.reports.export'))->streamedContent();
    expect($csv)->toStartWith('Number,Customer,Status,Salesman,Total,Currency,Updated')
        ->toContain($revision->quotation_number)->toContain($pending->quotation_number)
        ->not->toContain($first->quotation_number.',');

    // Without leads.view the lead figures are left out.
    $role = Role::query()->where('slug', Role::SALES_EXECUTIVE)->sole();
    $role->permissions()->detach(Permission::query()->where('slug', SalesExecutivePermissions::LEADS_VIEW)->pluck('id'));
    $this->actingAs($executive)->get(route('sales-executive.reports.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('leadsBySource', null)->where('summary.leadWinRate', null));
});

test('edit for this quotation changes the from details on that quotation only and keeps the profile signature', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department);

    $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), [
        'display_name' => 'Asha Rao', 'designation' => 'Sales Manager', 'contact_email' => 'asha@example.test',
        'company_name' => 'Demo Forge',
    ])->assertSessionHasNoErrors();

    $base = [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ];

    // Wrong email and phone are refused; nothing is saved.
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        ...$base, 'from_details' => ['contact_email' => 'nope', 'phone' => '<b>'],
    ])->assertSessionHasErrors(['from_details.contact_email', 'from_details.phone']);
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        ...$base, 'from_details' => ['signature_image_id' => 5],
    ])->assertSessionHasErrors(['from_details']);
    expect(Quotation::query()->count())->toBe(0);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        ...$base,
        'from_details' => [
            'display_name' => 'Ravi Kumar', 'designation' => 'Regional Head', 'contact_email' => 'ravi@example.test',
            'phone' => '+91 90000 11111', 'company_name' => 'Demo Forge West', 'company_address' => "Plot 4\nPune",
            'company_gst' => '27ABCDE1234F1Z5', 'industry' => 'Lasers',
        ],
    ])->assertSessionHasNoErrors()->assertRedirect();

    $quotation = Quotation::query()->sole();
    expect($quotation->profile_snapshot['display_name'])->toBe('Ravi Kumar')
        ->and($quotation->profile_snapshot['edited_here'])->toBeTrue()
        ->and($quotation->fromDetails(['name' => 'X', 'address' => 'Y'])['company_address'])->toBe("Plot 4\nPune");

    // The profile itself is unchanged.
    expect(SalesProfile::query()->sole()->display_name)->toBe('Asha Rao');

    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotation.from.name', 'Ravi Kumar')
            ->where('quotation.from.edited_here', true)
            ->where('quotation.from.editable.industry', 'Lasers')
            ->where('quotation.from.profile.display_name', 'Asha Rao'));

    $this->actingAs($executive)->get(route('sales-executive.quotations.print', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.from.name', 'Ravi Kumar'));

    // A save without from_details keeps this quotation's own details.
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), $base)->assertSessionHasNoErrors();
    expect($quotation->refresh()->profile_snapshot['display_name'])->toBe('Ravi Kumar');

    // "Use my profile again".
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [...$base, 'from_reset' => true])->assertSessionHasNoErrors();
    expect($quotation->refresh()->profile_snapshot['display_name'])->toBe('Asha Rao')
        ->and($quotation->profile_snapshot['edited_here'] ?? false)->toBeFalse();
});

test('dashboard rows carry the title rev and lead chips from the snapshot and the leads card counts new leads and emails this month', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $other = seDepartment('Other');

    $lead = Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'created_by' => $executive->id, 'requirement' => 'Two chillers', 'source' => 'phone']);
    // Still New: the lead above moves on once a quotation is made for it.
    Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'requirement' => 'Fresh', 'source' => 'email']);
    Lead::create(['department_id' => $department->id, 'customer_id' => $customer->id, 'requirement' => 'Old', 'source' => 'phone', 'archived_at' => now()]);
    Lead::create(['department_id' => $other->id, 'customer_id' => seCustomer($other)->id, 'requirement' => 'Foreign', 'source' => 'phone']);

    $quotation = seQuotation($department, $customer);
    $quotation->forceFill(['title' => 'Chiller offer', 'revision' => 2, 'lead_id' => $lead->id, 'customer_company' => 'Acme Snapshot', 'currency' => 'INR'])->save();
    $customer->forceFill(['name' => 'Renamed later'])->save();

    QuotationEmail::create(['department_id' => $department->id, 'quotation_id' => $quotation->id, 'kind' => QuotationEmail::KIND_CUSTOMER, 'to_email' => 'a@example.test', 'subject' => 'Q', 'status' => QuotationEmail::STATUS_SENT, 'sent_at' => now()]);
    QuotationEmail::create(['department_id' => $department->id, 'quotation_id' => $quotation->id, 'kind' => QuotationEmail::KIND_CUSTOMER, 'to_email' => 'a@example.test', 'subject' => 'Q again', 'status' => QuotationEmail::STATUS_SENT, 'sent_at' => now()]);
    QuotationEmail::create(['department_id' => $department->id, 'quotation_id' => $quotation->id, 'kind' => QuotationEmail::KIND_CUSTOMER, 'to_email' => 'a@example.test', 'subject' => 'Failed', 'status' => QuotationEmail::STATUS_FAILED]);

    $this->actingAs($executive)->get(route('sales-executive.dashboard', ['search' => 'Chiller']))
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotations.total', 1)
            ->where('quotations.data.0.title', 'Chiller offer')
            ->where('quotations.data.0.revision', 2)
            ->where('quotations.data.0.from_lead', true)
            ->where('quotations.data.0.currency', 'INR')
            ->where('quotations.data.0.customer', 'Acme Snapshot')
            ->where('leadsCard.new', 1)
            ->where('leadsCard.sentThisMonth', 1));

    $this->actingAs($executive)->get(route('sales-executive.profile'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('abilities.quotationProfile', true));
});

test('line import reads an excel sheet with saved items, pictures, the sheet choice and the customer from the file', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::CSV_IMPORT);
    $product = seProduct($department, 'Chiller', 500, 18);
    $item = Item::create(['department_id' => $department->id, 'name' => 'Fiber laser 3 kW', 'code' => 'FL-3', 'price' => 900000, 'tax_rate' => 18, 'fixed_price' => true, 'max_discount_percent' => 5]);
    $saved = Customer::create(['department_id' => $department->id, 'name' => 'Ravi', 'company' => 'Apex Works', 'phone' => '+91 98765 43210']);
    $other = seDepartment('Other');
    Customer::create(['department_id' => $other->id, 'name' => 'Foreign', 'phone' => '+91 90000 00000']);
    Item::create(['department_id' => $other->id, 'name' => 'Foreign item', 'code' => 'FX-1', 'price' => 5]);

    $red = XlsxFixture::png(220, 20, 20);
    $blue = XlsxFixture::png(20, 20, 220);
    $path = XlsxFixture::make([
        'Notes' => [['Read me']],
        'Enquiry' => [
            ['Item', 'Model', 'Qty', 'Unit', 'Rate', 'Disc %', 'GST %', 'Customer', 'Company', 'Phone', 'Photo'],
            ['Chiller', 'CHILLER', 2, 'nos', 450, 0, 18, 'Ravi K', 'Apex Works', '98765 43210', null],
            ['Some laser', 'FL-3', '1 nos', null, '9 L', 12, null, null, null, null, null],
            ['Foreign item', 'FX-1', 1, null, 10, null, null, null, null, null, null],
            ['Steel bottle 1 L', null, 4, 'pcs', '1,250', 0, 18, null, null, null, 'bottle.png'],
            ['=cmd|calc', null, 1, null, 10, null, null, null, null, null, null],
            ['Grand total', null, null, null, '9,00,000', null, null, null, null, null, null],
        ],
    ], ['hidden' => ['Notes'], 'floating' => [1 => [5 => $red]], 'inCell' => [1 => ['K2' => $blue]]]);

    $file = new UploadedFile($path, 'enquiry.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);
    $url = route('sales-executive.quotations.import-lines');

    $response = $this->actingAs($executive)->postJson($url, ['file' => $file])
        ->assertOk()
        ->assertJsonPath('source', 'enquiry.xlsx')
        // The hidden first sheet is skipped; both sheets are offered.
        ->assertJsonPath('sheet', 1)
        ->assertJsonPath('sheets.0.hidden', true)
        ->assertJsonPath('counts', ['catalog' => 1, 'item' => 1, 'new' => 3, 'attention' => 0, 'skipped' => 1])
        ->assertJsonPath('customer.phone', '98765 43210')
        ->assertJsonPath('customer.saved.id', $saved->id);

    $rows = collect($response->json('rows'))->keyBy('row');

    expect($rows[2]['status'])->toBe('catalog')
        ->and($rows[2]['line']['product_id'])->toBe($product->id)
        ->and($rows[2]['line']['unit_price'])->toEqual(500)
        ->and($rows[2]['picture'])->toBe('data:image/png;base64,'.base64_encode($blue));

    // A saved item by its code: its own price and its fixed-price discount limit.
    expect($rows[3]['status'])->toBe('item')
        ->and($rows[3]['line']['item_id'])->toBe($item->id)
        ->and($rows[3]['line']['discount_percent'])->toEqual(5)
        ->and($rows[3]['reason'])->toContain('Discount limited to 5%');

    // Another department's item is never matched.
    expect($rows[4]['status'])->toBe('new');

    expect($rows[5]['line']['unit_price'])->toEqual(1250)
        ->and($rows[5]['picture_name'])->toBe('bottle.png')
        ->and($rows[5]['picture'])->toBe('data:image/png;base64,'.base64_encode($red));

    // A formula-looking cell is only a name; nothing was run.
    expect($rows[6]['line']['name'])->toBe('=cmd|calc')
        ->and($rows[7]['status'])->toBe('skipped');

    // The other sheet can be chosen.
    $this->actingAs($executive)->postJson($url, ['file' => new UploadedFile($path, 'enquiry.xlsx', null, null, true), 'sheet' => 0])
        ->assertOk()->assertJsonPath('sheet', 0);

    // Too large, and a sheet that is not there.
    $this->actingAs($executive)->postJson($url, ['file' => UploadedFile::fake()->create('big.xlsx', 11 * 1024)])
        ->assertUnprocessable()->assertJsonValidationErrors(['file' => 'at most 10 MB']);
    $this->actingAs($executive)->postJson($url, ['file' => new UploadedFile($path, 'enquiry.xlsx', null, null, true), 'sheet' => 7])
        ->assertUnprocessable()->assertJsonValidationErrors(['file' => 'not in this file']);

    // The other department's executive matches none of this department's customers or items.
    $outsider = seExecutive($other);
    seEnable($other, Feature::CSV_IMPORT);
    $this->actingAs($outsider)->postJson($url, ['file' => new UploadedFile($path, 'enquiry.xlsx', null, null, true)])
        ->assertOk()
        ->assertJsonPath('customer.saved', null)
        ->assertJsonPath('counts.item', 1);

    @unlink($path);
});

function seItemImportFile(): UploadedFile
{
    $path = XlsxFixture::make([
        'Items' => [
            ['Item name', 'Model / code', 'Item type', 'Unit', 'Price', 'GST %', 'Fixed price'],
            ['Fiber laser 3 kW', 'FLC-3015', 'Product', 'nos', 1850000, 18, 'No'],
            ['Water chiller', 'CH-3000', 'Accessory', 'nos', 99000, 18, null],
            ['Torch', 'ACC-1', 'Accessory', 'nos', 500, 18, null],
            ['Loop A', 'LOOP-A', null, null, 10, null, null],
            ['Loop B', 'LOOP-B', null, null, 10, null, null],
            ['Self', 'SELF-1', null, null, 10, null, null],
            ['Locked', 'FIX-1', null, null, 10, null, 'Yes'],
            ['Bad price', 'BAD-1', null, null, 'abc', null, null],
        ],
        'Specs' => [
            ['Item code', 'Section', 'Parameter', 'Value', 'Unit'],
            ['FLC-3015', 'Laser source', 'Laser power', '3', 'kW'],
            ['NOPE-9', 'Machine', 'Area', '1', 'm'],
        ],
        'Sub-products' => [
            ['Main code', 'Sub code or name', 'Role', 'Qty', 'Price'],
            ['FLC-3015', 'CH-3000', 'Included', 1, null],
            ['FLC-3015', 'ACC-1', 'Included', 2, null],
            ['FLC-3015', 'Fume extractor', 'Optional', 1, null],
            ['FLC-3015', 'Manual set', 'Included', 1, null],
            ['LOOP-A', 'LOOP-B', 'Included', 1, null],
            ['LOOP-B', 'LOOP-A', 'Included', 1, null],
            ['SELF-1', 'SELF-1', 'Included', 1, null],
            ['MISSING-1', 'ACC-1', 'Included', 1, null],
        ],
    ]);

    return new UploadedFile($path, 'items.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);
}

test('items import previews without saving, then imports with specs, sub-products and update as a new version', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::CSV_IMPORT);
    $extractor = seProduct($department, 'Fume extractor', 65000, 18);
    $picture = QuotationImage::create(['department_id' => $department->id, 'path' => 'quotation-images/a.png', 'width' => 1, 'height' => 1, 'size' => 3]);
    $chiller = Item::create(['department_id' => $department->id, 'name' => 'Water chiller', 'code' => 'CH-3000', 'price' => 95000, 'tax_rate' => 18, 'keywords' => 'cooling', 'image_id' => $picture->id]);
    $other = seDepartment('Other');
    Item::create(['department_id' => $other->id, 'name' => 'Torch', 'code' => 'ACC-1', 'price' => 1]);

    $preview = route('sales-executive.items.import.preview');

    $response = $this->actingAs($executive)->postJson($preview, ['file' => seItemImportFile(), 'mode' => 'skip'])
        ->assertOk()
        ->assertJsonPath('counts', ['new' => 2, 'update' => 0, 'skip' => 1, 'error' => 5])
        ->assertJsonPath('sheets.specs', 'Specs');
    expect($response->json('problems'))->toBe([
        'Specs row 3: no item "NOPE-9" in the Items sheet.',
        'Sub-products row 9: no main item "MISSING-1" in the Items sheet.',
    ]);
    $rows = collect($response->json('rows'))->keyBy('code');
    expect($rows['FLC-3015']['specs'])->toBe(1)
        ->and($rows['FLC-3015']['subs'])->toBe(4)
        ->and($rows['LOOP-A']['reasons'][0])->toContain('contain each other')
        ->and($rows['SELF-1']['reasons'])->toBe(['An item cannot be inside itself'])
        ->and($rows['FIX-1']['reasons'][0])->toContain('Only an approver')
        ->and($rows['BAD-1']['reasons'])->toBe(['The price "abc" is not a number']);

    // The preview saved nothing.
    expect(Item::query()->where('department_id', $department->id)->count())->toBe(1);

    $this->actingAs($executive)->postJson(route('sales-executive.items.import'), ['file' => seItemImportFile(), 'mode' => 'update'])
        ->assertOk()
        ->assertJsonPath('created', 2)
        ->assertJsonPath('updated', 1)
        ->assertJsonPath('errors', 5);

    $laser = Item::query()->where('department_id', $department->id)->where('code', 'FLC-3015')->with(['specRows', 'subProducts'])->firstOrFail();
    $torch = Item::query()->where('department_id', $department->id)->where('code', 'ACC-1')->firstOrFail();
    expect($laser->version)->toBe(1)
        ->and($laser->specRows->pluck('name')->all())->toBe(['Laser power'])
        ->and($laser->subProducts->map(fn ($sub) => [$sub->child_item_id, $sub->product_id, $sub->role])->all())->toBe([
            [$chiller->id, null, 'included'],
            [$torch->id, null, 'included'],
            [null, $extractor->id, 'optional'],
            [null, null, 'included'],
        ])
        ->and($laser->subProducts[3]->name)->toBe('Manual set')
        ->and($laser->subProducts[1]->quantity)->toBe(2);

    // Update: a new version from the file; what the file does not mention is kept.
    $chiller->refresh();
    expect($chiller->version)->toBe(2)
        ->and((float) $chiller->price)->toEqual(99000)
        ->and($chiller->item_type)->toBe('accessory')
        ->and($chiller->keywords)->toBe('cooling')
        ->and($chiller->image_id)->toBe($picture->id);

    // Rows with problems were not saved; the other department is untouched.
    expect(Item::query()->where('department_id', $department->id)->whereIn('code', ['LOOP-A', 'LOOP-B', 'SELF-1', 'FIX-1', 'BAD-1'])->exists())->toBeFalse()
        ->and(Item::query()->where('department_id', $other->id)->count())->toBe(1);
    expect(AuditLog::query()->where('action', 'item.imported')->where('department_id', $department->id)->exists())->toBeTrue();

    // Importing the same file again with skip changes nothing.
    $this->actingAs($executive)->postJson(route('sales-executive.items.import'), ['file' => seItemImportFile(), 'mode' => 'skip'])
        ->assertOk()
        ->assertJsonPath('created', 0)
        ->assertJsonPath('updated', 0)
        ->assertJsonPath('skipped', 3);
    expect($chiller->fresh()?->version)->toBe(2);
});

test('an approver can import a fixed-price item', function () {
    $department = seDepartment();
    seEnable($department, Feature::CSV_IMPORT);
    $admin = seExecutive($department);
    $approverRole = Role::create(['slug' => 'quotation-approver', 'name' => 'Quotation approver']);
    $approverRole->permissions()->attach(Permission::query()->where('slug', 'department_admin.quotations.approve')->value('id'));
    $admin->forceFill(['role_id' => $approverRole->id])->save();

    $rows = collect($this->actingAs($admin)->postJson(route('sales-executive.items.import.preview'), ['file' => seItemImportFile(), 'mode' => 'skip'])
        ->assertOk()->json('rows'))->keyBy('code');
    expect($rows['FIX-1']['status'])->toBe('new')
        ->and($rows['FIX-1']['reasons'])->toBe([]);
});

test('items import is feature gated, needs the right to add items and reads a csv as the items sheet', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $preview = route('sales-executive.items.import.preview');

    // Without the department's import feature.
    $this->actingAs($executive)->postJson($preview, ['file' => seItemImportFile(), 'mode' => 'skip'])->assertForbidden();
    $this->actingAs($executive)->get(route('sales-executive.items.import.sample'))->assertForbidden();
    $this->actingAs($executive)->get(route('sales-executive.items.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('abilities.import', false));

    seEnable($department, Feature::CSV_IMPORT);
    $this->actingAs($executive)->get(route('sales-executive.items.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('abilities.import', true));

    // An employee override that turns importing off wins.
    EmployeeFeaturePermission::create(['user_id' => $executive->id, 'department_id' => $department->id, 'feature_key' => Feature::CSV_IMPORT, 'enabled' => false]);
    $this->actingAs($executive)->postJson($preview, ['file' => seItemImportFile(), 'mode' => 'skip'])->assertForbidden();
    EmployeeFeaturePermission::query()->delete();

    // A CSV is the Items sheet only.
    $csv = UploadedFile::fake()->createWithContent('items.csv', "Item name,Model,Price\nTorch,ACC-1,500\nNozzle,,abc\n");
    $this->actingAs($executive)->postJson($preview, ['file' => $csv, 'mode' => 'skip'])
        ->assertOk()
        ->assertJsonPath('counts', ['new' => 1, 'update' => 0, 'skip' => 0, 'error' => 1])
        ->assertJsonPath('sheets.specs', null);

    // Bad input is refused plainly.
    $this->actingAs($executive)->postJson($preview, ['file' => UploadedFile::fake()->createWithContent('old.xls', "\xD0\xCF\x11\xE0"), 'mode' => 'skip'])
        ->assertUnprocessable()->assertJsonValidationErrors('file');
    $this->actingAs($executive)->postJson($preview, ['file' => $csv, 'mode' => 'replace'])
        ->assertUnprocessable()->assertJsonValidationErrors('mode');
    $this->actingAs($executive)->postJson($preview, ['file' => UploadedFile::fake()->createWithContent('fake.xlsx', 'not a zip'), 'mode' => 'skip'])
        ->assertUnprocessable()->assertJsonValidationErrors('file');
});

test('the sample files download as excel files the importers can read', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::CSV_IMPORT);

    foreach ([
        'sales-executive.items.import.sample' => ['Items', 'Specs', 'Sub-products'],
        'sales-executive.quotations.import-lines.sample' => ['Lines'],
    ] as $route => $sheets) {
        $response = $this->actingAs($executive)->get(route($route))->assertOk()
            ->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $path = tempnam(sys_get_temp_dir(), 'smp');
        file_put_contents($path, $response->getContent());
        $reader = XlsxReader::open($path);
        expect(array_column($reader->sheets(), 'name'))->toBe($sheets)
            ->and(count($reader->rows(0, 10, 30)))->toBe(3);
        @unlink($path);
    }

    // The item sample imports cleanly.
    $path = tempnam(sys_get_temp_dir(), 'smp').'.xlsx';
    file_put_contents($path, $this->actingAs($executive)->get(route('sales-executive.items.import.sample'))->getContent());
    $this->actingAs($executive)->postJson(route('sales-executive.items.import.preview'), ['file' => new UploadedFile($path, 'sample.xlsx', null, null, true), 'mode' => 'skip'])
        ->assertOk()
        ->assertJsonPath('counts', ['new' => 2, 'update' => 0, 'skip' => 0, 'error' => 0])
        ->assertJsonPath('problems', []);
});

test('line import can be told whether the first row holds the column names and shows an example per column', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::CSV_IMPORT);
    $url = route('sales-executive.quotations.import-lines');
    $text = "Item\tQty\tRate\nSteel bottle 1 L\t4\t250\nCap\t10\t2\n";

    // Guessed: a heading row, with the first filled value as the example.
    $this->actingAs($executive)->postJson($url, ['text' => $text])
        ->assertOk()
        ->assertJsonPath('has_header', true)
        ->assertJsonPath('columns.0.heading', 'Item')
        ->assertJsonPath('columns.0.example', 'Steel bottle 1 L')
        ->assertJsonPath('columns.2.example', '250')
        ->assertJsonCount(2, 'rows');

    // Told it has no heading row: the first row is read as a line too.
    $response = $this->actingAs($executive)->postJson($url, ['text' => $text, 'header' => false])
        ->assertOk()
        ->assertJsonPath('has_header', false)
        ->assertJsonPath('columns.0.heading', null)
        ->assertJsonPath('columns.0.example', 'Item');
    expect(collect($response->json('rows'))->pluck('row')->all())->toBe([1, 2, 3]);

    $this->actingAs($executive)->postJson($url, ['text' => $text, 'header' => 'maybe'])
        ->assertUnprocessable()->assertJsonValidationErrors('header');
});

test('line import finds the column names below a title, skips a cover sheet and lets the header row be chosen', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    seEnable($department, Feature::CSV_IMPORT);
    $url = route('sales-executive.quotations.import-lines');

    // A cover sheet first: the sheet with item columns is opened instead,
    // and the title row above the column names is not read as an item.
    $path = XlsxFixture::make([
        'Cover' => [['Enquiry from Sunrise Retail Pvt Ltd'], ['Prices are our last quote.']],
        'Items' => [
            ['Quotation request'],
            ['Item', 'Qty', 'Unit price'],
            ['Glass bottle 500 ml', 1000, 12],
            ['Ball pen, blue', 500, 8],
        ],
    ]);
    $file = new UploadedFile($path, 'request.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);

    $response = $this->actingAs($executive)->postJson($url, ['file' => $file])
        ->assertOk()
        ->assertJsonPath('sheet', 1)
        ->assertJsonPath('has_header', true)
        ->assertJsonPath('header_row', 2)
        ->assertJsonPath('header_choices.0.preview', 'Quotation request')
        ->assertJsonPath('header_choices.1.row', 2)
        ->assertJsonPath('header_choices.1.preview', 'Item · Qty · Unit price')
        ->assertJsonPath('columns.0.heading', 'Item')
        ->assertJsonPath('columns.1.field', 'quantity');
    expect(collect($response->json('rows'))->pluck('label')->all())->toBe(['Glass bottle 500 ml', 'Ball pen, blue']);

    // The cover sheet can still be opened by hand; it has no column names.
    $this->actingAs($executive)->postJson($url, ['file' => $file, 'sheet' => 0])
        ->assertOk()
        ->assertJsonPath('sheet', 0)
        ->assertJsonPath('header_row', 0);

    // Chosen by hand: row 1 as the column names, or none at all.
    $text = "Price list 2026\nItem\tQty\tRate\nCap\t10\t2\n";
    $this->actingAs($executive)->postJson($url, ['text' => $text])
        ->assertOk()->assertJsonPath('header_row', 2)->assertJsonCount(1, 'rows');
    $this->actingAs($executive)->postJson($url, ['text' => $text, 'header_row' => 0])
        ->assertOk()->assertJsonPath('has_header', false)->assertJsonCount(3, 'rows');
    $this->actingAs($executive)->postJson($url, ['text' => $text, 'header_row' => 1])
        ->assertOk()->assertJsonPath('header_row', 1)->assertJsonPath('columns.0.heading', 'Price list 2026')->assertJsonCount(2, 'rows');
    $this->actingAs($executive)->postJson($url, ['text' => $text, 'header_row' => 11])
        ->assertUnprocessable()->assertJsonValidationErrors('header_row');
});

test('delete all drafts removes only this department\'s drafts matching the list, after the count is confirmed', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $colleague = seExecutive($department);
    $customer = seCustomer($department);

    $mine = seQuotation($department, $customer);
    $mine->forceFill(['created_by' => $executive->id, 'title' => 'Pump order'])->save();
    $theirs = seQuotation($department, $customer);
    $theirs->forceFill(['created_by' => $colleague->id])->save();
    $pending = seQuotation($department, $customer, Quotation::STATUS_PENDING_APPROVAL);
    $sent = seQuotation($department, $customer, Quotation::STATUS_SENT);
    $other = seDepartment('Other');
    $foreign = seQuotation($other, seCustomer($other));

    $this->actingAs($executive)->get(route('sales-executive.quotations.index'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('drafts.deletable', 2)
            ->where('drafts.others', 1)
            ->where('abilities.deleteDrafts', true));

    // A status other than Draft or Expired leaves nothing to delete.
    $this->actingAs($executive)->get(route('sales-executive.quotations.index', ['status' => 'sent']))
        ->assertInertia(fn ($page) => $page->where('drafts.deletable', 0));

    $url = route('sales-executive.quotations.drafts.destroy');

    // The count shown must still match.
    $this->actingAs($executive)->post($url, ['expected' => 5])->assertSessionHasErrors('expected');
    $this->actingAs($executive)->post($url, [])->assertSessionHasErrors('expected');
    expect(Quotation::query()->count())->toBe(5);

    // Filtered by search: only the matching draft goes.
    $this->actingAs($executive)->post($url, ['expected' => 1, 'search' => 'Pump'])
        ->assertRedirect(route('sales-executive.quotations.index', ['search' => 'Pump']));
    expect(Quotation::find($mine->id))->toBeNull()
        ->and(Quotation::find($theirs->id))->not->toBeNull();

    $this->actingAs($executive)->post($url, ['expected' => 1])->assertRedirect();
    expect(Quotation::find($theirs->id))->toBeNull()
        ->and(Quotation::find($pending->id))->not->toBeNull()
        ->and(Quotation::find($sent->id))->not->toBeNull()
        ->and(Quotation::find($foreign->id))->not->toBeNull();

    $this->assertDatabaseHas('audit_logs', ['action' => 'quotation.drafts_deleted', 'department_id' => $department->id]);

    // Nothing left to delete.
    $this->actingAs($executive)->post($url, ['expected' => 1])->assertSessionHasErrors('expected');
});

test('annexure pages are kept for the own department only and print after the quotation', function () {
    $department = seDepartment('Annexure');
    $executive = seExecutive($department);
    $customer = seCustomer($department);
    $product = seProduct($department);
    $other = seDepartment('Elsewhere');
    $own = seUploadDesignPage($executive);
    $foreign = seUploadDesignPage(seExecutive($other));

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [['product_id' => $product->id, 'quantity' => 1]],
        'annexure' => [$own->id, $foreign->id],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->where('department_id', $department->id)->latest('id')->firstOrFail();
    expect($quotation->annexure)->toBe([$own->id])
        ->and($quotation->usesImage($own->id))->toBeTrue()
        ->and($quotation->usesImage($foreign->id))->toBeFalse();
    $this->actingAs($executive)->get(route('sales-executive.quotations.show', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->has('quotation.annexure_urls', 1));
});

test('the annexure library is shared inside a department and only the owner or admin deletes', function () {
    $department = seDepartment('Library');
    $author = seExecutive($department);
    $colleague = seExecutive($department);
    $outsider = seExecutive(seDepartment('Elsewhere'));
    $page = seUploadDesignPage($author);
    $foreign = seUploadDesignPage($outsider);

    $this->actingAs($author)->post(route('sales-executive.annexures.store'), ['name' => 'Warranty policy', 'pages' => [$page->id, $foreign->id]])->assertSessionHasNoErrors();
    $annexure = Annexure::query()->sole();
    expect($annexure->pages)->toBe([$page->id]);
    $this->actingAs($author)->post(route('sales-executive.annexures.store'), ['name' => 'Warranty policy', 'pages' => [$page->id]])->assertSessionHasErrors('name');

    $this->actingAs($colleague)->getJson(route('sales-executive.annexures.list'))->assertOk()->assertJsonPath('annexures.0.name', 'Warranty policy')->assertJsonPath('annexures.0.can_delete', false);
    $this->actingAs($outsider)->getJson(route('sales-executive.annexures.list'))->assertOk()->assertJsonCount(0, 'annexures');
    $this->actingAs($colleague)->delete(route('sales-executive.annexures.destroy', $annexure))->assertForbidden();
    $this->actingAs($author)->delete(route('sales-executive.annexures.destroy', $annexure))->assertRedirect();
    expect(Annexure::query()->count())->toBe(0);
});

test('a salesman logo stays on their new quotations until changed and never touches earlier ones', function () {
    Storage::fake(QuotationImage::DISK);
    $department = seDepartment();
    $executive = seExecutive($department);
    $colleague = seExecutive($department);
    Storage::disk(QuotationImage::DISK)->put('quotation-images/logo.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='));
    $logo = QuotationImage::create(['department_id' => $department->id, 'uploaded_by' => $executive->id, 'path' => 'quotation-images/logo.png', 'width' => 1, 'height' => 1, 'size' => 1]);

    // Someone else's picture cannot become my logo.
    $this->actingAs($colleague)->putJson(route('sales-executive.quotation-profile.logo'), ['logo_image_id' => $logo->id])->assertUnprocessable();
    $this->actingAs($executive)->putJson(route('sales-executive.quotation-profile.logo'), ['logo_image_id' => $logo->id])->assertOk();

    $this->actingAs($executive)->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('from.logo_url', route('sales-executive.quotation-images.show', $logo->id)));

    $customer = seCustomer($department);
    $product = seProduct($department);
    $payload = ['customer_id' => $customer->id, 'currency' => 'USD', 'issue_date' => now()->toDateString(), 'items' => [['product_id' => $product->id, 'quantity' => 1]]];
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload)->assertSessionHasNoErrors();
    $first = Quotation::latest('id')->firstOrFail();

    expect($first->logoImageId())->toBe($logo->id)
        ->and($first->usesImage($logo->id))->toBeTrue()
        ->and(view('pdf.quotation', ['quotation' => $first, 'company' => app(CompanyProfile::class)->get(), 'department' => $department, 'generatedAt' => now()])->render())
        ->toContain('class="logo" src="data:image/png');

    // Back to the company logo: new quotations follow, the earlier one keeps its copy.
    $this->actingAs($executive)->putJson(route('sales-executive.quotation-profile.logo'), ['logo_image_id' => null])->assertOk();
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), $payload)->assertSessionHasNoErrors();

    expect(Quotation::latest('id')->firstOrFail()->logoImageId())->toBeNull()
        ->and($first->refresh()->logoImageId())->toBe($logo->id);
});

// ---------------- Submit for approval needs a complete quotation ----------------

test('submit for approval refuses a quotation without any customer', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $approver = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $quotation = seQuotation($department, seCustomer($department));
    $quotation->forceFill(['customer_id' => null])->save();

    $this->actingAs($executive)
        ->post("/sales-executive/quotations/{$quotation->id}/submit", ['approver_id' => $approver->id])
        ->assertSessionHasErrors(['quotation' => 'Before submitting for approval, choose the customer. Use Edit to finish the quotation.']);

    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_DRAFT)
        ->and(AuditLog::query()->where('action', 'quotation.submitted')->count())->toBe(0);
});

test('a customer typed onto the quotation is enough to submit for approval', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $approver = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $product = seProduct($department);

    // Typed, not saved to Customers: the quotation keeps only the snapshot.
    $response = $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => '',
        'new_customer' => ['name' => 'Walk-in Buyer', 'phone' => '+91 98765 43210'],
        'issue_date' => now()->toDateString(),
        'submit' => true,
        'items' => [['product_id' => $product->id, 'quantity' => 1, 'discount_percent' => 0]],
    ]);

    $quotation = Quotation::query()->latest('id')->firstOrFail();
    expect($quotation->customer_id)->toBeNull()
        ->and($quotation->customer_name)->toBe('Walk-in Buyer');
    $response->assertRedirect(route('sales-executive.quotations.show', ['quotation' => $quotation, 'submit' => 1]));

    $this->actingAs($executive)
        ->post("/sales-executive/quotations/{$quotation->id}/submit", ['approver_id' => $approver->id])
        ->assertSessionHasNoErrors();
    expect($quotation->refresh()->status)->toBe(Quotation::STATUS_PENDING_APPROVAL);
});

// ---------------- Background PDF download ----------------

test('download pdf runs in the background and hands the file over once', function () {
    Storage::fake('local');
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department));

    // The sync test queue renders at once; a real worker does it in the background.
    $start = $this->actingAs($executive)
        ->postJson("/sales-executive/quotations/{$quotation->id}/pdf/export")
        ->assertStatus(202)
        ->assertJsonPath('status', 'ready');
    $export = $start->json('export');

    $this->actingAs($executive)
        ->getJson("/sales-executive/quotations/{$quotation->id}/pdf/export?export={$export}")
        ->assertOk()
        ->assertJsonPath('download_url', "/sales-executive/quotations/{$quotation->id}/pdf/export/download?export={$export}");

    $download = $this->actingAs($executive)
        ->get("/sales-executive/quotations/{$quotation->id}/pdf/export/download?export={$export}")
        ->assertOk()
        ->assertHeader('Content-Type', 'application/pdf')
        ->assertDownload("quotation-{$quotation->quotation_number}.pdf");
    expect(file_get_contents($download->baseResponse->getFile()->getPathname()))->toStartWith('%PDF');
    expect(AuditLog::query()->where('action', 'quotation.pdf_downloaded')->count())->toBe(1);

    // Handed over once: the same export cannot be fetched again.
    $this->actingAs($executive)
        ->get("/sales-executive/quotations/{$quotation->id}/pdf/export/download?export={$export}")
        ->assertNotFound();
});

test('a background pdf belongs to the person who asked for it', function () {
    Storage::fake('local');
    $department = seDepartment();
    $owner = seExecutive($department);
    $colleague = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department));
    $other = seQuotation($department, seCustomer($department, 'Other Co'));

    $export = $this->actingAs($owner)
        ->postJson("/sales-executive/quotations/{$quotation->id}/pdf/export")
        ->json('export');

    $this->actingAs($colleague)->getJson("/sales-executive/quotations/{$quotation->id}/pdf/export?export={$export}")->assertNotFound();
    $this->actingAs($colleague)->get("/sales-executive/quotations/{$quotation->id}/pdf/export/download?export={$export}")->assertNotFound();
    // Nor under another quotation's address, nor with a made-up id.
    $this->actingAs($owner)->get("/sales-executive/quotations/{$other->id}/pdf/export/download?export={$export}")->assertNotFound();
    $this->actingAs($owner)->getJson("/sales-executive/quotations/{$quotation->id}/pdf/export?export=../../etc/passwd")->assertNotFound();
});

test('a queued pdf can be cancelled and the worker then skips it', function () {
    Storage::fake('local');
    Queue::fake();
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department));

    $export = $this->actingAs($executive)
        ->postJson("/sales-executive/quotations/{$quotation->id}/pdf/export")
        ->assertStatus(202)
        ->assertJsonPath('status', 'queued')
        ->assertJsonPath('download_url', null)
        ->json('export');
    Queue::assertPushed(RenderQuotationPdf::class, fn ($job) => $job->exportId === $export);

    $this->actingAs($executive)
        ->deleteJson("/sales-executive/quotations/{$quotation->id}/pdf/export?export={$export}")
        ->assertOk();

    app(RenderQuotationPdf::class, ['exportId' => $export])->handle(
        app(QuotationPdfExports::class),
        app(QuotationPdfRenderer::class),
    );

    expect(Storage::disk('local')->files('pdf-exports'))->toBe([]);
    $this->actingAs($executive)->getJson("/sales-executive/quotations/{$quotation->id}/pdf/export?export={$export}")->assertNotFound();
});

test('a background pdf whose quotation disappeared is reported as failed', function () {
    Queue::fake();
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department));
    $exports = app(QuotationPdfExports::class);
    $export = $exports->start($quotation->id, $executive->id, $department->id);

    $quotation->forceFill(['department_id' => seDepartment('Moved')->id])->save();
    (new RenderQuotationPdf($export))->handle($exports, app(QuotationPdfRenderer::class));

    expect($exports->find($export)['status'] ?? null)->toBe(QuotationPdfExports::FAILED);
});

test('a background pdf is rendered once even when the queue worker and the spawned process both pick it up', function () {
    Storage::fake('local');
    Queue::fake();
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department));
    $exports = app(QuotationPdfExports::class);
    $export = $exports->start($quotation->id, $executive->id, $department->id);

    expect($exports->claim($export))->toBeTrue()
        ->and($exports->claim($export))->toBeFalse()
        ->and($exports->find($export)['status'] ?? null)->toBe(QuotationPdfExports::RENDERING);

    // A second runner arriving after the claim leaves the export alone.
    (new RenderQuotationPdf($export))->handle($exports, app(QuotationPdfRenderer::class));
    expect($exports->find($export)['status'] ?? null)->toBe(QuotationPdfExports::RENDERING)
        ->and(Storage::disk('local')->files('pdf-exports'))->toBe([]);
});

test('the hidden render command builds a queued pdf', function () {
    Storage::fake('local');
    Queue::fake();
    $department = seDepartment();
    $executive = seExecutive($department);
    $quotation = seQuotation($department, seCustomer($department));
    $exports = app(QuotationPdfExports::class);
    $export = $exports->start($quotation->id, $executive->id, $department->id);

    $this->artisan('quotations:render-pdf-export', ['export' => $export])->assertSuccessful();

    expect($exports->find($export)['status'] ?? null)->toBe(QuotationPdfExports::READY)
        ->and(Storage::disk('local')->files('pdf-exports'))->toHaveCount(1);
});

test('the gst can be shown as cgst and sgst or igst without changing the amounts', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'gst_split' => Quotation::GST_INTRA,
        'items' => [seCustomLine(['name' => 'Website', 'quantity' => 1, 'unit_price' => '100.05', 'tax_rate' => '18'])],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->with('items')->sole();
    expect($quotation->gst_split)->toBe('intra')
        ->and((float) $quotation->tax_total)->toBe(18.01)
        ->and((float) $quotation->total)->toBe(118.06);

    // Half each, the odd paisa on SGST: they add up to the tax exactly.
    $lines = collect($quotation->gstLines());
    expect($lines->pluck('label')->all())->toBe(['CGST', 'SGST'])
        ->and(round($lines->sum('amount'), 2))->toBe(18.01)
        ->and($quotation->gstRateText(18))->toBe('9.00% + 9.00%');

    $render = fn (): string => view('pdf.quotation', [
        'quotation' => $quotation->fresh(['items']),
        'company' => app(CompanyProfile::class)->get(),
        'department' => $department,
        'generatedAt' => now(),
    ])->render();
    // A column each for CGST and SGST (rate over amount), and a GST summary.
    expect($render())->toContain('<th class="num">CGST</th><th class="num">SGST</th>')
        ->toContain('GST summary')->toContain('9.00%')->toContain('>CGST<')->not->toContain('>IGST<')
        ->and($quotation->gstSummary())->toBe([['rate' => 18.0, 'taxable' => 100.05, 'tax' => 18.01, 'cgst' => 9.01, 'sgst' => 9.0]]);

    $this->actingAs($executive)->get(route('sales-executive.quotations.edit', $quotation))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.gst_split', 'intra'));

    // Another state: IGST, same total.
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'gst_split' => Quotation::GST_INTER,
        'items' => [seCustomLine(['name' => 'Website', 'quantity' => 1, 'unit_price' => '100.05', 'tax_rate' => '18'])],
    ])->assertSessionHasNoErrors();
    $quotation->refresh();
    expect($quotation->gst_split)->toBe('inter')
        ->and((float) $quotation->total)->toBe(118.06)
        ->and($quotation->gstLines())->toBe([['key' => 't.igst', 'label' => 'IGST', 'amount' => 18.01]])
        ->and($render())->toContain('>IGST<')->toContain('GST summary')->not->toContain('>CGST<');

    QuotationLink::create(['quotation_id' => $quotation->id, 'token' => hash('sha256', 'gst-link'), 'expires_at' => now()->addDays(15)]);
    auth()->logout();
    $this->get('/q/gst-link')->assertInertia(fn (AssertableInertia $page) => $page->where('quotation.gst_split', 'inter'));

    // Switched off (or never set): one Tax line, as before.
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine(['name' => 'Website', 'quantity' => 1, 'unit_price' => '100.05', 'tax_rate' => '18'])],
    ])->assertSessionHasNoErrors();
    expect($quotation->refresh()->gst_split)->toBeNull()
        ->and($quotation->gstLines())->toBe([])
        ->and($quotation->gstSummary())->toBe([])
        ->and($render())->toContain('<td>Tax</td>')->not->toContain('CGST')->not->toContain('IGST')->not->toContain('GST summary');

    // Only the two known values.
    $this->actingAs($executive)->put(route('sales-executive.quotations.update', $quotation), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'gst_split' => 'vat',
        'items' => [seCustomLine()],
    ])->assertSessionHasErrors('gst_split');
});

test('a department admin sets the company details and the state follows the gst number', function () {
    $department = seDepartment('Laser');
    $admin = seExecutive($department, Role::DEPARTMENT_ADMIN);
    $sales = seExecutive($department);
    $other = seDepartment('Other');

    $this->actingAs($admin)->get('/department-admin/company')->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page->component('department-admin/company')
            ->where('company.company_state', '')
            ->where('effectiveState', null)
            ->has('states', 36));

    // Left empty, the state comes from the GSTIN's first two digits.
    $this->actingAs($admin)->put('/department-admin/company', [
        'company_name' => ' Laser Works ',
        'company_address' => 'Ahmedabad',
        'company_gst' => '24abcde1234f1z5',
        'company_state' => '',
    ])->assertSessionHasNoErrors();
    $department->refresh();
    expect($department->company_name)->toBe('Laser Works')
        ->and($department->company_gst)->toBe('24ABCDE1234F1Z5')
        ->and($department->company_state)->toBe('24')
        ->and(app(CompanyProfile::class)->get($department))->toMatchArray(['name' => 'Laser Works', 'state' => '24'])
        ->and($other->refresh()->company_state)->toBeNull();

    // A state that contradicts the GSTIN, a bad GSTIN, an unknown state.
    $this->actingAs($admin)->put('/department-admin/company', ['company_gst' => '24ABCDE1234F1Z5', 'company_state' => '27'])
        ->assertSessionHasErrors('company_state');
    $this->actingAs($admin)->put('/department-admin/company', ['company_gst' => 'GST123'])->assertSessionHasErrors('company_gst');
    $this->actingAs($admin)->put('/department-admin/company', ['company_state' => '99'])->assertSessionHasErrors('company_state');
    expect($department->refresh()->company_state)->toBe('24');

    // Only a department admin.
    $this->actingAs($sales)->get('/department-admin/company')->assertForbidden();
    $this->actingAs($sales)->put('/department-admin/company', ['company_state' => '27'])->assertForbidden();
    expect($department->refresh()->company_state)->toBe('24');
});

test('a new quotation splits the gst by the company and customer states', function () {
    $department = seDepartment('Laser');
    $department->forceFill(['company_name' => 'Laser Works', 'company_state' => '24'])->save();
    $executive = seExecutive($department);
    $store = function (Customer $customer, array $extra = []) use ($executive): Quotation {
        $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
            'customer_id' => $customer->id,
            'issue_date' => now()->toDateString(),
            'items' => [seCustomLine(['quantity' => 1, 'unit_price' => '100', 'tax_rate' => '18'])],
            ...$extra,
        ])->assertSessionHasNoErrors();

        return Quotation::query()->latest('id')->firstOrFail();
    };

    // The state is saved by its standard name ("gj" → Gujarat).
    $gujarat = seCustomer($department, 'Ahmedabad Buyer');
    $gujarat->update(['state' => 'gj']);
    expect($gujarat->refresh()->state)->toBe('Gujarat');

    $mumbai = seCustomer($department, 'Mumbai Buyer');
    $mumbai->update(['state' => 'Maharashtra']);
    $dubai = seCustomer($department, 'Dubai Buyer');
    $dubai->update(['state' => 'Dubai', 'country' => 'UAE']);
    $byGstin = seCustomer($department, 'GSTIN Buyer');
    $byGstin->update(['tax_number' => '24PQRSX9876K1Z2']);
    $unknown = seCustomer($department, 'Unknown Buyer');

    expect($dubai->refresh()->state)->toBe('Dubai')
        ->and($store($gujarat)->gst_split)->toBe(Quotation::GST_INTRA)
        ->and($store($mumbai)->gst_split)->toBe(Quotation::GST_INTER)
        ->and($store($dubai)->gst_split)->toBe(Quotation::GST_INTER)
        ->and($store($byGstin)->gst_split)->toBe(Quotation::GST_INTRA)
        ->and($store($unknown)->gst_split)->toBeNull()
        // The form's own choice (or one Tax line) wins.
        ->and($store($gujarat, ['gst_split' => null])->gst_split)->toBeNull()
        ->and($store($mumbai, ['gst_split' => Quotation::GST_INTRA])->gst_split)->toBe(Quotation::GST_INTRA);

    // The company's state is copied onto the quotation: a later change
    // does not alter it.
    $first = Quotation::query()->oldest('id')->firstOrFail();
    $department->forceFill(['company_state' => '27'])->save();
    expect($first->refresh()->fromDetails(app(CompanyProfile::class)->get($department->refresh())))
        ->toMatchArray(['company_state' => '24', 'company_state_name' => 'Gujarat'])
        ->and($first->gst_split)->toBe(Quotation::GST_INTRA);

    // The create page has what the form needs to do the same.
    $this->actingAs($executive)->get(route('sales-executive.quotations.create'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('from.company_state', '27')->has('states', 36));
});

test('a salesman profile state wins over the department and blank company fields inherit it', function () {
    $department = seDepartment('Laser');
    $department->forceFill(['company_name' => 'Laser Works', 'company_address' => 'Ahmedabad', 'company_state' => '24'])->save();
    $executive = seExecutive($department);

    $this->actingAs($executive)->get(route('sales-executive.quotation-profile'))
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('departmentCompany.company_name', 'Laser Works')
            ->where('departmentCompany.company_state_name', 'Gujarat')
            ->where('missing', fn ($missing) => ! collect($missing)->contains('Company name') && ! collect($missing)->contains('Company address')));

    $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), ['company_state' => '99'])
        ->assertSessionHasErrors('company_state');
    $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), ['company_state' => '27'])
        ->assertSessionHasNoErrors();

    $mumbai = seCustomer($department, 'Mumbai Buyer');
    $mumbai->update(['state' => 'Maharashtra']);
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $mumbai->id,
        'issue_date' => now()->toDateString(),
        'items' => [seCustomLine(['quantity' => 1])],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->sole();
    expect($quotation->gst_split)->toBe(Quotation::GST_INTRA)
        ->and($quotation->fromDetails(app(CompanyProfile::class)->get($department)))
        ->toMatchArray(['company_name' => 'Laser Works', 'company_state' => '27']);
});

test('the logo is set on the quotation profile and empty means the department logo', function () {
    $department = seDepartment('Laser');
    $executive = seExecutive($department);
    $colleague = seExecutive($department);
    $own = QuotationImage::create(['department_id' => $department->id, 'uploaded_by' => $executive->id, 'path' => 'quotation-images/l.png', 'width' => 1, 'height' => 1, 'size' => 3]);
    $theirs = QuotationImage::create(['department_id' => $department->id, 'uploaded_by' => $colleague->id, 'path' => 'quotation-images/t.png', 'width' => 1, 'height' => 1, 'size' => 3]);
    $save = fn (mixed $logo) => $this->actingAs($executive)->put(route('sales-executive.quotation-profile.update'), ['display_name' => 'Sam', 'logo_image_id' => $logo]);

    $save($theirs->id)->assertSessionHasErrors('logo_image_id');
    $save($own->id)->assertSessionHasNoErrors();
    $this->actingAs($executive)->get(route('sales-executive.quotation-profile'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('profile.logo_image_id', $own->id)->has('departmentLogoUrl'));

    $save('')->assertSessionHasNoErrors();
    $this->actingAs($executive)->get(route('sales-executive.quotation-profile'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('profile.logo_image_id', null)->where('profile.logo_url', null));
});

test('the gst summary adds up each line split and matches the totals', function () {
    $department = seDepartment();
    $executive = seExecutive($department);
    $customer = seCustomer($department);

    // Two lines at 18% whose halves each round up, and one at 5%.
    $this->actingAs($executive)->post(route('sales-executive.quotations.store'), [
        'customer_id' => $customer->id,
        'issue_date' => now()->toDateString(),
        'gst_split' => Quotation::GST_INTRA,
        'items' => [
            seCustomLine(['name' => 'A', 'quantity' => 1, 'unit_price' => '100.05', 'tax_rate' => '18']),
            seCustomLine(['name' => 'B', 'quantity' => 1, 'unit_price' => '100.05', 'tax_rate' => '18']),
            seCustomLine(['name' => 'C', 'quantity' => 1, 'unit_price' => '10', 'tax_rate' => '5']),
        ],
    ])->assertSessionHasNoErrors();

    $quotation = Quotation::query()->with(['items', 'additionalCharges'])->sole();
    $summary = $quotation->gstSummary();
    expect(array_column($summary, 'rate'))->toBe([5.0, 18.0])
        ->and($summary[1])->toMatchArray(['taxable' => 200.1, 'tax' => 36.02, 'cgst' => 18.02, 'sgst' => 18.0])
        ->and($summary[0])->toMatchArray(['taxable' => 10.0, 'tax' => 0.5, 'cgst' => 0.25, 'sgst' => 0.25]);

    // The totals show the same CGST and SGST as the summary, and add up to the tax.
    $lines = collect($quotation->gstLines())->pluck('amount', 'label');
    expect($lines['CGST'])->toBe(18.27)
        ->and($lines['SGST'])->toBe(18.25)
        ->and(round($lines->sum(), 2))->toBe(round((float) $quotation->tax_total, 2));
});
