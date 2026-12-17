<?php

namespace App\Http\Controllers\DepartmentAdmin;

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Http\Controllers\SalesExecutive\CustomerController;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\Item;
use App\Models\Lead;
use App\Models\Quotation;
use App\Models\QuotationFollowUp;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Read-only views over the whole department for its admin: team reports,
 * team leads and follow-ups, and the price list. Money is never added across
 * currencies.
 */
class DepartmentInsightsController extends DepartmentAdminController
{
    private const OPEN = [Quotation::STATUS_PENDING_APPROVAL, Quotation::STATUS_APPROVED, Quotation::STATUS_SENT];

    public function reports(Request $request): Response
    {
        $department = $this->assignedDepartment($request);
        $filters = $this->dateFilters($request);
        $quotations = $this->quotations($department, $filters);
        $accepted = $quotations->where('status', Quotation::STATUS_ACCEPTED);

        $byCurrency = $quotations->groupBy(fn (Quotation $q): string => $q->currency ?: 'USD');

        $salesPeople = [];
        $topCustomers = [];
        foreach ($byCurrency as $currency => $rows) {
            foreach ($rows->groupBy(fn (Quotation $q): int => (int) ($q->assigned_to ?? $q->created_by)) as $mine) {
                $first = $mine->first();
                $won = $mine->where('status', Quotation::STATUS_ACCEPTED);
                $salesPeople[] = [
                    'name' => $this->salesman($first),
                    'currency' => $currency,
                    'quotations' => $mine->count(),
                    'accepted' => $won->count(),
                    'conversion' => round($won->count() / $mine->count() * 100, 1),
                    'total_value' => round((float) $mine->sum('total'), 2),
                    'accepted_value' => round((float) $won->sum('total'), 2),
                ];
            }

            foreach ($rows->groupBy(fn (Quotation $q): string => (string) ($q->customer_company ?: $q->customer_name)) as $name => $theirs) {
                if ($name !== '') {
                    $topCustomers[] = [
                        'name' => $name,
                        'currency' => $currency,
                        'quotations' => $theirs->count(),
                        'total_value' => round((float) $theirs->sum('total'), 2),
                    ];
                }
            }
        }

        $monthly = [];
        for ($ago = 5; $ago >= 0; $ago--) {
            $month = Carbon::now()->startOfMonth()->subMonths($ago);
            $key = $month->format('Y-m');
            $monthly[] = [
                'label' => $month->format('M Y'),
                'created' => $quotations->filter(fn (Quotation $q): bool => $q->issue_date->format('Y-m') === $key)->count(),
                'accepted' => $accepted->filter(fn (Quotation $q): bool => $q->accepted_at?->format('Y-m') === $key)->count(),
            ];
        }

        return Inertia::render('department-admin/reports', [
            'department' => $this->departmentPayload($department),
            'filters' => $filters,
            'summary' => [
                'quotations' => $quotations->count(),
                'accepted' => $accepted->count(),
                'conversion' => $quotations->isEmpty() ? 0 : round($accepted->count() / $quotations->count() * 100, 1),
                'open' => $quotations->whereIn('status', self::OPEN)->count(),
            ],
            'money' => $byCurrency->map(fn (Collection $rows, string $currency): array => [
                'currency' => $currency,
                'total' => round((float) $rows->sum('total'), 2),
                'open' => round((float) $rows->whereIn('status', self::OPEN)->sum('total'), 2),
                'accepted' => round((float) $rows->where('status', Quotation::STATUS_ACCEPTED)->sum('total'), 2),
            ])->values()->all(),
            'byStatus' => collect(Quotation::STATUS_LABELS)->map(fn (string $label, string $status): array => [
                'status' => $status,
                'label' => $label,
                'count' => $quotations->where('status', $status)->count(),
            ])->values()->all(),
            'salesPeople' => collect($salesPeople)->sortByDesc('accepted_value')->values()->all(),
            'topCustomers' => collect($topCustomers)->sortByDesc('total_value')->take(8)->values()->all(),
            'monthly' => $monthly,
            'canExport' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::CSV_EXPORT),
        ]);
    }

    public function exportReport(Request $request): StreamedResponse
    {
        $department = $this->assignedDepartment($request);
        abort_unless(app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::CSV_EXPORT), 403, 'CSV export is turned off for this department.');
        $quotations = $this->quotations($department, $this->dateFilters($request));

        return response()->streamDownload(function () use ($quotations): void {
            $out = fopen('php://output', 'w');
            if ($out === false) {
                return;
            }
            fputcsv($out, ['Number', 'Customer', 'Status', 'Salesman', 'Total', 'Currency', 'Issue date', 'Valid until']);
            foreach ($quotations as $quotation) {
                fputcsv($out, array_map(CustomerController::csvCell(...), [
                    $quotation->quotation_number,
                    $quotation->customer_company ?: $quotation->customer_name,
                    Quotation::label($quotation->status),
                    $this->salesman($quotation),
                    number_format((float) $quotation->total, 2, '.', ''),
                    $quotation->currency ?: 'USD',
                    $quotation->issue_date->toDateString(),
                    $quotation->valid_until?->toDateString(),
                ]));
            }
            fclose($out);
        }, 'department-report.csv', ['Content-Type' => 'text/csv']);
    }

    public function leads(Request $request): Response
    {
        $department = $this->assignedDepartment($request);
        $status = $request->string('status')->toString();
        $owner = $request->integer('owner');
        $search = trim($request->string('search')->toString());
        $today = Carbon::today();

        $leads = Lead::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->with(['customer:id,name,company,phone', 'owner:id,name'])
            ->when(array_key_exists($status, Lead::STATUSES), fn (Builder $q) => $q->where('status', $status))
            ->when($owner > 0, fn (Builder $q) => $q->where('assigned_to', $owner))
            ->when($search !== '', function (Builder $q) use ($search): void {
                $like = '%'.$search.'%';
                $q->where(fn (Builder $inner) => $inner->where('requirement', 'like', $like)
                    ->orWhereHas('customer', fn (Builder $c) => $c->where('name', 'like', $like)->orWhere('company', 'like', $like)));
            })
            ->latest('id')
            ->paginate(15)
            ->withQueryString();

        $leadDue = Lead::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->whereNotIn('status', [Lead::STATUS_WON, Lead::STATUS_LOST])
            ->whereNotNull('next_follow_up_at')
            ->with(['customer:id,name,company', 'owner:id,name'])
            ->orderBy('next_follow_up_at')
            ->get()
            ->map(fn (Lead $lead): array => [
                'key' => 'lead-'.$lead->id,
                'kind' => 'Lead',
                'subject' => $lead->customer->company ?: $lead->customer->name,
                'note' => $lead->follow_up_note ?: $lead->requirement,
                'owner' => $lead->owner?->name,
                'date' => $lead->next_follow_up_at?->toDateString(),
                'overdue' => $lead->next_follow_up_at?->lt($today) ?? false,
                'href' => null,
            ]);

        $quotationDue = QuotationFollowUp::query()
            ->where('department_id', $department->id)
            ->where('status', QuotationFollowUp::STATUS_PENDING)
            ->with(['quotation:id,quotation_number,customer_name,customer_company', 'user:id,name'])
            ->orderBy('follow_up_at')
            ->get()
            ->map(fn (QuotationFollowUp $followUp): array => [
                'key' => 'quotation-'.$followUp->id,
                'kind' => 'Quotation',
                'subject' => trim($followUp->quotation?->quotation_number.' · '.($followUp->quotation?->customer_company ?: $followUp->quotation?->customer_name), ' ·'),
                'note' => $followUp->note,
                'owner' => $followUp->user?->name,
                'date' => $followUp->follow_up_at->toDateString(),
                'overdue' => $followUp->follow_up_at->lt($today),
                'href' => '/sales-executive/quotations/'.$followUp->quotation_id,
            ]);

        return Inertia::render('department-admin/leads', [
            'department' => $this->departmentPayload($department),
            'filters' => ['status' => $status, 'owner' => $owner ?: null, 'search' => $search],
            'statuses' => Lead::STATUSES,
            'owners' => User::query()
                ->whereIn('id', Lead::query()->where('department_id', $department->id)->whereNotNull('assigned_to')->select('assigned_to'))
                ->orderBy('name')
                ->get(['id', 'name']),
            'leads' => $leads->through(fn (Lead $lead): array => [
                'id' => $lead->id,
                'customer' => $lead->customer->company ?: $lead->customer->name,
                'phone' => $lead->customer->phone,
                'requirement' => $lead->requirement,
                'status' => $lead->status,
                'status_label' => Lead::STATUSES[$lead->status] ?? $lead->status,
                'priority' => Lead::PRIORITIES[$lead->priority] ?? $lead->priority,
                'owner' => $lead->owner?->name,
                'next_follow_up' => $lead->next_follow_up_at?->toDateString(),
            ]),
            'due' => $leadDue->concat($quotationDue)->sortBy('date')->values()->all(),
        ]);
    }

    /** No ERP connection exists in this deployment, so the status says exactly that. */
    public function integrations(Request $request): Response
    {
        $department = $this->assignedDepartment($request);

        return Inertia::render('department-admin/integrations', [
            'department' => $this->departmentPayload($department),
            'lastAttemptAt' => AuditLog::query()
                ->where('department_id', $department->id)
                ->where('action', 'integration.erp.sync_attempted')
                ->latest('id')
                ->first()?->created_at?->toIso8601String(),
        ]);
    }

    public function pricing(Request $request): Response
    {
        $department = $this->assignedDepartment($request);
        $search = trim($request->string('search')->toString());

        $items = Item::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->with('specRows')
            ->when($search !== '', function (Builder $q) use ($search): void {
                $like = '%'.$search.'%';
                $q->where(fn (Builder $inner) => $inner->where('name', 'like', $like)->orWhere('code', 'like', $like)->orWhere('category', 'like', $like));
            })
            ->orderBy('category')
            ->orderBy('name')
            ->paginate(25)
            ->withQueryString();

        return Inertia::render('department-admin/pricing', [
            'department' => $this->departmentPayload($department),
            'filters' => ['search' => $search],
            'items' => $items->through(function (Item $item): array {
                $bounds = $item->priceBounds();
                $range = $bounds === null ? null : $item->priceRange([]);
                $brand = $item->brandChoice();

                return [
                    'id' => $item->id,
                    'name' => $item->name,
                    'code' => $item->code,
                    'category' => $item->category,
                    'price' => (float) $item->price,
                    'tax_rate' => (float) $item->tax_rate,
                    'fixed_price' => $item->fixed_price,
                    'min' => $range['min'] ?? null,
                    'max' => $range['max'] ?? null,
                    'brands' => $brand === null ? [] : array_map(fn (string $name, int $i): array => [
                        'name' => $name,
                        'price' => round((float) $item->price + (float) ($brand['prices'][$i] ?? 0), 2),
                    ], $brand['options'], array_keys($brand['options'])),
                ];
            }),
            'canEdit' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::MANUAL_QUOTATION_CREATION),
        ]);
    }

    /** @return array{from:string, to:string} */
    private function dateFilters(Request $request): array
    {
        $valid = $request->validate(['from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d']]);

        return ['from' => (string) ($valid['from'] ?? ''), 'to' => (string) ($valid['to'] ?? '')];
    }

    /**
     * Latest revisions only, so a quotation and its revisions count once.
     *
     * @param  array{from:string, to:string}  $filters
     * @return Collection<int, Quotation>
     */
    private function quotations(Department $department, array $filters): Collection
    {
        return Quotation::query()
            ->where('department_id', $department->id)
            ->latestRevision()
            ->when($filters['from'] !== '', fn (Builder $q) => $q->whereDate('issue_date', '>=', $filters['from']))
            ->when($filters['to'] !== '', fn (Builder $q) => $q->whereDate('issue_date', '<=', $filters['to']))
            ->with(['assignedExecutive:id,name', 'creator:id,name'])
            ->orderBy('id')
            ->get();
    }

    private function salesman(?Quotation $quotation): string
    {
        return $quotation?->assignedExecutive->name ?? $quotation?->creator->name ?? 'Unassigned';
    }
}
