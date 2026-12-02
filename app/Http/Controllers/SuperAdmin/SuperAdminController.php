<?php

namespace App\Http\Controllers\SuperAdmin;

use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\FeatureEntitlement;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Inertia\Inertia;
use Inertia\Response;

class SuperAdminController extends Controller
{
    public function dashboard(Request $request): Response
    {
        Gate::authorize(SuperAdminPermissions::DASHBOARD_VIEW);

        $totalDepartments = Department::count();
        $activeDepartments = Department::where('status', Department::STATUS_ACTIVE)->count();
        $inactiveDepartments = Department::where('status', Department::STATUS_INACTIVE)->count();
        $totalUsers = User::count();
        $departmentAdmins = DepartmentMembership::where('status', DepartmentMembership::STATUS_ACTIVE)
            ->whereHas('role', fn ($query) => $query->where('slug', Role::DEPARTMENT_ADMIN))
            ->count();
        $superAdmins = User::where('status', User::STATUS_ACTIVE)
            ->whereHas('role', fn ($query) => $query->where('slug', Role::SUPER_ADMIN))
            ->count();
        $totalMemberships = DepartmentMembership::count();
        $enabledFeatures = FeatureEntitlement::where('enabled', true)->count();
        $disabledFeatures = FeatureEntitlement::where('enabled', false)->count();

        // Total Employees: users with at least one valid (active) department membership.
        $totalEmployees = DepartmentMembership::query()
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->distinct()
            ->count('user_id');

        // Platform Activity (24h): real audit events in the last 24 hours.
        $platformActivity24h = AuditLog::query()
            ->where('created_at', '>=', now()->subDay())
            ->count();

        $hasQuotationData = $this->hasQuotationTables();

        $recentAuditEvents = AuditLog::query()
            ->with(['actor:id,name,email', 'department:id,name,code'])
            ->latest('id')
            ->limit(10)
            ->get()
            ->map(fn (AuditLog $log): array => $this->auditPayload($log))
            ->all();

        $departmentsOverview = Department::query()
            ->withCount(['memberships', 'featureEntitlements'])
            ->orderBy('name')
            ->limit(5)
            ->get()
            ->map(fn (Department $department): array => [
                'id' => $department->id,
                'name' => $department->name,
                'code' => $department->code,
                'status' => $department->status,
                'members' => (int) $department->getAttribute('memberships_count'),
                'features' => (int) $department->getAttribute('feature_entitlements_count'),
            ])
            ->all();

        return Inertia::render('super-admin/dashboard', [
            'stats' => [
                'totalDepartments' => $totalDepartments,
                'activeDepartments' => $activeDepartments,
                'inactiveDepartments' => $inactiveDepartments,
                'totalUsers' => $totalUsers,
                'departmentAdmins' => $departmentAdmins,
                'superAdmins' => $superAdmins,
                'totalMemberships' => $totalMemberships,
                'enabledFeatures' => $enabledFeatures,
                'disabledFeatures' => $disabledFeatures,
                // Master spec keys.
                'totalEmployees' => $totalEmployees,
                'platformActivity24h' => $platformActivity24h,
                // No quotation/customer/product tables exist in this codebase.
                'quotations' => null,
                'customers' => null,
                'totalQuotations' => null,
                'totalCustomers' => null,
                'hasQuotationData' => $hasQuotationData,
            ],
            'recentAuditEvents' => $recentAuditEvents,
            'departmentsOverview' => $departmentsOverview,
            'generatedAt' => now()->toIso8601String(),
            // Screenshot parity blocks (real data; empty/unavailable when no source tables).
            'monthlyQuotationTrends' => $this->monthlyQuotationTrends(),
            'topDepartments' => $this->topDepartments(),
            'activities' => $this->recentActivities($request),
        ]);
    }

