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
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Inertia\Inertia;
use Inertia\Response;

class ReportController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize(SuperAdminPermissions::REPORTS_VIEW);

        $from = $request->string('from')->toString() !== '' ? $request->string('from')->toString() : null;
        $to = $request->string('to')->toString() !== '' ? $request->string('to')->toString().' 23:59:59' : null;
        $departmentId = $request->integer('department_id');

        $departmentComparison = Department::query()
            ->withCount(['memberships'])
            ->orderBy('name')
            ->get()
            ->map(fn (Department $d): array => [
                'id' => $d->id,
                'name' => $d->name,
                'code' => $d->code,
                'status' => $d->status,
                'members' => (int) $d->getAttribute('memberships_count'),
                'enabledFeatures' => FeatureEntitlement::where('department_id', $d->id)->where('enabled', true)->count(),
                'disabledFeatures' => FeatureEntitlement::where('department_id', $d->id)->where('enabled', false)->count(),
                'auditEvents' => AuditLog::where('department_id', $d->id)
                    ->when($from, fn ($q) => $q->where('created_at', '>=', $from))
                    ->when($to, fn ($q) => $q->where('created_at', '<=', $to))
                    ->count(),
            ])
            ->all();

        $auditQuery = AuditLog::query()
            ->when($from, fn ($q) => $q->where('created_at', '>=', $from))
            ->when($to, fn ($q) => $q->where('created_at', '<=', $to))
            ->when($departmentId > 0, fn ($q) => $q->where('department_id', $departmentId));

        return Inertia::render('super-admin/reports/index', [
            'report' => [
                'totalDepartments' => Department::count(),
                'activeDepartments' => Department::where('status', Department::STATUS_ACTIVE)->count(),
                'inactiveDepartments' => Department::where('status', Department::STATUS_INACTIVE)->count(),
                'totalUsers' => User::count(),
                'activeUsers' => User::where('status', User::STATUS_ACTIVE)->count(),
                'departmentAdmins' => DepartmentMembership::where('status', DepartmentMembership::STATUS_ACTIVE)->whereHas('role', fn ($q) => $q->where('slug', Role::DEPARTMENT_ADMIN))->count(),
                'salesExecutives' => DepartmentMembership::where('status', DepartmentMembership::STATUS_ACTIVE)->whereHas('role', fn ($q) => $q->where('slug', Role::SALES_EXECUTIVE))->count(),
                'totalMemberships' => DepartmentMembership::count(),
                'activeMemberships' => DepartmentMembership::where('status', DepartmentMembership::STATUS_ACTIVE)->count(),
                'enabledEntitlements' => FeatureEntitlement::where('enabled', true)->count(),
                'disabledEntitlements' => FeatureEntitlement::where('enabled', false)->count(),
                'auditEvents' => (clone $auditQuery)->count(),
                'auditByAction' => (clone $auditQuery)->select('action', DB::raw('count(*) as total'))->groupBy('action')->orderByDesc('total')->limit(10)->get()->all(),
                // No quotation/customer tables in this codebase.
                'hasQuotationData' => Schema::hasTable('quotations') || Schema::hasTable('customers'),
            ],
            'departmentComparison' => $departmentComparison,
            'departments' => Department::orderBy('name')->get(['id', 'name', 'code'])->all(),
            'filters' => ['from' => $from ? substr($from, 0, 10) : '', 'to' => $to ? substr($to, 0, 10) : '', 'department_id' => $departmentId],
        ]);
    }
}
