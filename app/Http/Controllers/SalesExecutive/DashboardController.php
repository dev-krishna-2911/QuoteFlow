<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\DepartmentMembership;
use App\Models\Lead;
use App\Models\Quotation;
use App\Models\QuotationEmail;
use App\Support\Feature;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Department-scoped Sales Executive dashboard. Every number comes from the
 * authenticated executive's own department; no platform-wide or invented data.
 */
class DashboardController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
    ) {}

    public function __invoke(Request $request): Response
    {
        $membership = $this->context->membership($request);
        $user = $membership->user;
        $department = $membership->department;

        $this->context->authorize($request, SalesExecutivePermissions::DASHBOARD_VIEW);

        $base = Quotation::query()->where('department_id', $department->id);

        $statusCounts = [];
        foreach (Quotation::statuses() as $status) {
            $statusCounts[$status] = (clone $base)->where('status', $status)->count();
        }

        $total = (clone $base)->count();
        $accepted = $statusCounts[Quotation::STATUS_ACCEPTED] ?? 0;

        $recentQuotations = $this->recentQuotations($request, $department->id);

        $memberships = $user->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->with('department:id,name,code,status', 'role:id,name,slug')
            ->get();

        return Inertia::render('sales-executive/dashboard', [
            'employee' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'status' => $user->status,
                'role' => 'Sales Executive',
                'createdAt' => $user->created_at?->toIso8601String(),
            ],
            'department' => [
                'id' => $department->id,
                'name' => $department->name,
                'code' => $department->code,
                'status' => $department->status,
            ],
            'memberships' => $memberships->map(fn (DepartmentMembership $membershipRow): array => [
                'id' => $membershipRow->id,
                'department' => $membershipRow->department?->name,
                'department_code' => $membershipRow->department?->code,
                'role' => $membershipRow->role?->name,
                'role_slug' => $membershipRow->role?->slug,
                'status' => $membershipRow->status,
                'addedBy' => $membershipRow->created_by,
            ])->all(),
            'recentActivity' => AuditLog::query()
                ->where(function (Builder $query) use ($user): void {
                    $query->where('actor_id', $user->id)->orWhere('target_id', $user->id);
                })
                ->latest('id')
                ->limit(10)
                ->get(['id', 'action', 'result', 'created_at'])
                ->map(fn (AuditLog $log): array => [
                    'id' => $log->id,
                    'action' => $log->action,
                    'result' => $log->result,
                    'createdAt' => $log->created_at?->toIso8601String(),
                ])->all(),
            'departmentCount' => $memberships->pluck('department_id')->unique()->count(),
            'hasQuotationData' => true,
            'featureAccess' => app(FeatureEntitlementService::class)->featureAccess($user, $department),
            'stats' => [
                'totalQuotations' => $total,
                'draft' => $statusCounts[Quotation::STATUS_DRAFT] ?? 0,
                'pendingApproval' => $statusCounts[Quotation::STATUS_PENDING_APPROVAL] ?? 0,
                'approved' => $statusCounts[Quotation::STATUS_APPROVED] ?? 0,
                'rejected' => $statusCounts[Quotation::STATUS_REJECTED] ?? 0,
                'sent' => $statusCounts[Quotation::STATUS_SENT] ?? 0,
                'accepted' => $accepted,
                'totalValue' => round((float) (clone $base)->sum('total'), 2),
                'acceptedValue' => round((float) (clone $base)->where('status', Quotation::STATUS_ACCEPTED)->sum('total'), 2),
            ],
            'trends' => $this->monthlyTrends($department->id),
            'conversion' => [
                'rate' => $total > 0 ? round(($accepted / $total) * 100, 1) : 0.0,
                'breakdown' => collect(Quotation::STATUS_LABELS)
                    ->map(fn (string $label, string $status): array => [
                        'status' => $status,
                        'label' => $label,
                        'count' => $statusCounts[$status] ?? 0,
                    ])->values()->all(),
            ],
            'quotations' => $recentQuotations,
            // "Continue draft" (P2): this salesman's most recently changed draft.
            'continueDraft' => ($draft = Quotation::query()
                ->where('department_id', $department->id)
                ->where('created_by', $user->id)
                ->where('status', Quotation::STATUS_DRAFT)
                ->latest('updated_at')
                ->latest('id')
                ->first()) === null ? null : [
                    'id' => $draft->id,
                    'number' => $draft->quotation_number,
                    'title' => $draft->title,
                    'customer' => $draft->customer_company ?: $draft->customer_name,
                    'total' => round((float) $draft->total, 2),
                    'currency' => $draft->currency ?: 'USD',
                    'updated_at' => $draft->updated_at?->toIso8601String(),
                ],
            // "Leads to quote" (P2), only for users who may see leads: new
            // leads, and quotations emailed to customers this month.
            'leadsCard' => $this->context->can($request, SalesExecutivePermissions::LEADS_VIEW) ? [
                'new' => Lead::query()->where('department_id', $department->id)->whereNull('archived_at')->where('status', Lead::STATUS_NEW)->count(),
                'sentThisMonth' => QuotationEmail::query()
                    ->where('department_id', $department->id)
                    ->where('kind', QuotationEmail::KIND_CUSTOMER)
                    ->where('status', QuotationEmail::STATUS_SENT)
                    ->where('sent_at', '>=', Carbon::now()->startOfMonth())
                    ->distinct()
                    ->count('quotation_id'),
            ] : null,
            // "Waiting for your approval" (approvers only): pending quotations
            // someone else created; ones sent to this approver come first.
            'approvals' => $this->context->canApprove($user, $department)
                ? Quotation::query()
                    ->where('department_id', $department->id)
                    ->where('status', Quotation::STATUS_PENDING_APPROVAL)
                    ->where(fn (Builder $query) => $query->whereNull('created_by')->orWhere('created_by', '!=', $user->id))
                    ->where(fn (Builder $query) => $query->whereNull('submitted_by')->orWhere('submitted_by', '!=', $user->id))
                    ->with(['submitter:id,name', 'creator:id,name'])
                    ->orderByRaw('approver_id = ? desc', [$user->id])
                    ->orderBy('submitted_at')
                    ->limit(20)
                    ->get()
                    ->map(fn (Quotation $quotation): array => [
                        'id' => $quotation->id,
                        'number' => $quotation->quotation_number,
                        'customer' => $quotation->customer_company ?: $quotation->customer_name,
                        'requested_by' => $quotation->submitter->name ?? $quotation->creator?->name,
                        'for_you' => $quotation->approver_id === $user->id,
                        'total' => round((float) $quotation->total, 2),
                        'currency' => $quotation->currency ?: 'USD',
                        'submitted_at' => $quotation->submitted_at?->toIso8601String(),
                    ])->all()
                : null,
            'filters' => [
                'search' => $request->string('search')->toString(),
                'status' => $request->string('status')->toString(),
                'from' => $request->string('from')->toString(),
                'to' => $request->string('to')->toString(),
            ],
            'abilities' => [
                'createQuotation' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE),
                // Paste customer message (P2): opens Create with the paste dialog.
                'pasteMessage' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION),
                'viewCustomers' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_VIEW),
                'viewProducts' => $this->context->can($request, SalesExecutivePermissions::PRODUCTS_VIEW),
                'viewFollowUps' => $this->context->can($request, SalesExecutivePermissions::FOLLOW_UPS_VIEW),
                'viewReports' => $this->context->can($request, SalesExecutivePermissions::REPORTS_VIEW),
                'exportCsv' => $this->context->featureEnabled($request, Feature::CSV_EXPORT),
                'importCsv' => $this->context->featureEnabled($request, Feature::CSV_IMPORT),
                'secureLinks' => $this->context->featureEnabled($request, Feature::SECURE_QUOTATION_LINKS),
                'erp' => $this->context->featureEnabled($request, Feature::ERP_API_INTEGRATION),
            ],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function recentQuotations(Request $request, int $departmentId): array
    {
        $search = $request->string('search')->toString();
        $status = $request->string('status')->toString();
        $from = $request->string('from')->toString();
        $to = $request->string('to')->toString();

        $query = Quotation::query()
            ->where('department_id', $departmentId)
            ->with('customer:id,name,email');

        $query->when($search !== '', function (Builder $builder) use ($search): void {
            $term = '%'.$search.'%';
            $builder->where(function (Builder $inner) use ($term): void {
                $inner->where('quotation_number', 'like', $term)
                    ->orWhere('title', 'like', $term)
                    ->orWhere('customer_name', 'like', $term)
                    ->orWhere('customer_company', 'like', $term)
                    ->orWhereHas('customer', fn (Builder $customer) => $customer
                        ->where('name', 'like', $term)
                        ->orWhere('email', 'like', $term));
            });
        });

        $query->when(in_array($status, Quotation::statuses(), true), fn (Builder $builder) => $builder->where('status', $status));

        $query->when($from !== '', fn (Builder $builder) => $builder->whereDate('issue_date', '>=', $from));
        $query->when($to !== '', fn (Builder $builder) => $builder->whereDate('issue_date', '<=', $to));

        $paginator = $query->latest('id')
            ->paginate(10, ['*'], 'quotation_page')
            ->withQueryString();

        $canShare = $this->context->featureEnabled($request, Feature::SECURE_QUOTATION_LINKS);

        return [
            'data' => collect($paginator->items())->map(fn (Quotation $quotation): array => $this->row($quotation, $canShare))->all(),
            'current_page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'per_page' => $paginator->perPage(),
            'total' => $paginator->total(),
        ];
    }

    /**
     * @return list<array{month:string, label:string, created:int, accepted:int}>
     */
    private function monthlyTrends(int $departmentId): array
    {
        $trends = [];
        $now = Carbon::now()->startOfMonth();

        for ($monthsAgo = 5; $monthsAgo >= 0; $monthsAgo--) {
            $start = $now->copy()->subMonths($monthsAgo)->startOfMonth();
            $end = $start->copy()->endOfMonth();

            $trends[] = [
                'month' => $start->format('Y-m'),
                'label' => $start->format('M Y'),
                'created' => Quotation::query()
                    ->where('department_id', $departmentId)
                    ->whereBetween('created_at', [$start, $end])
                    ->count(),
                'accepted' => Quotation::query()
                    ->where('department_id', $departmentId)
                    ->where('status', Quotation::STATUS_ACCEPTED)
                    ->whereBetween('accepted_at', [$start, $end])
                    ->count(),
            ];
        }

        return $trends;
    }

    /**
     * @return array<string, mixed>
     */
    private function row(Quotation $quotation, bool $canShare): array
    {
        return [
            'id' => $quotation->id,
            'number' => $quotation->quotation_number,
            // P2 chips: Rev n, Lead, and the title under the number.
            'title' => $quotation->title,
            'revision' => $quotation->revision,
            'from_lead' => $quotation->lead_id !== null,
            'currency' => $quotation->currency ?: 'USD',
            // The snapshot taken when saved, so later customer edits never
            // rewrite the list.
            'customer' => $quotation->customer_company ?: ($quotation->customer_name ?? $quotation->customer?->name),
            'customer_email' => $quotation->customer_email ?? $quotation->customer?->email,
            'issue_date' => $quotation->issue_date->toDateString(),
            'valid_until' => $quotation->valid_until?->toDateString(),
            'total' => round((float) $quotation->total, 2),
            'status' => $quotation->status,
            'status_label' => Quotation::label($quotation->status),
            'hand_edited' => $quotation->isHandEdited(),
            'actions' => [
                'view' => true,
                'edit' => $quotation->status === Quotation::STATUS_DRAFT && ! $quotation->isHandEdited(),
                'submit' => $quotation->status === Quotation::STATUS_DRAFT,
                'send' => $quotation->status === Quotation::STATUS_APPROVED,
                'accept' => $quotation->status === Quotation::STATUS_SENT,
                'duplicate' => true,
                'pdf' => true,
                'share' => $canShare,
                'delete' => $quotation->status === Quotation::STATUS_DRAFT,
            ],
        ];
    }
}
