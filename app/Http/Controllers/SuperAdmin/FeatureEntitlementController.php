<?php

namespace App\Http\Controllers\SuperAdmin;

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\EmployeeFeaturePermission;
use App\Models\FeatureEntitlement;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class FeatureEntitlementController extends Controller
{
    /** Employee-level features shown in the Employee-Level Feature Permissions card. */
    private const EMPLOYEE_FEATURES = [
        Feature::ERP_API_INTEGRATION,
        Feature::EMPLOYEE_MANAGEMENT,
        Feature::SECURE_QUOTATION_LINKS,
        Feature::CSV_IMPORT,
        Feature::CSV_EXPORT,
        Feature::MANUAL_QUOTATION_CREATION,
        Feature::QUOTATION_EMAIL,
    ];

    public function index(Request $request, FeatureEntitlementService $featureEntitlements): Response
    {
        Gate::authorize(SuperAdminPermissions::FEATURES_VIEW);

        $departmentStatus = $request->string('department_status')->toString();
        $departmentSearch = $request->string('department_search')->toString();
        $featureFilter = $request->string('feature')->toString();
        $departmentId = $request->integer('department_id');

        $departments = Department::query()
            ->when($departmentId > 0, fn (Builder $q) => $q->whereKey($departmentId))
            ->when($departmentSearch !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w
                ->where('name', 'like', '%'.$departmentSearch.'%')
                ->orWhere('code', 'like', '%'.$departmentSearch.'%')))
            ->when($departmentStatus !== '', fn (Builder $q) => $q->where('status', $departmentStatus))
            ->orderBy('name')
            ->get(['id', 'name', 'code', 'status']);

        $entitlements = FeatureEntitlement::query()
            ->with(['department:id,name,code,status', 'changedBy:id,name,email'])
            ->when($departmentId > 0, fn (Builder $q) => $q->where('department_id', $departmentId))
            ->when($featureFilter !== '', fn (Builder $q) => $q->whereIn('feature', Feature::storageVariants(Feature::normalize($featureFilter))))
            ->orderBy('department_id')->orderBy('feature')->get();

        // All saved rows for the visible departments, grouped once (no per-row
        // queries). Rows may use legacy lowercase keys; canonicalize on read.
        $savedEntitlements = FeatureEntitlement::query()
            ->whereIn('department_id', $departments->pluck('id'))
            ->orderBy('id')
            ->get()
            ->groupBy('department_id');

        // Department-level matrix for every available department + MVP feature.
        $departmentPermissions = [];
        foreach ($departments as $department) {
            $features = [];
            foreach (Feature::mvpKeys() as $key) {
                // Effective saved value comes from the entitlement service, which
                // applies the documented defaults (DEPARTMENT_ACTIVE mirrors status,
                // EMPLOYEE_MANAGEMENT defaults on for active departments, the rest
                // default off). Never render mock/default toggle values client-side.
                $features[$key] = [
                    'enabled' => $featureEntitlements->enabled($department, $key),
                    'lastUpdated' => null,
                ];
            }

            $rows = $savedEntitlements->get($department->id, collect());

            foreach ($rows as $row) {
                $canonical = Feature::normalize((string) $row->feature);

                if (isset($features[$canonical])) {
                    $features[$canonical]['lastUpdated'] = $row->updated_at?->toIso8601String()
                        ?? $row->changed_at?->toIso8601String();
                }
            }

            $departmentPermissions[] = [
                'id' => $department->id,
                'name' => $department->name,
                'code' => $department->code,
                'status' => $department->status,
                'features' => $features,
                'lastUpdated' => $rows->max('updated_at'),
            ];
        }

        return Inertia::render('super-admin/features/index', [
            'title' => 'Feature Management',
            'breadcrumb' => 'Platform Admin > Feature Management',
            'mvpFeatures' => collect(Feature::mvpKeys())->map(fn (string $k): array => [
                'key' => $k,
                'label' => Feature::label($k),
                'description' => Feature::MVP_DESCRIPTIONS[$k],
            ])->all(),
            'employeeFeatures' => collect(self::EMPLOYEE_FEATURES)->map(fn (string $k): array => [
                'key' => $k,
                'label' => Feature::label($k),
                'description' => Feature::MVP_DESCRIPTIONS[$k],
            ])->all(),
            'entitlements' => $entitlements->all(),
            'departments' => Department::orderBy('name')->get(['id', 'name', 'code', 'status'])->all(),
            'departmentPermissions' => $departmentPermissions,
            'features' => Feature::mvpKeys(),
            // Backwards-compatible prop
            'featureOptions' => collect(Feature::mvpKeys())->map(fn (string $k): array => ['key' => $k, 'label' => Feature::label($k)])->all(),
            'employeePermissions' => $this->employeePermissions($request, $featureEntitlements),
            'history' => $this->featureHistory($request),
            'filters' => [
                'department_id' => $request->integer('department_id'),
                'department_search' => $departmentSearch,
                'department_status' => $departmentStatus,
                'feature' => $featureFilter,
                'feature_search' => $request->string('feature_search')->toString(),
                // employee filters
                'employee_search' => $request->string('employee_search')->toString(),
                'employee_name' => $request->string('employee_name')->toString(),
                'employee_email' => $request->string('employee_email')->toString(),
                'employee_department' => $request->string('employee_department')->toString(),
                'employee_status' => $request->string('employee_status')->toString(),
                'employee_role' => $request->string('employee_role')->toString(),
                'employee_feature' => $request->string('employee_feature')->toString(),
                // history filters
                'history_search' => $request->string('history_search')->toString(),
                'history_department' => $request->string('history_department')->toString(),
                'history_feature' => $request->string('history_feature')->toString(),
                'history_from' => $request->string('history_from')->toString(),
                'history_to' => $request->string('history_to')->toString(),
            ],
            'hasPersistentSettingsStore' => true,
            'canUpdateSettings' => true,
        ]);
    }

    /** Department features for one department (same page, scoped to that department). */
    public function showDepartment(Request $request, Department $department, FeatureEntitlementService $featureEntitlements): Response
    {
        Gate::authorize(SuperAdminPermissions::FEATURES_VIEW);

        $request->merge(['department_id' => $department->id]);

        return $this->index($request, $featureEntitlements);
    }

    /** Update a department-level entitlement. Returns the saved database state. */
    public function update(Request $request, FeatureEntitlementService $featureEntitlements, RecordAuditLog $recordAuditLog): RedirectResponse|JsonResponse
    {
        Gate::authorize(SuperAdminPermissions::FEATURES_UPDATE);

        $validated = $request->validate([
            'department_id' => ['required', 'integer', 'exists:departments,id'],
            'feature' => ['required', 'string', 'max:128', fn (string $attribute, mixed $value, \Closure $fail) => Feature::isValid((string) $value) ? null : $fail('Invalid feature key.')],
            'enabled' => ['required', 'boolean'],
        ]);

        $department = Department::whereKey($validated['department_id'])->firstOrFail();
        $user = $request->user();

        $feature = Feature::normalize((string) $validated['feature']);
        $wasEnabled = $featureEntitlements->enabled($department, $feature);

        // Entitlement write + audit entry are one atomic unit. A failed audit
        // write must never leave a silent permission change behind.
        $entitlement = DB::transaction(function () use ($request, $featureEntitlements, $recordAuditLog, $department, $feature, $wasEnabled, $validated, $user): FeatureEntitlement {
            $saved = $featureEntitlements->setEnabled($department, $feature, (bool) $validated['enabled'], $user);

            $metadata = [
                'scope' => 'department',
                'feature_key' => $feature,
                'feature' => $feature,
                'label' => Feature::label($feature),
                'previous_value' => $wasEnabled,
                'new_value' => (bool) $validated['enabled'],
                'previous_enabled' => $wasEnabled,
                'enabled' => (bool) $validated['enabled'],
                'change' => ($wasEnabled ? 'ON' : 'OFF').' → '.((bool) $validated['enabled'] ? 'ON' : 'OFF'),
                'department_id' => $department->id,
                'department_name' => $department->name,
                'employee_id' => null,
            ];

            $recordAuditLog->fromRequest(
                $request,
                (bool) $validated['enabled'] ? 'feature.enabled' : 'feature.disabled',
                FeatureEntitlement::class,
                $saved->id,
                $department->id,
                'success',
                $metadata,
            );

            return $saved;
        });

        $department->refresh();

        if ($request->expectsJson()) {
            return response()->json([
                'department_id' => $department->id,
                'department_status' => $department->status,
                'feature' => $feature,
                'enabled' => $entitlement->enabled,
                'updated_at' => $entitlement->updated_at?->toIso8601String(),
            ]);
        }

        return back();
    }

    /** Employee list + per-employee overrides. Filters work independently or together; no required field. */
    public function employees(Request $request, FeatureEntitlementService $featureEntitlements): Response
    {
        Gate::authorize(SuperAdminPermissions::FEATURES_VIEW);

        return Inertia::render('super-admin/features/index', [
            'employeePermissions' => $this->employeePermissions($request, $featureEntitlements),
        ]);
    }

    /** Update an employee-level override. Does NOT modify department entitlement or other employees. */
    public function updateEmployee(Request $request, User $user, FeatureEntitlementService $featureEntitlements, RecordAuditLog $recordAuditLog): RedirectResponse|JsonResponse
    {
        Gate::authorize(SuperAdminPermissions::FEATURES_UPDATE);

        $validated = $request->validate([
            'feature' => ['required', 'string', 'max:128', fn (string $attribute, mixed $value, \Closure $fail) => Feature::isValid((string) $value) ? null : $fail('Invalid feature key.')],
            'feature_key' => ['nullable', 'string', 'max:128'],
            'enabled' => ['required', 'boolean'],
            'department_id' => ['nullable', 'integer', 'exists:departments,id'],
        ]);

        $featureInput = (string) ($validated['feature'] ?? $validated['feature_key'] ?? '');
        $feature = Feature::normalize($featureInput);

        if (! Feature::isValid($feature)) {
            abort(422, 'Invalid feature key.');
        }

        // DEPARTMENT_ACTIVE is the department's own status. It is managed only
        // through the department-level toggle so an employee row can never
        // contradict or shadow the real `departments.status` value.
        if ($feature === Feature::DEPARTMENT_ACTIVE) {
            abort(422, 'DEPARTMENT_ACTIVE is a department-level feature.');
        }

        // Validate employee + relationship. Super Admin may pick any employee, but
        // department must match an active membership when supplied.
        $membership = $user->memberships()->where('status', DepartmentMembership::STATUS_ACTIVE)->orderBy('id')->first();
        $department = null;

        if (isset($validated['department_id'])) {
            $department = Department::whereKey($validated['department_id'])->first();
            $belongs = $user->memberships()->where('department_id', $validated['department_id'])->where('status', DepartmentMembership::STATUS_ACTIVE)->exists();
            abort_unless($belongs, 422, 'Employee does not belong to the selected department.');
        } elseif ($membership !== null) {
            $department = $membership->department instanceof Department ? $membership->department : null;
        }

        $previous = $featureEntitlements->employeeOverride($user->id, $feature, $department?->id);

        // Employee override + audit entry are atomic; other employees and the
        // department entitlement are untouched.
        $override = DB::transaction(function () use ($request, $featureEntitlements, $recordAuditLog, $user, $feature, $validated, $previous, $department): EmployeeFeaturePermission {
            $saved = $featureEntitlements->setEmployeeEnabled($user, $feature, (bool) $validated['enabled'], $request->user(), $department);

            $metadata = [
                'scope' => 'employee',
                'feature_key' => $feature,
                'feature' => $feature,
                'label' => Feature::label($feature),
                'previous_value' => $previous,
                'new_value' => (bool) $validated['enabled'],
                'previous_enabled' => $previous,
                'enabled' => (bool) $validated['enabled'],
                'change' => (($previous ?? true) ? 'ON' : 'OFF').' → '.((bool) $validated['enabled'] ? 'ON' : 'OFF'),
                'department_id' => $department?->id,
                'employee_id' => $user->id,
                'employee_name' => $user->name,
                'employee_email' => $user->email,
            ];

            $recordAuditLog->fromRequest(
                $request,
                (bool) $validated['enabled'] ? 'feature.employee_enabled' : 'feature.employee_disabled',
                EmployeeFeaturePermission::class,
                $saved->id,
                $department?->id,
                'success',
                $metadata,
            );

            return $saved;
        });

        if ($request->expectsJson()) {
            return response()->json([
                'user_id' => $user->id,
                'department_id' => $department?->id,
                'feature' => $feature,
                'enabled' => $override->enabled,
                'updated_at' => $override->updated_at?->toIso8601String(),
            ]);
        }

        return back();
    }

    /** Feature configuration history from `audit_logs`. Read-only. */
    public function history(Request $request): Response
    {
        Gate::authorize(SuperAdminPermissions::FEATURES_VIEW);

        return Inertia::render('super-admin/features/index', ['history' => $this->featureHistory($request)]);
    }

    // -----------------------------------------------------------------

    /** @return array<string, mixed> */
    private function employeePermissions(Request $request, FeatureEntitlementService $featureEntitlements): array
    {
        $search = $request->string('employee_search')->toString();
        $name = $request->string('employee_name')->toString();
        $email = $request->string('employee_email')->toString();
        $departmentId = $request->string('employee_department')->toString();
        $status = $request->string('employee_status')->toString();
        $role = $request->string('employee_role')->toString();
        $featureFilter = $request->string('employee_feature')->toString();

        $query = User::query()
            ->with(['memberships.department:id,name,code,status', 'memberships.role:id,name,slug'])
            ->whereNotNull('id')
            ->when($search !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w
                ->where('name', 'like', '%'.$search.'%')
                ->orWhere('email', 'like', '%'.$search.'%')
                ->orWhereHas('memberships.department', fn (Builder $d) => $d->where('name', 'like', '%'.$search.'%')->orWhere('code', 'like', '%'.$search.'%'))))
            ->when($name !== '', fn (Builder $q) => $q->where('name', 'like', '%'.$name.'%'))
            ->when($email !== '', fn (Builder $q) => $q->where('email', 'like', '%'.$email.'%'))
            ->when($status !== '', fn (Builder $q) => $q->where('status', $status))
            ->when($departmentId !== '' && is_numeric($departmentId), fn (Builder $q) => $q->whereHas('memberships', fn (Builder $m) => $m->where('department_id', (int) $departmentId)))
            ->when($role !== '', fn (Builder $q) => $q->whereHas('memberships.role', fn (Builder $r) => $r->where('slug', $role)))
            ->orderBy('name');

        // Only employees (not pure super admins) unless super admins are members; no fake rows.
        $paginator = $query->paginate(15, ['*'], 'employee_page', $request->integer('employee_page', 1))->withQueryString();

        $overrides = EmployeeFeaturePermission::query()->get()->groupBy('user_id');

        $preferredDepartmentId = is_numeric($departmentId) ? (int) $departmentId : null;

        $data = collect($paginator->items())->map(function (User $user) use ($overrides, $featureEntitlements, $preferredDepartmentId): array {
            // When the page is filtered by department, show that membership so
            // the employee toggle edits the correct department's override.
            $membership = $preferredDepartmentId !== null
                ? ($user->memberships->first(fn (DepartmentMembership $m): bool => (int) $m->department_id === $preferredDepartmentId && $m->status === DepartmentMembership::STATUS_ACTIVE)
                    ?? $user->memberships->firstWhere('status', DepartmentMembership::STATUS_ACTIVE)
                    ?? $user->memberships->first())
                : ($user->memberships->firstWhere('status', DepartmentMembership::STATUS_ACTIVE) ?? $user->memberships->first());

            $membershipDepartmentId = $membership?->department?->id;
            $userOverrides = $overrides->get($user->id, collect());

            // Department-scoped row wins; legacy global row only applies when no
            // scoped row exists for the department shown in this row.
            $overrideFor = function (string $key) use ($userOverrides, $membershipDepartmentId): ?EmployeeFeaturePermission {
                if ($membershipDepartmentId !== null) {
                    $scoped = $userOverrides->first(fn (EmployeeFeaturePermission $row): bool => $row->feature_key === $key && (int) $row->department_id === $membershipDepartmentId);

                    if ($scoped !== null) {
                        return $scoped;
                    }
                }

                return $userOverrides->first(fn (EmployeeFeaturePermission $row): bool => $row->feature_key === $key && $row->department_id === null);
            };

            $features = [];
            foreach (self::EMPLOYEE_FEATURES as $key) {
                $override = $overrideFor($key);
                $features[$key] = [
                    'enabled' => $override->enabled ?? true,
                    'explicit' => $override !== null,
                    'effective' => $membership?->department instanceof Department
                        ? $featureEntitlements->can($user, $membership->department, $key)
                        : false,
                ];
            }

            $roleSlug = $membership?->role?->slug;
            $isApplicable = $roleSlug === Role::DEPARTMENT_ADMIN;

            return [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'status' => $user->status,
                'role' => $membership !== null && $membership->role !== null
                    ? $membership->role->name
                    : ($user->role !== null ? $user->role->name : null),
                'roleSlug' => $roleSlug ?? $user->role?->slug,
                'department' => $membership?->department?->name,
                'departmentId' => $membership?->department_id,
                'departmentCode' => $membership?->department?->code,
                'membershipStatus' => $membership?->status,
                'features' => $features,
                'employeeManagementApplicable' => $isApplicable,
                'lastUpdated' => $userOverrides
                    ->filter(fn (EmployeeFeaturePermission $row): bool => $membershipDepartmentId !== null
                        ? ((int) $row->department_id === $membershipDepartmentId || $row->department_id === null)
                        : $row->department_id === null)
                    ->max('updated_at'),
            ];
        })->filter()->values();

        // Feature filter applies independently: keep employees with an explicit override for that feature.
        if ($featureFilter !== '' && Feature::isValid($featureFilter)) {
            $key = Feature::normalize($featureFilter);
            $data = $data->filter(fn (array $employee): bool => (bool) ($employee['features'][$key]['explicit'] ?? false))->values();
        }

        return [
            'data' => $data->all(),
            'current_page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'per_page' => $paginator->perPage(),
            'total' => $paginator->total(),
        ];
    }

    /** @return array<string, mixed> */
    private function featureHistory(Request $request): array
    {
        $search = $request->string('history_search')->toString();
        $departmentId = $request->string('history_department')->toString();
        $featureFilter = $request->string('history_feature')->toString();
        $from = $request->string('history_from')->toString();
        $to = $request->string('history_to')->toString();

        $query = AuditLog::query()
            ->with(['actor:id,name,email', 'department:id,name,code,status'])
            ->where(fn (Builder $q) => $q->where('action', 'like', 'feature.%')->orWhere('action', 'feature.enabled')->orWhere('action', 'feature.disabled'))
            ->when($search !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w
                ->where('actor_label', 'like', '%'.$search.'%')
                ->orWhere('action', 'like', '%'.$search.'%')
                ->orWhere('metadata', 'like', '%'.$search.'%')))
            ->when($departmentId !== '' && is_numeric($departmentId), fn (Builder $q) => $q->where('department_id', (int) $departmentId))
            ->when($featureFilter !== '' && Feature::isValid($featureFilter), fn (Builder $q) => $q->where('metadata', 'like', '%'.Feature::normalize($featureFilter).'%'))
            ->when($from !== '', fn (Builder $q) => $q->whereDate('created_at', '>=', $from))
            ->when($to !== '', fn (Builder $q) => $q->whereDate('created_at', '<=', $to))
            ->orderByDesc('id');

        $paginator = $query->paginate(15, ['*'], 'history_page', $request->integer('history_page', 1))->withQueryString();

        return [
            'data' => collect($paginator->items())->map(fn (AuditLog $log): array => [
                'id' => $log->id,
                'timestamp' => $log->created_at?->toIso8601String(),
                'action' => $log->action,
                'feature' => Feature::label((string) ($log->metadata['feature_key'] ?? $log->metadata['feature'] ?? '')),
                'featureKey' => (string) ($log->metadata['feature_key'] ?? $log->metadata['feature'] ?? ''),
                'department' => $log->department?->name,
                'departmentId' => $log->department_id,
                'employee' => $log->metadata['employee_name'] ?? null,
                'employeeId' => $log->metadata['employee_id'] ?? null,
                'scope' => $log->metadata['scope'] ?? ($log->metadata['employee_id'] ? 'employee' : 'department'),
                'change' => $log->metadata['change'] ?? ((($log->metadata['previous_value'] ?? null) ? 'ON' : 'OFF').' → '.(($log->metadata['new_value'] ?? false) ? 'ON' : 'OFF')),
                'previousValue' => $log->metadata['previous_value'] ?? $log->metadata['previous_enabled'] ?? null,
                'newValue' => $log->metadata['new_value'] ?? $log->metadata['enabled'] ?? null,
                'admin' => $log->actor_label ?? $log->actor->name,
                'adminId' => $log->actor_id,
                'result' => $log->result,
                'ipAddress' => $log->ip_address,
            ])->all(),
            'current_page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'per_page' => $paginator->perPage(),
            'total' => $paginator->total(),
        ];
    }
}
