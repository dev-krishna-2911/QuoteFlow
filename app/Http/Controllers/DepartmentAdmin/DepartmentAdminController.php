<?php

namespace App\Http\Controllers\DepartmentAdmin;

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Department Admin dashboard + department-scoped views. Every query is scoped
 * to the authenticated admin's assigned active department; backend middleware
 * (`department_admin`) enforces role + membership; no platform-wide data.
 */
class DepartmentAdminController extends Controller
{
    public function dashboard(Request $request): Response
    {
        $department = $this->assignedDepartment($request);
        $membershipIds = $department->memberships()->where('status', DepartmentMembership::STATUS_ACTIVE)->pluck('user_id');

        return Inertia::render('department-admin/dashboard', [
            'department' => $this->departmentPayload($department),
            'stats' => [
                // All metrics scoped to the authenticated admin's department; none platform-wide.
                'totalEmployees' => $department->memberships()->where('status', DepartmentMembership::STATUS_ACTIVE)->count(),
                'totalAdmins' => $department->memberships()->where('status', DepartmentMembership::STATUS_ACTIVE)->whereHas('role', fn ($q) => $q->where('slug', Role::DEPARTMENT_ADMIN))->count(),
                // No products/customers/quotations tables in this codebase; nothing invented.
                'totalProducts' => $this->countTable('products', fn ($q) => $q->where('department_id', $department->id)),
                'totalCustomers' => $this->countTable('customers', fn ($q) => $q->where('department_id', $department->id)),
                'totalQuotations' => $this->countTable('quotations', fn ($q) => $q->where('department_id', $department->id)),
                'pendingApproval' => $this->countTable('quotations', fn ($q) => $q->where('department_id', $department->id)->where('status', 'pending_approval')),
                'approved' => $this->countTable('quotations', fn ($q) => $q->where('department_id', $department->id)->where('status', 'approved')),
                'approvedQuotations' => $this->countTable('quotations', fn ($q) => $q->where('department_id', $department->id)->where('status', 'approved')),
                'rejected' => $this->countTable('quotations', fn ($q) => $q->where('department_id', $department->id)->where('status', 'rejected')),
                'totalQuotationValue' => $this->sumTable('quotations', fn ($q) => $q->where('department_id', $department->id)),
                'hasProductData' => Schema::hasTable('products'),
                'hasCustomerData' => Schema::hasTable('customers'),
                'hasQuotationData' => Schema::hasTable('quotations'),
            ],
            'recentDepartmentActivities' => AuditLog::query()
                ->with(['actor:id,name,email'])
                ->where('department_id', $department->id)
                ->latest('id')
                ->limit(10)
                ->get()
                ->map(fn (AuditLog $log): array => [
                    'id' => $log->id,
                    'actor' => $log->actor_label ?? $log->actor?->name,
                    'action' => $log->action,
                    'result' => $log->result,
                    'createdAt' => $log->created_at?->toIso8601String(),
                ])
                ->all(),
            'employeeIds' => $membershipIds->all(),
            'canImportCsv' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::CSV_IMPORT),
            'canAddEmployee' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::EMPLOYEE_MANAGEMENT),
            'featureAccess' => app(FeatureEntitlementService::class)->featureAccess($request->user(), $department),
        ]);
    }

    public function department(Request $request): Response
    {
        return Inertia::render('department-admin/department', [
            'department' => $this->departmentPayload($this->assignedDepartment($request)),
        ]);
    }

    public function employees(Request $request): Response
    {
        $department = $this->assignedDepartment($request);

        // Department-isolated employee list only. Backend search/filter/pagination.
        $search = $request->string('search')->toString();
        $status = $request->string('status')->toString();
        $role = $request->string('role')->toString();

        $employees = $department->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE) // active membership; employee status filtered below
            ->with(['user:id,name,email,status,created_at', 'role:id,name,slug'])
            ->when($search !== '', function ($query) use ($search): void {
                $term = '%'.$search.'%';
                $query->whereHas('user', fn ($u) => $u->where('name', 'like', $term)->orWhere('email', 'like', $term));
            })
            ->when($role !== '', fn ($query) => $query->whereHas('role', fn ($r) => $r->where('slug', $role)))
            ->when(in_array($status, ['active', 'inactive'], true), fn ($query) => $query->whereHas('user', fn ($u) => $u->where('status', $status)))
            ->orderBy('id')
            ->paginate(15)
            ->withQueryString()
            ->through(function (DepartmentMembership $m): array {
                $addedBy = $m->created_by ? User::find($m->created_by) : null;

                return [
                    'id' => $m->user_id,
                    'membershipId' => $m->id,
                    'name' => $m->user?->name,
                    'email' => $m->user?->email,
                    'role' => $m->role?->name,
                    'roleSlug' => $m->role?->slug,
                    'department' => null, // filled below
                    'status' => $m->user?->status,
                    'membershipStatus' => $m->status,
                    'userStatus' => $m->user?->status,
                    'createdAt' => $m->user?->created_at?->toIso8601String(),
                    'addedBy' => $addedBy !== null ? ($addedBy->name ?: $addedBy->email) : null,
                    'addedById' => $m->created_by,
                ];
            });

        // attach department name without extra queries per row
        $employees->getCollection()->transform(function (array $row) use ($department): array {
            $row['department'] = $department->name;

            return $row;
        });

        return Inertia::render('department-admin/employees', [
            'department' => $this->departmentPayload($department),
            'employees' => $employees,
            'filters' => ['search' => $search, 'status' => $status, 'role' => $role],
            'roles' => Role::orderBy('name')->get(['id', 'name', 'slug'])->all(),
            'canImportCsv' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::CSV_IMPORT),
            'canAddEmployee' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::EMPLOYEE_MANAGEMENT),
            'featureAccess' => app(FeatureEntitlementService::class)->featureAccess($request->user(), $department),
        ]);
    }

    public function activity(Request $request): Response
    {
        $department = $this->assignedDepartment($request);

        return Inertia::render('department-admin/activity', [
            'department' => $this->departmentPayload($department),
            'events' => AuditLog::query()->with('actor:id,name,email')->where('department_id', $department->id)->latest('id')->limit(50)->get()->all(),
            'hasJobMonitoring' => false,
        ]);
    }

    public function reports(Request $request): Response
    {
        $department = $this->assignedDepartment($request);

        return Inertia::render('department-admin/reports', [
            'department' => $this->departmentPayload($department),
            'report' => [
                'totalEmployees' => $department->memberships()->where('status', DepartmentMembership::STATUS_ACTIVE)->count(),
                'auditEvents' => AuditLog::where('department_id', $department->id)->count(),
                'hasQuotationData' => Schema::hasTable('quotations'),
                'hasCustomerData' => Schema::hasTable('customers'),
            ],
        ]);
    }

    public function settings(Request $request): Response
    {
        return Inertia::render('department-admin/settings', [
            'department' => $this->departmentPayload($this->assignedDepartment($request)),
        ]);
    }

    private function assignedDepartment(Request $request): Department
    {
        $user = $request->user();

        // Runtime check (not assert, which is a no-op in production).
        if (! $user instanceof User || ! $user->hasDepartmentAdminRole()) {
            abort(403, 'Department Admin access is required.');
        }

        $department = $user->departmentAdminDepartment();

        if (! $department instanceof Department || ! $department->isActive()) {
            abort(403, 'No active assigned department.');
        }

        return $department;
    }

    /**
     * @return array<string, mixed>
     */
    private function departmentPayload(Department $department): array
    {
        return [
            'id' => $department->id,
            'name' => $department->name,
            'code' => $department->code,
            'description' => $department->description,
            'status' => $department->status,
        ];
    }

    private function countTable(string $table, callable $scope): ?int
    {
        if (! Schema::hasTable($table)) {
            return null;
        }

        return $scope(\DB::table($table))->count();
    }

    private function sumTable(string $table, callable $scope): ?float
    {
        if (! Schema::hasTable($table)) {
            return null;
        }

        /** @var Builder $query */
        $query = $scope(\DB::table($table));
        // Try common total columns; real schema unknown → null when unsupported.
        foreach (['total', 'total_amount', 'amount', 'value', 'grand_total'] as $column) {
            if (Schema::hasColumn($table, $column)) {
                return (float) (clone $query)->sum($column);
            }
        }

        return null;
    }
}
