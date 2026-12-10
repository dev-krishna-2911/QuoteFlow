<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\LeadStatus;
use App\Actions\SalesExecutive\RequirementReader;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Lead;
use App\Models\LeadActivity;
use App\Models\Quotation;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Leads (P9): saved customer requirements, visible to the whole department.
 * Reading needs leads.view; every change needs leads.manage. The department
 * always comes from the user's own membership, never from the request.
 */
class LeadController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
        private readonly LeadStatus $status,
        private readonly RequirementReader $reader,
    ) {}

    public function index(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::LEADS_VIEW);
        $department = $this->context->department($request);
        $user = $this->context->user($request);

        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::in(array_keys(Lead::STATUSES))],
            'source' => ['nullable', Rule::in(array_keys(Lead::SOURCES))],
            'owner' => ['nullable', 'string', 'max:20'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'open' => ['nullable', 'integer'],
        ]);
        $search = trim((string) ($validated['search'] ?? ''));
        $owner = (string) ($validated['owner'] ?? 'mine');

        $leads = Lead::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->with(['customer:id,name,company,phone', 'owner:id,name'])
            ->when($search !== '', function (Builder $query) use ($search): void {
                $like = '%'.str_replace(['%', '_'], ['\%', '\_'], mb_strtolower($search)).'%';
                $query->where(function (Builder $inner) use ($like): void {
                    $inner->whereRaw('lower(requirement) like ?', [$like])
                        ->orWhereHas('customer', fn (Builder $customer) => $customer
                            ->whereRaw('lower(name) like ?', [$like])
                            ->orWhereRaw('lower(company) like ?', [$like])
                            ->orWhereRaw('phone like ?', [$like]));
                });
            })
            ->when(isset($validated['status']), fn (Builder $query) => $query->where('status', $validated['status']))
            ->when(isset($validated['source']), fn (Builder $query) => $query->where('source', $validated['source']))
            ->when($owner === 'mine', fn (Builder $query) => $query->where('assigned_to', $user->id))
            ->when(ctype_digit($owner), fn (Builder $query) => $query->where('assigned_to', (int) $owner))
            ->when(isset($validated['from']), fn (Builder $query) => $query->whereDate('created_at', '>=', (string) $validated['from']))
            ->when(isset($validated['to']), fn (Builder $query) => $query->whereDate('created_at', '<=', (string) $validated['to']))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(20)
            ->withQueryString();

        $latest = Quotation::query()
            ->whereIn('lead_id', collect($leads->items())->pluck('id'))
            ->orderBy('id')
            ->get(['id', 'lead_id', 'quotation_number', 'status'])
            ->keyBy('lead_id');

        $base = Lead::query()->where('department_id', $department->id)->whereNull('archived_at');
        $monthStart = now()->startOfMonth();

        return Inertia::render('sales-executive/leads/index', [
            'leads' => [
                'data' => collect($leads->items())->map(fn (Lead $lead): array => $this->row($lead, $latest->get($lead->id)))->all(),
                'current_page' => $leads->currentPage(),
                'last_page' => $leads->lastPage(),
                'total' => $leads->total(),
            ],
            'counts' => [
                'new' => (clone $base)->where('status', Lead::STATUS_NEW)->count(),
                'drafts' => (clone $base)->where('status', Lead::STATUS_DRAFT)->count(),
                'sent_month' => Quotation::query()
                    ->where('department_id', $department->id)
                    ->whereNotNull('lead_id')
                    ->where('sent_at', '>=', $monthStart)
                    ->distinct()
                    ->count('lead_id'),
                'won_month' => (clone $base)->where('status', Lead::STATUS_WON)->where('closed_at', '>=', $monthStart)->count(),
                'won_total' => (clone $base)->where('status', Lead::STATUS_WON)->count(),
            ],
            'filters' => [
                'search' => $search,
                'status' => $validated['status'] ?? '',
                'source' => $validated['source'] ?? '',
                'owner' => $owner,
                'from' => $validated['from'] ?? '',
                'to' => $validated['to'] ?? '',
            ],
            'open' => isset($validated['open']) ? (int) $validated['open'] : null,
            'options' => [
                'statuses' => Lead::STATUSES,
                'sources' => Lead::SOURCES,
                'priorities' => Lead::PRIORITIES,
                'owners' => $this->owners($department),
            ],
            'me' => $user->id,
            'abilities' => $this->abilities($request),
        ]);
    }

    /** The lead drawer: everything about one lead. */
    public function show(Request $request, Lead $lead): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::LEADS_VIEW);
        $department = $this->context->department($request);
        $this->ensureDepartment($lead, $department);

        return response()->json(['lead' => $this->detail($lead, $department)]);
    }

    public function store(Request $request): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::LEADS_MANAGE);
        $department = $this->context->department($request);
        $user = $this->context->user($request);

        $validated = $request->validate([
            'customer_id' => ['nullable', 'integer'],
            'customer_name' => ['required_without:customer_id', 'nullable', 'string', 'max:255'],
            'customer_phone' => ['required_without:customer_id', 'nullable', 'string', 'max:40', 'regex:/^[0-9+()\-\s.]*$/'],
            'customer_company' => ['nullable', 'string', 'max:255'],
            'customer_email' => ['nullable', 'email', 'max:255'],
            ...$this->leadRules(),
            'next_follow_up_at' => ['nullable', 'date', 'after_or_equal:today'],
        ]);

        $lead = DB::transaction(function () use ($request, $validated, $department, $user): Lead {
            $customer = $this->customerFor($request, $department, $validated);
            $assignee = $this->assignee($department, $validated['assigned_to'] ?? null) ?? $user;

            $lead = Lead::create([
                'department_id' => $department->id,
                'customer_id' => $customer->id,
                'created_by' => $user->id,
                'assigned_to' => $assignee->id,
                'requirement' => trim((string) $validated['requirement']),
                'source' => $validated['source'],
                'priority' => $validated['priority'] ?? 'normal',
                'status' => Lead::STATUS_NEW,
                'next_follow_up_at' => $validated['next_follow_up_at'] ?? null,
            ]);
            $this->status->record($lead, 'status', 'Lead saved ('.Lead::SOURCES[$lead->source].')');

            return $lead;
        });

        $this->audit($request, 'lead.created', $lead, $department, ['customer_id' => $lead->customer_id]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Lead saved.']);

        return to_route('sales-executive.leads.index', ['open' => $lead->id]);
    }

    public function update(Request $request, Lead $lead): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::LEADS_MANAGE);
        $department = $this->context->department($request);
        $this->ensureDepartment($lead, $department);
        $validated = $request->validate($this->leadRules());

        $assignee = $this->assignee($department, $validated['assigned_to'] ?? null);
        $lead->fill([
            'requirement' => trim((string) $validated['requirement']),
            'source' => $validated['source'],
            'priority' => $validated['priority'] ?? $lead->priority,
            'assigned_to' => $assignee === null ? $lead->assigned_to : $assignee->id,
        ]);
        $changed = array_keys($lead->getDirty());
        $lead->save();

        if ($changed !== []) {
            $this->status->record($lead, 'note', 'Lead edited: '.implode(', ', array_map(fn (string $key): string => str_replace('_', ' ', $key), $changed)));
            $this->audit($request, 'lead.updated', $lead, $department, ['fields' => $changed]);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Lead updated.']);

        return back();
    }

    /** Follow-up, Won, Lost (with a reason) by hand; Reopen lets the quotations decide again. */
    public function setStatus(Request $request, Lead $lead): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::LEADS_MANAGE);
        $department = $this->context->department($request);
        $this->ensureDepartment($lead, $department);
        $validated = $request->validate([
            'status' => ['required', Rule::in([Lead::STATUS_FOLLOW_UP, Lead::STATUS_WON, Lead::STATUS_LOST, 'reopen'])],
            'reason' => ['required_if:status,'.Lead::STATUS_LOST, 'nullable', 'string', 'max:300'],
        ]);

        if ($validated['status'] === 'reopen') {
            $this->status->reopen($lead);
        } else {
            $reason = $validated['status'] === Lead::STATUS_LOST ? trim((string) $validated['reason']) : null;
            $this->status->move($lead, (string) $validated['status'], $reason);
        }

        $this->audit($request, 'lead.status', $lead, $department, ['status' => $lead->status]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Lead marked '.Lead::STATUSES[$lead->status].'.']);

        return back();
    }

    public function followUp(Request $request, Lead $lead): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::LEADS_MANAGE);
        $department = $this->context->department($request);
        $this->ensureDepartment($lead, $department);
        $validated = $request->validate([
            'next_follow_up_at' => ['required', 'date', 'after_or_equal:today'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $lead->forceFill([
            'next_follow_up_at' => $validated['next_follow_up_at'],
            'follow_up_note' => trim((string) ($validated['note'] ?? '')) ?: null,
        ])->save();
        $this->status->record($lead, 'follow_up', 'Follow-up set for '.$lead->next_follow_up_at?->format('M j, Y').($lead->follow_up_note ? ': '.$lead->follow_up_note : ''));
        $this->audit($request, 'lead.follow_up', $lead, $department);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Follow-up saved.']);

        return back();
    }

    /** Mark done: adds "Follow-up done: {note}" and clears the date and the note. */
    public function followUpDone(Request $request, Lead $lead): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::LEADS_MANAGE);
        $department = $this->context->department($request);
        $this->ensureDepartment($lead, $department);

        if ($lead->next_follow_up_at === null) {
            throw ValidationException::withMessages(['next_follow_up_at' => 'This lead has no follow-up to mark done.']);
        }

        $this->status->record($lead, 'follow_up', 'Follow-up done'.($lead->follow_up_note ? ': '.$lead->follow_up_note : ''));
        $lead->forceFill(['next_follow_up_at' => null, 'follow_up_note' => null])->save();
        $this->audit($request, 'lead.follow_up_done', $lead, $department);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Follow-up done.']);

        return back();
    }

    public function addActivity(Request $request, Lead $lead): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::LEADS_MANAGE);
        $department = $this->context->department($request);
        $this->ensureDepartment($lead, $department);
        $validated = $request->validate([
            'type' => ['required', Rule::in(array_keys(LeadActivity::TYPED))],
            'body' => ['required', 'string', 'max:1000'],
        ]);

        $this->status->record($lead, (string) $validated['type'], trim((string) $validated['body']));
        $lead->touch();

        Inertia::flash('toast', ['type' => 'success', 'message' => LeadActivity::TYPED[$validated['type']].' added.']);

        return back();
    }

    /**
     * For Create quotation from a lead: the lead, checked against the
     * user's department.
     */
    public static function forQuotation(Department $department, int $leadId): ?Lead
    {
        return Lead::query()->where('department_id', $department->id)->whereNull('archived_at')->whereKey($leadId)->first();
    }

    /**
     * @return array<string, mixed>
     */
    private function leadRules(): array
    {
        return [
            'requirement' => ['required', 'string', 'max:'.Lead::MAX_REQUIREMENT],
            'source' => ['required', Rule::in(array_keys(Lead::SOURCES))],
            'priority' => ['nullable', Rule::in(array_keys(Lead::PRIORITIES))],
            'assigned_to' => ['nullable', 'integer'],
        ];
    }

    /**
     * A chosen customer of this department; else the saved customer with the
     * typed phone (D11); else a new customer, when the user may add one.
     *
     * @param  array<string, mixed>  $validated
     */
    private function customerFor(Request $request, Department $department, array $validated): Customer
    {
        if (isset($validated['customer_id'])) {
            $customer = Customer::query()->where('department_id', $department->id)->whereKey((int) $validated['customer_id'])->first();
            if (! $customer instanceof Customer) {
                throw ValidationException::withMessages(['customer_id' => 'Choose a customer of your department.']);
            }

            return $customer;
        }

        $existing = Customer::withSamePhone($department->id, (string) $validated['customer_phone']);
        if ($existing instanceof Customer) {
            return $existing;
        }

        if (! $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_CREATE)) {
            throw ValidationException::withMessages(['customer_name' => 'You may not add customers. Choose a saved customer.']);
        }

        $customer = Customer::create([
            'department_id' => $department->id,
            'name' => trim((string) $validated['customer_name']),
            'phone' => trim((string) $validated['customer_phone']),
            'company' => trim((string) ($validated['customer_company'] ?? '')) ?: null,
            'email' => trim((string) ($validated['customer_email'] ?? '')) ?: null,
            'created_by' => $this->context->user($request)->id,
        ]);
        app(RecordAuditLog::class)('customer.created', $this->context->user($request), 'customer', $customer->id, $department->id, AuditLog::RESULT_SUCCESS, ['from' => 'lead'], $request->ip());

        return $customer;
    }

    private function assignee(Department $department, mixed $userId): ?User
    {
        if ($userId === null) {
            return null;
        }

        $user = User::query()
            ->whereKey((int) $userId)
            ->where('status', User::STATUS_ACTIVE)
            ->whereHas('memberships', fn (Builder $query) => $query->where('department_id', $department->id)->where('status', DepartmentMembership::STATUS_ACTIVE))
            ->first();

        if (! $user instanceof User) {
            throw ValidationException::withMessages(['assigned_to' => 'Choose an active member of your department.']);
        }

        return $user;
    }

    /**
     * @return list<array{id: int, name: string}>
     */
    private function owners(Department $department): array
    {
        return array_values(DepartmentMembership::query()
            ->where('department_id', $department->id)
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->whereHas('user', fn (Builder $query) => $query->where('status', User::STATUS_ACTIVE))
            ->with('user:id,name')
            ->get()
            ->map(fn (DepartmentMembership $membership): array => ['id' => (int) $membership->user_id, 'name' => (string) $membership->user->name])
            ->unique('id')
            ->sortBy('name')
            ->values()
            ->all());
    }

    /**
     * @return array<string, bool>
     */
    private function abilities(Request $request): array
    {
        return [
            'manage' => $this->context->can($request, SalesExecutivePermissions::LEADS_MANAGE),
            'createCustomer' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_CREATE),
            'createQuotation' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION),
            'revise' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function row(Lead $lead, ?Quotation $latest): array
    {
        return [
            'id' => $lead->id,
            'customer' => $lead->customer->only(['id', 'name', 'company', 'phone']),
            'owner' => $lead->owner?->name,
            'requirement' => mb_substr($lead->requirement, 0, 300),
            'source' => $lead->source,
            'status' => $lead->status,
            'priority' => $lead->priority,
            'created_at' => $lead->created_at?->toIso8601String(),
            'next_follow_up_at' => $lead->next_follow_up_at?->toDateString(),
            'overdue' => $lead->next_follow_up_at !== null && $lead->next_follow_up_at->lt(today()) && ! $lead->isClosed(),
            'latest' => $latest === null ? null : [
                'id' => $latest->id,
                'number' => $latest->quotation_number,
                'status' => $latest->status,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function detail(Lead $lead, Department $department): array
    {
        $lead->load(['customer', 'owner:id,name', 'creator:id,name', 'activities' => fn ($query) => $query->with('author:id,name')->latest('created_at')->latest('id')->limit(100)]);
        $quotations = Quotation::query()->where('lead_id', $lead->id)->orderBy('id')->get(['id', 'quotation_number', 'status']);

        return [
            ...$this->row($lead, $quotations->last()),
            'requirement' => $lead->requirement,
            'assigned_to' => $lead->assigned_to,
            'lost_reason' => $lead->lost_reason,
            'follow_up_note' => $lead->follow_up_note,
            'created_by' => $lead->creator?->name,
            'customer' => $lead->customer->only(['id', 'name', 'company', 'phone', 'email', 'contact_person', 'city', 'country']),
            'points' => $this->reader->points($department, $lead->requirement),
            'quotations' => $quotations->map(fn (Quotation $quotation): array => [
                'id' => $quotation->id,
                'number' => $quotation->quotation_number,
                'status' => $quotation->status,
                'status_label' => Quotation::label($quotation->status),
            ])->all(),
            'activities' => $lead->activities->map(fn (LeadActivity $activity): array => [
                'id' => $activity->id,
                'type' => $activity->type,
                'body' => $activity->body,
                'by' => $activity->author?->name,
                'at' => $activity->created_at?->toIso8601String(),
            ])->all(),
        ];
    }

    private function ensureDepartment(Lead $lead, Department $department): void
    {
        abort_unless($lead->department_id === $department->id, 404);
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    private function audit(Request $request, string $action, Lead $lead, Department $department, array $metadata = []): void
    {
        app(RecordAuditLog::class)($action, $this->context->user($request), 'lead', $lead->id, $department->id, AuditLog::RESULT_SUCCESS, $metadata, $request->ip());
    }
}
