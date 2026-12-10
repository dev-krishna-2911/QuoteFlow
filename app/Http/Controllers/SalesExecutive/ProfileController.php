<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\ProfileUpdateRequest;
use App\Models\AuditLog;
use App\Models\Quotation;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Sales Executive self-service profile. Only name and email are editable here;
 * role, department, membership and feature entitlements are never client-set.
 */
class ProfileController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
    ) {}

    public function index(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::DASHBOARD_VIEW);
        $membership = $this->context->membership($request);
        $department = $membership->department;
        $user = $membership->user;

        return Inertia::render('sales-executive/profile/index', [
            'department' => [
                'id' => $department->id,
                'name' => $department->name,
                'code' => $department->code,
                'status' => $department->status,
            ],
            'profile' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'status' => $user->status,
                'created_at' => $user->created_at?->toIso8601String(),
                'role' => $membership->role?->name,
                'department' => $department->name,
                'department_code' => $department->code,
                'department_status' => $department->status,
                'membership_status' => $membership->status,
                'quotation_count' => Quotation::query()
                    ->where('department_id', $department->id)
                    ->where('created_by', $user->id)
                    ->count(),
                'accepted_count' => Quotation::query()
                    ->where('department_id', $department->id)
                    ->where('created_by', $user->id)
                    ->where('status', Quotation::STATUS_ACCEPTED)
                    ->count(),
            ],
            'abilities' => [
                'update' => $this->context->can($request, SalesExecutivePermissions::DASHBOARD_VIEW),
                // P12: the link to what prints on quotations (P5); not for approvers.
                'quotationProfile' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE),
            ],
        ]);
    }

    public function update(ProfileUpdateRequest $request): RedirectResponse
    {
        $user = $this->context->user($request);
        $department = $this->context->department($request);

        $user->fill($request->validated());

        if ($user->isDirty('email')) {
            $user->email_verified_at = null;
        }

        $user->save();

        app(RecordAuditLog::class)(
            'sales_executive.profile_updated',
            $user,
            'user',
            $user->id,
            $department->id,
            AuditLog::RESULT_SUCCESS,
            ['email_changed' => $user->wasChanged('email')],
            $request->ip(),
        );

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Profile updated.']);

        return to_route('sales-executive.profile');
    }
}
