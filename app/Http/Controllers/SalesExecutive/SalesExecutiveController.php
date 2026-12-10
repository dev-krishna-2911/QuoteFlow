<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\User;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Sales Executive module. Authenticated Sales Executive (existing role +
 * membership); department-scoped real data; no platform-wide stats; nothing
 * invented (no quotation/customer/product tables in this codebase).
 */
class SalesExecutiveController extends Controller
{
    public function dashboard(Request $request): Response
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(403);
        }

        $memberships = $user->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->with('department:id,name,code,status', 'role:id,name,slug')
            ->get();

        $departmentIds = $memberships->pluck('department_id')->unique()->values();

        return Inertia::render('sales-executive/dashboard', [
            'employee' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'status' => $user->status,
                'role' => 'Sales Executive',
                'createdAt' => $user->created_at?->toIso8601String(),
            ],
            'memberships' => $memberships->map(fn (DepartmentMembership $m): array => [
                'id' => $m->id,
                'department' => $m->department?->name,
                'department_code' => $m->department?->code,
                'role' => $m->role?->name,
                'role_slug' => $m->role?->slug,
                'status' => $m->status,
                'addedBy' => $m->created_by,
            ])->all(),
            'recentActivity' => AuditLog::query()
                ->where(function ($q) use ($user): void {
                    $q->where('actor_id', $user->id)->orWhere('target_id', $user->id);
                })
                ->latest('id')
                ->limit(10)
                ->get(['id', 'action', 'result', 'created_at'])
                ->map(fn (AuditLog $l): array => [
                    'id' => $l->id,
                    'action' => $l->action,
                    'result' => $l->result,
                    'createdAt' => $l->created_at?->toIso8601String(),
                ])->all(),
            'departmentCount' => $departmentIds->count(),
            // No quotation/customer/product tables; nothing invented.
            'hasQuotationData' => false,
            // Centralized backend-computed feature access (Super Admin governed);
            // frontend hiding is convenience only, Laravel still rejects.
            'featureAccess' => $this->featureAccess(
                $user,
                $memberships->first(fn (DepartmentMembership $m): bool => $m->department?->isActive())?->department,
            ),
        ]);
    }

    /** CSV export of own memberships. Gated by CSV_EXPORT + active department + employee override. */
    public function exportCsv(Request $request): StreamedResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(403);
        }

        $memberships = $user->memberships()->where('status', DepartmentMembership::STATUS_ACTIVE)->with('department:id,name,code', 'role:id,name,slug')->get();

        return response()->streamDownload(function () use ($memberships): void {
            $out = fopen('php://output', 'w');
            if ($out === false) {
                return;
            }
            fputcsv($out, ['department', 'department_code', 'role', 'status']);
            foreach ($memberships as $m) {
                fputcsv($out, [$m->department?->name, $m->department?->code, $m->role?->slug, $m->status]);
            }
            fclose($out);
        }, 'memberships.csv', ['Content-Type' => 'text/csv']);
    }

    /** @return array<string, bool> */
    private function featureAccess(User $user, ?Department $department): array
    {
        if ($department === null) {
            return [];
        }

        return app(FeatureEntitlementService::class)->featureAccess($user, $department);
    }
}
