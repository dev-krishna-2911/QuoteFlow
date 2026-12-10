<?php

namespace App\Http\Controllers\SuperAdmin;

use App\Actions\SuperAdmin\CreateDepartmentWithAdmin;
use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;

class DepartmentController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize(SuperAdminPermissions::DEPARTMENTS_VIEW);

        $departments = Department::query()
            ->with(['memberships' => fn ($query) => $query->where('status', DepartmentMembership::STATUS_ACTIVE)->with('role:id,slug', 'user:id,name,email')])
            ->withCount('memberships')
            ->when($request->string('search')->toString() !== '', fn ($query) => $query->where(function ($query) use ($request): void {
                $term = '%'.$request->string('search')->toString().'%';
                $query->where('name', 'like', $term)->orWhere('code', 'like', $term);
            }))
            ->when(in_array($request->string('status')->toString(), [Department::STATUS_ACTIVE, Department::STATUS_INACTIVE], true), fn ($query) => $query->where('status', $request->string('status')->toString()))
            ->orderBy('name')
            ->paginate(15)
            ->withQueryString()
            ->through(fn (Department $department): array => $this->departmentPayload($department));

        return Inertia::render('super-admin/departments/index', [
            'departments' => $departments,
            'filters' => ['search' => $request->string('search')->toString(), 'status' => $request->string('status')->toString()],
            'adminRoleSlug' => Role::DEPARTMENT_ADMIN,
            'users' => User::query()->where('status', User::STATUS_ACTIVE)->orderBy('name')->get(['id', 'name', 'email'])->all(),
        ]);
    }

    public function create(Request $request): Response
    {
        Gate::authorize(SuperAdminPermissions::DEPARTMENTS_CREATE);

        // Eligible existing admins only; never list Super Admins.
        $users = User::query()
            ->where('status', User::STATUS_ACTIVE)
            ->where(function ($query): void {
                $query->whereNull('role_id')->orWhereDoesntHave('role', fn ($role) => $role->where('slug', Role::SUPER_ADMIN));
            })
            ->orderBy('name')
            ->get(['id', 'name', 'email'])
            ->all();

        return Inertia::render('super-admin/departments/create', ['users' => $users]);
    }

    public function store(Request $request, CreateDepartmentWithAdmin $createDepartmentWithAdmin): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::DEPARTMENTS_CREATE);

        $validated = $request->validate($this->departmentRules(null, $request));

        $adminMode = $validated['admin_mode'] ?? 'none';
        $adminData = null;

        if ($adminMode === 'create' || $adminMode === 'existing') {
            // Never allow a Super Admin to be assigned as a Department Admin.
            if ($adminMode === 'existing' && $request->integer('admin_user_id') > 0) {
                $selected = User::whereKey($request->integer('admin_user_id'))->first();
                if ($selected !== null && $selected->isSuperAdmin()) {
                    return back()->withErrors(['admin_user_id' => 'A Super Admin cannot be assigned as a Department Admin.'])->withInput();
                }
            }

            $adminData = [
                'mode' => $adminMode,
                'user_id' => $validated['admin_user_id'] ?? null,
                'name' => $validated['admin_name'] ?? null,
                'email' => $validated['admin_email'] ?? null,
                'password' => $validated['admin_password'] ?? null,
            ];
        }

        $department = $createDepartmentWithAdmin(
            [
                'name' => $validated['name'],
                'code' => $validated['code'] ?? null,
                'description' => $validated['description'] ?? null,
                'status' => $validated['status'],
            ],
            $adminData,
            $request->user(),
            $request->ip(),
        );

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Department and Department Admin created.']);

        return to_route('super-admin.departments.show', $department->id);
    }

    /**
     * @return array<string, mixed>
     */
    private function departmentRules(?int $ignoreDepartmentId, Request $request): array
    {
        $adminMode = $request->string('admin_mode')->toString();

        return [
            'name' => ['required', 'string', 'max:255'],
            'code' => ['nullable', 'string', 'max:64', Rule::unique('departments', 'code')->ignore($ignoreDepartmentId)],
            'description' => ['nullable', 'string', 'max:2000'],
            'status' => ['required', Rule::in([Department::STATUS_ACTIVE, Department::STATUS_INACTIVE])],

            'admin_mode' => ['nullable', Rule::in(['none', 'create', 'existing'])],

            'admin_user_id' => [
                Rule::requiredIf($adminMode === 'existing'),
                'nullable', 'integer', 'exists:users,id',
                Rule::notIn([(string) $request->user()?->id]),
            ],

            'admin_name' => [Rule::requiredIf($adminMode === 'create'), 'nullable', 'string', 'max:255'],
            'admin_email' => [
                Rule::requiredIf($adminMode === 'create'), 'nullable', 'string', 'email', 'max:255',
                Rule::unique('users', 'email'),
            ],
            'admin_password' => [
                Rule::requiredIf($adminMode === 'create'), 'nullable', 'string',
                Password::default(),
                'confirmed',
            ],
            // admin_password_confirmation validated by `confirmed`.
        ];
    }

    public function show(Department $department): Response
    {
        Gate::authorize(SuperAdminPermissions::DEPARTMENTS_VIEW);

        $department->load([
            'memberships' => fn ($query) => $query->with('role:id,name,slug', 'user:id,name,email')->orderBy('status'),
            'featureEntitlements' => fn ($query) => $query->with('changedBy:id,name,email')->orderBy('feature'),
        ]);

        $recentAudit = $department->auditLogs()->with('actor:id,name,email')->latest('id')->limit(10)->get()
            ->map(fn (AuditLog $log): array => app(SuperAdminController::class)->auditPayload($log))
            ->all();

        return Inertia::render('super-admin/departments/show', [
            'department' => $this->departmentPayload($department, true),
            'recentAudit' => $recentAudit,
        ]);
    }

    public function edit(Department $department): Response
    {
        Gate::authorize(SuperAdminPermissions::DEPARTMENTS_UPDATE);

        return Inertia::render('super-admin/departments/edit', [
            'department' => $this->departmentPayload($department, true),
        ]);
    }

    public function update(Request $request, Department $department, RecordAuditLog $recordAuditLog, FeatureEntitlementService $featureEntitlements): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::DEPARTMENTS_UPDATE);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'code' => ['nullable', 'string', 'max:64', Rule::unique('departments', 'code')->ignore($department->id)],
            'description' => ['nullable', 'string', 'max:2000'],
            'status' => ['required', Rule::in([Department::STATUS_ACTIVE, Department::STATUS_INACTIVE])],
        ]);

        $original = $department->only(['name', 'code', 'description', 'status']);
        $department->update($validated);

        // Keep the DEPARTMENT_ACTIVE entitlement row aligned with the real
        // status column; status remains the source of truth for access.
        if ($original['status'] !== $department->status) {
            $featureEntitlements->setEnabled($department, Feature::DEPARTMENT_ACTIVE, $department->isActive(), $request->user());
        }

        $recordAuditLog->fromRequest($request, 'department.updated', Department::class, $department->id, $department->id, 'success', [
            'before' => $original,
            'after' => $department->only(['name', 'code', 'description', 'status']),
        ]);

        return to_route('super-admin.departments.show', $department->id);
    }

    public function activate(Request $request, Department $department, RecordAuditLog $recordAuditLog, FeatureEntitlementService $featureEntitlements): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::DEPARTMENTS_ACTIVATE);

        $department->update(['status' => Department::STATUS_ACTIVE]);
        $featureEntitlements->setEnabled($department, Feature::DEPARTMENT_ACTIVE, true, $request->user());

        $recordAuditLog->fromRequest($request, 'department.activated', Department::class, $department->id, $department->id);

        return back();
    }

    public function deactivate(Request $request, Department $department, RecordAuditLog $recordAuditLog, FeatureEntitlementService $featureEntitlements): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::DEPARTMENTS_DEACTIVATE);

        // Preserve data + memberships + entitlements; block normal ops via backend checks.
        $department->update(['status' => Department::STATUS_INACTIVE]);
        $featureEntitlements->setEnabled($department, Feature::DEPARTMENT_ACTIVE, false, $request->user());

        $recordAuditLog->fromRequest($request, 'department.deactivated', Department::class, $department->id, $department->id);

        return back();
    }

    /**
     * @return array<string, mixed>
     */
    private function departmentPayload(Department $department, bool $detailed = false): array
    {
        $activeMemberships = $department->memberships->where('status', DepartmentMembership::STATUS_ACTIVE);

        $admins = $activeMemberships
            ->filter(fn (DepartmentMembership $membership): bool => $membership->role?->slug === Role::DEPARTMENT_ADMIN)
            ->map(fn (DepartmentMembership $membership): array => [
                'id' => $membership->user_id,
                'name' => $membership->user?->name,
                'email' => $membership->user?->email,
            ])->values()->all();

        $payload = [
            'id' => $department->id,
            'name' => $department->name,
            'code' => $department->code,
            'description' => $department->description,
            'status' => $department->status,
            'createdAt' => $department->created_at?->toIso8601String(),
            'memberCount' => $activeMemberships->count(),
            'membershipCount' => (int) $department->getAttribute('memberships_count'),
            'admins' => $admins,
            'enabledFeatureCount' => $department->relationLoaded('featureEntitlements') ? $department->featureEntitlements->where('enabled', true)->count() : null,
        ];

        if ($detailed) {
            $payload['members'] = $department->memberships->map(fn (DepartmentMembership $membership): array => [
                'id' => $membership->id,
                'userId' => $membership->user_id,
                'name' => $membership->user?->name,
                'email' => $membership->user?->email,
                'role' => $membership->role?->name,
                'roleSlug' => $membership->role?->slug,
                'status' => $membership->status,
            ])->values()->all();
            $payload['featureEntitlements'] = $department->relationLoaded('featureEntitlements') ? $department->featureEntitlements->all() : [];
        }

        return $payload;
    }
}
