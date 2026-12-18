<?php

use App\Http\Responses\LoginResponse;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Testing\TestResponse;
use Inertia\Support\SessionKey;
use Laravel\Passkeys\Contracts\PasskeyLoginResponse;

/*
 * Login and logout across the three modules: Super Admin, Department Admin
 * and Sales Executive (employee). Helper names are prefixed `lh` because
 * SessionLifetimeTest.php already declares sl* helpers globally.
 */

function lhUser(string $role = '', ?Department $department = null): User
{
    $user = User::factory()->create([
        'password' => Hash::make('password'),
        'status' => User::STATUS_ACTIVE,
        'email_verified_at' => now(),
    ]);

    if ($role === Role::SUPER_ADMIN) {
        $r = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);
        $user->forceFill(['role_id' => $r->id])->save();
    } elseif ($role !== '') {
        lhMembership($user, $role, $department);
    }

    return $user->refresh();
}

function lhMembership(User $user, string $role, ?Department $department = null): DepartmentMembership
{
    $r = Role::firstOrCreate(['slug' => $role], ['name' => ucwords(str_replace('_', ' ', $role))]);
    $department ??= Department::create(['name' => 'Sales '.uniqid(), 'status' => Department::STATUS_ACTIVE]);

    return DepartmentMembership::create([
        'user_id' => $user->id,
        'department_id' => $department->id,
        'role_id' => $r->id,
        'status' => DepartmentMembership::STATUS_ACTIVE,
    ]);
}

/** @return array<string, array{0: string, 1: string}> role => [role slug, dashboard route] */
function lhRoles(): array
{
    return [
        'super admin' => [Role::SUPER_ADMIN, 'super-admin.dashboard'],
        'department admin' => [Role::DEPARTMENT_ADMIN, 'department-admin.dashboard'],
        'sales executive' => [Role::SALES_EXECUTIVE, 'sales-executive.dashboard'],
    ];
}

function lhLogin(object $test, User $user, bool $remember = false): TestResponse
{
    return $test->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
        'remember' => $remember ? 'on' : '0',
    ]);
}

/** Turn real CSRF checking back on (Laravel skips it under unit tests). */
function lhEnforceCsrf(): void
{
    app()->bind(PreventRequestForgery::class, fn ($app) => new class($app, $app['encrypter']) extends PreventRequestForgery
    {
        protected function runningUnitTests()
        {
            return false;
        }
    });
}

// ---------- login lands on the right module ----------

test('login sends each role to its own dashboard', function (string $role, string $dashboard) {
    $user = lhUser($role);

    lhLogin($this, $user)->assertRedirect(route($dashboard));

    $this->assertAuthenticatedAs($user);
    $this->get(route($dashboard))->assertOk();
})->with(lhRoles());

test('login email is case-insensitive and trimmed', function () {
    $user = lhUser(Role::SALES_EXECUTIVE);

    $this->post(route('login.store'), [
        'email' => '  '.strtoupper($user->email).'  ',
        'password' => 'password',
    ])->assertRedirect(route('sales-executive.dashboard'));

    $this->assertAuthenticatedAs($user);
});

test('deactivated account cannot log in, with the same generic error', function (string $role) {
    $user = lhUser($role);
    $user->forceFill(['status' => User::STATUS_INACTIVE])->save();

    lhLogin($this, $user)->assertSessionHasErrors('email');

    $this->assertGuest();
})->with(lhRoles());

// ---------- logout ----------

test('logout signs each role out and closes its module', function (string $role, string $dashboard) {
    $user = lhUser($role);
    lhLogin($this, $user);
    $this->get(route($dashboard))->assertOk();

    $this->post(route('logout'))->assertRedirect(route('home'));

    $this->assertGuest();
    $this->get(route($dashboard))->assertRedirect(route('login'));
    $this->get(route('home'))->assertRedirect(route('login'));
})->with(lhRoles());

test('logout asks the browser to wipe Inertia page history', function (string $role) {
    $user = lhUser($role);
    lhLogin($this, $user);

    $this->post(route('logout'));
    expect(session(SessionKey::CLEAR_HISTORY))->toBeTrue();

    // The next Inertia page (the login screen) carries the instruction.
    $this->get(route('login'))->assertInertia(fn ($page) => $page->component('auth/login'));
    expect(session()->has(SessionKey::CLEAR_HISTORY))->toBeFalse();
})->with(lhRoles());

