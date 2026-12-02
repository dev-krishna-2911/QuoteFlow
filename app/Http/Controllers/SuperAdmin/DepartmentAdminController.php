<?php

namespace App\Http\Controllers\SuperAdmin;

use App\Actions\SuperAdmin\DepartmentAdminDeletionService;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Http\Controllers\Controller;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class DepartmentAdminController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_VIEW);

        $adminRoleId = Role::where('slug', Role::DEPARTMENT_ADMIN)->value('id');

        $admins = DepartmentMembership::query()
            ->where('role_id', $adminRoleId)
            ->with(['user:id,name,email,status', 'department:id,name,code,status', 'role:id,name,slug'])
            ->when($request->string('search')->toString() !== '', fn ($query) => $query->whereHas('user', function ($query) use ($request): void {
                $term = '%'.$request->string('search')->toString().'%';
                $query->where('name', 'like', $term)->orWhere('email', 'like', $term);
            }))
            ->when($request->integer('department_id') > 0, fn ($query) => $query->where('department_id', $request->integer('department_id')))
            ->when(in_array($request->string('status')->toString(), [DepartmentMembership::STATUS_ACTIVE, DepartmentMembership::STATUS_INACTIVE], true), fn ($query) => $query->where('status', $request->string('status')->toString()))
            ->orderBy('id', 'desc')
            ->paginate(15)
            ->withQueryString()
            ->through(fn (DepartmentMembership $membership): array => [
                'id' => $membership->id,
                'userId' => $membership->user_id,
                'name' => $membership->user?->name,
                'email' => $membership->user?->email,
                'userStatus' => $membership->user?->status,
                'department' => $membership->department?->name,
                'departmentId' => $membership->department_id,
                'departmentCode' => $membership->department?->code,
                'membershipStatus' => $membership->status,
                'assignedAt' => $membership->created_at?->toIso8601String(),
            ]);

        return Inertia::render('super-admin/admins/index', [
            'admins' => $admins,
            'departments' => Department::orderBy('name')->get(['id', 'name', 'code', 'status'])->all(),
            'users' => User::where('status', User::STATUS_ACTIVE)->orderBy('name')->get(['id', 'name', 'email'])->all(),
            'filters' => [
                'search' => $request->string('search')->toString(),
                'department_id' => $request->integer('department_id'),
                'status' => $request->string('status')->toString(),
            ],
        ]);
    }

    public function show(DepartmentMembership $membership): Response
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_VIEW);
        $this->ensureDepartmentAdminMembership($membership);

        $membership->load(['user:id,name,email,status,created_at', 'department', 'role:id,name,slug']);

        $activity = $membership->user
            ? $membership->user->auditLogs()->latest('id')->limit(15)->get()->all()
            : [];

        return Inertia::render('super-admin/admins/show', [
            'admin' => [
                'id' => $membership->id,
                'userId' => $membership->user_id,
                'name' => $membership->user?->name,
                'email' => $membership->user?->email,
                'userStatus' => $membership->user?->status,
                'department' => $membership->department,
                'membershipStatus' => $membership->status,
                'assignedAt' => $membership->created_at?->toIso8601String(),
            ],
            'activity' => $activity,
        ]);
    }

    public function store(Request $request, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_CREATE);
        Gate::authorize(SuperAdminPermissions::ADMINS_ASSIGN);

        $validated = $request->validate([
            'department_id' => ['required', 'integer', 'exists:departments,id'],
            // Select an existing user OR create a new one (never duplicate email).
            'user_id' => ['nullable', 'integer', 'exists:users,id', 'required_without:name'],
            'name' => ['nullable', 'string', 'max:255', 'required_without:user_id'],
            'email' => ['nullable', 'email', 'max:255', 'required_without:user_id', Rule::unique('users', 'email')->ignore($request->integer('user_id'))],
            'status' => ['sometimes', Rule::in([DepartmentMembership::STATUS_ACTIVE, DepartmentMembership::STATUS_INACTIVE])],
        ]);

        $department = Department::whereKey($validated['department_id'])->firstOrFail();

        if (! $department->isActive()) {
            return back()->withErrors(['department_id' => 'Department is not active.']);
        }

        return DB::transaction(function () use ($validated, $request, $department, $recordAuditLog): RedirectResponse {
            if (! empty($validated['user_id'])) {
                $user = User::whereKey($validated['user_id'])->firstOrFail();

                // A Super Admin must never be assigned as a Department Admin.
                if ($user->isSuperAdmin()) {
                    throw ValidationException::withMessages(['user_id' => 'A Super Admin cannot be assigned as a Department Admin.']);
                }
            } else {
                // Create through existing auth workflow; no plaintext password stored.
                $user = User::create([
                    'name' => (string) $validated['name'],
                    'email' => mb_strtolower((string) $validated['email']),
                    'password' => Hash::make(str()->password(32)),
                    'status' => User::STATUS_ACTIVE,
                ]);
                // Send a secure password-set link via existing broker; never expose a password.
                Password::sendResetLink(['email' => $user->email]);
            }

            // Prevent duplicate membership assignments.
            $membership = DepartmentMembership::firstOrNew([
                'user_id' => $user->id,
                'department_id' => $department->id,
            ]);

            $roleId = Role::where('slug', Role::DEPARTMENT_ADMIN)->value('id');
            $membership->fill([
                'role_id' => $roleId,
                'status' => $validated['status'] ?? DepartmentMembership::STATUS_ACTIVE,
            ])->save();

            $recordAuditLog->fromRequest($request, 'department_admin.assigned', DepartmentMembership::class, $membership->id, $department->id, 'success', [
                'user_id' => $user->id,
                'user_email' => $user->email,
                'department_id' => $department->id,
            ]);

            return back();
        });
    }

    public function update(Request $request, DepartmentMembership $membership, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);
        Gate::authorize(SuperAdminPermissions::ADMINS_ASSIGN);
        $this->ensureDepartmentAdminMembership($membership);

        $validated = $request->validate([
            'department_id' => ['required', 'integer', 'exists:departments,id', Rule::unique('department_memberships', 'department_id')->where(fn ($query) => $query->where('user_id', $membership->user_id))->ignore($membership->id)],
            'status' => ['required', Rule::in([DepartmentMembership::STATUS_ACTIVE, DepartmentMembership::STATUS_INACTIVE])],
        ]);

        $department = Department::whereKey($validated['department_id'])->firstOrFail();

        if ($validated['status'] === DepartmentMembership::STATUS_ACTIVE && ! $department->isActive()) {
            return back()->withErrors(['status' => 'Department is not active.']);
        }

        $original = $membership->only(['department_id', 'status']);
        $membership->update(['department_id' => $validated['department_id'], 'status' => $validated['status']]);

        $recordAuditLog->fromRequest($request, 'department_admin.updated', DepartmentMembership::class, $membership->id, $membership->department_id, 'success', [
            'before' => $original,
            'after' => $membership->only(['department_id', 'status']),
        ]);

        return back();
    }

    public function deactivate(Request $request, DepartmentMembership $membership, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);
        $this->ensureDepartmentAdminMembership($membership);

        // Never remove the last active Super Admin.
        if ($membership->user?->isLastActiveSuperAdmin()) {
            return back()->withErrors(['status' => 'Cannot remove the last active Super Admin.']);
        }

        $membership->update(['status' => DepartmentMembership::STATUS_INACTIVE]);

        $recordAuditLog->fromRequest($request, 'department_admin.removed', DepartmentMembership::class, $membership->id, $membership->department_id, 'success', [
            'user_id' => $membership->user_id,
        ]);

        return back();
    }

    /**
     * Edit administrator information (name/email). Never returns or logs passwords.
     */
    public function updateUser(Request $request, DepartmentMembership $membership, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);
        $this->ensureDepartmentAdminMembership($membership);

        $user = $membership->user;
        if ($user === null) {
            abort(404);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
        ]);

        $original = $user->only(['name', 'email']);
        $user->update(['name' => $validated['name'], 'email' => mb_strtolower($validated['email'])]);

        $recordAuditLog->fromRequest($request, 'department_admin.updated', User::class, $user->id, $membership->department_id, 'success', [
            'before' => $original,
            'after' => $user->only(['name', 'email']),
        ]);

        return back();
    }

    /**
     * Securely reset an administrator's password. Hashes before saving; never
     * exposes or logs the password. Sends the user back to a clean state.
     */
    public function resetPassword(Request $request, DepartmentMembership $membership, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);
        $this->ensureDepartmentAdminMembership($membership);

        $user = $membership->user;
        if ($user === null) {
            abort(404);
        }

        $validated = $request->validate([
            'password' => ['required', 'string', \Illuminate\Validation\Rules\Password::default(), 'confirmed'],
        ]);

        $user->forceFill(['password' => Hash::make($validated['password'])])->save();

        // Never log the password. Audit only that a reset happened.
        $recordAuditLog->fromRequest($request, 'department_admin.password_reset', User::class, $user->id, $membership->department_id);

        return back()->with('status', 'Password reset.');
    }

    /**
     * Activate or deactivate an administrator account. Deactivated admins
     * cannot log in; historical records are preserved.
     */
    public function setUserActive(Request $request, DepartmentMembership $membership, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);
        $this->ensureDepartmentAdminMembership($membership);

        $user = $membership->user;
        if ($user === null) {
            abort(404);
        }

        $validated = $request->validate(['active' => ['required', 'boolean']]);

        // Never deactivate the last active Super Admin.
        if (! $validated['active'] && $user->isLastActiveSuperAdmin()) {
            return back()->withErrors(['active' => 'Cannot deactivate the last active Super Admin.']);
        }

        $user->forceFill(['status' => $validated['active'] ? User::STATUS_ACTIVE : User::STATUS_INACTIVE])->save();

        $recordAuditLog->fromRequest($request, $validated['active'] ? 'user.activated' : 'user.deactivated', User::class, $user->id, $membership->department_id, 'success', [
            'user_id' => $user->id,
        ]);

        return back();
    }

    /**
     * Permanently remove a Department Admin. Requires the acting Super Admin's
     * current password, verified server-side. Preserves employees, departments,
     * features, quotations/customers, and audit history. Always audited.
     */
    public function destroy(Request $request, DepartmentMembership $membership, DepartmentAdminDeletionService $deletionService): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);
        // `DepartmentAdminDeletionService` verifies the target is actually a Department Admin.

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
        ]);

        $actor = $request->user();
        $key = 'department-admin-delete:'.($actor !== null ? $actor->id : 'guest');

        // Rate limit repeated password guessing.
        if (RateLimiter::tooManyAttempts($key, 5)) {
            throw ValidationException::withMessages(['current_password' => 'Too many attempts. Please try again later.']);
        }

        try {
            $deletionService->delete(
                $request->user(),
                $membership,
                $validated['current_password'],
                $request->ip(),
                $request->userAgent(),
            );
        } catch (ValidationException $e) {
            // Only count failed password attempts against the rate limiter.
            if (isset($e->errors()['current_password'])) {
                RateLimiter::hit($key, 60);
            }

            throw $e;
        }

        RateLimiter::clear($key);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Department Admin permanently deleted.']);

        return back();
    }

    public function activate(Request $request, DepartmentMembership $membership, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);
        $this->ensureDepartmentAdminMembership($membership);

        $department = $membership->department;

        if ($department !== null && ! $department->isActive()) {
            return back()->withErrors(['status' => 'Department is not active.']);
        }

        $membership->update(['status' => DepartmentMembership::STATUS_ACTIVE]);

        $recordAuditLog->fromRequest($request, 'department_admin.activated', DepartmentMembership::class, $membership->id, $membership->department_id);

        return back();
    }

    /** Guard: `super-admin/admins/*` only operates on Department Admin memberships. */
    private function ensureDepartmentAdminMembership(DepartmentMembership $membership): void
    {
        abort_unless($membership->role?->slug === Role::DEPARTMENT_ADMIN, 403, 'Target is not a Department Admin.');
    }
}
