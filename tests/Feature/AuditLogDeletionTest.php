<?php

use App\Actions\SuperAdmin\RecordAuditLog;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\Hash;

function auditDeletionSuperAdmin(string $password = 'password'): User
{
    $role = Role::firstOrCreate(['slug' => Role::SUPER_ADMIN], ['name' => 'Super Admin', 'is_system' => true]);

    $user = User::factory()->create([
        'password' => Hash::make($password),
        'email_verified_at' => now(),
    ]);
    $user->forceFill(['role_id' => $role->id, 'status' => User::STATUS_ACTIVE])->save();

    return $user->refresh();
}

function auditDeletionMember(string $roleSlug, string $roleName, Department $department): User
{
    $role = Role::firstOrCreate(['slug' => $roleSlug], ['name' => $roleName]);
    $user = User::factory()->create([
        'password' => Hash::make('password'),
        'email_verified_at' => now(),
    ]);
    $user->forceFill(['role_id' => null, 'status' => User::STATUS_ACTIVE])->save();

    DepartmentMembership::create([
        'user_id' => $user->id,
        'department_id' => $department->id,
        'role_id' => $role->id,
        'status' => DepartmentMembership::STATUS_ACTIVE,
    ]);

    return $user->refresh();
}

/**
 * @param  array<string, mixed>  $attributes
 */
function auditDeletionLog(array $attributes = []): AuditLog
{
    return AuditLog::create(array_merge([
        'actor_id' => null,
        'actor_label' => 'Original Actor',
        'action' => 'feature.enabled',
        'target_type' => 'App\\Models\\FeatureEntitlement',
        'target_id' => 42,
        'department_id' => null,
        'result' => AuditLog::RESULT_SUCCESS,
        'metadata' => ['safe' => 'value'],
        'ip_address' => '203.0.113.5',
        'created_at' => now(),
    ], $attributes));
}

test('correct super admin password permanently deletes only the selected audit log and records the deletion', function () {
    $admin = auditDeletionSuperAdmin();
    $department = Department::create(['name' => 'Audit Dept', 'status' => Department::STATUS_ACTIVE]);

    $target = auditDeletionLog([
        'department_id' => $department->id,
        'actor_label' => 'Original Actor',
    ]);
    $other = auditDeletionLog(['action' => 'keep.me']);

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'password'])
        ->assertRedirect();

    // Selected record is permanently gone; other records are untouched.
    expect(AuditLog::whereKey($target->id)->exists())->toBeFalse()
        ->and(AuditLog::whereKey($other->id)->exists())->toBeTrue();

    $event = AuditLog::where('action', 'audit_log.permanently_deleted')->latest('id')->first();

    expect($event)->not->toBeNull()
        ->and($event->id)->not->toBe($target->id)
        ->and($event->actor_id)->toBe($admin->id)
        ->and($event->actor_label)->toBe($admin->name)
        ->and($event->department_id)->toBe($department->id)
        ->and($event->target_type)->toBe(AuditLog::class)
        ->and($event->target_id)->toBe($target->id)
        ->and($event->result)->toBe(AuditLog::RESULT_SUCCESS)
        ->and($event->ip_address)->toBe('127.0.0.1')
        ->and($event->metadata['deleted_audit_id'])->toBe($target->id)
        ->and($event->metadata['deleted_action'])->toBe('feature.enabled')
        ->and($event->metadata['deleted_actor_label'])->toBe('Original Actor')
        ->and($event->metadata['deleted_target_type'])->toBe('App\\Models\\FeatureEntitlement')
        ->and($event->metadata['deleted_target_id'])->toBe(42)
        ->and($event->metadata['deleted_department_id'])->toBe($department->id)
        ->and($event->metadata['deleted_department_name'])->toBe('Audit Dept')
        ->and($event->metadata['deleted_by_id'])->toBe($admin->id)
        ->and($event->metadata['deleted_at'])->not->toBeNull();

    // The deletion event survives the removal of the original record.
    expect(AuditLog::whereKey($event->id)->exists())->toBeTrue();
});

test('incorrect password prevents deletion and returns a clear error', function () {
    $admin = auditDeletionSuperAdmin();
    $target = auditDeletionLog();

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'wrong-password'])
        ->assertSessionHasErrors('current_password');

    expect(AuditLog::whereKey($target->id)->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'audit_log.permanently_deleted')->exists())->toBeFalse();
});

test('missing password prevents deletion', function () {
    $admin = auditDeletionSuperAdmin();
    $target = auditDeletionLog();

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy', $target->id))
        ->assertSessionHasErrors('current_password');

    expect(AuditLog::whereKey($target->id)->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'audit_log.permanently_deleted')->exists())->toBeFalse();
});

test('guest cannot delete an audit log', function () {
    $target = auditDeletionLog();

    $this->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'password'])
        ->assertRedirect(route('login'));

    expect(AuditLog::whereKey($target->id)->exists())->toBeTrue();
});

