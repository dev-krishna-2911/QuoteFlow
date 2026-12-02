<?php

namespace App\Http\Controllers\SuperAdmin;

use App\Actions\SuperAdmin\AuditLogDeletionService;
use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class AuditLogController extends Controller
{
    public function index(Request $request): Response
    {
        Gate::authorize(SuperAdminPermissions::AUDIT_LOGS_VIEW);

        $logs = AuditLog::query()
            ->with(['actor:id,name,email', 'department:id,name,code'])
            ->when($request->string('search')->toString() !== '', fn ($q) => $q->where(function ($q) use ($request): void {
                $term = '%'.$request->string('search')->toString().'%';
                $q->where('action', 'like', $term)->orWhere('actor_label', 'like', $term)->orWhere('target_type', 'like', $term);
            }))
            ->when($request->string('action')->toString() !== '', fn ($q) => $q->where('action', $request->string('action')->toString()))
            ->when($request->integer('department_id') > 0, fn ($q) => $q->where('department_id', $request->integer('department_id')))
            ->when($request->integer('actor_id') > 0, fn ($q) => $q->where('actor_id', $request->integer('actor_id')))
            ->when($request->string('from')->toString() !== '', fn ($q) => $q->where('created_at', '>=', $request->string('from')->toString()))
            ->when($request->string('to')->toString() !== '', fn ($q) => $q->where('created_at', '<=', $request->string('to')->toString().' 23:59:59'))
            ->latest('id')
            ->paginate(25)
            ->withQueryString()
            ->through(fn (AuditLog $log): array => app(SuperAdminController::class)->auditPayload($log));

        return Inertia::render('super-admin/audit/index', [
            'logs' => $logs,
            'totalLogs' => AuditLog::query()->count(),
            'departments' => Department::orderBy('name')->get(['id', 'name', 'code'])->all(),
            'actors' => User::orderBy('name')->get(['id', 'name', 'email'])->all(),
            'actions' => AuditLog::query()->select('action')->distinct()->orderBy('action')->pluck('action')->all(),
            'filters' => [
                'search' => $request->string('search')->toString(),
                'action' => $request->string('action')->toString(),
                'department_id' => $request->integer('department_id'),
                'actor_id' => $request->integer('actor_id'),
                'from' => $request->string('from')->toString(),
                'to' => $request->string('to')->toString(),
            ],
        ]);
    }

    public function show(AuditLog $auditLog): Response
    {
        Gate::authorize(SuperAdminPermissions::AUDIT_LOGS_VIEW);

        $auditLog->load(['actor:id,name,email', 'department']);

        return Inertia::render('super-admin/audit/show', [
            'log' => app(SuperAdminController::class)->auditPayload($auditLog),
        ]);
    }

    /**
     * Permanently delete a single audit log after verifying the acting Super
     * Admin's current password. The deletion is itself audited transactionally.
     */
    public function destroy(Request $request, AuditLog $auditLog, AuditLogDeletionService $deletionService): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::AUDIT_LOGS_DELETE);

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
        ]);

        $actor = $request->user();
        $key = 'audit-log-delete:'.($actor !== null ? $actor->id : 'guest');

        // Rate limit repeated password guessing.
        if (RateLimiter::tooManyAttempts($key, 5)) {
            throw ValidationException::withMessages(['current_password' => 'Too many attempts. Please try again later.']);
        }

        try {
            $deletionService->delete(
                $request->user(),
                $auditLog,
                $validated['current_password'],
                $request->ip(),
            );
        } catch (ValidationException $e) {
            // Only count failed password attempts against the rate limiter.
            if (isset($e->errors()['current_password'])) {
                RateLimiter::hit($key, 60);
            }

            throw $e;
        }

        RateLimiter::clear($key);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Audit log permanently deleted.']);

        return back();
    }

    /**
     * Permanently delete every audit log after verifying the acting Super
     * Admin's current password. The purge itself is recorded transactionally.
     */
    public function destroyAll(Request $request, AuditLogDeletionService $deletionService): RedirectResponse
    {
        Gate::authorize(SuperAdminPermissions::AUDIT_LOGS_DELETE);

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
        ]);

        $actor = $request->user();
        $key = 'audit-log-delete-all:'.($actor !== null ? $actor->id : 'guest');

        // Rate limit repeated password guessing.
        if (RateLimiter::tooManyAttempts($key, 5)) {
            throw ValidationException::withMessages(['current_password' => 'Too many attempts. Please try again later.']);
        }

        try {
            $result = $deletionService->deleteAll(
                $request->user(),
                $validated['current_password'],
                $request->ip(),
            );
        } catch (ValidationException $e) {
            // Only count failed password attempts against the rate limiter.
            if (isset($e->errors()['current_password'])) {
                RateLimiter::hit($key, 60);
            }

            throw $e;
        }

        RateLimiter::clear($key);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $result['deleted_count'] > 0
                ? "{$result['deleted_count']} audit log record(s) permanently deleted."
                : 'No audit logs to delete.',
        ]);

        return back();
    }
}
