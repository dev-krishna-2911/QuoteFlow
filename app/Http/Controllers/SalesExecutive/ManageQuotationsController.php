<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Http\Controllers\Controller;
use App\Models\Quotation;
use App\Support\Feature;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Manage Quotations: the department's full quotation list with search,
 * filters, sorting and pagination. Always scoped to the executive's own
 * department, resolved on the server.
 */
class ManageQuotationsController extends Controller
{
    public const STATUS_EXPIRED = 'expired';

    /** Statuses that can still run out: anything not accepted or rejected. */
    public const EXPIRABLE = [
        Quotation::STATUS_DRAFT,
        Quotation::STATUS_PENDING_APPROVAL,
        Quotation::STATUS_APPROVED,
        Quotation::STATUS_SENT,
    ];

    /** @var array<string, string> sort key => column */
    private const SORTS = [
        'updated' => 'updated_at',
        'created' => 'created_at',
        'number' => 'quotation_number',
        'issue_date' => 'issue_date',
        'valid_until' => 'valid_until',
        'total' => 'total',
        'status' => 'status',
    ];

    public function __construct(
        private readonly SalesExecutiveContext $context,
    ) {}

    public function __invoke(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_VIEW);

        $department = $this->context->department($request);
        $user = $this->context->user($request);

        $search = trim($request->string('search')->toString());
        $status = $request->string('status')->toString();
        $owner = $request->string('owner')->toString() === 'mine' ? 'mine' : 'all';
        $from = $this->date($request->string('from')->toString());
        $to = $this->date($request->string('to')->toString());
        $sort = array_key_exists($request->string('sort')->toString(), self::SORTS) ? $request->string('sort')->toString() : 'updated';
        $direction = $request->string('direction')->toString() === 'asc' ? 'asc' : 'desc';

        $base = Quotation::query()->where('department_id', $department->id);

        $query = (clone $base)->with(['customer:id,name,email,company', 'creator:id,name']);

        $query->when($search !== '', function (Builder $builder) use ($search): void {
            $term = '%'.$search.'%';
            $builder->where(function (Builder $inner) use ($term): void {
                $inner->where('quotation_number', 'like', $term)
                    ->orWhere('title', 'like', $term)
                    ->orWhere('customer_name', 'like', $term)
                    ->orWhere('customer_company', 'like', $term)
                    ->orWhere('customer_email', 'like', $term)
                    ->orWhereHas('customer', fn (Builder $customer) => $customer
                        ->where('name', 'like', $term)
                        ->orWhere('company', 'like', $term)
                        ->orWhere('email', 'like', $term));
            });
        });

        if ($status === self::STATUS_EXPIRED) {
            $this->expired($query);
        } elseif (in_array($status, Quotation::statuses(), true)) {
            $query->where('status', $status);
        }

        $query->when($owner === 'mine', fn (Builder $builder) => $builder->where('created_by', $user->id));
        $query->when($from !== null, fn (Builder $builder) => $builder->whereDate('issue_date', '>=', (string) $from));
        $query->when($to !== null, fn (Builder $builder) => $builder->whereDate('issue_date', '<=', (string) $to));

        $paginator = $query
            ->orderBy(self::SORTS[$sort], $direction)
            ->orderBy('id', $direction)
            ->paginate(15, ['*'], 'page')
            ->withQueryString();

        $counts = [];
        foreach (Quotation::statuses() as $value) {
            $counts[$value] = (clone $base)->where('status', $value)->count();
        }
        $counts[self::STATUS_EXPIRED] = $this->expired(clone $base)->count();

        $canCreate = $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $canUpdate = $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_UPDATE);

        return Inertia::render('sales-executive/quotations/index', [
            'quotations' => [
                'data' => collect($paginator->items())
                    ->map(fn (Quotation $quotation): array => $this->row($quotation, $canCreate, $canUpdate))
                    ->all(),
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'counts' => $counts,
            'totalCount' => (clone $base)->count(),
            'filters' => [
                'search' => $search,
                'status' => $status === self::STATUS_EXPIRED || in_array($status, Quotation::statuses(), true) ? $status : '',
                'owner' => $owner,
                'from' => $from ?? '',
                'to' => $to ?? '',
                'sort' => $sort,
                'direction' => $direction,
            ],
            'abilities' => [
                'createQuotation' => $canCreate,
            ],
        ]);
    }

    /**
     * @param  Builder<Quotation>  $query
     * @return Builder<Quotation>
     */
    private function expired(Builder $query): Builder
    {
        return $query
            ->whereIn('status', self::EXPIRABLE)
            ->whereNotNull('valid_until')
            ->whereDate('valid_until', '<', now()->toDateString());
    }

    private function date(string $value): ?string
    {
        return preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) === 1 && strtotime($value) !== false ? $value : null;
    }

    /**
     * @return array<string, mixed>
     */
    private function row(Quotation $quotation, bool $canCreate, bool $canUpdate): array
    {
        $isDraft = $quotation->status === Quotation::STATUS_DRAFT;
        $expired = in_array($quotation->status, self::EXPIRABLE, true)
            && $quotation->valid_until !== null
            && $quotation->valid_until->lt(now()->startOfDay());

        return [
            'id' => $quotation->id,
            'number' => $quotation->quotation_number,
            'title' => $quotation->title,
            'customer' => $quotation->customer_name ?? $quotation->customer?->name,
            'customer_company' => $quotation->customer_company ?? $quotation->customer?->company,
            'created_by' => $quotation->creator?->name,
            'issue_date' => $quotation->issue_date->toDateString(),
            'valid_until' => $quotation->valid_until?->toDateString(),
            'expired' => $expired,
            'total' => round((float) $quotation->total, 2),
            'currency' => $quotation->currency ?: 'USD',
            'status' => $quotation->status,
            'status_label' => Quotation::label($quotation->status),
            'hand_edited' => $quotation->isHandEdited(),
            'updated_at' => $quotation->updated_at?->toIso8601String(),
            'actions' => [
                'edit' => $isDraft && $canUpdate && ! $quotation->isHandEdited(),
                'duplicate' => $canCreate,
                'delete' => $isDraft && $canUpdate,
            ],
        ];
    }
}
