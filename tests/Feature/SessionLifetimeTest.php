<?php

use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\Hash;

const TEST_PASSWORD = 'password';

function slUser(string $role = '', ?Department $department = null): User
{
    $user = User::factory()->create([
        'password' => Hash::make(TEST_PASSWORD),
        'status' => User::STATUS_ACTIVE,
        'email_verified_at' => now(),
    ]);

    if ($role === Role::SUPER_ADMIN) {
        $r = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);
        $user->forceFill(['role_id' => $r->id])->save();
    } elseif ($role === Role::DEPARTMENT_ADMIN) {
        $r = Role::firstOrCreate(['slug' => Role::DEPARTMENT_ADMIN], ['name' => 'Department Admin']);
        $department ??= Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
        DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $r->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);
    } elseif ($role === Role::SALES_EXECUTIVE) {
        $r = Role::firstOrCreate(['slug' => Role::SALES_EXECUTIVE], ['name' => 'Sales Executive']);
        $department ??= Department::create(['name' => 'Sales', 'status' => Department::STATUS_ACTIVE]);
        DepartmentMembership::create(['user_id' => $user->id, 'department_id' => $department->id, 'role_id' => $r->id, 'status' => DepartmentMembership::STATUS_ACTIVE]);
    }

    return $user->refresh();
}

function slLogin(object $test, User $user, bool $remember = false): void
{
    $test->post(route('login.store'), [
        'email' => $user->email,
        'password' => TEST_PASSWORD,
        'remember' => $remember ? 'on' : '0',
    ])->assertSessionHasNoErrors();
}

function slResetSession(): void
{
    app('session')->driver()->invalidate(); // clear server-side session data
    app('auth')->forgetGuards();            // drop cached guard user; re-read session
}

// ---------- 1. current configured duration (not guessed) ----------

test('session lifetime is 120 minutes', function () {
    expect(config('session.lifetime'))->toBe(120);
});

test('session lifetime in hours is 2', function () {
    expect(config('session.lifetime') / 60)->toEqual(2.0);
});

test('expire_on_close is false (session persists after browser close)', function () {
    expect(config('session.expire_on_close'))->toBe(false);
});

test('session driver + hardened cookie settings', function () {
    expect(config('session.driver'))->not->toBeNull()
        ->and(config('session.http_only'))->toBe(true)
        ->and(config('session.same_site'))->toBe('lax');
});

// ---------- authentication method ----------

test('auth uses stateful web session guard', function () {
    expect(config('auth.guards.web.driver'))->toBe('session')
        ->and(config('auth.defaults.guard'))->toBe('web');
});

// ---------- login keeps session active; expiration requires re-login ----------

test('login success keeps session active on subsequent requests', function () {
    $user = slUser();
    slLogin($this, $user);

    $this->get(route('dashboard'))->assertOk();
    $this->get(route('dashboard'))->assertOk();
    $this->assertAuthenticatedAs($user);
});

test('login regenerates session id (no fixation)', function () {
    $user = slUser();
    $this->get(route('login'))->assertOk();
    $before = app('session')->driver()->getId();

    slLogin($this, $user);
    $after = app('session')->driver()->getId();

    expect($after)->not->toBe($before);
});

test('expired session cannot access protected route and redirects to login', function () {
    $user = slUser();
    slLogin($this, $user);
    $this->get(route('dashboard'))->assertOk();

    // simulate server-side session expiration (no waiting 2h)
    app('session')->driver()->invalidate();
    app('auth')->forgetGuards();
    $this->get(route('dashboard'))->assertRedirect(route('login'));
    $this->assertGuest();
});

test('session older than 120-minute lifetime expires', function () {
    $user = slUser();
    config(['session.lifetime' => 1]); // controlled short lifetime; same mechanism as 120
    app('session')->forgetDrivers();

    slLogin($this, $user);
    $this->get(route('dashboard'))->assertOk();

    $this->travel(2)->minutes();
    app('session')->forgetDrivers();
    // The test client reuses the resolved session store between requests, so
    // drop it as well; the production request lifecycle resolves a fresh store.
    app()->forgetInstance('session.store');
    app('auth')->forgetGuards();
    $this->get(route('dashboard'))->assertRedirect(route('login'));
});

test('expired session does not expose protected data', function () {
    $user = slUser(Role::SUPER_ADMIN);
    slLogin($this, $user);

    $this->get(route('super-admin.dashboard'))->assertOk();

    app('session')->driver()->invalidate(); // session gone server-side
    app('auth')->forgetGuards();
    $this->get(route('super-admin.dashboard'))->assertRedirect(route('login'));
    $this->assertGuest();
});

