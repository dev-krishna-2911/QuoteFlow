<?php

namespace App\Http\Controllers\SuperAdmin;

use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class ActivityController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize(SuperAdminPermissions::AUDIT_LOGS_VIEW);

        $departmentId = $request->integer('department_id');
        $actorId = $request->integer('actor_id');

        $baseQuery = fn (): Builder => AuditLog::query()
            ->when($departmentId > 0, fn ($q) => $q->where('department_id', $departmentId))
            ->when($actorId > 0, fn ($q) => $q->where('actor_id', $actorId));

        $recent = $baseQuery()->with(['actor:id,name,email', 'department:id,name,code'])->latest('id')->limit(50)->get()
            ->map(fn (AuditLog $log): array => app(SuperAdminController::class)->auditPayload($log))
            ->all();

        return Inertia::render('super-admin/activity/index', [
            'recentEvents' => $recent,
            // No job/background-task or API-log tables exist; do not fabricate.
            'hasJobMonitoring' => false,
            'hasApiLogging' => false,
            'departments' => Department::orderBy('name')->get(['id', 'name', 'code'])->all(),
            'actors' => User::orderBy('name')->get(['id', 'name', 'email'])->all(),
            'filters' => ['department_id' => $departmentId, 'actor_id' => $actorId],
            'summary' => [
                'platformEvents' => $baseQuery()->count(),
                'featureChanges' => $baseQuery()->whereIn('action', ['feature.enabled', 'feature.disabled'])->count(),
                'adminEvents' => $baseQuery()->where('action', 'like', 'department_admin.%')->count(),
                'departmentEvents' => $baseQuery()->where('action', 'like', 'department.%')->count(),
                'userEvents' => $baseQuery()->where('action', 'like', 'user.%')->count(),
            ],
        ]);
    }
}
