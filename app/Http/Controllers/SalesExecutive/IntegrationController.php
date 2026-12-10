<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Support\Feature;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * ERP/API integration surface. No external ERP credentials are configured in
 * this deployment, so status is honestly reported and sync is not performed.
 */
class IntegrationController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
    ) {}

    public function status(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::ERP_SYNC, Feature::ERP_API_INTEGRATION);

        return Inertia::render('sales-executive/integrations/erp', [
            'department' => [
                'id' => $this->context->department($request)->id,
                'name' => $this->context->department($request)->name,
            ],
            'integration' => [
                'feature_enabled' => true,
                'configured' => false,
                'connected' => false,
                'last_attempt_at' => AuditLog::query()
                    ->where('action', 'integration.erp.sync_attempted')
                    ->latest('id')
                    ->value('created_at'),
            ],
        ]);
    }

    public function sync(Request $request): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::ERP_SYNC, Feature::ERP_API_INTEGRATION);
        $department = $this->context->department($request);

        app(RecordAuditLog::class)(
            'integration.erp.sync_attempted',
            $this->context->user($request),
            'integration',
            null,
            $department->id,
            AuditLog::RESULT_FAILURE,
            ['reason' => 'not_configured'],
            $request->ip(),
        );

        Inertia::flash('toast', [
            'type' => 'error',
            'message' => 'ERP sync is unavailable: no ERP/API connection is configured for this deployment.',
        ]);

        return back();
    }
}