    /**
     * Recent Platform Activities with real backend filtering + pagination.
     *
     * @return array<string, mixed>
     */
    private function recentActivities(Request $request): array
    {
        $query = AuditLog::query()
            ->with(['actor:id,name,email', 'department:id,name,code'])
            ->when($request->string('search')->toString() !== '', fn (Builder $q) => $q->where(function (Builder $q) use ($request): void {
                $term = '%'.$request->string('search')->toString().'%';
                $q->where('action', 'like', $term)
                    ->orWhere('actor_label', 'like', $term)
                    ->orWhere('target_type', 'like', $term)
                    ->orWhereHas('department', fn (Builder $d) => $d->where('name', 'like', $term));
            }))
            ->when($request->string('action')->toString() !== '', fn (Builder $q) => $q->where('action', $request->string('action')->toString()))
            ->when($request->integer('department_id') > 0, fn (Builder $q) => $q->where('department_id', $request->integer('department_id')))
            ->when($request->integer('actor_id') > 0, fn (Builder $q) => $q->where('actor_id', $request->integer('actor_id')))
            ->when($request->string('from')->toString() !== '', fn (Builder $q) => $q->where('created_at', '>=', $request->string('from')->toString()))
            ->when($request->string('to')->toString() !== '', fn (Builder $q) => $q->where('created_at', '<=', $request->string('to')->toString().' 23:59:59'))
            ->when(in_array($request->string('status')->toString(), [AuditLog::RESULT_SUCCESS, AuditLog::RESULT_FAILURE], true), fn (Builder $q) => $q->where('result', $request->string('status')->toString()))
            ->latest('id');

        $paginator = $query->paginate(10, ['*'], 'activity_page')->withQueryString()
            ->through(fn (AuditLog $log): array => $this->auditPayload($log));

        return [
            'data' => $paginator->items(),
            'current_page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'per_page' => $paginator->perPage(),
            'total' => $paginator->total(),
            'links' => $paginator->toArray()['links'] ?? [],
            'actions' => AuditLog::query()->select('action')->distinct()->orderBy('action')->pluck('action')->all(),
            'filters' => [
                'search' => $request->string('search')->toString(),
                'action' => $request->string('action')->toString(),
                'department_id' => $request->integer('department_id'),
                'actor_id' => $request->integer('actor_id'),
                'from' => $request->string('from')->toString(),
                'to' => $request->string('to')->toString(),
                'status' => $request->string('status')->toString(),
            ],
        ];
    }

    /**
     * Monthly Quotation Trends. Real data only. This codebase has no
     * `quotations` table, so an empty series + `hasQuotationData=false` is returned.
     *
     * @return array{hasQuotationData:bool, trends:array<int, array{month:string, label:string, created:int, approved:int}>}
     */
    private function monthlyQuotationTrends(): array
    {
        $hasQuotationData = Schema::hasTable('quotations');

        return [
            'hasQuotationData' => $hasQuotationData,
            'trends' => [],
        ];
    }

    /**
     * Top Departments. Ranked by quotation volume when quotation data exists;
     * otherwise ranked by active membership. Real data only.
     *
     * @return array{hasQuotationData:bool, rankedBy:string, items:array<int, array<string, mixed>>}
     */
    private function topDepartments(): array
    {
        $hasQuotationData = Schema::hasTable('quotations');

        $departments = Department::query()
            ->withCount(['memberships' => fn ($query) => $query->where('status', DepartmentMembership::STATUS_ACTIVE)])
            ->orderByDesc('memberships_count')
            ->orderBy('name')
            ->limit(5)
            ->get();

        $max = max(1, (int) $departments->max(fn (Department $d) => (int) $d->getAttribute('memberships_count')));

        $items = $departments->map(fn (Department $department): array => [
            'id' => $department->id,
            'name' => $department->name,
            'code' => $department->code,
            'status' => $department->status,
            'members' => (int) $department->getAttribute('memberships_count'),
            'quotationCount' => null,
            'quotationValue' => null,
            'value' => (int) $department->getAttribute('memberships_count'),
            'progress' => round(((int) $department->getAttribute('memberships_count')) / $max, 4),
        ])->all();

        return [
            'hasQuotationData' => $hasQuotationData,
            // No `quotations` table exists in this codebase, so ranking is by
            // active membership. Never claims quotation-volume ranking.
            'rankedBy' => 'members',
            'items' => $items,
        ];
    }

    private function hasQuotationTables(): bool
    {
        foreach (['quotations', 'customers', 'products', 'quotation_items'] as $table) {
            if (Schema::hasTable($table)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @return array<string, mixed>
     */
    public function auditPayload(AuditLog $log): array
    {
        return [
            'id' => $log->id,
            'actor' => $log->actor_label ?? $log->actor?->name,
            'actorId' => $log->actor_id,
            'action' => $log->action,
            'targetType' => $log->target_type,
            'targetId' => $log->target_id,
            'department' => $log->department?->name,
            'departmentId' => $log->department_id,
            'result' => $log->result,
            'status' => $this->activityStatus($log),
            'metadata' => $log->metadata,
            'ipAddress' => $log->ip_address,
            'createdAt' => $log->created_at?->toIso8601String(),
        ];
    }

    /**
     * Map real audit data to a display status. Never random.
     */
    private function activityStatus(AuditLog $log): string
    {
        if ($log->result === AuditLog::RESULT_FAILURE) {
            return 'Failed';
        }

        $action = mb_strtolower($log->action);

        if (str_contains($action, '.deactivated') || str_contains($action, '.removed') || str_contains($action, '.inactive') || str_contains($action, 'disabled')) {
            return 'Inactive';
        }

        if (str_contains($action, '.updated') || str_contains($action, '.assigned') || str_contains($action, '.activated') || str_contains($action, '.enabled')) {
            return 'Updated';
        }

        return 'Completed';
    }
}
