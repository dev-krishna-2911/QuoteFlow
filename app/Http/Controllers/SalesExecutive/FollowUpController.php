<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\FollowUpDueList;
use App\Actions\SalesExecutive\QuotationWorkflow;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\Quotation;
use App\Models\QuotationFollowUp;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Follow-up queue for quotations that are awaiting a response or overdue.
 * Notes and status changes are department-scoped and permission-checked.
 */
class FollowUpController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
        private readonly QuotationWorkflow $workflow,
        private readonly FollowUpDueList $dueList,
    ) {}

    public function index(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::FOLLOW_UPS_VIEW);
        $department = $this->context->department($request);

        $search = $request->string('search')->toString();
        $status = $request->string('status')->toString();
        $overdue = $request->boolean('overdue');

        $query = Quotation::query()
            ->where('department_id', $department->id)
            ->with(['customer:id,name,email', 'followUps' => fn ($builder) => $builder->orderByDesc('follow_up_at')])
            ->where(function (Builder $builder) use ($overdue): void {
                $builder->whereIn('status', [
                    Quotation::STATUS_PENDING_APPROVAL,
                    Quotation::STATUS_APPROVED,
                    Quotation::STATUS_SENT,
                ]);

                if ($overdue) {
                    $builder->orWhere(function (Builder $inner): void {
                        $inner->whereNotNull('valid_until')
                            ->whereDate('valid_until', '<', now()->toDateString())
                            ->whereNotIn('status', [Quotation::STATUS_ACCEPTED, Quotation::STATUS_REJECTED]);
                    });
                }
            });

        $query->when($search !== '', function (Builder $builder) use ($search): void {
            $term = '%'.$search.'%';
            $builder->where(function (Builder $inner) use ($term): void {
                $inner->where('quotation_number', 'like', $term)
                    ->orWhereHas('customer', fn (Builder $customer) => $customer
                        ->where('name', 'like', $term)
                        ->orWhere('email', 'like', $term));
            });
        });

        $query->when(in_array($status, [
            Quotation::STATUS_PENDING_APPROVAL,
            Quotation::STATUS_APPROVED,
            Quotation::STATUS_SENT,
        ], true), fn (Builder $builder) => $builder->where('status', $status));

        $paginator = $query->orderBy('valid_until')
            ->orderByDesc('id')
            ->paginate(15, ['*'], 'follow_up_page')
            ->withQueryString();

        // P10: lead follow-ups (when the user may see leads) merged with the
        // pending quotation follow-ups, grouped Overdue / Today / Upcoming.
        $canLeads = $this->context->can($request, SalesExecutivePermissions::LEADS_VIEW);
        $due = $this->dueList->rows($department, $canLeads, true);
        $user = $this->context->user($request);

        return Inertia::render('sales-executive/follow-ups/index', [
            'department' => $this->departmentPayload($department),
            'due' => $due,
            'dueCounts' => [
                'overdue' => count(array_filter($due, fn (array $row): bool => $row['when'] === 'overdue')),
                'today' => count(array_filter($due, fn (array $row): bool => $row['when'] === 'today')),
                'upcoming' => count(array_filter($due, fn (array $row): bool => $row['when'] === 'upcoming')),
            ],
            'me' => $user->name,
            'types' => QuotationFollowUp::TYPES,
            'followUps' => [
                'data' => collect($paginator->items())->map(fn (Quotation $quotation): array => $this->row($quotation))->all(),
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'filters' => [
                'search' => $search,
                'status' => $status,
                'overdue' => $overdue,
            ],
            'abilities' => [
                'record' => $this->context->can($request, SalesExecutivePermissions::FOLLOW_UPS_UPDATE),
                'updateStatus' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_UPDATE),
                'leads' => $canLeads,
                'manageLeads' => $this->context->can($request, SalesExecutivePermissions::LEADS_MANAGE),
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::FOLLOW_UPS_UPDATE);
        $department = $this->context->department($request);

        $validated = $request->validate([
            'quotation_id' => ['required', 'integer'],
            'note' => ['required', 'string', 'max:2000'],
            'follow_up_at' => ['required', 'date'],
            'follow_up_time' => ['nullable', 'date_format:H:i'],
            'type' => ['nullable', Rule::in(array_keys(QuotationFollowUp::TYPES))],
            'status' => ['nullable', Rule::in([
                Quotation::STATUS_PENDING_APPROVAL,
                Quotation::STATUS_SENT,
                Quotation::STATUS_ACCEPTED,
            ])],
        ]);

        $quotation = Quotation::query()
            ->where('department_id', $department->id)
            ->find((int) $validated['quotation_id']);

        if (! $quotation instanceof Quotation) {
            throw ValidationException::withMessages([
                'quotation_id' => 'The selected quotation does not belong to your department.',
            ]);
        }

        $user = $this->context->user($request);
        $status = isset($validated['status']) ? (string) $validated['status'] : null;

        if ($status !== null) {
            $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE);
        }

        $at = $this->moment((string) $validated['follow_up_at'], $validated['follow_up_time'] ?? null);

        $followUp = QuotationFollowUp::create([
            'quotation_id' => $quotation->id,
            'department_id' => $department->id,
            'user_id' => $user->id,
            'note' => (string) $validated['note'],
            'type' => (string) ($validated['type'] ?? 'call'),
            'follow_up_at' => $at,
            'status' => QuotationFollowUp::STATUS_PENDING,
        ]);

        if ($status !== null) {
            $this->workflow->applyFollowUpStatus($quotation, $status);
        }

        $this->audit($request, 'quotation.follow_up_recorded', $user, $quotation, $department, [
            'follow_up_id' => $followUp->id,
            'follow_up_at' => $at,
            'type' => $followUp->type,
            'status' => $status,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Follow-up recorded.']);

        return back();
    }

    public function complete(Request $request, QuotationFollowUp $followUp): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::FOLLOW_UPS_UPDATE);
        $department = $this->context->department($request);

        if ($followUp->department_id !== $department->id) {
            abort(404);
        }

        if ($followUp->status === QuotationFollowUp::STATUS_COMPLETED) {
            throw ValidationException::withMessages(['follow_up' => 'This follow-up is already done.']);
        }

        $followUp->forceFill(['status' => QuotationFollowUp::STATUS_COMPLETED, 'completed_at' => now()])->save();

        $quotation = Quotation::query()->find($followUp->quotation_id);

        $this->audit($request, 'quotation.follow_up_completed', $this->context->user($request), $quotation, $department, [
            'follow_up_id' => $followUp->id,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Follow-up marked as completed.']);

        return back();
    }

    /** Move a pending quotation follow-up to a new date (and time). */
    public function reschedule(Request $request, QuotationFollowUp $followUp): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::FOLLOW_UPS_UPDATE);
        $department = $this->context->department($request);

        if ($followUp->department_id !== $department->id) {
            abort(404);
        }

        if ($followUp->status !== QuotationFollowUp::STATUS_PENDING) {
            throw ValidationException::withMessages(['follow_up_at' => 'Only a pending follow-up can be moved.']);
        }

        $validated = $request->validate([
            'follow_up_at' => ['required', 'date', 'after_or_equal:today'],
            'follow_up_time' => ['nullable', 'date_format:H:i'],
        ]);

        $from = $followUp->follow_up_at->toDateTimeString();
        $at = $this->moment((string) $validated['follow_up_at'], $validated['follow_up_time'] ?? null);
        $followUp->forceFill(['follow_up_at' => $at])->save();

        $quotation = Quotation::query()->find($followUp->quotation_id);

        $this->audit($request, 'quotation.follow_up_rescheduled', $this->context->user($request), $quotation, $department, [
            'follow_up_id' => $followUp->id,
            'from' => $from,
            'to' => $at,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Follow-up moved.']);

        return back();
    }

    /** "Y-m-d" plus an optional "H:i" as one stored datetime string. */
    private function moment(string $date, mixed $time): string
    {
        $day = substr(trim($date), 0, 10);

        return is_string($time) && $time !== '' ? $day.' '.$time.':00' : $day.' 00:00:00';
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    private function audit(Request $request, string $action, User $user, ?Quotation $quotation, Department $department, array $metadata = []): void
    {
        app(RecordAuditLog::class)(
            $action,
            $user,
            $quotation instanceof Quotation ? 'quotation' : null,
            $quotation?->id,
            $department->id,
            AuditLog::RESULT_SUCCESS,
            $metadata,
            $request->ip(),
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function row(Quotation $quotation): array
    {
        $latest = $quotation->followUps->first();
        $isOverdue = $quotation->valid_until !== null
            && $quotation->valid_until->isPast()
            && ! in_array($quotation->status, [Quotation::STATUS_ACCEPTED, Quotation::STATUS_REJECTED], true);

        return [
            'id' => $quotation->id,
            'number' => $quotation->quotation_number,
            'customer' => $quotation->customer?->name,
            'customer_email' => $quotation->customer?->email,
            'status' => $quotation->status,
            'status_label' => Quotation::label($quotation->status),
            'total' => round((float) $quotation->total, 2),
            'issue_date' => $quotation->issue_date->toDateString(),
            'valid_until' => $quotation->valid_until?->toDateString(),
            'overdue' => $isOverdue,
            'latest_follow_up' => $latest instanceof QuotationFollowUp ? [
                'id' => $latest->id,
                'note' => $latest->note,
                'follow_up_at' => $latest->follow_up_at->toIso8601String(),
                'status' => $latest->status,
            ] : null,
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
