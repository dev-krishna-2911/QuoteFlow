<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Http\Controllers\Controller;
use App\Models\Department;
use App\Models\Lead;
use App\Models\Quotation;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Department-scoped sales reporting. All aggregates respect the same filter
 * set and never include another department's data.
 */
class ReportController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
    ) {}

    public function index(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::REPORTS_VIEW);
        $department = $this->context->department($request);

        $filters = $this->filters($request);
        // P11: a quotation and its revisions count once, as the latest version.
        $base = $this->baseQuery($department, $filters);
        $withRevisions = (clone $this->baseQuery($department, $filters, false))->count();

        $total = (clone $base)->count();
        $accepted = (clone $base)->where('status', Quotation::STATUS_ACCEPTED)->count();
        $totalValue = round((float) (clone $base)->sum('total'), 2);
        $acceptedValue = round((float) (clone $base)->where('status', Quotation::STATUS_ACCEPTED)->sum('total'), 2);
        $open = [Quotation::STATUS_PENDING_APPROVAL, Quotation::STATUS_APPROVED, Quotation::STATUS_SENT];
        $pipelineValue = round((float) (clone $base)->whereIn('status', $open)->sum('total'), 2);
        $pipelineCount = (clone $base)->whereIn('status', $open)->count();

        $byStatus = collect(Quotation::STATUS_LABELS)
            ->map(fn (string $label, string $status): array => [
                'status' => $status,
                'label' => $label,
                'count' => (clone $base)->where('status', $status)->count(),
                'value' => round((float) (clone $base)->where('status', $status)->sum('total'), 2),
            ])->values()->all();

        // Leads (P9), only for users who may see them: same dates, by created_at.
        $canLeads = $this->context->can($request, SalesExecutivePermissions::LEADS_VIEW);
        $leads = $canLeads ? $this->leadQuery($department, $filters) : null;
        $won = $leads ? (clone $leads)->where('status', Lead::STATUS_WON)->count() : 0;
        $lost = $leads ? (clone $leads)->where('status', Lead::STATUS_LOST)->count() : 0;
        $leadsBySource = $leads ? collect(Lead::SOURCES)->map(fn (string $label, string $source): array => [
            'source' => $source,
            'label' => $label,
            'leads' => (clone $leads)->where('source', $source)->count(),
            'won' => (clone $leads)->where('source', $source)->where('status', Lead::STATUS_WON)->count(),
        ])->values()->all() : null;

        $topCustomers = (clone $base)
            ->selectRaw(
                'customer_id, count(*) as quotations_count, coalesce(sum(total), 0) as total_value, sum(case when status = ? then 1 else 0 end) as accepted_count',
                [Quotation::STATUS_ACCEPTED],
            )
            ->whereNotNull('customer_id')
            ->groupBy('customer_id')
            ->orderByDesc('total_value')
            ->limit(5)
            ->with('customer:id,name')
            ->get()
            ->map(fn (Quotation $quotation): array => [
                'customer_id' => $quotation->customer_id,
                'name' => $quotation->customer?->name,
                'quotations_count' => (int) $quotation->getAttribute('quotations_count'),
                'accepted_count' => (int) $quotation->getAttribute('accepted_count'),
                'total_value' => round((float) $quotation->getAttribute('total_value'), 2),
            ])->all();

        // By salesman: the executive the quotation is assigned to (else its creator).
        $salesRows = (clone $base)
            ->selectRaw(
                'coalesce(assigned_to, created_by) as salesman_id, count(*) as quotations_count, coalesce(sum(total), 0) as total_value,
                 sum(case when sent_at is not null or status in (?, ?) then 1 else 0 end) as sent_count,
                 sum(case when status = ? then 1 else 0 end) as accepted_count,
                 coalesce(sum(case when status = ? then total else 0 end), 0) as accepted_value',
                [Quotation::STATUS_SENT, Quotation::STATUS_ACCEPTED, Quotation::STATUS_ACCEPTED, Quotation::STATUS_ACCEPTED],
            )
            ->groupByRaw('coalesce(assigned_to, created_by)')
            ->orderByDesc('accepted_value')
            ->orderByDesc('total_value')
            ->limit(20)
            ->toBase()
            ->get();
        $names = User::query()->whereIn('id', $salesRows->pluck('salesman_id')->filter()->all())->pluck('name', 'id');
        $salesPerformance = $salesRows->map(fn (object $row): array => [
            'user_id' => $row->salesman_id === null ? null : (int) $row->salesman_id,
            'name' => $row->salesman_id === null ? 'Unassigned' : ($names[(int) $row->salesman_id] ?? 'Unknown'),
            'quotations_count' => (int) $row->quotations_count,
            'sent_count' => (int) $row->sent_count,
            'accepted_count' => (int) $row->accepted_count,
            'accepted_value' => round((float) $row->accepted_value, 2),
            'total_value' => round((float) $row->total_value, 2),
        ])->values()->all();

        return Inertia::render('sales-executive/reports/index', [
            'department' => $this->departmentPayload($department),
            'filters' => $filters,
            'summary' => [
                'totalQuotations' => $total,
                'withRevisions' => $withRevisions,
                'pipelineValue' => $pipelineValue,
                'pipelineCount' => $pipelineCount,
                'leadWinRate' => $canLeads ? ($won + $lost > 0 ? round($won / ($won + $lost) * 100, 1) : null) : null,
                'leadsWon' => $won,
                'leadsLost' => $lost,
                'totalValue' => $totalValue,
                'accepted' => $accepted,
                'acceptedValue' => $acceptedValue,
                'conversionRate' => $total > 0 ? round(($accepted / $total) * 100, 1) : 0.0,
            ],
            'byStatus' => $byStatus,
            'monthly' => $this->monthly($department, $filters),
            'topCustomers' => $topCustomers,
            'salesPerformance' => $salesPerformance,
            'leadsBySource' => $leadsBySource,
            'currency' => $this->currency($department),
            'abilities' => [
                'export' => $this->context->can($request, SalesExecutivePermissions::REPORTS_EXPORT, Feature::CSV_EXPORT),
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::REPORTS_EXPORT, Feature::CSV_EXPORT);
        $department = $this->context->department($request);

        $filters = $this->filters($request);
        $quotations = $this->baseQuery($department, $filters)
            ->with(['customer:id,name,email', 'assignedExecutive:id,name', 'creator:id,name'])
            ->orderBy('id')
            ->get();

        return response()->streamDownload(function () use ($quotations): void {
            $out = fopen('php://output', 'w');

            if ($out === false) {
                return;
            }

            // P11 columns first; latest versions only; formula-like cells written as text.
            fputcsv($out, ['Number', 'Customer', 'Status', 'Salesman', 'Total', 'Currency', 'Updated', 'Customer email', 'Issue date', 'Valid until', 'Revision', 'Accepted at']);

            foreach ($quotations as $quotation) {
                // The assignee may be gone (null on delete): the creator then.
                $salesman = (string) $quotation->assignedExecutive?->name;
                fputcsv($out, array_map(CustomerController::csvCell(...), [
                    $quotation->quotation_number,
                    $quotation->customer_company ?: ($quotation->customer_name ?? $quotation->customer?->name),
                    Quotation::label($quotation->status),
                    $salesman !== '' ? $salesman : $quotation->creator?->name,
                    number_format((float) $quotation->total, 2, '.', ''),
                    $quotation->currency ?: 'USD',
                    $quotation->updated_at?->toDateTimeString(),
                    $quotation->customer_email ?? $quotation->customer?->email,
                    $quotation->issue_date->toDateString(),
                    $quotation->valid_until?->toDateString(),
                    (string) $quotation->revision,
                    $quotation->accepted_at?->toIso8601String(),
                ]));
            }

            fclose($out);
        }, 'sales-report.csv', ['Content-Type' => 'text/csv']);
    }

    /**
     * @param  array{from:string, to:string, status:string}  $filters
     * @return Builder<Quotation>
     */
    private function baseQuery(Department $department, array $filters, bool $latestOnly = true): Builder
    {
        $query = Quotation::query()->where('department_id', $department->id);

        // Revisions count once: keep a quotation only when no later revision of it exists.
        $query->when($latestOnly, fn (Builder $builder) => $builder->whereNotExists(function ($later): void {
            $later->selectRaw('1')
                ->from('quotations as later')
                ->whereColumn('later.department_id', 'quotations.department_id')
                ->whereRaw('coalesce(later.revision_of, later.id) = coalesce(quotations.revision_of, quotations.id)')
                ->whereColumn('later.revision', '>', 'quotations.revision');
        }));

        $query->when($filters['from'] !== '', fn (Builder $builder) => $builder->whereDate('issue_date', '>=', $filters['from']));
        $query->when($filters['to'] !== '', fn (Builder $builder) => $builder->whereDate('issue_date', '<=', $filters['to']));
        $query->when(in_array($filters['status'], Quotation::statuses(), true), fn (Builder $builder) => $builder->where('status', $filters['status']));

        return $query;
    }

    /**
     * @param  array{from:string, to:string, status:string}  $filters
     * @return list<array{month:string, label:string, created:int, accepted:int, value:float}>
     */
    private function monthly(Department $department, array $filters): array
    {
        $rows = [];
        $now = Carbon::now()->startOfMonth();

        for ($monthsAgo = 5; $monthsAgo >= 0; $monthsAgo--) {
            $start = $now->copy()->subMonths($monthsAgo)->startOfMonth();
            $end = $start->copy()->endOfMonth();

            $query = $this->baseQuery($department, $filters);

            $rows[] = [
                'month' => $start->format('Y-m'),
                'label' => $start->format('M Y'),
                'created' => (clone $query)->whereBetween('created_at', [$start, $end])->count(),
                'accepted' => (clone $query)->where('status', Quotation::STATUS_ACCEPTED)->whereBetween('accepted_at', [$start, $end])->count(),
                'value' => round((float) (clone $query)->whereBetween('created_at', [$start, $end])->sum('total'), 2),
            ];
        }

        return $rows;
    }

    /**
     * @param  array{from:string, to:string, status:string}  $filters
     * @return Builder<Lead>
     */
    private function leadQuery(Department $department, array $filters): Builder
    {
        return Lead::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->when($filters['from'] !== '', fn (Builder $builder) => $builder->whereDate('created_at', '>=', $filters['from']))
            ->when($filters['to'] !== '', fn (Builder $builder) => $builder->whereDate('created_at', '<=', $filters['to']));
    }

    /** The currency most of the department's quotations use, for the money shown. */
    private function currency(Department $department): string
    {
        $currency = Quotation::query()
            ->where('department_id', $department->id)
            ->whereNotNull('currency')
            ->selectRaw('currency, count(*) as uses')
            ->groupBy('currency')
            ->orderByDesc('uses')
            ->value('currency');

        return is_string($currency) && $currency !== '' ? $currency : 'USD';
    }

    /**
     * @return array{from:string, to:string, status:string}
     */
    private function filters(Request $request): array
    {
        return [
            'from' => $request->string('from')->toString(),
            'to' => $request->string('to')->toString(),
            'status' => $request->string('status')->toString(),
        ];
    }

    /**
     * @return array{id:int, name:string, code:?string, status:string}
     */
    private function departmentPayload(Department $department): array
    {
        return [
            'id' => $department->id,
            'name' => $department->name,
            'code' => $department->code,
            'status' => $department->status,
        ];
    }
}
