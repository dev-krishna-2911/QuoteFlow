<?php

namespace App\Http\Controllers\SuperAdmin;

use App\Actions\SuperAdmin\RecordAuditLog;
use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Http\Controllers\Controller;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Super Admin Employee Management. Uses existing users + department_memberships
 * + roles; no separate employee table. Employees are independent of Department
 * Admins; removing/deactivating an admin never affects employees.
 */
class EmployeeController extends Controller
{
    /** Backend filtered + paginated employee list (JSON for the Employee card). */
    public function list(Request $request): JsonResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_VIEW);

        $employees = $this->filteredQuery($request)
            ->orderBy('name')
            ->paginate(15)
            ->withQueryString()
            ->through(fn (User $user): array => $this->employeePayload($user));

        return response()->json($employees);
    }

    /** Department options for the Employee Management filters (JSON). */
    public function departments(): JsonResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_VIEW);

        return response()->json([
            'departments' => Department::orderBy('name')->get(['id', 'name', 'code', 'status'])->all(),
        ]);
    }

    /**
     * Searchable email suggestions, scoped to a department when provided.
     * Returns enough info to auto-populate status/name/role/department.
     */
    public function suggestions(Request $request): JsonResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_VIEW);

        $departmentId = $request->integer('department_id');
        $term = $request->string('search')->toString();

        $rows = $this->baseEmployeeQuery()
            ->whereHas('memberships')
            ->when($departmentId > 0, fn (Builder $q) => $q->whereHas('memberships', fn (Builder $m) => $m->where('department_id', $departmentId)))
            ->when($term !== '', fn (Builder $q) => $q->where('email', 'like', '%'.$term.'%'))
            ->orderBy('email')
            ->limit(20)
            ->get(['id', 'name', 'email', 'status']);

        $suggestions = $rows->map(function (User $user) use ($departmentId): array {
            $membership = $user->memberships()
                ->with('role:id,name,slug', 'department:id,name,code')
                ->when($departmentId > 0, fn ($m) => $m->where('department_id', $departmentId))
                ->first();

            return [
                'user_id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'status' => $user->status,
                'role' => $membership?->role?->name,
                'role_slug' => $membership?->role?->slug,
                'department_id' => $membership?->department_id,
                'department_name' => $membership?->department?->name,
                'membership_status' => $membership?->status,
            ];
        })->all();

        return response()->json(['suggestions' => $suggestions]);
    }

    /** Lookup a single employee by email, verifying department membership. */
    public function lookup(Request $request): JsonResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_VIEW);

        $email = mb_strtolower($request->string('email')->toString());
        $departmentId = $request->integer('department_id');

        $user = $this->baseEmployeeQuery()->whereHas('memberships')->where('email', $email)->first();

        if ($user === null) {
            return response()->json(['found' => false]);
        }

        // If a department is selected, the email MUST belong to that department.
        if ($departmentId > 0 && ! $user->memberships()->where('department_id', $departmentId)->exists()) {
            return response()->json(['found' => false, 'reason' => 'email_not_in_department']);
        }

        $user->load(['role:id,name,slug', 'memberships' => fn ($q) => $q->with('role:id,name,slug', 'department:id,name,code,status')]);

        return response()->json(['found' => true, 'employee' => $this->employeePayload($user)]);
    }

    public function show(User $user): Response
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_VIEW);

        abort_if($user->isSuperAdmin(), 404);

        $user->load(['role:id,name,slug', 'memberships' => fn ($q) => $q->with('role:id,name,slug', 'department:id,name,code,status')]);

        return Inertia::render('super-admin/employees/show', [
            'employee' => $this->employeePayload($user),
        ]);
    }

    public function update(Request $request, User $user, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);

        abort_if($user->isSuperAdmin(), 403, 'Cannot edit a Super Admin through Employee Management.');

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
        ]);

        $original = $user->only(['name', 'email']);
        $user->update([
            'name' => $validated['name'],
            'email' => mb_strtolower($validated['email']),
        ]);

        $recordAuditLog->fromRequest($request, 'employee.updated', User::class, $user->id, null, 'success', [
            'before' => $original,
            'after' => $user->only(['name', 'email']),
            'target_name' => $user->name,
            'target_email' => $user->email,
        ]);

        return back();
    }

    public function activate(Request $request, User $user, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);

        abort_if($user->isSuperAdmin(), 403);
        $this->setActive($request, $user, true, $recordAuditLog);

        return back();
    }

    public function deactivate(Request $request, User $user, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);

        abort_if($user->isSuperAdmin(), 403);
        abort_if($user->isLastActiveSuperAdmin(), 422);
        $this->setActive($request, $user, false, $recordAuditLog);

        return back();
    }

    public function destroy(Request $request, User $user, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::ADMINS_UPDATE);

        // Separate employee deletion; never the Department Admin workflow.
        if ($user->isSuperAdmin()) {
            throw ValidationException::withMessages(['user' => 'Cannot delete a Super Admin through Employee Management.']);
        }

        if ($user->hasDepartmentAdminRole()) {
            throw ValidationException::withMessages(['user' => 'Cannot delete a Department Admin through Employee Management. Remove their admin assignment first.']);
        }

        if ($user->isLastActiveSuperAdmin()) {
            throw ValidationException::withMessages(['user' => 'Cannot delete the last active Super Admin.']);
        }

        if ((int) $user->id === (int) $request->user()?->id) {
            throw ValidationException::withMessages(['user' => 'You cannot delete your own account.']);
        }

        $snapshot = [
            'target_user_id' => $user->id,
            'target_name' => $user->name,
            'target_email' => $user->email,
            'role' => $user->role?->slug,
            'membership_count' => $user->memberships()->count(),
        ];

        DB::transaction(function () use ($request, $user, $snapshot, $recordAuditLog): void {
            // Audit BEFORE deletion; snapshots preserved; no passwords logged.
            $recordAuditLog->fromRequest($request, 'employee.deleted', User::class, $snapshot['target_user_id'], null, 'success', $snapshot);

            // Permanently remove employee + own memberships; preserve everyone else,
            // departments, features, history. No quotation/customer tables exist.
            $user->delete();
        });

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Employee deleted.']);

        return back();
    }

    private function setActive(Request $request, User $user, bool $active, RecordAuditLog $recordAuditLog): void
    {
        $user->forceFill(['status' => $active ? User::STATUS_ACTIVE : User::STATUS_INACTIVE])->save();

        // Only this user's status changes; employees/memberships/departments untouched.
        $recordAuditLog->fromRequest(
            $request,
            $active ? 'employee.activated' : 'employee.deactivated',
            User::class,
            $user->id,
            null,
            'success',
            ['target_name' => $user->name, 'target_email' => $user->email],
        );
    }

    /** @return Builder<User> */
    private function baseEmployeeQuery(): Builder
    {
        return User::query()->whereDoesntHave('role', fn (Builder $q) => $q->where('slug', Role::SUPER_ADMIN));
    }

    /** @return Builder<User> */
    private function filteredQuery(Request $request): Builder
    {
        $departmentId = $request->integer('department_id');
        $email = $request->string('email')->toString();
        $status = $request->string('status')->toString();
        $search = $request->string('search')->toString();

        return $this->baseEmployeeQuery()
            ->whereHas('memberships')
            ->with(['role:id,name,slug', 'memberships' => fn ($q) => $q->with('role:id,name,slug', 'department:id,name,code,status')])
            // Each filter is optional; only applied when provided.
            ->when($departmentId > 0, fn (Builder $q) => $q->whereHas('memberships', fn (Builder $m) => $m->where('department_id', $departmentId)))
            ->when($email !== '', fn (Builder $q) => $q->where('email', 'like', '%'.mb_strtolower($email).'%'))
            ->when(in_array($status, [User::STATUS_ACTIVE, User::STATUS_INACTIVE], true), fn (Builder $q) => $q->where('status', $status))
            ->when($search !== '', fn (Builder $q) => $q->where(function (Builder $q) use ($search): void {
                $term = '%'.$search.'%';
                $q->where('name', 'like', $term)->orWhere('email', 'like', $term);
            }));
    }

    /** @return array<string, mixed> */
    private function employeePayload(User $user): array
    {
        $memberships = $user->memberships->map(fn (DepartmentMembership $m): array => [
            'id' => $m->id,
            'department_id' => $m->department_id,
            'department' => $m->department?->name,
            'department_code' => $m->department?->code,
            'role' => $m->role?->name,
            'role_slug' => $m->role?->slug,
            'status' => $m->status,
        ])->values()->all();

        $roles = collect($memberships)->pluck('role')->filter()->unique()->values()->all();

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'status' => $user->status,
            'role' => ($user->role !== null ? $user->role->name : null) ?? ($roles[0] ?? null),
            'roles' => $roles,
            'is_department_admin' => $user->hasDepartmentAdminRole(),
            'memberships' => $memberships,
            'department' => $memberships[0]['department'] ?? null,
            'createdAt' => $user->created_at?->toIso8601String(),
        ];
    }
}
