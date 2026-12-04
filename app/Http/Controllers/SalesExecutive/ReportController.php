<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Http\Controllers\Controller;
use App\Models\Department;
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
        $base = $this->baseQuery($department, $filters);

        $total = (clone $base)->count();
        $accepted = (clone $base)->where('status', Quotation::STATUS_ACCEPTED)->count();
        $totalValue = round((float) (clone $base)->sum('total'), 2);
        $acceptedValue = round((float) (clone $base)->where('status', Quotation::STATUS_ACCEPTED)->sum('total'), 2);

        $byStatus = collect(Quotation::STATUS_LABELS)
            ->map(fn (string $label, string $status): array => [
                'status' => $status,
                'label' => $label,
                'count' => (clone $base)->where('status', $status)->count(),
            ])->values()->all();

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

        $salesPerformance = (clone $base)
            ->selectRaw('created_by, count(*) as quotations_count, coalesce(sum(total), 0) as total_value')
            ->groupBy('created_by')
            ->orderByDesc('total_value')
            ->limit(10)
            ->get()
            ->map(fn (Quotation $quotation): array => [
                'user_id' => $quotation->created_by,
                'name' => $quotation->created_by !== null
                    ? (User::query()->whereKey($quotation->created_by)->value('name') ?? 'Unknown')
                    : 'Unassigned',
                'quotations_count' => (int) $quotation->getAttribute('quotations_count'),
                'total_value' => round((float) $quotation->getAttribute('total_value'), 2),
            ])->all();

        return Inertia::render('sales-executive/reports/index', [
            'department' => $this->departmentPayload($department),
            'filters' => $filters,
            'summary' => [
                'totalQuotations' => $total,
                'totalValue' => $totalValue,
                'accepted' => $accepted,
                'acceptedValue' => $acceptedValue,
                'conversionRate' => $total > 0 ? round(($accepted / $total) * 100, 1) : 0.0,
            ],
            'byStatus' => $byStatus,
            'monthly' => $this->monthly($department, $filters),
            'topCustomers' => $topCustomers,
            'salesPerformance' => $salesPerformance,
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
            ->with('customer:id,name,email')
            ->orderBy('id')
            ->get();

        return response()->streamDownload(function () use ($quotations): void {
            $out = fopen('php://output', 'w');

            if ($out === false) {
                return;
            }

            fputcsv($out, ['quotation_number', 'customer', 'customer_email', 'status', 'issue_date', 'valid_until', 'total', 'accepted_at']);

            foreach ($quotations as $quotation) {
                fputcsv($out, [
                    $quotation->quotation_number,
                    $quotation->customer?->name,
                    $quotation->customer?->email,
                    Quotation::label($quotation->status),
                    $quotation->issue_date->toDateString(),
                    $quotation->valid_until?->toDateString(),
                    $quotation->total,
                    $quotation->accepted_at?->toIso8601String(),
                ]);
            }

            fclose($out);
        }, 'sales-report.csv', ['Content-Type' => 'text/csv']);
    }

    /**
     * @param  array{from:string, to:string, status:string}  $filters
     * @return Builder<Quotation>
     */
    private function baseQuery(Department $department, array $filters): Builder
    {
        $query = Quotation::query()->where('department_id', $department->id);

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