test('department admin cannot delete an audit log', function () {
    $department = Department::create(['name' => 'Audit Dept', 'status' => Department::STATUS_ACTIVE]);
    $departmentAdmin = auditDeletionMember(Role::DEPARTMENT_ADMIN, 'Department Admin', $department);
    $target = auditDeletionLog();

    $this->actingAs($departmentAdmin)
        ->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'password'])
        ->assertForbidden();

    expect(AuditLog::whereKey($target->id)->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'audit_log.permanently_deleted')->exists())->toBeFalse();
});

test('sales executive cannot delete an audit log', function () {
    $department = Department::create(['name' => 'Audit Dept', 'status' => Department::STATUS_ACTIVE]);
    $salesExecutive = auditDeletionMember(Role::SALES_EXECUTIVE, 'Sales Executive', $department);
    $target = auditDeletionLog();

    $this->actingAs($salesExecutive)
        ->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'password'])
        ->assertForbidden();

    expect(AuditLog::whereKey($target->id)->exists())->toBeTrue()
        ->and(AuditLog::where('action', 'audit_log.permanently_deleted')->exists())->toBeFalse();
});

test('deleting a non-existent audit log returns 404', function () {
    $admin = auditDeletionSuperAdmin();

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy', 999999), ['current_password' => 'password'])
        ->assertNotFound();
});

test('an audit event failure rolls back the deletion and never reports success', function () {
    $admin = auditDeletionSuperAdmin();
    $target = auditDeletionLog();

    $mock = Mockery::mock(RecordAuditLog::class);
    $mock->shouldReceive('__invoke')->once()->andThrow(new RuntimeException('audit unavailable'));
    $this->app->instance(RecordAuditLog::class, $mock);

    $this->withoutExceptionHandling();

    try {
        $this->actingAs($admin)
            ->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'password']);

        expect(false)->toBeTrue('The deletion request should have failed.');
    } catch (RuntimeException $exception) {
        expect($exception->getMessage())->toBe('audit unavailable');
    }

    expect(AuditLog::whereKey($target->id)->exists())->toBeTrue();
});

test('the password and hash are never stored in the deletion event or returned to the frontend', function () {
    $admin = auditDeletionSuperAdmin();
    $target = auditDeletionLog();

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'password'])
        ->assertRedirect();

    $event = AuditLog::where('action', 'audit_log.permanently_deleted')->latest('id')->first();
    $encoded = json_encode($event->metadata);

    expect($event)->not->toBeNull()
        ->and($encoded)->not->toContain('password')
        ->and($encoded)->not->toContain($admin->password)
        ->and(array_key_exists('current_password', $event->metadata))->toBeFalse();

    // The rendered audit page never exposes the acting Super Admin hash.
    $this->actingAs($admin)
        ->get(route('super-admin.audit.index'))
        ->assertOk()
        ->assertDontSee($admin->password, false);
});

test('deleting an audit log does not affect the last active super admin account', function () {
    $admin = auditDeletionSuperAdmin();
    $target = auditDeletionLog();

    expect($admin->isLastActiveSuperAdmin())->toBeTrue();

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'password'])
        ->assertRedirect();

    $admin->refresh();

    expect(User::whereKey($admin->id)->exists())->toBeTrue()
        ->and($admin->isSuperAdmin())->toBeTrue()
        ->and($admin->isActive())->toBeTrue();
});

test('repeated failed password attempts are rate limited', function () {
    $admin = auditDeletionSuperAdmin();
    $target = auditDeletionLog();

    for ($i = 0; $i < 5; $i++) {
        $this->actingAs($admin)
            ->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'nope']);
    }

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy', $target->id), ['current_password' => 'password'])
        ->assertSessionHasErrors('current_password');

    expect(AuditLog::whereKey($target->id)->exists())->toBeTrue();
});

test('correct super admin password permanently deletes all audit logs at once and leaves one purge event', function () {
    $admin = auditDeletionSuperAdmin();
    $department = Department::create(['name' => 'Bulk Audit Dept', 'status' => Department::STATUS_ACTIVE]);
    $user = User::factory()->create();

    auditDeletionLog([
        'action' => 'department.created',
        'department_id' => $department->id,
        'created_at' => now()->subDays(2),
    ]);
    auditDeletionLog(['action' => 'feature.enabled', 'created_at' => now()->subDay()]);
    auditDeletionLog(['action' => 'user.activated', 'created_at' => now()]);

    $before = AuditLog::count();

    expect($before)->toBe(3);

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'password'])
        ->assertRedirect();

    // Every prior record is gone; only the purge event remains.
    expect(AuditLog::count())->toBe(1);

    $event = AuditLog::first();

    expect($event)->not->toBeNull()
        ->and($event->action)->toBe('audit_log.all_permanently_deleted')
        ->and($event->actor_id)->toBe($admin->id)
        ->and($event->actor_label)->toBe($admin->name)
        ->and($event->result)->toBe(AuditLog::RESULT_SUCCESS)
        ->and($event->ip_address)->toBe('127.0.0.1')
        ->and($event->metadata['deleted_count'])->toBe($before)
        ->and($event->metadata['deleted_by_id'])->toBe($admin->id)
        ->and($event->metadata['deleted_at'])->not->toBeNull();

    // Unrelated business records are untouched.
    expect(User::whereKey($user->id)->exists())->toBeTrue()
        ->and(Department::whereKey($department->id)->exists())->toBeTrue();
});

