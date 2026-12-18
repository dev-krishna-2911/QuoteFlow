<?php

use App\Models\Annexure;
use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\FeatureEntitlement;
use App\Models\Item;
use App\Models\Lead;
use App\Models\Product;
use App\Models\Quotation;
use App\Models\QuotationFollowUp;
use App\Models\QuotationImage;
use App\Models\QuotationLayout;
use App\Models\QuotationLink;
use App\Models\Role;
use App\Models\SpecField;
use App\Models\SpecFieldValue;
use App\Models\SpecTemplate;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;

uses(RefreshDatabase::class);

function secUser(?string $slug = null, ?Department $department = null): User
{
    $user = User::factory()->create(['email_verified_at' => now()]);
    $user->forceFill(['status' => User::STATUS_ACTIVE])->save();
    if ($slug !== null && $department !== null) {
        secJoin($user, $slug, $department);
    }

    return $user;
}

function secJoin(User $user, string $slug, Department $department): void
{
    $role = Role::firstOrCreate(['slug' => $slug], ['name' => $slug]);
    DepartmentMembership::query()->create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $role->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);
}

function secDepartment(string $name): Department
{
    $department = Department::create(['name' => $name, 'status' => Department::STATUS_ACTIVE]);
    foreach (Feature::mvpKeys() as $key) {
        if ($key !== Feature::DEPARTMENT_ACTIVE) {
            FeatureEntitlement::query()->create(['department_id' => $department->id, 'feature' => $key, 'enabled' => true]);
        }
    }

    return $department;
}

/** One record of every kind that a URL can point at, all owned by one department. */
function secRecords(Department $department, User $owner): array
{
    $d = ['department_id' => $department->id];
    $customer = Customer::query()->forceCreate($d + ['name' => 'Secret customer']);
    $quotation = Quotation::query()->forceCreate($d + ['customer_id' => $customer->id, 'created_by' => $owner->id, 'quotation_number' => 'QTN-SECRET', 'title' => 'Secret', 'status' => 'draft', 'issue_date' => now()]);
    $field = SpecField::query()->forceCreate($d + ['name' => 'Power']);

    return [
        'quotation' => $quotation,
        'link' => QuotationLink::query()->forceCreate(['quotation_id' => $quotation->id, 'token' => hash('sha256', 'x'), 'expires_at' => now()->addDay()]),
        'image' => QuotationImage::query()->forceCreate($d + ['path' => 'x.png', 'width' => 1, 'height' => 1, 'size' => 1]),
        'customer' => $customer,
        'annexure' => Annexure::query()->forceCreate($d + ['name' => 'Secret annexure', 'pages' => [1]]),
        'item' => Item::query()->forceCreate($d + ['name' => 'Secret item', 'item_type' => 'product', 'price' => 1, 'tax_rate' => 0]),
        'template' => SpecTemplate::query()->forceCreate($d + ['name' => 'T']),
        'field' => $field,
        'value' => SpecFieldValue::query()->forceCreate(['spec_field_id' => $field->id, 'value' => '1kW']),
        'layout' => QuotationLayout::query()->forceCreate($d + ['title' => 'L', 'heading' => 'H', 'accent_color' => '#000000', 'sections' => [], 'columns' => [], 'options' => []]),
        'lead' => Lead::query()->forceCreate($d + ['customer_id' => $customer->id, 'requirement' => 'r', 'source' => 'phone', 'status' => 'new', 'priority' => 'normal']),
        'followUp' => QuotationFollowUp::query()->forceCreate($d + ['quotation_id' => $quotation->id, 'note' => 'n', 'follow_up_at' => now(), 'type' => 'call', 'status' => 'pending']),
        'product' => Product::query()->forceCreate($d + ['name' => 'P']),
        'employee' => $owner,
    ];
}