test('authenticated pages are stored encrypted in browser history', function (string $role, string $dashboard) {
    $user = lhUser($role);
    lhLogin($this, $user);

    $page = $this->get(route($dashboard))->viewData('page');

    expect($page['encryptHistory'])->toBeTrue();
})->with(lhRoles());

test('logout when already signed out just shows the login page', function () {
    $this->post(route('logout'))->assertRedirect(route('login'));
    $this->assertGuest();
});

// ---------- account deactivated while signed in ----------

test('a user deactivated mid-session is signed out on the next request', function (string $role, string $dashboard) {
    $user = lhUser($role);
    lhLogin($this, $user);
    $this->get(route($dashboard))->assertOk();

    $user->forceFill(['status' => User::STATUS_INACTIVE])->save();
    app('auth')->forgetGuards(); // a real next request reloads the user

    $this->get(route($dashboard))
        ->assertRedirect(route('login'))
        ->assertSessionHasErrors('email');
    $this->assertGuest();
})->with(lhRoles());

test('a deactivated user cannot keep using shared pages', function (string $url) {
    $user = lhUser(Role::SALES_EXECUTIVE);
    lhLogin($this, $user);
    $user->forceFill(['status' => User::STATUS_INACTIVE])->save();
    app('auth')->forgetGuards();

    $this->get($url)->assertRedirect(route('login'));
    $this->assertGuest();
})->with(['/', '/dashboard', '/settings/profile']);

test('a deactivated user cannot come back through the remember-me cookie', function () {
    $user = lhUser(Role::SALES_EXECUTIVE);
    lhLogin($this, $user, remember: true);

    $name = app('auth')->guard('web')->getRecallerName();
    $recaller = collect(app('cookie')->getQueuedCookies())->first(fn ($c) => $c->getName() === $name);
    expect($recaller)->not->toBeNull();

    $user->forceFill(['status' => User::STATUS_INACTIVE])->save();
    app('session')->driver()->invalidate();
    app('auth')->forgetGuards();

    $this->withCookie($name, $recaller->getValue())
        ->get(route('sales-executive.dashboard'))
        ->assertRedirect(route('login'));
    $this->assertGuest();
});

// ---------- the page you were going to ("intended" URL) ----------

test('login returns a user to the page they asked for inside their own module', function () {
    $user = lhUser(Role::SALES_EXECUTIVE);

    $this->get('/sales-executive/quotations')->assertRedirect(route('login'));

    lhLogin($this, $user)->assertRedirect(url('/sales-executive/quotations'));
});

test('login ignores a page left behind by another role', function (string $role, string $dashboard, string $foreign) {
    $user = lhUser($role);

    // Someone else's expired page sent this browser to the login screen.
    $this->get($foreign)->assertRedirect(route('login'));

    lhLogin($this, $user)->assertRedirect(route($dashboard));
})->with([
    'sales executive after super admin page' => [Role::SALES_EXECUTIVE, 'sales-executive.dashboard', '/super-admin/settings'],
    'department admin after super admin page' => [Role::DEPARTMENT_ADMIN, 'department-admin.dashboard', '/super-admin/settings'],
    'super admin after department admin page' => [Role::SUPER_ADMIN, 'super-admin.dashboard', '/department-admin/employees'],
    'sales executive after department admin page' => [Role::SALES_EXECUTIVE, 'sales-executive.dashboard', '/department-admin/employees'],
]);

test('login never follows a stored page on another site', function () {
    $user = lhUser(Role::SALES_EXECUTIVE);

    $this->withSession(['url.intended' => 'https://evil.example/sales-executive/quotations']);

    lhLogin($this, $user)->assertRedirect(route('sales-executive.dashboard'));
});

// ---------- no module available ----------

test('a sales executive whose department is inactive is refused at login, not left on a 403', function () {
    $department = Department::create(['name' => 'Closed', 'status' => Department::STATUS_INACTIVE]);
    $user = lhUser(Role::SALES_EXECUTIVE, $department);

    lhLogin($this, $user)
        ->assertRedirect(route('login'))
        ->assertSessionHasErrors('email');
    $this->assertGuest();
});

test('a sales executive with only an inactive membership is refused at login', function () {
    $user = lhUser(Role::SALES_EXECUTIVE);
    $user->memberships()->update(['status' => DepartmentMembership::STATUS_INACTIVE]);

    lhLogin($this, $user)
        ->assertRedirect(route('login'))
        ->assertSessionHasErrors('email');
    $this->assertGuest();
});