test('incorrect password prevents bulk deletion', function () {
    $admin = auditDeletionSuperAdmin();
    auditDeletionLog();
    auditDeletionLog();

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'wrong-password'])
        ->assertSessionHasErrors('current_password');

    expect(AuditLog::count())->toBe(2)
        ->and(AuditLog::where('action', 'audit_log.all_permanently_deleted')->exists())->toBeFalse();
});

test('missing password prevents bulk deletion', function () {
    $admin = auditDeletionSuperAdmin();
    auditDeletionLog();

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy-all'))
        ->assertSessionHasErrors('current_password');

    expect(AuditLog::count())->toBe(1)
        ->and(AuditLog::where('action', 'audit_log.all_permanently_deleted')->exists())->toBeFalse();
});

test('guest cannot bulk delete audit logs', function () {
    auditDeletionLog();

    $this->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'password'])
        ->assertRedirect(route('login'));

    expect(AuditLog::count())->toBe(1);
});

test('department admin cannot bulk delete audit logs', function () {
    $department = Department::create(['name' => 'Bulk Audit Dept', 'status' => Department::STATUS_ACTIVE]);
    $departmentAdmin = auditDeletionMember(Role::DEPARTMENT_ADMIN, 'Department Admin', $department);
    auditDeletionLog();

    $this->actingAs($departmentAdmin)
        ->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'password'])
        ->assertForbidden();

    expect(AuditLog::count())->toBe(1);
});

test('sales executive cannot bulk delete audit logs', function () {
    $department = Department::create(['name' => 'Bulk Audit Dept', 'status' => Department::STATUS_ACTIVE]);
    $salesExecutive = auditDeletionMember(Role::SALES_EXECUTIVE, 'Sales Executive', $department);
    auditDeletionLog();

    $this->actingAs($salesExecutive)
        ->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'password'])
        ->assertForbidden();

    expect(AuditLog::count())->toBe(1);
});

test('an audit event failure rolls back the bulk deletion', function () {
    $admin = auditDeletionSuperAdmin();
    auditDeletionLog();
    auditDeletionLog();

    $mock = Mockery::mock(RecordAuditLog::class);
    $mock->shouldReceive('__invoke')->once()->andThrow(new RuntimeException('audit unavailable'));
    $this->app->instance(RecordAuditLog::class, $mock);

    $this->withoutExceptionHandling();

    try {
        $this->actingAs($admin)
            ->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'password']);

        expect(false)->toBeTrue('The bulk deletion request should have failed.');
    } catch (RuntimeException $exception) {
        expect($exception->getMessage())->toBe('audit unavailable');
    }

    expect(AuditLog::count())->toBe(2);
});

test('the password and hash are never stored in the bulk purge event', function () {
    $admin = auditDeletionSuperAdmin();
    auditDeletionLog();

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'password'])
        ->assertRedirect();

    $event = AuditLog::where('action', 'audit_log.all_permanently_deleted')->first();
    $encoded = json_encode($event?->metadata);

    expect($event)->not->toBeNull()
        ->and($encoded)->not->toContain('password')
        ->and($encoded)->not->toContain($admin->password);
});

test('bulk deleting an empty audit log table is a safe no-op', function () {
    $admin = auditDeletionSuperAdmin();

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'password'])
        ->assertRedirect();

    expect(AuditLog::count())->toBe(0);
});

test('repeated failed bulk password attempts are rate limited', function () {
    $admin = auditDeletionSuperAdmin();
    auditDeletionLog();

    for ($i = 0; $i < 5; $i++) {
        $this->actingAs($admin)
            ->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'nope']);
    }

    $this->actingAs($admin)
        ->delete(route('super-admin.audit.destroy-all'), ['current_password' => 'password'])
        ->assertSessionHasErrors('current_password');

    expect(AuditLog::count())->toBe(1);
});

test('audit log page exposes the unfiltered database total for bulk deletion', function () {
    $admin = auditDeletionSuperAdmin();
    $department = Department::create(['name' => 'Bulk Audit Dept', 'status' => Department::STATUS_ACTIVE]);

    auditDeletionLog(['department_id' => $department->id]);
    auditDeletionLog(['department_id' => null]);

    $this->actingAs($admin)
        ->get(route('super-admin.audit.index', ['department_id' => $department->id]))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('totalLogs', 2)
            ->has('logs.data', 1));
});