test('no address with a record id works across departments', function () {
    $own = secDepartment('Own');
    $other = secDepartment('Other');
    $sales = secUser(Role::SALES_EXECUTIVE, $own);
    $admin = secUser(Role::DEPARTMENT_ADMIN, $own);
    $victim = secUser(Role::SALES_EXECUTIVE, $other);
    $records = secRecords($other, $victim);
    $before = collect($records)->map(fn ($record) => $record->fresh()?->getAttributes())->all();

    $leaks = [];
    $checked = 0;
    foreach (Route::getRoutes() as $route) {
        $name = (string) $route->getName();
        if (! str_contains($route->uri(), '{') || ! preg_match('/^(sales-executive|department-admin)\./', $name)) {
            continue;
        }

        $uri = '/'.preg_replace_callback('/\{(\w+)\}/', function (array $match) use ($records): string {
            expect($records)->toHaveKey($match[1]);

            return (string) $records[$match[1]]->getKey();
        }, $route->uri());
        $method = $route->methods()[0];
        foreach (['sales' => $sales, 'admin' => $admin] as $who => $user) {
            $status = $this->actingAs($user)->json($method, $uri)->status();
            $checked++;
            if (! in_array($status, [403, 404], true)) {
                $leaks[] = "{$who} {$method} {$route->uri()} -> {$status}";
            }
        }
    }

    expect($checked)->toBeGreaterThan(100)->and($leaks)->toBe([])
        ->and(collect($records)->map(fn ($record) => $record->fresh()?->getAttributes())->all())->toBe($before);
});

test('an admin cannot take over an account that also works elsewhere', function (string $elsewhere) {
    $own = secDepartment('Own');
    $admin = secUser(Role::DEPARTMENT_ADMIN, $own);
    $shared = secUser(Role::SALES_EXECUTIVE, $own);
    secJoin($shared, $elsewhere, secDepartment('Other'));
    $email = $shared->email;

    $this->actingAs($admin)->put("/department-admin/employees/{$shared->id}", ['name' => 'x', 'email' => 'attacker@example.com'])->assertForbidden();
    $this->actingAs($admin)->post("/department-admin/employees/{$shared->id}/deactivate")->assertForbidden();

    expect($shared->fresh()->email)->toBe($email)->and($shared->fresh()->status)->toBe(User::STATUS_ACTIVE);
})->with([Role::SALES_EXECUTIVE, Role::DEPARTMENT_ADMIN]);

test('the employee export cannot carry spreadsheet formulas', function () {
    $own = secDepartment('Own');
    $admin = secUser(Role::DEPARTMENT_ADMIN, $own);
    $employee = secUser(Role::SALES_EXECUTIVE, $own);
    $employee->forceFill(['name' => '=HYPERLINK("http://evil","x")'])->save();

    $csv = $this->actingAs($admin)->get('/department-admin/employees/export')->assertOk()->streamedContent();

    expect($csv)->toContain("'=HYPERLINK");
});

test('a department admin cannot lift a Super Admin block', function () {
    $own = secDepartment('Own');
    $admin = secUser(Role::DEPARTMENT_ADMIN, $own);
    $employee = secUser(Role::SALES_EXECUTIVE, $own);
    $super = secUser();
    $super->forceFill(['role_id' => Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin'])->id])->save();
    $this->actingAs($super)->putJson("/super-admin/features/employees/{$employee->id}", ['feature' => Feature::CSV_EXPORT, 'enabled' => false, 'department_id' => $own->id])->assertSuccessful();
    $url = "/department-admin/employees/{$employee->id}/permissions";

    $this->actingAs($admin)->putJson($url, ['feature' => Feature::CSV_EXPORT, 'allowed' => false])->assertForbidden();
    $this->actingAs($admin)->putJson($url, ['feature' => Feature::CSV_EXPORT, 'allowed' => true])->assertForbidden();
});

test('a deactivated account loses every module', function () {
    $own = secDepartment('Own');

    foreach ([Role::SALES_EXECUTIVE => '/sales-executive/customers', Role::DEPARTMENT_ADMIN => '/department-admin/reports'] as $slug => $url) {
        $user = secUser($slug, $own);
        $user->forceFill(['status' => User::STATUS_INACTIVE])->save();

        // Signed out on the spot rather than shown a 403 with no way to log out.
        $this->actingAs($user)->get($url)->assertRedirect(route('login'));
        $this->assertGuest();
    }
});

test('pages carry the protective headers', function () {
    $response = $this->get('/login')
        ->assertHeader('X-Frame-Options', 'SAMEORIGIN')
        ->assertHeader('X-Content-Type-Options', 'nosniff');

    expect($response->headers->get('Referrer-Policy'))->toBe('strict-origin-when-cross-origin');
    $this->get('/q/nothing')->assertHeader('Referrer-Policy', 'no-referrer');
});