test('a department admin of an inactive department who is also a sales executive elsewhere lands in sales', function () {
    $closed = Department::create(['name' => 'Closed', 'status' => Department::STATUS_INACTIVE]);
    $user = lhUser(Role::DEPARTMENT_ADMIN, $closed);
    lhMembership($user, Role::SALES_EXECUTIVE);

    lhLogin($this, $user)->assertRedirect(route('sales-executive.dashboard'));
    $this->assertAuthenticatedAs($user);
});

test('a department admin whose department is inactive is refused at login', function () {
    $closed = Department::create(['name' => 'Closed', 'status' => Department::STATUS_INACTIVE]);
    $user = lhUser(Role::DEPARTMENT_ADMIN, $closed);

    lhLogin($this, $user)
        ->assertRedirect(route('login'))
        ->assertSessionHasErrors('email');
    $this->assertGuest();
});

// ---------- expired CSRF token (419 "Page Expired") ----------

test('logout with an expired page token still signs the user out', function (string $role) {
    $user = lhUser($role);
    lhLogin($this, $user);
    lhEnforceCsrf();

    $this->post(route('logout'), ['_token' => 'stale-token'])
        ->assertRedirect(route('login'));

    $this->assertGuest();
})->with(lhRoles());

test('login with an expired page token returns to the login screen with a message', function () {
    $user = lhUser(Role::SALES_EXECUTIVE);
    lhEnforceCsrf();

    $this->post(route('login.store'), [
        '_token' => 'stale-token',
        'email' => $user->email,
        'password' => 'password',
    ])->assertRedirect(route('login'))->assertSessionHas('status');

    $this->assertGuest();
});

test('a same-origin browser request is still accepted without the token', function () {
    $user = lhUser(Role::SALES_EXECUTIVE);
    lhEnforceCsrf();

    $this->withHeader('Sec-Fetch-Site', 'same-origin')
        ->post(route('login.store'), ['email' => $user->email, 'password' => 'password'])
        ->assertRedirect(route('sales-executive.dashboard'));
});

// ---------- follow-up hardening ----------

test('a signed-in user who opens the login page is sent to their own module', function (string $role, string $dashboard) {
    $user = lhUser($role);
    lhLogin($this, $user);

    $this->get(route('login'))->assertRedirect(route('home'));
    $this->get(route('home'))->assertRedirect(route($dashboard));
})->with(lhRoles());

test('a deactivated user saving a form through Inertia gets a 303, not a replayed PATCH', function () {
    $user = lhUser(Role::SALES_EXECUTIVE);
    lhLogin($this, $user);
    $user->forceFill(['status' => User::STATUS_INACTIVE])->save();
    app('auth')->forgetGuards();

    $this->withHeaders(['X-Inertia' => 'true'])
        ->patch(route('profile.update'), ['name' => 'Changed', 'email' => $user->email])
        ->assertStatus(303)
        ->assertRedirect(route('login'));

    $this->assertGuest();
    expect($user->refresh()->name)->not->toBe('Changed');
});

test('passkey login uses the same role routing and refusals as password login', function () {
    $response = app(PasskeyLoginResponse::class);
    expect($response)->toBeInstanceOf(LoginResponse::class);

    // Refusal path: inactive department, signed in by a passkey.
    $closed = Department::create(['name' => 'Closed', 'status' => Department::STATUS_INACTIVE]);
    $user = lhUser(Role::SALES_EXECUTIVE, $closed);
    $this->actingAs($user);

    $request = Request::create('/passkeys/login', 'POST');
    $request->setLaravelSession(app('session')->driver());
    $request->setUserResolver(fn () => $user);

    $result = $response->toResponse($request);

    expect($result->getStatusCode())->toBe(302)
        ->and($result->headers->get('Location'))->toBe(route('login'));
    $this->assertGuest();
});

test('a department admin is returned only to sales pages they may open', function (string $page, bool $kept) {
    $user = lhUser(Role::DEPARTMENT_ADMIN);

    $this->get($page)->assertRedirect(route('login'));

    lhLogin($this, $user)->assertRedirect($kept ? url($page) : route('department-admin.dashboard'));
})->with([
    'manage quotations' => ['/sales-executive/quotations', true],
    'customers' => ['/sales-executive/customers', true],
    'own reports' => ['/department-admin/reports', true],
    'sales leads (not for admins)' => ['/sales-executive/leads', false],
    'sales dashboard (not for admins)' => ['/sales-executive', false],
]);