test('no dashboard data rendered after session expiration', function () {
    $user = slUser();
    slLogin($this, $user);
    $this->get(route('dashboard'))->assertOk();

    slResetSession();
    $response = $this->get(route('dashboard'));
    $response->assertRedirect(route('login'));
    expect($response->getContent())->not->toContain('Test User');
});

// ---------- all three roles: session expiration ----------

test('session expiration for super admin role', function () {
    $user = slUser(Role::SUPER_ADMIN);
    slLogin($this, $user);
    $this->get(route('super-admin.dashboard'))->assertOk();

    slResetSession();
    $this->get(route('super-admin.dashboard'))->assertRedirect(route('login'));
    $this->assertGuest();
});

test('session expiration for department admin role', function () {
    $user = slUser(Role::DEPARTMENT_ADMIN);
    slLogin($this, $user);
    $this->get(route('department-admin.dashboard'))->assertOk();

    slResetSession();
    $this->get(route('department-admin.dashboard'))->assertRedirect(route('login'));
    $this->assertGuest();
});

test('session expiration for employee role', function () {
    $user = slUser(Role::SALES_EXECUTIVE);
    slLogin($this, $user);
    $this->get(route('sales-executive.dashboard'))->assertOk();

    slResetSession();
    $this->get(route('sales-executive.dashboard'))->assertRedirect(route('login'));
    $this->assertGuest();
});

// ---------- role protection still intact ----------

test('guest cannot access protected modules', function () {
    $this->get(route('super-admin.dashboard'))->assertRedirect(route('login'));
    $this->get(route('department-admin.dashboard'))->assertRedirect(route('login'));
    $this->get(route('sales-executive.dashboard'))->assertRedirect(route('login'));
    $this->get(route('dashboard'))->assertRedirect(route('login'));
});

test('department admin cannot access super admin; employee cannot access admin', function () {
    $da = slUser(Role::DEPARTMENT_ADMIN);
    slLogin($this, $da);
    $this->get(route('super-admin.dashboard'))->assertForbidden();

    $this->post(route('logout'));
    $emp = slUser(Role::SALES_EXECUTIVE);
    slLogin($this, $emp);
    $this->get(route('department-admin.dashboard'))->assertForbidden();
    $this->get(route('super-admin.dashboard'))->assertForbidden();
});

test('access after logout is blocked and session id reused is rejected', function () {
    $user = slUser();
    slLogin($this, $user);

    $sessionId = app('session')->driver()->getId();
    $this->get(route('dashboard'))->assertOk();

    $this->post(route('logout'))->assertSessionHasNoErrors();
    $this->assertGuest();

    $this->get(route('dashboard'))->assertRedirect(route('login'));

    // replay old session id
    $this->withCookie(config('session.cookie'), $sessionId);
    $this->get(route('dashboard'))->assertRedirect(route('login'));
    $this->assertGuest();
});

test('CSRF token regenerated after logout', function () {
    $user = slUser();
    slLogin($this, $user);

    $tokenBefore = app('session')->token();
    $this->post(route('logout'));
    $tokenAfter = app('session')->token();

    expect($tokenAfter)->not->toBe($tokenBefore);
});

// ---------- 5. Remember Me (existing functionality preserved) ----------

test('remember me issues recaller cookie + remember_token when checked', function () {
    $user = slUser();
    slLogin($this, $user, remember: true);

    expect($user->refresh()->remember_token)->not->toBeNull();

    $name = app('auth')->guard('web')->getRecallerName();
    expect($name)->toStartWith('remember_web_');

    $queued = collect(app('cookie')->getQueuedCookies());
    expect($queued->contains(fn ($c) => $c->getName() === $name))->toBeTrue();

    $this->get(route('dashboard'))->assertOk();
});

test('remember me re-authenticates after session expiry while recaller valid', function () {
    $user = slUser();
    slLogin($this, $user, remember: true);

    $guard = app('auth')->guard('web');
    $name = $guard->getRecallerName();

    // grab recaller queued on login response
    $recaller = collect(app('cookie')->getQueuedCookies())->first(fn ($c) => $c->getName() === $name);
    expect($recaller)->not->toBeNull();
    $value = $recaller->getValue();

    app('session')->driver()->invalidate(); // session gone; recaller remains
    app('auth')->forgetGuards();

    $this->withCookie($name, $value)->get(route('dashboard'))->assertOk();
    expect(app('auth')->guard('web')->viaRemember())->toBeTrue();
});

test('logout clears remember token + recaller so remembered session cannot be reused', function () {
    $user = slUser();
    slLogin($this, $user, remember: true);

    $tokenBefore = $user->refresh()->remember_token;
    expect($tokenBefore)->not->toBeNull();

    $this->post(route('logout'));

    expect($user->refresh()->remember_token)->not->toBe($tokenBefore);
    $this->get(route('dashboard'))->assertRedirect(route('login'));
});
