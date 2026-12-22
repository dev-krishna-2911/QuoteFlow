<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\CompanyProfile;
use App\Actions\SalesExecutive\ItemLibrary;
use App\Actions\SalesExecutive\LeadStatus;
use App\Actions\SalesExecutive\QuotationApprovers;
use App\Actions\SalesExecutive\QuotationCalculator;
use App\Actions\SalesExecutive\QuotationImageStore;
use App\Actions\SalesExecutive\QuotationMailer;
use App\Actions\SalesExecutive\QuotationPdfExports;
use App\Actions\SalesExecutive\QuotationPdfRenderer;
use App\Actions\SalesExecutive\QuotationWorkflow;
use App\Actions\SalesExecutive\RequirementReader;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Jobs\RenderQuotationPdf;
use App\Models\Annexure;
use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Item;
use App\Models\Lead;
use App\Models\PlatformSetting;
use App\Models\Product;
use App\Models\Quotation;
use App\Models\QuotationAdditionalCharge;
use App\Models\QuotationEmail;
use App\Models\QuotationFollowUp;
use App\Models\QuotationGroup;
use App\Models\QuotationImage;
use App\Models\QuotationItem;
use App\Models\QuotationLayout;
use App\Models\QuotationLink;
use App\Models\User;
use App\Support\Feature;
use App\Support\HandEdits;
use App\Support\IndianStates;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Department-scoped quotation workflow. Totals, prices, taxes and discounts are
 * always recomputed on the server from the department's own catalog.
 */
class QuotationController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
        private readonly QuotationCalculator $calculator,
        private readonly QuotationWorkflow $workflow,
        private readonly QuotationPdfRenderer $pdfRenderer,
        private readonly QuotationApprovers $approvers,
        private readonly QuotationMailer $mailer,
        private readonly ItemLibrary $library,
        private readonly RequirementReader $requirements,
    ) {}

    /**
     * The lead chip: "Lead · WhatsApp · {date}".
     *
     * @return array{id: int, source: string, source_label: string, created_at: ?string}
     */
    private function leadSummary(Lead $lead): array
    {
        return [
            'id' => $lead->id,
            'source' => $lead->source,
            'source_label' => Lead::SOURCES[$lead->source] ?? $lead->source,
            'created_at' => $lead->created_at?->toIso8601String(),
        ];
    }

    /**
     * Paste customer message (P3.16): the phone, email, saved customer and
     * product points found in the text, from this department's data only.
     */
    public function readMessage(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $validated = $request->validate([
            'text' => ['required', 'string', 'max:'.RequirementReader::MAX_TEXT],
        ]);

        return response()->json($this->requirements->read($department, (string) $validated['text']));
    }

    /**
     * The lead a save links to (P9): a lead of this department chosen on
     * Create (?lead=), or "Also save it as a lead" from a pasted message,
     * which needs leads.manage. Read before saving; applied once per quotation.
     *
     * @return array{link: ?Lead, source: ?string, user: User}
     */
    private function leadPlan(Request $request, Department $department): array
    {
        $validated = $request->validate([
            'lead_id' => ['nullable', 'integer'],
            'save_as_lead' => ['sometimes', 'boolean'],
            'lead_source' => ['nullable', 'in:'.implode(',', array_keys(Lead::SOURCES))],
        ]);
        $user = $this->context->user($request);

        if (isset($validated['lead_id'])) {
            $lead = LeadController::forQuotation($department, (int) $validated['lead_id']);
            if (! $lead instanceof Lead) {
                throw ValidationException::withMessages(['lead_id' => 'This lead is not in your department.']);
            }

            return ['link' => $lead, 'source' => null, 'user' => $user];
        }

        if ((bool) ($validated['save_as_lead'] ?? false)) {
            if (! $this->context->can($request, SalesExecutivePermissions::LEADS_MANAGE)) {
                throw ValidationException::withMessages(['save_as_lead' => 'You may not save leads.']);
            }

            return ['link' => null, 'source' => (string) ($validated['lead_source'] ?? 'whatsapp'), 'user' => $user];
        }

        return ['link' => null, 'source' => null, 'user' => $user];
    }

    /**
     * @param  array{link: ?Lead, source: ?string, user: User}  $plan
     */
    private function attachLead(Quotation $quotation, array $plan): void
    {
        if ($quotation->lead_id !== null) {
            return;
        }

        $lead = $plan['link'];
        // A lead needs a saved customer; a customer typed only on the
        // quotation is not one, so no lead is made for it.
        if (! $lead instanceof Lead && $plan['source'] !== null && $quotation->requirement_text !== null && $quotation->customer_id !== null) {
            $lead = Lead::create([
                'department_id' => $quotation->department_id,
                'customer_id' => $quotation->customer_id,
                'created_by' => $plan['user']->id,
                'assigned_to' => $plan['user']->id,
                'requirement' => $quotation->requirement_text,
                'source' => $plan['source'],
                'status' => Lead::STATUS_NEW,
            ]);
            app(LeadStatus::class)->record($lead, 'status', 'Lead saved from a pasted message ('.Lead::SOURCES[$lead->source].')');
            app(RecordAuditLog::class)('lead.created', $plan['user'], 'lead', $lead->id, $quotation->department_id, AuditLog::RESULT_SUCCESS, ['quotation_id' => $quotation->id]);
        }

        if ($lead instanceof Lead) {
            $quotation->forceFill(['lead_id' => $lead->id])->save();
        }
    }

    /**
     * The customer requirement panel (P3.12): the saved text and its points.
     * Never printed.
     *
     * @return array{text: ?string, source: ?string, points: list<array<string, mixed>>}
     */
    private function requirementPayload(Quotation $quotation, Department $department): array
    {
        $text = $quotation->requirement_text;

        return [
            'text' => $text,
            'source' => $quotation->requirement_source,
            'points' => $text === null || trim($text) === '' ? [] : $this->requirements->points($department, $text),
        ];
    }

    public function create(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $user = $this->context->user($request);

        // "Use" on the Items list: start the quotation with that item. Only an
        // active item of this department; anything else starts as usual.
        // New quotations start from the salesman's default terms (P5).
        $terms = SalesProfileController::resolve($user, $department, app(CompanyProfile::class))->defaultTerms();
        $validityDays = $terms['validity_days'] ?? 14;

        $startItem = $request->integer('item') > 0
            ? Item::query()->where('department_id', $department->id)->whereNull('archived_at')->find($request->integer('item'))
            : null;

        // Create quotation from a lead (P9): its customer, requirement and lines.
        $lead = $request->integer('lead') > 0 ? LeadController::forQuotation($department, $request->integer('lead')) : null;

        return Inertia::render('sales-executive/quotations/create', [
            'startItem' => $startItem instanceof Item ? $this->library->payload($startItem) : null,
            'lead' => $lead instanceof Lead ? [
                ...$this->leadSummary($lead),
                'customer_id' => $lead->customer_id,
                'requirement' => $lead->requirement,
                'points' => $this->requirements->points($department, $lead->requirement),
            ] : null,
            'from' => $this->previewFrom($user, $department),
            'states' => IndianStates::options(),
            'department' => $this->departmentPayload($department),
            'company' => app(CompanyProfile::class)->get($department),
            'customers' => $this->customerOptions($department),
            'products' => $this->productOptions($department),
            'executives' => $this->executiveOptions($department),
            'layouts' => QuotationLayoutController::choices($department),
            'builtInLayout' => QuotationLayout::builtIn(),
            'defaults' => [
                'issue_date' => now()->toDateString(),
                'valid_until' => now()->addDays($validityDays)->toDateString(),
                'assigned_to' => $user->id,
                'payment_terms' => $terms['payment_terms'],
                'delivery_terms' => $terms['delivery_terms'],
                'warranty_terms' => $terms['warranty_terms'],
                'currency' => $this->startCurrency($department),
            ],
            'maxDiscountPercent' => QuotationCalculator::MAX_DISCOUNT_PERCENT,
            'linkExpiryDays' => 15,
            'apiIntegrationEnabled' => $this->context->featureEnabled($request, Feature::ERP_API_INTEGRATION),
            'abilities' => [
                'createCustomer' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_CREATE),
                'generateLink' => $this->context->can($request, SalesExecutivePermissions::QUOTATION_LINKS_MANAGE, Feature::SECURE_QUOTATION_LINKS),
                'importLines' => QuotationLineImportController::allowed($this->context, $request),
                'saveDefaultTerms' => true,
                'saveToItems' => true,
                'saveLead' => $this->context->can($request, SalesExecutivePermissions::LEADS_MANAGE),
            ],
        ]);
    }

    /**
     * Price memory (P3.7): the last price this department quoted for a typed
     * line of this name, this customer's quotations first. Typed and Items
     * main lines only; catalog lines always take the catalog price.
     */
    public function priceMemory(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'customer_id' => ['nullable', 'integer'],
            'except' => ['nullable', 'integer'],
        ]);

        $name = mb_strtolower(trim((string) $validated['name']));
        $customerId = isset($validated['customer_id']) ? (int) $validated['customer_id'] : null;
        $except = isset($validated['except']) ? (int) $validated['except'] : null;

        $base = QuotationItem::query()
            ->join('quotations', 'quotations.id', '=', 'quotation_items.quotation_id')
            ->where('quotations.department_id', $department->id)
            ->whereNull('quotation_items.parent_id')
            ->whereIn('quotation_items.line_type', [QuotationItem::TYPE_CUSTOM, QuotationItem::TYPE_ITEM])
            ->whereRaw('lower(quotation_items.name) = ?', [$name])
            ->when($except !== null, fn ($query) => $query->where('quotations.id', '!=', $except))
            ->orderByDesc('quotations.issue_date')
            ->orderByDesc('quotations.id')
            ->select(['quotation_items.unit_price', 'quotation_items.currency', 'quotations.quotation_number', 'quotations.issue_date', 'quotations.customer_id']);

        $row = $customerId === null ? null : (clone $base)->where('quotations.customer_id', $customerId)->first();
        $row ??= $base->first();

        if ($row === null) {
            return response()->json(['memory' => null]);
        }

        return response()->json(['memory' => [
            'unit_price' => round((float) $row->getAttribute('unit_price'), 2),
            'currency' => $row->getAttribute('currency'),
            'number' => $row->getAttribute('quotation_number'),
            'issue_date' => Carbon::parse((string) $row->getAttribute('issue_date'))->toDateString(),
            'same_customer' => $customerId !== null && (int) $row->getAttribute('customer_id') === $customerId,
        ]]);
    }

    /**
     * Repeat past items (P3.6): the department's quotations to pick from,
     * this customer's first.
     */
    public function repeatSources(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'customer_id' => ['nullable', 'integer'],
            'except' => ['nullable', 'integer'],
        ]);
        $search = trim((string) ($validated['search'] ?? ''));
        $customerId = isset($validated['customer_id']) ? (int) $validated['customer_id'] : 0;

        $quotations = Quotation::query()
            ->where('department_id', $department->id)
            ->when(isset($validated['except']), fn ($query) => $query->whereKeyNot((int) $validated['except']))
            ->whereHas('items')
            ->when($search !== '', function ($query) use ($search): void {
                $term = '%'.$search.'%';
                $query->where(fn ($inner) => $inner
                    ->where('quotation_number', 'like', $term)
                    ->orWhere('title', 'like', $term)
                    ->orWhere('customer_name', 'like', $term)
                    ->orWhere('customer_company', 'like', $term));
            })
            ->withCount(['items as line_count' => fn ($query) => $query->whereNull('parent_id')])
            ->orderByRaw('case when customer_id = ? then 0 else 1 end', [$customerId])
            ->orderByDesc('issue_date')
            ->orderByDesc('id')
            ->limit(20)
            ->get();

        return response()->json(['quotations' => $quotations->map(fn (Quotation $quotation): array => [
            'id' => $quotation->id,
            'number' => $quotation->quotation_number,
            'title' => $quotation->title,
            'customer' => $quotation->customer_company ?: $quotation->customer_name,
            'same_customer' => $customerId > 0 && $quotation->customer_id === $customerId,
            'customer_id' => $quotation->customer_id,
            'issue_date' => $quotation->issue_date->toDateString(),
            'status_label' => Quotation::label($quotation->status),
            'line_count' => (int) $quotation->getAttribute('line_count'),
            'total' => round((float) $quotation->total, 2),
            'currency' => $quotation->currency ?: 'USD',
        ])->values()->all()]);
    }

    /**
     * The lines of one past quotation, shaped like the Edit page's, to add to
     * the form. Catalog lines whose product is no longer active are left out
     * and counted. Nothing is saved; the server recalculates on save.
     */
    public function repeatLines(Request $request, Quotation $quotation): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        $activeProducts = Product::query()
            ->where('department_id', $department->id)
            ->where('status', Product::STATUS_ACTIVE)
            ->pluck('id')
            ->all();
        $items = $this->quotationPayload($quotation, false, false)['items'];
        $kept = [];
        $dropped = 0;
        foreach ($items as $item) {
            if ($item['line_type'] === QuotationItem::TYPE_CATALOG && ! in_array($item['product_id'], $activeProducts, true)) {
                $dropped += $item['parent_id'] === null ? 1 : 0;

                continue;
            }
            $kept[] = $item;
        }

        return response()->json([
            'number' => $quotation->quotation_number,
            'customer_id' => $quotation->customer_id,
            'items' => $kept,
            'dropped' => $dropped,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $user = $this->context->user($request);
        $department = $this->context->department($request);
        [$data, $customer, $assignedTo, $calculation, $grouping] = $this->prepareDraft($request, $department);
        $layout = $this->layoutAttributes($request, $department, null);
        $leadPlan = $this->leadPlan($request, $department);
        $from = $this->fromAttributes($request, null, $user, $department);

        $quotation = DB::transaction(function () use ($request, $data, $department, $user, $customer, $assignedTo, $calculation, $grouping, $layout, $leadPlan, $from): Quotation {
            $quotation = Quotation::create([
                'department_id' => $department->id,
                'created_by' => $user->id,
                'quotation_number' => $this->nextNumber(),
                'status' => Quotation::STATUS_DRAFT,
                ...$this->draftAttributes($data, $customer, $assignedTo, $calculation),
                ...$layout,
                'profile_snapshot' => $this->profileSnapshot($user, $department),
                ...$from,
            ]);

            $this->syncLines($quotation, $department, $calculation, $grouping);
            $this->attachLead($quotation, $leadPlan);

            // A new quotation splits the GST by the two states, unless the
            // form chose (CGST + SGST, IGST or one Tax line) itself.
            if (! $request->exists('gst_split')) {
                $quotation->forceFill(['gst_split' => $quotation->autoGstSplit(app(CompanyProfile::class)->get($department))])->save();
            }

            if ($request->boolean('generate_link')) {
                $this->assertLinkGenerationAllowed($request, $quotation->refresh());
                $token = $this->createSecureLink($quotation, $user, $request);
                Inertia::flash('quotation_link', $token);
            }

            return $quotation->refresh();
        });

        $this->audit($request, 'quotation.created', $user, $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'total' => $quotation->total,
            'status' => $quotation->status,
        ]);

        $this->audit($request, 'quotation.draft_saved', $user, $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'total' => $quotation->total,
        ]);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $request->boolean('generate_link')
                ? 'Quotation saved and secure link generated.'
                : ($request->boolean('submit') ? 'Saved. Choose who should approve it.' : 'Quotation saved as draft.'),
        ]);

        return $this->afterSave($request, $quotation);
    }

    public function show(Request $request, Quotation $quotation): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_VIEW);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        $quotation->load([
            'customer',
            'items',
            'additionalCharges',
            'assignedExecutive:id,name,email',
            'followUps' => fn ($query) => $query->latest('follow_up_at'),
            'links' => fn ($query) => $query->latest('id'),
        ]);

        $user = $this->context->user($request);
        $canShare = $this->context->featureEnabled($request, Feature::SECURE_QUOTATION_LINKS)
            && $this->context->can($request, SalesExecutivePermissions::QUOTATION_LINKS_MANAGE);
        $canApprove = $this->context->canApprove($user, $department);
        $canUpdate = $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);

        return Inertia::render('sales-executive/quotations/show', [
            'quotation' => $this->quotationPayload($quotation, $canShare, $canApprove, $user),
            'requirement' => $this->requirementPayload($quotation, $department),
            'abilities' => [
                'update' => $canUpdate,
                'share' => $canShare,
                'approve' => $canApprove,
                'print' => true,
                'pdf' => true,
            ],
            'approval' => $quotation->status === Quotation::STATUS_DRAFT && $canUpdate
                ? $this->approvalChoices($quotation, $department, $user)
                : null,
            'customerEmail' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::QUOTATION_EMAIL)
                ? $this->customerEmailDefaults($request, $quotation, $user)
                : null,
            'basePath' => '/sales-executive/quotations',
            'department' => $this->departmentPayload($department),
            'company' => app(CompanyProfile::class)->get($department),
        ]);
    }

    public function edit(Request $request, Quotation $quotation): Response|RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        if ($quotation->status !== Quotation::STATUS_DRAFT) {
            abort(403, 'Only draft quotations can be edited.');
        }

        if ($quotation->isHandEdited()) {
            Inertia::flash('toast', ['type' => 'error', 'message' => 'This quotation was edited by hand, so the form is locked. Use Back to the form to change it in the form.']);

            return to_route('sales-executive.quotations.show', $quotation);
        }

        $quotation->load(['items', 'additionalCharges', 'customer', 'assignedExecutive:id,name,email']);

        return Inertia::render('sales-executive/quotations/edit', [
            'states' => IndianStates::options(),
            'quotation' => $this->quotationPayload($quotation, false, false, $this->context->user($request)),
            'department' => $this->departmentPayload($department),
            'company' => app(CompanyProfile::class)->get($department),
            'requirement' => $this->requirementPayload($quotation, $department),
            'customers' => $this->customerOptions($department, $quotation->customer_id),
            'products' => $this->productOptions($department),
            'executives' => $this->executiveOptions($department),
            'layouts' => QuotationLayoutController::choices($department),
            'builtInLayout' => QuotationLayout::builtIn(),
            'maxDiscountPercent' => QuotationCalculator::MAX_DISCOUNT_PERCENT,
            'linkExpiryDays' => 15,
            'apiIntegrationEnabled' => $this->context->featureEnabled($request, Feature::ERP_API_INTEGRATION),
            'abilities' => [
                'createCustomer' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_CREATE),
                'generateLink' => $this->context->can($request, SalesExecutivePermissions::QUOTATION_LINKS_MANAGE, Feature::SECURE_QUOTATION_LINKS),
                'importLines' => QuotationLineImportController::allowed($this->context, $request),
                'saveDefaultTerms' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION),
                'saveToItems' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION),
                'saveLead' => $this->context->can($request, SalesExecutivePermissions::LEADS_MANAGE),
            ],
        ]);
    }

    public function update(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        if ($quotation->status !== Quotation::STATUS_DRAFT) {
            abort(403, 'Only draft quotations can be edited.');
        }

        if ($quotation->isHandEdited()) {
            abort(409, 'This quotation was edited by hand. Use Back to the form before changing it in the form.');
        }

        [$data, $customer, $assignedTo, $calculation, $grouping] = $this->prepareDraft($request, $department, $quotation);
        $layout = $this->layoutAttributes($request, $department, $quotation);

        $leadPlan = $this->leadPlan($request, $department);
        $from = $this->fromAttributes($request, $quotation, $this->context->user($request), $department);
        DB::transaction(function () use ($quotation, $data, $customer, $assignedTo, $department, $calculation, $request, $grouping, $layout, $leadPlan, $from): void {
            $quotation->forceFill([...$this->draftAttributes($data, $customer, $assignedTo, $calculation), ...$layout, ...$from])->save();

            $this->syncLines($quotation->refresh(), $department, $calculation, $grouping);
            $this->attachLead($quotation, $leadPlan);

            if ($request->boolean('generate_link')) {
                $this->assertLinkGenerationAllowed($request, $quotation->refresh());
                $token = $this->createSecureLink($quotation->refresh(), $this->context->user($request), $request);
                Inertia::flash('quotation_link', $token);
            }
        });

        $this->audit($request, 'quotation.updated', $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'total' => $quotation->total,
            'status' => $quotation->refresh()->status,
        ]);

        $this->audit($request, 'quotation.draft_saved', $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'total' => $quotation->total,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => $request->boolean('submit') ? 'Saved. Choose who should approve it.' : 'Quotation updated.']);

        return $this->afterSave($request, $quotation);
    }

    /**
     * Auto-save, first time: creates a draft from the form and answers with
     * JSON. Same rules, validation and server-side money as store(), but it
     * never submits or makes a link.
     */
    public function autosaveStore(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $user = $this->context->user($request);
        $department = $this->context->department($request);
        [$data, $customer, $assignedTo, $calculation, $grouping] = $this->prepareDraft($request, $department);
        $layout = $this->layoutAttributes($request, $department, null);
        $leadPlan = $this->leadPlan($request, $department);
        $from = $this->fromAttributes($request, null, $user, $department);

        $quotation = DB::transaction(function () use ($data, $department, $user, $customer, $assignedTo, $calculation, $grouping, $layout, $leadPlan, $from): Quotation {
            $quotation = Quotation::create([
                'department_id' => $department->id,
                'created_by' => $user->id,
                'quotation_number' => $this->nextNumber(),
                'status' => Quotation::STATUS_DRAFT,
                ...$this->draftAttributes($data, $customer, $assignedTo, $calculation),
                ...$layout,
                'profile_snapshot' => $this->profileSnapshot($user, $department),
                ...$from,
            ]);

            $this->syncLines($quotation, $department, $calculation, $grouping);
            $this->attachLead($quotation, $leadPlan);

            return $quotation->refresh();
        });

        // Created once per quotation, so it is audited like a manual save.
        // Later auto-saves are not audited one by one; a manual save still is.
        $this->audit($request, 'quotation.created', $user, $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'total' => $quotation->total,
            'status' => $quotation->status,
            'autosave' => true,
        ]);

        return $this->autosaveResponse($quotation, 201);
    }

    /**
     * Auto-save of an existing draft. Anything that is no longer a draft is
     * refused with 409, so an auto-save can never undo a submission.
     */
    public function autosaveUpdate(Request $request, Quotation $quotation): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        if ($quotation->status !== Quotation::STATUS_DRAFT) {
            return response()->json([
                'message' => 'This quotation is no longer a draft, so it was not auto-saved.',
                'status' => $quotation->status,
            ], 409);
        }

        if ($quotation->isHandEdited()) {
            return response()->json([
                'message' => 'This quotation was edited by hand, so the form is locked.',
                'status' => $quotation->status,
            ], 409);
        }

        [$data, $customer, $assignedTo, $calculation, $grouping] = $this->prepareDraft($request, $department, $quotation);
        $layout = $this->layoutAttributes($request, $department, $quotation);
        $leadPlan = $this->leadPlan($request, $department);
        $from = $this->fromAttributes($request, $quotation, $this->context->user($request), $department);

        DB::transaction(function () use ($quotation, $data, $customer, $assignedTo, $department, $calculation, $grouping, $layout, $leadPlan, $from): void {
            $quotation->forceFill([...$this->draftAttributes($data, $customer, $assignedTo, $calculation), ...$layout, ...$from])->save();
            $this->syncLines($quotation->refresh(), $department, $calculation, $grouping);
            $this->attachLead($quotation, $leadPlan);
        });

        return $this->autosaveResponse($quotation->refresh());
    }

    public function destroy(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        if ($quotation->status !== Quotation::STATUS_DRAFT) {
            abort(403, 'Only draft quotations can be deleted.');
        }

        $number = $quotation->quotation_number;
        $quotation->delete();

        $this->audit($request, 'quotation.deleted', $this->context->user($request), null, $department, [
            'quotation_number' => $number,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Draft quotation deleted.']);

        // Deleting from Manage Quotations returns to that list; anywhere else keeps the dashboard.
        if ($request->input('return_to') === 'manage' || ! $this->context->user($request)->hasSalesExecutiveRole()) {
            return to_route('sales-executive.quotations.index');
        }

        return to_route('sales-executive.dashboard');
    }

    /**
     * "Submit for approval" on the form saves the draft and opens the submit
     * dialog on the quotation page: a quotation is only submitted with an
     * approver chosen there (D13).
     */
    private function afterSave(Request $request, Quotation $quotation): RedirectResponse
    {
        if (! $request->boolean('submit')) {
            return to_route('sales-executive.quotations.show', $quotation);
        }

        // Saved, but not complete enough to send: say why instead of opening the dialog.
        $missing = $this->missingForSubmit($quotation);
        if ($missing !== null) {
            Inertia::flash('toast', ['type' => 'error', 'message' => 'Saved as draft. '.$missing]);

            return to_route('sales-executive.quotations.show', $quotation);
        }

        return to_route('sales-executive.quotations.show', ['quotation' => $quotation, 'submit' => 1]);
    }

    /**
     * What a draft still needs before it may go for approval, or null when it
     * is ready. customer_id is nullable (a customer may be typed onto the
     * quotation only), so an approver must never receive one with neither a
     * saved nor a typed customer. Lines are already required on every save.
     */
    private function missingForSubmit(Quotation $quotation): ?string
    {
        // A customer typed onto the quotation lives only in its snapshot columns.
        $typed = trim((string) ($quotation->customer_name ?? '')).trim((string) ($quotation->customer_company ?? ''));

        return $quotation->customer_id === null && $typed === ''
            ? 'Before submitting for approval, choose the customer.'
            : null;
    }

    /** Approvers one submission can go to. */
    private const MAX_APPROVERS = 10;

    /** Other addresses that get a copy of an approval request. */
    private const MAX_APPROVAL_COPIES = 10;

    /**
     * Draft → Pending Approval, sent to an approver chosen from the department
     * (never the creator or the submitter, D13).
     */
    public function submit(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);
        $user = $this->context->user($request);

        $missing = $this->missingForSubmit($quotation);
        if ($missing !== null) {
            throw ValidationException::withMessages(['quotation' => $missing.' Use Edit to finish the quotation.']);
        }

        $validated = $request->validate([
            // One approver (approver_id) or several (approver_ids); any of
            // them may approve. The first is the main approver.
            'approver_id' => ['nullable', 'integer'],
            'approver_ids' => ['sometimes', 'array', 'max:'.self::MAX_APPROVERS],
            'approver_ids.*' => ['integer', 'distinct'],
            // Copies for information to any address; they cannot approve.
            'cc' => ['sometimes', 'array', 'max:'.self::MAX_APPROVAL_COPIES],
            'cc.*' => ['string', 'email:rfc', 'max:255', 'distinct:ignore_case'],
            'message' => ['nullable', 'string', 'max:'.QuotationEmail::MAX_MESSAGE],
            'attach_pdf' => ['sometimes', 'boolean'],
        ], [
            'approver_ids.max' => 'Choose at most '.self::MAX_APPROVERS.' approvers.',
            'cc.max' => 'Add at most '.self::MAX_APPROVAL_COPIES.' other email addresses.',
            'cc.*.email' => 'Enter a valid email address.',
            'cc.*.distinct' => 'This email address is listed twice.',
        ]);

        $wanted = array_map('intval', $validated['approver_ids'] ?? array_filter([$validated['approver_id'] ?? null]));

        $offered = [];
        foreach ($this->approvers->for($department, $quotation, $user) as $candidate) {
            $offered[$candidate->id] = $candidate;
        }

        // An address typed in To that belongs to an approver makes them an approver.
        $offeredByEmail = [];
        foreach ($offered as $candidate) {
            $offeredByEmail[mb_strtolower($candidate->email)] = $candidate->id;
        }
        foreach ($validated['cc'] ?? [] as $address) {
            $id = $offeredByEmail[mb_strtolower(trim($address))] ?? null;
            if ($id !== null && ! in_array($id, $wanted, true)) {
                $wanted[] = $id;
            }
        }
        $wanted = array_slice($wanted, 0, self::MAX_APPROVERS);

        $approvers = [];
        foreach ($wanted as $id) {
            if (! isset($offered[$id])) {
                throw ValidationException::withMessages([
                    'approver_id' => 'Choose approvers from your department. Nobody can approve their own quotation.',
                ]);
            }
            $approvers[] = $offered[$id];
        }

        if ($approvers === [] && ($validated['cc'] ?? []) === []) {
            throw ValidationException::withMessages(['approver_id' => 'Add at least one person to send it to.']);
        }

        // Typed addresses only: someone must still be able to approve it.
        if ($approvers === [] && $offered === []) {
            throw ValidationException::withMessages([
                'approver_id' => 'Nobody else in your department can approve quotations yet. Ask your Department Admin to give someone the approval permission.',
            ]);
        }

        // Copies may go to any address (decided by the user, 2026-12-10); they
        // carry no review link and cannot approve.
        $copies = [];
        $approverEmails = array_map(fn (User $approver): string => mb_strtolower($approver->email), $approvers);
        foreach ($validated['cc'] ?? [] as $address) {
            $address = trim($address);
            if (! in_array(mb_strtolower($address), $approverEmails, true)) {
                $copies[] = $address;
            }
        }

        $message = trim((string) ($validated['message'] ?? ''));
        $message = $message === '' ? null : $message;
        $attachPdf = $request->boolean('attach_pdf', true);
        $this->workflow->submit($quotation, $user, $approvers[0] ?? null, $message);
        foreach ($approvers as $approver) {
            $this->mailer->approvalRequest($quotation, $approver, $user, $message, $attachPdf);
        }
        foreach ($copies as $address) {
            $this->mailer->approvalCopy($quotation, $address, $approvers, $user, $message, $attachPdf);
        }

        $names = array_map(fn (User $approver): string => $approver->name, $approvers);
        $this->audit($request, 'quotation.submitted', $user, $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'status' => $quotation->status,
            'approver_id' => $approvers[0]->id ?? null,
            'approver' => $approvers[0]->name ?? null,
            'approver_ids' => array_map(fn (User $approver): int => $approver->id, $approvers),
            'copies' => $copies,
        ]);

        $everyone = [...$names, ...$copies];
        $toast = 'Sent for approval to '.(count($everyone) === 1
            ? $everyone[0]
            : implode(', ', array_slice($everyone, 0, -1)).' and '.end($everyone)).'.';
        if ($approvers === []) {
            $toast .= ' Any approver in your department can approve it.';
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => $toast]);

        return back();
    }

    /**
     * Send to customer (P4): emails an approved quotation with the PDF or a new
     * 15-day secure link, and moves Approved to Sent. Sent and Accepted
     * quotations may be emailed again. Needs the QUOTATION_EMAIL feature (D5).
     */
    public function emailCustomer(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::QUOTATION_EMAIL);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);
        $user = $this->context->user($request);

        $validated = $request->validate([
            'to' => ['required', 'string', 'email:rfc', 'max:255'],
            'message' => ['required', 'string', 'max:'.QuotationEmail::MAX_MESSAGE],
            'attachment' => ['required', 'string', Rule::in([QuotationEmail::ATTACH_PDF, QuotationEmail::ATTACH_LINK])],
        ], [
            'to.email' => 'Enter a valid email address for the customer.',
        ]);

        if (! in_array($quotation->status, [Quotation::STATUS_APPROVED, Quotation::STATUS_SENT, Quotation::STATUS_ACCEPTED], true)) {
            throw ValidationException::withMessages([
                'status' => 'Only an approved quotation can be sent to the customer.',
            ]);
        }

        if ($quotation->items()->count() === 0) {
            throw ValidationException::withMessages(['items' => 'Add at least one line before sending.']);
        }

        if ($validated['attachment'] === QuotationEmail::ATTACH_LINK) {
            $this->assertLinkGenerationAllowed($request, $quotation);
        }

        $wasApproved = $quotation->status === Quotation::STATUS_APPROVED;
        $customer = $quotation->customer_contact_person ?: $quotation->customer_name;

        $email = DB::transaction(function () use ($request, $quotation, $user, $department, $validated, $wasApproved, $customer): QuotationEmail {
            $link = $validated['attachment'] === QuotationEmail::ATTACH_LINK
                ? $this->createSecureLink($quotation, $user, $request)
                : null;

            if ($wasApproved) {
                $this->workflow->send($quotation);
            }

            return $this->mailer->customer(
                $quotation,
                $user,
                $validated['to'],
                $customer,
                trim($validated['message']),
                $validated['attachment'],
                $link,
                app(CompanyProfile::class)->get($department)['name'],
            );
        });

        $this->audit($request, 'quotation.emailed', $user, $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'email_id' => $email->id,
            'to' => $email->to_email,
            'attachment' => $email->attachment,
        ]);

        if ($wasApproved) {
            $this->audit($request, 'quotation.sent', $user, $quotation, $department, [
                'quotation_number' => $quotation->quotation_number,
                'status' => $quotation->status,
            ]);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Emailed to '.$email->to_email.'.']);

        return back();
    }

    /**
     * @return array{to: string, message: string, links: bool}
     */
    private function customerEmailDefaults(Request $request, Quotation $quotation, User $user): array
    {
        $name = $quotation->customer_contact_person ?: ($quotation->customer_name ?: 'Sir or Madam');
        $valid = $quotation->valid_until === null ? '' : ' It is valid until '.$quotation->valid_until->format('M j, Y').'.';

        return [
            'to' => (string) $quotation->customer_email,
            'message' => 'Dear '.$name.",\n\nPlease find our quotation ".$quotation->quotation_number.' for your review.'.$valid."\n\nRegards,\n".$user->name,
            'links' => $this->context->can($request, SalesExecutivePermissions::QUOTATION_LINKS_MANAGE, Feature::SECURE_QUOTATION_LINKS),
        ];
    }

    /**
     * Edit manually (E4, D-K): save what was typed on the page. Only a draft
     * of this department; the text is cleaned to plain runs by HandEdits.
     * A hand-typed draft still has to be approved before it is sent (D-L),
     * and the approver sees it marked with the server's totals beside it.
     */
    public function saveHandEdits(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        if ($quotation->status !== Quotation::STATUS_DRAFT) {
            throw ValidationException::withMessages(['manual' => 'Only a draft can be edited by hand. Clear the approval first.']);
        }

        if (strlen((string) $request->getContent()) > 200_000) {
            throw ValidationException::withMessages(['manual' => 'The typed page is too long.']);
        }

        $quotation->load(['items']);
        $rows = count($quotation->arrangedLines()['rows']);
        $clean = HandEdits::normalize($request->input('manual'), $rows);

        if ($clean === null) {
            throw ValidationException::withMessages(['manual' => 'Nothing typed differs from the page, so nothing was saved.']);
        }

        $user = $this->context->user($request);
        $first = ! $quotation->isHandEdited();
        $quotation->forceFill([
            'manual_edits' => $clean,
            'manual_edited_at' => now(),
            'manual_edited_by' => $user->id,
        ])->save();

        $this->audit($request, 'quotation.hand_edited', $user, $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'spots' => count($clean['text']),
            'removed_rows' => count($clean['hide']),
            'added_rows' => array_sum($clean['add']),
            'first' => $first,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Hand edits saved. Totals you typed are not recalculated, and the approver will see them.']);

        return to_route('sales-executive.quotations.show', $quotation);
    }

    /** Back to the form: the hand edits are removed and the form opens again. */
    public function dropHandEdits(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        if ($quotation->status !== Quotation::STATUS_DRAFT) {
            throw ValidationException::withMessages(['manual' => 'Only a draft can go back to the form. Clear the approval first.']);
        }

        if (! $quotation->isHandEdited()) {
            return to_route('sales-executive.quotations.edit', $quotation);
        }

        $quotation->forceFill(['manual_edits' => null, 'manual_edited_at' => null, 'manual_edited_by' => null])->save();

        $this->audit($request, 'quotation.hand_edits_removed', $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Hand edits removed. The page follows the form again.']);

        return to_route('sales-executive.quotations.edit', $quotation);
    }

    /**
     * Pending Approval or Approved → Draft so it can be changed (P4 "Edit").
     * An approval is cleared and the quotation must be approved again.
     */
    public function unlock(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);
        $from = $quotation->status;

        $this->workflow->unlock($quotation);

        $this->audit($request, 'quotation.unlocked', $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'from' => $from,
            'status' => $quotation->status,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => $from === Quotation::STATUS_APPROVED
            ? 'The approval was cleared. Submit it again when your changes are done.'
            : 'Withdrawn from approval. It is a draft again.']);

        return to_route('sales-executive.quotations.edit', $quotation);
    }

    /**
     * Editing a sent quotation creates a revision ({root number}-R{n}) and keeps
     * the sent version unchanged. An open revision is reused instead (D6).
     */
    public function revise(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);
        $user = $this->context->user($request);

        if ($quotation->status !== Quotation::STATUS_SENT) {
            throw ValidationException::withMessages([
                'status' => 'Only a quotation sent to the customer gets a revision. '.Quotation::label($quotation->status).' quotations are changed directly.',
            ]);
        }

        $versions = $quotation->versions();
        $open = $versions->first(fn (Quotation $version): bool => $version->id !== $quotation->id
            && $version->revision > $quotation->revision
            && ! in_array($version->status, [Quotation::STATUS_SENT, Quotation::STATUS_ACCEPTED], true));

        if ($open instanceof Quotation) {
            Inertia::flash('toast', ['type' => 'info', 'message' => 'Revision '.$open->revision.' is already open.']);

            return $open->status === Quotation::STATUS_DRAFT
                ? to_route('sales-executive.quotations.edit', $open->id)
                : to_route('sales-executive.quotations.show', $open->id);
        }

        $root = $quotation->rootId();
        $rootNumber = (string) Quotation::query()->whereKey($root)->value('quotation_number');
        $revision = ((int) $versions->max('revision')) + 1;
        while (Quotation::query()->where('quotation_number', $rootNumber.'-R'.$revision)->exists()) {
            $revision++;
        }

        $copy = $this->copyQuotation($quotation, $department, $user, [
            'quotation_number' => $rootNumber.'-R'.$revision,
            'revision_of' => $root,
            'revision' => $revision,
            'assigned_to' => $quotation->assigned_to ?? $user->id,
        ]);

        $this->audit($request, 'quotation.revised', $user, $copy, $department, [
            'source_quotation_id' => $quotation->id,
            'quotation_number' => $copy->quotation_number,
            'revision' => $revision,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Revision '.$revision.' created. The sent version is kept unchanged.']);

        return to_route('sales-executive.quotations.edit', $copy);
    }

    public function send(Request $request, Quotation $quotation): RedirectResponse
    {
        return $this->transition($request, $quotation, 'quotation.sent', 'Quotation marked as sent to the customer.', fn () => $this->workflow->send($quotation));
    }

    public function accept(Request $request, Quotation $quotation): RedirectResponse
    {
        return $this->transition($request, $quotation, 'quotation.accepted', 'Quotation marked as accepted.', fn () => $this->workflow->accept($quotation));
    }

    public function reopen(Request $request, Quotation $quotation): RedirectResponse
    {
        return $this->transition($request, $quotation, 'quotation.reopened', 'Rejected quotation reopened as a draft.', fn () => $this->workflow->reopen($quotation));
    }

    public function duplicate(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);
        $user = $this->context->user($request);

        $copy = $this->copyQuotation($quotation, $department, $user, [
            'quotation_number' => $this->nextNumber(),
            'profile_snapshot' => $this->profileSnapshot($user, $department),
        ]);

        $this->audit($request, 'quotation.created', $user, $copy, $department, [
            'source_quotation_id' => $quotation->id,
            'quotation_number' => $copy->quotation_number,
            'total' => $copy->total,
            'status' => $copy->status,
        ]);

        $this->audit($request, 'quotation.duplicated', $user, $copy, $department, [
            'source_quotation_id' => $quotation->id,
            'quotation_number' => $copy->quotation_number,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Quotation duplicated as a new draft.']);

        return to_route('sales-executive.quotations.edit', $copy);
    }

    /**
     * A new draft with everything of the source: customer snapshot, lines,
     * groups, pictures, charges, terms and layout. Links, approval and the
     * return comment are not copied. The issue date is today.
     *
     * @param  array<string, mixed>  $overrides
     */
    private function copyQuotation(Quotation $quotation, Department $department, User $user, array $overrides): Quotation
    {
        $quotation->load(['items', 'groups', 'additionalCharges']);

        return DB::transaction(function () use ($quotation, $department, $user, $overrides): Quotation {
            $copy = Quotation::create([
                'department_id' => $department->id,
                'customer_id' => $quotation->customer_id,
                ...$quotation->only([
                    'customer_name', 'customer_company', 'customer_contact_person',
                    'customer_email', 'customer_phone', 'customer_billing_address',
                    'customer_tax_number', 'customer_country', 'customer_state',
                    'customer_city', 'customer_postal_code',
                ]),
                'created_by' => $user->id,
                'assigned_to' => $user->id,
                'title' => $quotation->title,
                'status' => Quotation::STATUS_DRAFT,
                'currency' => $quotation->currency,
                'issue_date' => now()->toDateString(),
                // Keep the original's validity period, counted from today.
                'valid_until' => now()->addDays($quotation->validityDays() ?? 14)->toDateString(),
                'subtotal' => $quotation->subtotal,
                'discount_total' => $quotation->discount_total,
                'additional_charges_total' => $quotation->additional_charges_total,
                'additional_tax_total' => $quotation->additional_tax_total,
                'tax_total' => $quotation->tax_total,
                'total' => $quotation->total,
                'notes' => $quotation->notes,
                'terms' => $quotation->terms,
                'payment_terms' => $quotation->payment_terms,
                'delivery_terms' => $quotation->delivery_terms,
                'warranty_terms' => $quotation->warranty_terms,
                'annexure' => $quotation->annexure,
                'hide_images' => $quotation->hide_images,
                'gst_split' => $quotation->gst_split,
                'show_comparison' => $quotation->show_comparison,
                'layout_id' => $quotation->layout_id,
                'layout_snapshot' => $quotation->layout_snapshot,
                // A revision keeps its "From" copy; Duplicate overrides it with the user's own.
                'profile_snapshot' => $quotation->profile_snapshot,
                'signature_on' => $quotation->signature_on,
                'requirement_text' => $quotation->requirement_text,
                'requirement_source' => $quotation->requirement_source,
                // Revisions and copies stay with the lead they were made for.
                'lead_id' => $quotation->lead_id,
                ...$overrides,
            ]);

            $groupMap = [];
            foreach ($quotation->groups as $group) {
                $groupMap[$group->id] = $copy->groups()->create($group->only(['name', 'sort_order', 'image_id']))->id;
            }

            $lineMap = [];
            foreach ($quotation->items as $item) {
                $lineMap[$item->id] = $copy->items()->create([
                    ...$item->only([
                        'product_id', 'line_type', 'image_id', 'name', 'sku', 'description', 'specifications',
                        'currency', 'unit', 'unit_price', 'quantity', 'discount_percent',
                        'tax_rate', 'line_subtotal', 'line_discount', 'line_tax', 'line_total',
                        'item_id', 'item_version', 'line_role', 'is_chosen', 'follows_main', 'per_main', 'sub_label',
                        'note', 'fixed_price', 'spec_rows', 'spec_standard', 'spec_changes', 'item_category', 'attach_datasheet', 'datasheet', 'hide_image',
                    ]),
                    // Sub-lines are saved after their main line, so the parent is already copied.
                    'parent_id' => $item->parent_id === null ? null : ($lineMap[$item->parent_id] ?? null),
                    'group_id' => $item->group_id === null ? null : ($groupMap[$item->group_id] ?? null),
                ])->id;
            }

            foreach ($quotation->additionalCharges as $charge) {
                $copy->additionalCharges()->create([
                    ...$charge->only([
                        'name', 'description', 'amount', 'tax_treatment', 'tax_rate',
                        'line_tax', 'sort_order',
                    ]),
                    'department_id' => $department->id,
                ]);
            }

            return $copy->refresh();
        });
    }

    public function print(Request $request, Quotation $quotation): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_VIEW);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        $quotation->load(['customer', 'items', 'additionalCharges', 'assignedExecutive:id,name,email']);

        return Inertia::render('print/quotation', [
            'quotation' => $this->quotationPayload($quotation, false, false),
            'department' => $this->departmentPayload($department),
            'company' => app(CompanyProfile::class)->get($department),
        ]);
    }

    public function pdf(Request $request, Quotation $quotation): \Illuminate\Http\Response
    {
        $department = $this->authorizePdf($request, $quotation);
        $pdf = $this->pdfRenderer->render($quotation);

        $this->audit($request, 'quotation.pdf_viewed', $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
        ]);

        return response($pdf, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'inline; filename="quotation-'.$quotation->quotation_number.'.pdf"',
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    public function pdfDownload(Request $request, Quotation $quotation): \Illuminate\Http\Response
    {
        $department = $this->authorizePdf($request, $quotation);
        $pdf = $this->pdfRenderer->render($quotation);

        $this->audit($request, 'quotation.pdf_downloaded', $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
        ]);

        return response($pdf, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="quotation-'.$quotation->quotation_number.'.pdf"',
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    /**
     * Background "Download PDF": queue the PDF and answer at once, so the
     * user keeps working while the queue worker renders it.
     */
    public function pdfExportStart(Request $request, Quotation $quotation, QuotationPdfExports $exports): JsonResponse
    {
        $department = $this->authorizePdf($request, $quotation);
        $id = $exports->start($quotation->id, $this->context->user($request)->id, $department->id);

        RenderQuotationPdf::dispatch($id);
        // On `php artisan serve` (one request at a time) render in a separate process.
        $exports->spawnRenderer($id);

        return response()->json($this->exportState($exports, $quotation, $id), 202);
    }

    public function pdfExportStatus(Request $request, Quotation $quotation, QuotationPdfExports $exports): JsonResponse
    {
        $this->authorizePdf($request, $quotation);
        $export = $exports->findFor((string) $request->query('export'), $quotation->id, $this->context->user($request)->id);
        abort_if($export === null, 404);

        return response()->json($this->exportState($exports, $quotation, (string) $request->query('export')));
    }

    public function pdfExportDownload(Request $request, Quotation $quotation, QuotationPdfExports $exports): BinaryFileResponse
    {
        $department = $this->authorizePdf($request, $quotation);
        $user = $this->context->user($request);
        $id = (string) $request->query('export');
        $export = $exports->findFor($id, $quotation->id, $user->id);
        $path = $export !== null && $export['status'] === QuotationPdfExports::READY ? $exports->absolutePath($id) : null;
        abort_if($path === null, 404);

        $this->audit($request, 'quotation.pdf_downloaded', $user, $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
        ]);
        $exports->forgetState($id); // the file itself goes once it is sent

        return response()->download($path, 'quotation-'.$quotation->quotation_number.'.pdf', [
            'Content-Type' => 'application/pdf',
            'Cache-Control' => 'private, no-store, max-age=0',
        ])->deleteFileAfterSend();
    }

    /** The page gave up waiting (no queue worker) and downloads directly instead. */
    public function pdfExportCancel(Request $request, Quotation $quotation, QuotationPdfExports $exports): JsonResponse
    {
        $this->authorizePdf($request, $quotation);
        $id = (string) $request->query('export');

        if ($exports->findFor($id, $quotation->id, $this->context->user($request)->id) !== null) {
            $exports->forget($id);
        }

        return response()->json(['status' => 'cancelled']);
    }

    /** @return array{export:string, status:string, download_url:?string} */
    private function exportState(QuotationPdfExports $exports, Quotation $quotation, string $id): array
    {
        $status = $exports->find($id)['status'] ?? QuotationPdfExports::FAILED;

        return [
            'export' => $id,
            'status' => $status,
            'download_url' => $status === QuotationPdfExports::READY
                ? route('sales-executive.quotations.pdf.export.download', ['quotation' => $quotation, 'export' => $id], false)
                : null,
        ];
    }

    private function authorizePdf(Request $request, Quotation $quotation): Department
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_VIEW);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        return $department;
    }

    public function createLink(Request $request, Quotation $quotation): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATION_LINKS_MANAGE, Feature::SECURE_QUOTATION_LINKS);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);
        $user = $this->context->user($request);

        $payload = $this->createSecureLink($quotation, $user, $request);

        Inertia::flash('quotation_link', $payload);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Secure quotation link generated.']);

        return back();
    }

    public function revokeLink(Request $request, Quotation $quotation, QuotationLink $link): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATION_LINKS_MANAGE, Feature::SECURE_QUOTATION_LINKS);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        if ($link->quotation_id !== $quotation->id) {
            abort(404);
        }

        if ($link->revoked_at === null) {
            $link->forceFill(['revoked_at' => now()])->save();
        }

        $this->audit($request, 'quotation.link_revoked', $this->context->user($request), $quotation, $department, [
            'link_id' => $link->id,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Secure link revoked.']);

        return back();
    }

    public function approve(Request $request, Quotation $quotation): RedirectResponse
    {
        $department = $this->approvalDepartment($request, $quotation);
        $this->workflow->approve($quotation, $this->context->user($request));
        $this->mailer->approved($quotation, $this->context->user($request));

        $this->audit($request, 'quotation.approved', $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Quotation approved.']);

        return back();
    }

    public function reject(Request $request, Quotation $quotation): RedirectResponse
    {
        $department = $this->approvalDepartment($request, $quotation);

        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:500'],
        ]);

        $this->workflow->reject($quotation, $this->context->user($request));

        $this->audit($request, 'quotation.rejected', $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'reason' => $validated['reason'] ?? null,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Quotation rejected.']);

        return back();
    }

    /**
     * Pending Approval → Draft with a required comment (D6). The comment shows
     * as a banner on the draft until it is submitted again.
     */
    public function returnToDraft(Request $request, Quotation $quotation): RedirectResponse
    {
        $department = $this->approvalDepartment($request, $quotation);
        $user = $this->context->user($request);

        $validated = $request->validate([
            'comment' => ['required', 'string', 'max:2000'],
        ], [
            'comment.required' => 'Write what should change before returning it.',
        ]);

        $comment = trim($validated['comment']);
        if ($comment === '') {
            throw ValidationException::withMessages(['comment' => 'Write what should change before returning it.']);
        }

        $this->workflow->returnToDraft($quotation, $user, $comment);
        $this->mailer->returned($quotation, $user, $comment);

        $this->audit($request, 'quotation.returned', $user, $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'comment' => $comment,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Returned to the salesman with your comment.']);

        return back();
    }

    /**
     * @return array{
     *     title:string, customer_id:int, assigned_to:int, currency:string,
     *     issue_date:string, valid_until:?string, notes:?string, terms:?string,
     *     payment_terms:?string, delivery_terms:?string, warranty_terms:?string, annexure?:list<int>|null, hide_images:bool, gst_split:?string, show_comparison:bool, signature_on:bool, requirement_text:?string, requirement_source:?string
     * }
     */
    private function validatePayload(Request $request, Department $department): array
    {
        $allowedCurrencies = ['USD', 'EUR', 'GBP', 'AED', 'SAR', 'INR', 'PKR'];

        $validated = $request->validate([
            'title' => ['nullable', 'string', 'max:160'],
            'customer_id' => ['required', 'integer'],
            'assigned_to' => ['nullable', 'integer'],
            'currency' => ['nullable', 'string', 'in:'.implode(',', $allowedCurrencies)],
            'issue_date' => ['required', 'date'],
            'valid_until' => ['nullable', 'date', 'after_or_equal:issue_date'],
            // When sent, the server sets valid_until = issue_date + validity_days.
            'validity_days' => ['nullable', 'integer', 'min:1', 'max:'.Quotation::MAX_VALIDITY_DAYS],
            'notes' => ['nullable', 'string', 'max:2000'],
            'terms' => ['nullable', 'string', 'max:5000'],
            'payment_terms' => ['nullable', 'string', 'max:2000'],
            'delivery_terms' => ['nullable', 'string', 'max:2000'],
            'warranty_terms' => ['nullable', 'string', 'max:2000'],
            'items' => ['required', 'array', 'min:1', 'max:'.QuotationCalculator::MAX_ITEMS],
            // Catalog lines need a product; custom (typed) lines need their own name and price.
            // The calculator applies the per-type discount cap (catalog max 25%, custom max 100%).
            'items.*.line_type' => ['nullable', 'in:'.QuotationItem::TYPE_CATALOG.','.QuotationItem::TYPE_CUSTOM.','.QuotationItem::TYPE_ITEM],
            'items.*.product_id' => ['exclude_if:items.*.line_type,'.QuotationItem::TYPE_CUSTOM.','.QuotationItem::TYPE_ITEM, 'required', 'integer'],
            // Item lines (Items library): the calculator checks the item, its price rules and the sub-lines.
            'items.*.item_id' => ['nullable', 'integer'],
            'items.*.item_version' => ['nullable', 'integer'],
            'items.*.spec_rows' => ['nullable', 'array', 'max:'.Item::MAX_SPEC_ROWS],
            'items.*.included' => ['nullable', 'array', 'max:'.Item::MAX_SUB_PRODUCTS],
            'items.*.extras' => ['nullable', 'array', 'max:'.Item::MAX_SUB_PRODUCTS],
            'items.*.name' => ['required_if:items.*.line_type,'.QuotationItem::TYPE_CUSTOM, 'nullable', 'string', 'max:160'],
            'items.*.description' => ['nullable', 'string', 'max:500'],
            'items.*.unit' => ['nullable', 'string', 'max:40'],
            'items.*.unit_price' => ['required_if:items.*.line_type,'.QuotationItem::TYPE_CUSTOM, 'nullable', 'numeric', 'min:0', 'max:'.QuotationCalculator::MAX_UNIT_PRICE],
            'items.*.tax_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:'.QuotationCalculator::MAX_QUANTITY],
            'items.*.group_key' => ['nullable', 'string', 'max:40'],
            'items.*.image_id' => ['nullable', 'integer'],
            'items.*.hide_image' => ['nullable', 'boolean'],
            'groups.*.image_id' => ['nullable', 'integer'],
            'annexure' => ['sometimes', 'nullable', 'array', 'max:'.Quotation::MAX_ANNEXURE_PAGES],
            'annexure.*' => ['integer'],
            'hide_images' => ['sometimes', 'boolean'],
            'gst_split' => ['sometimes', 'nullable', 'in:'.Quotation::GST_INTRA.','.Quotation::GST_INTER],
            'show_comparison' => ['sometimes', 'boolean'],
            'signature_on' => ['sometimes', 'boolean'],
            'requirement_text' => ['nullable', 'string', 'max:'.RequirementReader::MAX_TEXT],
            'requirement_source' => ['nullable', 'in:'.implode(',', Quotation::REQUIREMENT_SOURCES)],
            'layout_id' => ['nullable', 'integer'],
            'refresh_layout' => ['sometimes', 'boolean'],
            'groups' => ['nullable', 'array', 'max:'.QuotationGroup::MAX_GROUPS],
            'groups.*.key' => ['required', 'string', 'max:40', 'distinct'],
            'groups.*.name' => ['required', 'string', 'max:120'],
            'items.*.discount_percent' => ['nullable', 'numeric', 'min:0', 'max:'.QuotationCalculator::MAX_CUSTOM_DISCOUNT_PERCENT],
            'additional_charges' => ['nullable', 'array', 'max:'.QuotationCalculator::MAX_ADDITIONAL_CHARGES],
            'additional_charges.*.name' => ['required', 'string', 'max:160'],
            'additional_charges.*.description' => ['nullable', 'string', 'max:500'],
            'additional_charges.*.amount' => ['required', 'numeric', 'min:0', 'max:'.QuotationCalculator::MAX_CHARGE_AMOUNT],
            'additional_charges.*.tax_treatment' => ['nullable', 'in:non_taxable,taxable'],
            'additional_charges.*.tax_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'submit' => ['sometimes', 'boolean'],
            'generate_link' => ['sometimes', 'boolean'],
        ]);

        $defaultCurrency = PlatformSetting::get('currency', $department->code ? 'USD' : 'USD') ?: 'USD';

        return [
            'title' => (string) ($validated['title'] ?? ''),
            'issue_date' => (string) $validated['issue_date'],
            'valid_until' => isset($validated['validity_days'])
                ? Carbon::parse((string) $validated['issue_date'])->addDays((int) $validated['validity_days'])->toDateString()
                : (isset($validated['valid_until']) ? (string) $validated['valid_until'] : null),
            'customer_id' => (int) $validated['customer_id'],
            'assigned_to' => isset($validated['assigned_to']) ? (int) $validated['assigned_to'] : $this->context->user($request)->id,
            'currency' => (string) ($validated['currency'] ?? $defaultCurrency),
            'notes' => isset($validated['notes']) ? (string) $validated['notes'] : null,
            'terms' => isset($validated['terms']) ? (string) $validated['terms'] : null,
            'payment_terms' => isset($validated['payment_terms']) ? (string) $validated['payment_terms'] : null,
            'delivery_terms' => isset($validated['delivery_terms']) ? (string) $validated['delivery_terms'] : null,
            'warranty_terms' => isset($validated['warranty_terms']) ? (string) $validated['warranty_terms'] : null,
            // Left as it is when a request does not send it.
            ...($request->has('annexure') ? ['annexure' => Annexure::ownPages($validated['annexure'] ?? [], $department->id) ?: null] : []),
            'hide_images' => (bool) ($validated['hide_images'] ?? false),
            'gst_split' => isset($validated['gst_split']) ? (string) $validated['gst_split'] : null,
            'show_comparison' => (bool) ($validated['show_comparison'] ?? false),
            'signature_on' => (bool) ($validated['signature_on'] ?? true),
            'requirement_text' => ($requirement = trim((string) ($validated['requirement_text'] ?? ''))) === '' ? null : $requirement,
            'requirement_source' => $requirement === '' ? null : (string) ($validated['requirement_source'] ?? Quotation::REQUIREMENT_TYPED),
        ];
    }

    /**
     * Keeps only what each line type may send. Catalog lines keep product,
     * quantity and discount (price, tax and name come from the catalog).
     * Custom lines keep their own name, description, unit, price and tax.
     * Client totals are never kept.
     *
     * @return list<array<string, mixed>>
     */
    private function normalizeItems(mixed $items): array
    {
        if (! is_array($items)) {
            return [];
        }

        $normalized = [];

        foreach ($items as $item) {
            if (! is_array($item)) {
                continue;
            }

            if (($item['line_type'] ?? null) === QuotationItem::TYPE_ITEM) {
                $sub = fn (string $key): array => array_values(array_filter(is_array($item[$key] ?? null) ? $item[$key] : [], 'is_array'));
                $normalized[] = [
                    'line_type' => QuotationItem::TYPE_ITEM,
                    'item_id' => (int) ($item['item_id'] ?? 0),
                    'item_version' => (int) ($item['item_version'] ?? 0),
                    'quantity' => (int) ($item['quantity'] ?? 0),
                    'discount_percent' => (float) ($item['discount_percent'] ?? 0),
                    'name' => (string) ($item['name'] ?? ''),
                    'description' => isset($item['description']) ? (string) $item['description'] : null,
                    'unit' => isset($item['unit']) ? (string) $item['unit'] : null,
                    'unit_price' => (float) ($item['unit_price'] ?? 0),
                    'tax_rate' => (float) ($item['tax_rate'] ?? 0),
                    'spec_rows' => $sub('spec_rows'),
                    'attach_datasheet' => filter_var($item['attach_datasheet'] ?? false, FILTER_VALIDATE_BOOLEAN),
                    'included' => array_map(fn (array $row): array => array_intersect_key($row, array_flip(['child_item_id', 'product_id', 'name', 'per_main', 'follows_main', 'label', 'unit', 'note'])), $sub('included')),
                    'extras' => array_map(fn (array $row): array => array_intersect_key($row, array_flip(['child_item_id', 'product_id', 'name', 'per_main', 'follows_main', 'label', 'unit', 'note', 'unit_price', 'tax_rate', 'chosen', 'hide_image', 'brand'])), $sub('extras')),
                ];

                continue;
            }

            if (($item['line_type'] ?? null) === QuotationItem::TYPE_CUSTOM) {
                $normalized[] = [
                    'line_type' => QuotationItem::TYPE_CUSTOM,
                    'product_id' => null,
                    'quantity' => (int) ($item['quantity'] ?? 0),
                    'discount_percent' => (float) ($item['discount_percent'] ?? 0),
                    'name' => (string) ($item['name'] ?? ''),
                    'description' => isset($item['description']) ? (string) $item['description'] : null,
                    'unit' => isset($item['unit']) ? (string) $item['unit'] : null,
                    'unit_price' => (float) ($item['unit_price'] ?? 0),
                    'tax_rate' => (float) ($item['tax_rate'] ?? 0),
                ];

                continue;
            }

            $normalized[] = [
                'line_type' => QuotationItem::TYPE_CATALOG,
                'product_id' => (int) ($item['product_id'] ?? 0),
                'quantity' => (int) ($item['quantity'] ?? 0),
                'discount_percent' => (float) ($item['discount_percent'] ?? 0),
            ];
        }

        return $normalized;
    }

    /**
     * @return list<array{name:string, description:?string, amount:float, tax_treatment:string, tax_rate:float}>
     */
    private function normalizeCharges(mixed $charges): array
    {
        if (! is_array($charges)) {
            return [];
        }

        $normalized = [];

        foreach ($charges as $charge) {
            if (! is_array($charge)) {
                continue;
            }

            $description = isset($charge['description']) ? trim((string) $charge['description']) : '';

            $normalized[] = [
                'name' => trim((string) ($charge['name'] ?? '')),
                'description' => $description === '' ? null : $description,
                'amount' => (float) ($charge['amount'] ?? 0),
                'tax_treatment' => (string) ($charge['tax_treatment'] ?? QuotationAdditionalCharge::TAX_TREATMENT_NON_TAXABLE),
                'tax_rate' => (float) ($charge['tax_rate'] ?? 0),
            ];
        }

        return $normalized;
    }

    /**
     * Validates the form and recomputes every amount on the server.
     *
     * @return array{
     *     0: array{title:string, customer_id:int, assigned_to:int, currency:string, issue_date:string, valid_until:?string, notes:?string, terms:?string, payment_terms:?string, delivery_terms:?string, warranty_terms:?string, annexure?:list<int>|null, hide_images:bool, gst_split:?string, show_comparison:bool, signature_on:bool, requirement_text:?string, requirement_source:?string},
     *     1: array<string, mixed>,
     *     2: User,
     *     3: array{lines: list<array<string, mixed>>, charges: list<array<string, mixed>>, subtotal: float, discount_total: float, additional_charges_total: float, additional_tax_total: float, tax_total: float, total: float},
     *     4: array{groups: array<string, string>, lineKeys: list<?string>, lineImages?: list<?int>, hiddenImages?: list<bool>, groupImages?: array<string, ?int>}
     * }
     */
    private function prepareDraft(Request $request, Department $department, ?Quotation $existing = null): array
    {
        // A customer typed on the form (no saved one picked) lives only in
        // the quotation's snapshot; it is not added to Customers.
        $typed = $this->typedCustomer($request);
        $data = $this->validatePayload($request, $department);
        $customer = $typed === null
            ? $this->linkedCustomer($this->resolveCustomer($department, $data['customer_id']))
            : $this->typedSnapshot($typed);
        $assignedTo = $this->resolveAssignee($department, $data['assigned_to']);
        $calculation = $this->calculator->calculate(
            $department,
            $this->normalizeItems($request->input('items')),
            $this->normalizeCharges($request->input('additional_charges')),
            $data['currency'],
            $existing === null ? [] : $this->specStandards($existing),
        );
        $grouping = [
            ...$this->normalizeGroups($request->input('groups'), $request->input('items')),
            ...$this->normalizeImages($request->input('groups'), $request->input('items'), $department),
        ];

        return [$data, $customer, $assignedTo, $calculation, $grouping];
    }

    /**
     * Spec standards already saved on this quotation's item lines, by
     * "item id|version", so a draft keeps comparing with the item as it was
     * when picked until the salesman chooses Update this line.
     *
     * @return array<string, list<array{section: ?string, name: string, value: ?string, unit: ?string}>>
     */
    private function specStandards(Quotation $quotation): array
    {
        $standards = [];
        foreach ($quotation->items()->where('line_role', QuotationItem::ROLE_MAIN)->whereNotNull('item_id')->get() as $line) {
            if ($line->spec_standard !== null) {
                $standards[$line->item_id.'|'.$line->item_version] = $line->spec_standard;
            }
        }

        return $standards;
    }

    /**
     * The quotation columns the form controls: customer (with its snapshot),
     * assignee, dates, terms and the server-computed totals.
     *
     * @param  array{title:string, customer_id:int, assigned_to:int, currency:string, issue_date:string, valid_until:?string, notes:?string, terms:?string, payment_terms:?string, delivery_terms:?string, warranty_terms:?string, annexure?:list<int>|null, hide_images:bool, gst_split:?string, show_comparison:bool, signature_on:bool, requirement_text:?string, requirement_source:?string}  $data
     * @param  array<string, mixed>  $customer  customer_id and the customer_* snapshot
     * @param  array{subtotal: float, discount_total: float, additional_charges_total: float, additional_tax_total: float, tax_total: float, total: float}  $calculation
     * @return array<string, mixed>
     */
    private function draftAttributes(array $data, array $customer, User $assignedTo, array $calculation): array
    {
        return [
            ...$customer,
            'assigned_to' => $assignedTo->id,
            'title' => $data['title'],
            'currency' => $data['currency'],
            'issue_date' => $data['issue_date'],
            'valid_until' => $data['valid_until'],
            'subtotal' => $calculation['subtotal'],
            'discount_total' => $calculation['discount_total'],
            'additional_charges_total' => $calculation['additional_charges_total'],
            'additional_tax_total' => $calculation['additional_tax_total'],
            'tax_total' => $calculation['tax_total'],
            'total' => $calculation['total'],
            'notes' => $data['notes'],
            'terms' => $data['terms'],
            'payment_terms' => $data['payment_terms'],
            'delivery_terms' => $data['delivery_terms'],
            'warranty_terms' => $data['warranty_terms'],
            ...(array_key_exists('annexure', $data) ? ['annexure' => $data['annexure']] : []),
            'hide_images' => $data['hide_images'],
            'gst_split' => $data['gst_split'],
            'show_comparison' => $data['show_comparison'],
            'signature_on' => $data['signature_on'],
            'requirement_text' => $data['requirement_text'],
            'requirement_source' => $data['requirement_source'],
        ];
    }

    /**
     * A new quotation's currency: the catalog's, when every active product
     * of the department is priced in one currency; else the platform setting.
     */
    private function startCurrency(Department $department): string
    {
        $currencies = Product::query()
            ->where('department_id', $department->id)
            ->where('status', Product::STATUS_ACTIVE)
            ->pluck('currency')
            ->map(fn ($currency): string => strtoupper((string) ($currency ?: 'USD')))
            ->unique()
            ->values();

        return $currencies->count() === 1
            ? (string) $currencies->first()
            : ((string) PlatformSetting::get('currency', 'USD') ?: 'USD');
    }

    /**
     * The "From" part a new quotation will print, for the live preview.
     *
     * @return array<string, mixed>
     */
    private function previewFrom(User $user, Department $department): array
    {
        $draft = new Quotation(['profile_snapshot' => $this->profileSnapshot($user, $department), 'signature_on' => true]);
        $draft->setRelation('assignedExecutive', $user);
        $signature = $draft->signatureImageId();
        $logo = $draft->logoImageId();

        return [
            ...$draft->fromDetails(app(CompanyProfile::class)->get($department)),
            ...$this->fromFallbacks($draft, $user, $department),
            'logo_url' => $logo === null ? null : route('sales-executive.quotation-images.show', $logo),
            'signature_url' => null,
            'profile_signature_url' => $signature === null ? null : route('sales-executive.quotation-images.show', $signature),
        ];
    }

    /**
     * What the form needs to edit the From details: the typed fields and
     * what prints when one is left blank.
     *
     * "profile" is the current user's profile, for "Use my profile again".
     *
     * @return array{editable: array<string, string>, profile: array<string, string>, edited_here: bool, fallback: array{name: string, company_name: string, company_address: string}}
     */
    private function fromFallbacks(Quotation $quotation, ?User $user, ?Department $department): array
    {
        $company = app(CompanyProfile::class)->get($department ?? $quotation->department);
        $editable = $quotation->fromEditable();
        $profile = $user !== null && $department !== null
            ? (new Quotation(['profile_snapshot' => $this->profileSnapshot($user, $department)]))->fromEditable()
            : $editable;

        return [
            'editable' => $editable['fields'],
            'profile' => $profile['fields'],
            'edited_here' => $editable['edited_here'],
            'fallback' => [
                'name' => (string) $quotation->assignedExecutive?->name,
                'company_name' => (string) $company['name'],
                'company_address' => (string) $company['address'],
            ],
        ];
    }

    /**
     * "Edit for this quotation" (P3 From details): profile fields changed for
     * this quotation only. Nothing sent keeps the snapshot as it is;
     * from_reset copies the profile again. Only the eight text fields can be
     * set: the signature picture always stays the profile's own.
     *
     * @return array{profile_snapshot?: array<string, mixed>|null}
     */
    private function fromAttributes(Request $request, ?Quotation $existing, User $user, Department $department): array
    {
        $from = $this->fromTextAttributes($request, $existing, $user, $department);

        // Sent only after "Change logo" on the live preview.
        if (! $request->has('logo_image_id')) {
            return $from;
        }

        $request->validate([
            'logo_image_id' => [
                'nullable', 'integer',
                Rule::exists('quotation_images', 'id')
                    ->where('department_id', $department->id)
                    ->where('uploaded_by', $user->id),
            ],
        ], ['logo_image_id.exists' => 'Upload the logo again.']);

        $snapshot = $from['profile_snapshot'] ?? $existing->profile_snapshot ?? $this->profileSnapshot($user, $department);
        $id = $request->input('logo_image_id');

        return ['profile_snapshot' => [...($snapshot ?? []), 'logo_image_id' => $id === null ? null : (int) $id]];
    }

    /**
     * @return array{profile_snapshot?: array<string, mixed>|null}
     */
    private function fromTextAttributes(Request $request, ?Quotation $existing, User $user, Department $department): array
    {
        if ($request->boolean('from_reset')) {
            return ['profile_snapshot' => $this->profileSnapshot($user, $department)];
        }

        if (! is_array($request->input('from_details'))) {
            return [];
        }

        $data = $request->validate([
            'from_details' => ['array:'.implode(',', Quotation::FROM_FIELDS)],
            'from_details.display_name' => ['nullable', 'string', 'max:120'],
            'from_details.designation' => ['nullable', 'string', 'max:120'],
            'from_details.contact_email' => ['nullable', 'email:rfc', 'max:190'],
            'from_details.phone' => ['nullable', 'string', 'max:30', 'regex:/^[0-9+()\-\s.]*$/'],
            'from_details.company_name' => ['nullable', 'string', 'max:160'],
            'from_details.company_address' => ['nullable', 'string', 'max:500'],
            'from_details.company_gst' => ['nullable', 'string', 'max:30'],
            'from_details.company_state' => ['nullable', Rule::in(IndianStates::codes())],
            'from_details.industry' => ['nullable', 'string', 'max:80'],
        ]);

        $fields = [];
        foreach (Quotation::FROM_FIELDS as $key) {
            $value = $data['from_details'][$key] ?? null;
            $clean = is_string($value) ? trim((string) preg_replace('/[\x00-\x09\x0B-\x1F\x7F]/u', '', $value)) : '';
            $fields[$key] = $clean === '' ? null : $clean;
        }

        $base = $existing !== null ? ($existing->profile_snapshot ?? $this->profileSnapshot($user, $department)) : $this->profileSnapshot($user, $department);

        return ['profile_snapshot' => [...($base ?? []), ...$fields, 'edited_here' => true]];
    }

    /**
     * The creator's quotation profile, copied onto a new quotation (P5).
     *
     * @return array<string, mixed>|null
     */
    private function profileSnapshot(User $user, Department $department): ?array
    {
        $snapshot = SalesProfileController::resolve($user, $department, app(CompanyProfile::class))->snapshot();

        // The company's GST state is copied too (the employee's own, else the
        // department's), so a later change never alters this quotation.
        $state = IndianStates::code($snapshot['company_state'] ?? null)
            ?? IndianStates::codeFromGstin($snapshot['company_gst'] ?? null)
            ?? IndianStates::code(app(CompanyProfile::class)->get($department)['state']);

        return $state === null ? $snapshot : [...($snapshot ?? []), 'company_state' => $state];
    }

    /**
     * Which layout the quotation prints with, as a snapshot.
     *
     * - Nothing sent: a new quotation takes the department default; a saved
     *   one keeps its snapshot.
     * - An empty value: the built-in Standard design.
     * - Another layout: its current snapshot. Only active layouts of this
     *   department; the quotation's own (even archived) layout stays allowed.
     * - "refresh_layout": the same layout's latest version.
     *
     * @return array{layout_id?: int|null, layout_snapshot?: array<string, mixed>|null}
     */
    private function layoutAttributes(Request $request, Department $department, ?Quotation $existing): array
    {
        if (! $request->exists('layout_id')) {
            if ($existing !== null) {
                return [];
            }

            $default = QuotationLayout::query()->where('department_id', $department->id)->active()->where('is_default', true)->first();

            return ['layout_id' => $default?->id, 'layout_snapshot' => $default?->snapshot()];
        }

        $id = $request->input('layout_id');
        if ($id === null || $id === '') {
            return ['layout_id' => null, 'layout_snapshot' => null];
        }

        $id = (int) $id;
        $keepsOwn = $existing !== null && $existing->layout_id === $id;
        if ($keepsOwn && ! $request->boolean('refresh_layout')) {
            return [];
        }

        $layout = QuotationLayout::query()
            ->where('department_id', $department->id)
            ->whereKey($id)
            ->when(! $keepsOwn, fn ($query) => $query->whereNull('archived_at'))
            ->first();

        if ($layout === null) {
            throw ValidationException::withMessages(['layout_id' => 'This layout is not available. Choose another one.']);
        }

        return ['layout_id' => $layout->id, 'layout_snapshot' => $layout->snapshot()];
    }

    private function autosaveResponse(Quotation $quotation, int $status = 200): JsonResponse
    {
        return response()->json([
            'id' => $quotation->id,
            'number' => $quotation->quotation_number,
            'status' => $quotation->status,
            'saved_at' => $quotation->updated_at?->toIso8601String(),
            'total' => round((float) $quotation->total, 2),
            'currency' => $quotation->currency ?: 'USD',
        ], $status);
    }

    /**
     * The typed customer of the form (`new_customer`), validated, when no
     * saved customer is picked. Null when a saved customer is used.
     *
     * @return array<string, ?string>|null
     */
    private function typedCustomer(Request $request): ?array
    {
        $raw = $request->input('new_customer');
        if (filled($request->input('customer_id')) || ! is_array($raw)) {
            return null;
        }

        // Nothing typed: the usual "choose a customer" error applies.
        $typedAnything = array_filter($raw, fn (mixed $value): bool => is_string($value) && trim($value) !== '');
        if ($typedAnything === []) {
            return null;
        }

        $validated = $request->validate([
            'new_customer.name' => ['required', 'string', 'max:255'],
            'new_customer.phone' => ['required', 'string', 'max:32', function (string $attribute, mixed $value, \Closure $fail): void {
                $digits = strlen(Customer::phoneDigits((string) $value));
                if ($digits < 7 || $digits > 15) {
                    $fail('The phone needs 7 to 15 digits.');
                }
            }],
            'new_customer.email' => ['nullable', 'email', 'max:255'],
            'new_customer.company' => ['nullable', 'string', 'max:255'],
            'new_customer.contact_person' => ['nullable', 'string', 'max:255'],
            'new_customer.billing_address' => ['nullable', 'string', 'max:2000'],
            'new_customer.tax_number' => ['nullable', 'string', 'max:64'],
            'new_customer.country' => ['nullable', 'string', 'max:100'],
            'new_customer.state' => ['nullable', 'string', 'max:100'],
            'new_customer.city' => ['nullable', 'string', 'max:100'],
            'new_customer.postal_code' => ['nullable', 'string', 'max:32'],
        ], [
            'new_customer.name.required' => 'Enter the customer name.',
            'new_customer.phone.required' => 'Enter the customer phone.',
        ]);

        /** @var array<string, mixed> $fields */
        $fields = $validated['new_customer'];
        $value = static fn (string $key): ?string => isset($fields[$key]) && trim((string) $fields[$key]) !== ''
            ? trim((string) $fields[$key])
            : null;

        // The placeholder only passes the payload rules; the quotation keeps
        // no link to Customers (see typedSnapshot()).
        $request->merge(['customer_id' => 0]);

        return [
            'name' => (string) $value('name'),
            'phone' => $value('phone'),
            'email' => ($email = $value('email')) === null ? null : mb_strtolower($email),
            'company' => $value('company'),
            'contact_person' => $value('contact_person'),
            'billing_address' => $value('billing_address'),
            'tax_number' => $value('tax_number'),
            'country' => $value('country'),
            'state' => IndianStates::isIndia($value('country')) ? IndianStates::normalize($value('state')) : $value('state'),
            'city' => $value('city'),
            'postal_code' => $value('postal_code'),
        ];
    }

    /**
     * The quotation's customer columns for a saved customer.
     *
     * @return array<string, mixed>
     */
    private function linkedCustomer(Customer $customer): array
    {
        return ['customer_id' => $customer->id, ...Quotation::customerSnapshot($customer)];
    }

    /**
     * The quotation's customer columns for a customer typed on the form:
     * no link to Customers, only the snapshot.
     *
     * @param  array<string, ?string>  $fields
     * @return array<string, mixed>
     */
    private function typedSnapshot(array $fields): array
    {
        $snapshot = ['customer_id' => null];
        foreach (['name', 'company', 'contact_person', 'email', 'phone', 'billing_address', 'tax_number', 'country', 'state', 'city', 'postal_code'] as $key) {
            $snapshot['customer_'.$key] = $fields[$key] ?? null;
        }

        return $snapshot;
    }

    private function resolveCustomer(Department $department, int $customerId): Customer
    {
        $customer = Customer::query()
            ->where('department_id', $department->id)
            ->find($customerId);

        if (! $customer instanceof Customer) {
            throw ValidationException::withMessages([
                'customer_id' => 'The selected customer does not belong to your department.',
            ]);
        }

        return $customer;
    }

    private function resolveAssignee(Department $department, int $userId): User
    {
        $member = User::query()
            ->whereKey($userId)
            ->whereHas('memberships', function (Builder $query) use ($department): void {
                $query->where('department_id', $department->id)
                    ->where('status', DepartmentMembership::STATUS_ACTIVE);
            })
            ->first();

        if (! $member instanceof User) {
            throw ValidationException::withMessages([
                'assigned_to' => 'The selected Sales Executive is not an active member of your department.',
            ]);
        }

        return $member;
    }

    /**
     * Groups sent by the form (a temporary key and a name) and the group key
     * of each line, in the same order as the submitted items. A line naming
     * an unknown group is rejected.
     *
     * @return array{groups: array<string, string>, lineKeys: list<?string>, lineImages?: list<?int>, hiddenImages?: list<bool>, groupImages?: array<string, ?int>}
     */
    private function normalizeGroups(mixed $groups, mixed $items): array
    {
        $names = [];

        foreach (is_array($groups) ? $groups : [] as $group) {
            if (is_array($group) && isset($group['key'], $group['name'])) {
                $names[(string) $group['key']] = trim((string) $group['name']);
            }
        }

        $lineKeys = [];

        foreach (is_array($items) ? array_values($items) : [] as $index => $item) {
            $key = is_array($item) && isset($item['group_key']) && $item['group_key'] !== ''
                ? (string) $item['group_key']
                : null;

            if ($key !== null && ! array_key_exists($key, $names)) {
                throw ValidationException::withMessages([
                    "items.$index.group_key" => 'This line belongs to a group that no longer exists.',
                ]);
            }

            if (is_array($item)) {
                $lineKeys[] = $key;
            }
        }

        return ['groups' => $names, 'lineKeys' => $lineKeys];
    }

    /**
     * The picture of each line (same order as the items) and of each group
     * (by group key). Every picture must belong to the user's department.
     *
     * @return array{lineImages: list<?int>, hiddenImages: list<bool>, groupImages: array<string, ?int>}
     */
    private function normalizeImages(mixed $groups, mixed $items, Department $department): array
    {
        $wanted = [];
        $lineImages = [];
        $hiddenImages = [];
        $groupImages = [];

        foreach (is_array($items) ? array_values($items) : [] as $index => $item) {
            if (! is_array($item)) {
                continue;
            }

            $id = isset($item['image_id']) && $item['image_id'] !== '' ? (int) $item['image_id'] : null;
            $lineImages[] = $id;
            $hiddenImages[] = filter_var($item['hide_image'] ?? false, FILTER_VALIDATE_BOOLEAN);

            if ($id !== null) {
                $wanted["items.$index.image_id"] = $id;
            }
        }

        foreach (is_array($groups) ? array_values($groups) : [] as $index => $group) {
            if (! is_array($group) || ! isset($group['key'])) {
                continue;
            }

            $id = isset($group['image_id']) && $group['image_id'] !== '' ? (int) $group['image_id'] : null;
            $groupImages[(string) $group['key']] = $id;

            if ($id !== null) {
                $wanted["groups.$index.image_id"] = $id;
            }
        }

        if ($wanted !== []) {
            $known = QuotationImage::query()
                ->where('department_id', $department->id)
                ->where('purpose', QuotationImage::PURPOSE_PHOTO)
                ->whereIn('id', array_unique(array_values($wanted)))
                ->pluck('id')
                ->all();
            $missing = array_filter($wanted, fn (int $id): bool => ! in_array($id, $known, true));

            if ($missing !== []) {
                throw ValidationException::withMessages(
                    array_map(fn (): string => 'This picture is not available. Add it again.', $missing),
                );
            }
        }

        return ['lineImages' => $lineImages, 'hiddenImages' => $hiddenImages, 'groupImages' => $groupImages];
    }

    /**
     * Saves lines in printed order: a group's lines are stored together, at
     * the position of the group's first line. Groups with no lines are not
     * saved. Groups never change any amount.
     *
     * @param  array<string, mixed>  $calculation
     * @param  array{groups: array<string, string>, lineKeys: list<?string>, lineImages?: list<?int>, hiddenImages?: list<bool>, groupImages?: array<string, ?int>}  $grouping
     */
    private function syncLines(Quotation $quotation, Department $department, array $calculation, array $grouping = ['groups' => [], 'lineKeys' => []]): void
    {
        $quotation->items()->delete();
        $quotation->groups()->delete();
        $quotation->additionalCharges()->delete();

        /** @var list<array<string, mixed>> $lines */
        $lines = $calculation['lines'];
        $order = [];
        $placed = [];

        foreach ($lines as $index => $line) {
            $key = $grouping['lineKeys'][$index] ?? null;

            if ($key === null) {
                $order[] = [$index, null];

                continue;
            }

            if (isset($placed[$key])) {
                continue;
            }

            $placed[$key] = true;

            foreach ($lines as $other => $unused) {
                if (($grouping['lineKeys'][$other] ?? null) === $key) {
                    $order[] = [$other, $key];
                }
            }
        }

        $groupIds = [];

        foreach (array_keys($placed) as $position => $key) {
            $groupIds[$key] = $quotation->groups()->create([
                'name' => mb_substr($grouping['groups'][$key] !== '' ? $grouping['groups'][$key] : 'Group '.($position + 1), 0, 120),
                'sort_order' => $position,
                'image_id' => $grouping['groupImages'][$key] ?? null,
            ])->id;
        }

        foreach ($order as [$index, $key]) {
            $line = $lines[$index];
            $children = is_array($line['children'] ?? null) ? $line['children'] : [];
            unset($line['children']);
            $groupId = $key === null ? null : $groupIds[$key];

            $main = $quotation->items()->create([
                ...$line,
                'group_id' => $groupId,
                'image_id' => $grouping['lineImages'][$index] ?? null,
                'hide_image' => $grouping['hiddenImages'][$index] ?? false,
            ]);

            // Included and optional sub-lines print under their main item, in the same group.
            foreach ($children as $child) {
                $quotation->items()->create([...$child, 'parent_id' => $main->id, 'group_id' => $groupId]);
            }
        }

        foreach ($calculation['charges'] as $charge) {
            $quotation->additionalCharges()->create([
                ...$charge,
                'department_id' => $department->id,
            ]);
        }
    }

    private function assertLinkGenerationAllowed(Request $request, Quotation $quotation): void
    {
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        if (! $this->context->can($request, SalesExecutivePermissions::QUOTATION_LINKS_MANAGE, Feature::SECURE_QUOTATION_LINKS)) {
            abort(403, 'Secure quotation link permission is required.');
        }

        if ($quotation->items()->count() === 0) {
            throw ValidationException::withMessages([
                'items' => 'Add at least one product before generating a secure link.',
            ]);
        }
    }

    /**
     * @return array{id:int, url:string, expires_at:string}
     */
    private function createSecureLink(Quotation $quotation, User $user, Request $request): array
    {
        $token = Str::random(64);
        $expiresAt = now()->addDays(QuotationLink::EXPIRY_DAYS);

        $link = QuotationLink::create([
            'quotation_id' => $quotation->id,
            'token' => hash('sha256', $token),
            'expires_at' => $expiresAt,
            'created_by' => $user->id,
        ]);

        $this->audit($request, 'quotation.link_generated', $user, $quotation, $quotation->department, [
            'link_id' => $link->id,
            'expires_at' => $expiresAt->toIso8601String(),
        ]);

        return [
            'id' => $link->id,
            'url' => route('quotations.public', ['token' => $token]),
            'expires_at' => $expiresAt->toIso8601String(),
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function customerOptions(Department $department, ?int $keepId = null): array
    {
        return array_values(
            Customer::query()
                ->where('department_id', $department->id)
                // Archived customers are hidden (P6), except the one a draft already uses.
                ->where(fn ($query) => $query->whereNull('archived_at')->when($keepId !== null, fn ($inner) => $inner->orWhere('id', $keepId)))
                ->orderBy('name')
                ->get()
                ->map(fn (Customer $customer): array => $this->customerOption($customer))->all(),
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function customerOption(Customer $customer): array
    {
        return [
            'id' => $customer->id,
            'name' => $customer->name,
            'email' => $customer->email,
            'phone' => $customer->phone,
            'company' => $customer->company,
            'contact_person' => $customer->contact_person,
            'billing_address' => $customer->billing_address,
            'tax_number' => $customer->tax_number,
            'country' => $customer->country,
            'state' => $customer->state,
            'city' => $customer->city,
            'postal_code' => $customer->postal_code,
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function productOptions(Department $department): array
    {
        return array_values(
            Product::query()
                ->where('department_id', $department->id)
                ->where('status', Product::STATUS_ACTIVE)
                ->orderBy('name')
                ->get()
                ->map(fn (Product $product): array => [
                    'id' => $product->id,
                    'name' => $product->name,
                    'sku' => $product->sku,
                    'description' => $product->description,
                    'category' => $product->category,
                    'specifications' => $product->specifications,
                    'unit_price' => round((float) $product->unit_price, 2),
                    'currency' => $product->currency ?: 'USD',
                    'unit' => $product->unit,
                    'tax_rate' => round((float) $product->tax_rate, 2),
                    'max_discount_percent' => round((float) ($product->max_discount_percent ?? QuotationCalculator::MAX_DISCOUNT_PERCENT), 2),
                ])->all(),
        );
    }

    /**
     * @return list<array{id:int, name:string}>
     */
    private function executiveOptions(Department $department): array
    {
        return array_values(
            DepartmentMembership::query()
                ->where('department_id', $department->id)
                ->where('status', DepartmentMembership::STATUS_ACTIVE)
                ->with('user:id,name')
                ->get()
                ->map(fn (DepartmentMembership $membership): array => [
                    'id' => (int) $membership->user_id,
                    'name' => (string) $membership->user->name,
                ])
                ->unique('id')
                ->all(),
        );
    }

    private function transition(Request $request, Quotation $quotation, string $action, string $message, callable $callback): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        $callback();

        $this->audit($request, $action, $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'status' => $quotation->refresh()->status,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }

    /**
     * Department Admin → Quotations: the department's quotations waiting for
     * approval, and what this approver decided lately (D-F).
     */
    public function approvals(Request $request): Response
    {
        [$user, $department] = $this->reviewer($request);

        $row = fn (Quotation $quotation): array => [
            'id' => $quotation->id,
            'number' => $quotation->quotation_number,
            'title' => $quotation->title,
            'revision' => $quotation->revision,
            'customer' => $quotation->customer_company ?: $quotation->customer_name,
            'contact' => $quotation->customer_company ? $quotation->customer_name : null,
            'requested_by' => $quotation->submitter->name ?? $quotation->creator?->name,
            'approver' => $quotation->approver?->name,
            'for_you' => $quotation->approver_id === $user->id,
            'own' => $quotation->isOwnedBy($user->id),
            'status' => $quotation->status,
            'status_label' => Quotation::label($quotation->status),
            'total' => round((float) $quotation->total, 2),
            'currency' => $quotation->currency ?: 'USD',
            'hand_edited' => $quotation->isHandEdited(),
            'submitted_at' => $quotation->submitted_at?->toIso8601String(),
            'decided_at' => ($quotation->returned_at ?? $quotation->approved_at)?->toIso8601String(),
            'decision' => $quotation->returned_by === $user->id && $quotation->status === Quotation::STATUS_DRAFT ? 'returned' : 'approved',
        ];

        $relations = ['creator:id,name', 'submitter:id,name', 'approver:id,name'];

        $pending = Quotation::query()
            ->where('department_id', $department->id)
            ->where('status', Quotation::STATUS_PENDING_APPROVAL)
            ->with($relations)
            ->orderByRaw('approver_id = ? desc', [$user->id])
            ->orderBy('submitted_at')
            ->limit(200)
            ->get();

        $decided = Quotation::query()
            ->where('department_id', $department->id)
            ->where(function (Builder $query) use ($user): void {
                $query->where('approved_by', $user->id)
                    ->orWhere(fn (Builder $returned) => $returned->where('returned_by', $user->id)->where('status', Quotation::STATUS_DRAFT));
            })
            ->with($relations)
            ->latest('updated_at')
            ->limit(10)
            ->get();

        return Inertia::render('department-admin/quotations/index', [
            'department' => $this->departmentPayload($department),
            'pending' => $pending->map($row)->all(),
            'decided' => $decided->map($row)->all(),
        ]);
    }

    /**
     * The quotation page for an approver who is not a Sales Executive: the
     * same document, read-only, with Approve and Return with comment.
     */
    public function review(Request $request, Quotation $quotation): Response
    {
        [$user, $department] = $this->reviewer($request);
        $this->ensureDepartment($quotation, $department);

        $payload = $this->quotationPayload(
            $quotation,
            false,
            true,
            $user,
            fn (int $id): string => route('department-admin.quotations.image', [$quotation->id, $id]),
        );
        // Read-only: an approver only approves or returns.
        $payload['actions'] = [
            ...array_map(fn (): bool => false, $payload['actions']),
            'approve' => $payload['actions']['approve'] && $quotation->status === Quotation::STATUS_PENDING_APPROVAL,
            'return' => $payload['actions']['return'],
            'own_approval_blocked' => $payload['actions']['own_approval_blocked'],
        ];

        return Inertia::render('department-admin/quotations/show', [
            'quotation' => $payload,
            'requirement' => $this->requirementPayload($quotation, $department),
            'abilities' => ['update' => false, 'share' => false, 'approve' => true, 'print' => false, 'pdf' => true],
            'approval' => null,
            'basePath' => '/department-admin/quotations',
            'department' => $this->departmentPayload($department),
            'company' => app(CompanyProfile::class)->get($department),
        ]);
    }

    public function reviewPdf(Request $request, Quotation $quotation): \Illuminate\Http\Response
    {
        [$user, $department] = $this->reviewer($request);
        $this->ensureDepartment($quotation, $department);
        $download = $request->routeIs('department-admin.quotations.pdf.download');

        $this->audit($request, $download ? 'quotation.pdf_downloaded' : 'quotation.pdf_viewed', $user, $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
        ]);

        return response($this->pdfRenderer->render($quotation), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => ($download ? 'attachment' : 'inline').'; filename="quotation-'.$quotation->quotation_number.'.pdf"',
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    /**
     * A picture of a quotation under review: only pictures that quotation uses.
     */
    public function reviewImage(Request $request, Quotation $quotation, QuotationImage $image): StreamedResponse
    {
        [, $department] = $this->reviewer($request);
        $this->ensureDepartment($quotation, $department);
        abort_unless($image->department_id === $department->id && $quotation->usesImage($image->id), 404);

        return app(QuotationImageStore::class)->response($image);
    }

    /**
     * An active Department Admin of an active department who holds the
     * approval permission through the shared funnel.
     *
     * @return array{0: User, 1: Department}
     */
    private function reviewer(Request $request): array
    {
        $user = $this->context->user($request);

        if (! $user->hasDepartmentAdminRole()) {
            abort(403, 'Department Admin access is required.');
        }

        $department = $user->departmentAdminDepartment();

        if (! $department instanceof Department || ! $department->isActive()) {
            abort(403, 'No active assigned department.');
        }

        if (! $this->context->canApprove($user, $department)) {
            abort(403, 'Quotation approval permission is required.');
        }

        return [$user, $department];
    }

    /**
     * @return array{approvers: list<array{id:int, name:string, email:string}>, last_approver_id: ?int, can_copy: bool, max_approvers: int, max_copies: int, message: string}
     */
    private function approvalChoices(Quotation $quotation, Department $department, User $user): array
    {
        $approvers = array_map(fn (User $approver): array => [
            'id' => $approver->id,
            'name' => $approver->name,
            'email' => $approver->email,
        ], $this->approvers->for($department, $quotation, $user));

        $last = $this->approvers->lastChosenBy($user, $department);
        $offered = array_column($approvers, 'id');

        $customer = $quotation->customer_company ?: $quotation->customer_name;

        return [
            'approvers' => $approvers,
            'last_approver_id' => in_array($last, $offered, true) ? $last : ($offered[0] ?? null),
            'can_copy' => true,
            'max_approvers' => self::MAX_APPROVERS,
            'max_copies' => self::MAX_APPROVAL_COPIES,
            'message' => 'Please review '.$quotation->quotation_number.($customer ? ' for '.$customer : '').'.',
        ];
    }

    private function approvalDepartment(Request $request, Quotation $quotation): Department
    {
        $user = $this->context->user($request);

        $department = $this->approvers->departmentOf($user, $request);

        if (! $department instanceof Department) {
            abort(403, 'An approver department is required.');
        }

        if ($quotation->department_id !== $department->id) {
            abort(404);
        }

        if (! $this->context->canApprove($user, $department)) {
            abort(403, 'Quotation approval permission is required.');
        }

        return $department;
    }

    private function ensureDepartment(Quotation $quotation, Department $department): void
    {
        if ($quotation->department_id !== $department->id) {
            abort(404);
        }
    }

    private function nextNumber(): string
    {
        do {
            $number = 'QTN-'.now()->format('Ymd').'-'.Str::upper(Str::random(6));
        } while (Quotation::query()->where('quotation_number', $number)->exists());

        return $number;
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
     * The stored hand edits, read back through HandEdits so only clean runs
     * ever reach a page.
     *
     * Maps are sent as objects so an empty one stays {} in JSON, not [].
     *
     * @return array{text: object, hide: list<string>, add: object}
     */
    public static function handEditsPayload(Quotation $quotation): array
    {
        $edits = $quotation->handEdits();

        return [
            'text' => (object) $edits->texts(),
            'hide' => $edits->hiddenRows(),
            'add' => (object) $edits->addedRows(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function quotationPayload(Quotation $quotation, bool $canShare, bool $canApprove, ?User $viewer = null, ?\Closure $imageUrl = null): array
    {
        $quotation->loadMissing([
            'customer', 'items', 'groups', 'additionalCharges', 'followUps', 'links', 'assignedExecutive', 'lead', 'manualEditor:id,name',
            'creator:id,name', 'approver:id,name', 'submitter:id,name', 'approvedBy:id,name', 'returnedBy:id,name',
        ]);
        $groupSubtotals = $quotation->groupSubtotals();
        $imageUrl ??= $this->imageUrl(...);
        $own = $viewer instanceof User && $quotation->isOwnedBy($viewer->id);
        // Versions of the library items on this draft now, for "Update this line" (A10).
        $itemIds = $quotation->items->pluck('item_id')->filter()->unique()->values()->all();
        $currentItems = $itemIds === [] ? collect() : Item::query()
            ->where('department_id', $quotation->department_id)
            ->whereIn('id', $itemIds)
            ->with('specRows')
            ->get()
            ->keyBy('id');
        $pending = $quotation->status === Quotation::STATUS_PENDING_APPROVAL;

        return [
            'id' => $quotation->id,
            'number' => $quotation->quotation_number,
            'title' => $quotation->title,
            'status' => $quotation->status,
            'status_label' => Quotation::label($quotation->status),
            'currency' => $quotation->currency ?: 'USD',
            'issue_date' => $quotation->issue_date->toDateString(),
            'valid_until' => $quotation->valid_until?->toDateString(),
            'validity_days' => $quotation->validityDays(),
            'subtotal' => round((float) $quotation->subtotal, 2),
            'discount_total' => round((float) $quotation->discount_total, 2),
            'additional_charges_total' => round((float) $quotation->additional_charges_total, 2),
            'additional_tax_total' => round((float) $quotation->additional_tax_total, 2),
            'tax_total' => round((float) $quotation->tax_total, 2),
            'total' => round((float) $quotation->total, 2),
            'notes' => $quotation->notes,
            'terms' => $quotation->terms,
            'payment_terms' => $quotation->payment_terms,
            'delivery_terms' => $quotation->delivery_terms,
            'warranty_terms' => $quotation->warranty_terms,
            'annexure' => $quotation->annexure ?? [],
            'annexure_urls' => array_map($imageUrl, $quotation->annexure ?? []),
            'hide_images' => $quotation->hide_images,
            'gst_split' => $quotation->gst_split,
            'show_comparison' => $quotation->show_comparison,
            'signature_on' => $quotation->signature_on,
            'requirement_text' => $quotation->requirement_text,
            'requirement_source' => $quotation->requirement_source,
            'manual' => $quotation->isHandEdited() ? $this->handEditsPayload($quotation) : null,
            'manual_edited' => $quotation->isHandEdited() ? [
                'at' => $quotation->manual_edited_at?->toIso8601String(),
                'by' => $quotation->manualEditor?->name,
            ] : null,
            'lead' => $quotation->lead instanceof Lead ? $this->leadSummary($quotation->lead) : null,
            'from' => [
                ...$quotation->fromDetails(app(CompanyProfile::class)->get($quotation->department)),
                ...$this->fromFallbacks($quotation, $viewer, $quotation->department),
                'signature_url' => ($signature = $quotation->signatureImageId()) === null ? null : $imageUrl($signature),
                'logo_url' => ($logo = $quotation->logoImageId()) === null ? null : $imageUrl($logo),
                // For the form's "Print signature" switch, whatever its state.
                'profile_signature_url' => is_int($quotation->profile_snapshot['signature_image_id'] ?? null)
                    ? route('sales-executive.quotation-images.show', $quotation->profile_snapshot['signature_image_id'])
                    : null,
            ],
            'layout_id' => $quotation->layout_id,
            'layout' => QuotationLayout::forBrowser($quotation->layoutDesign(), $imageUrl),
            'revision' => $quotation->revision,
            'revision_of' => $quotation->revision_of,
            'versions' => $quotation->versions()->map(fn (Quotation $version): array => [
                'id' => $version->id,
                'number' => $version->quotation_number,
                'revision' => $version->revision,
                'status' => $version->status,
                'status_label' => Quotation::label($version->status),
                'current' => $version->id === $quotation->id,
            ])->values()->all(),
            'creator' => $quotation->creator?->only(['id', 'name']),
            'history' => $this->history($quotation),
            'emails' => $quotation->emails()->with('sender:id,name')->limit(20)->get()->map(fn (QuotationEmail $email): array => [
                'id' => $email->id,
                'kind' => $email->kind,
                'kind_label' => QuotationEmail::KIND_LABELS[$email->kind] ?? $email->kind,
                'to' => $email->to_email,
                'attachment' => $email->attachment,
                'status' => $email->status,
                'by' => $email->sender?->name,
                'at' => ($email->sent_at ?? $email->created_at)?->toIso8601String(),
            ])->all(),
            'approval' => [
                'approver' => $quotation->approver?->only(['id', 'name']),
                'submitted_by' => $quotation->submitter?->name,
                'submitted_at' => $quotation->submitted_at?->toIso8601String(),
                'message' => $quotation->submit_message,
                'approved_by' => $quotation->approvedBy?->name,
                'returned_by' => $quotation->returnedBy?->name,
                'returned_at' => $quotation->returned_at?->toIso8601String(),
                'return_comment' => $quotation->return_comment,
            ],
            'approved_at' => $quotation->approved_at?->toIso8601String(),
            'accepted_at' => $quotation->accepted_at?->toIso8601String(),
            'assigned_to' => $quotation->assigned_to,
            'assigned_executive' => $quotation->assignedExecutive?->only(['id', 'name', 'email']),
            'customer' => [
                'id' => $quotation->customer?->id,
                ...$quotation->customerDetails(),
            ],
            'items' => $quotation->items->map(fn ($item): array => [
                'id' => $item->id,
                'product_id' => $item->product_id,
                'line_type' => $item->line_type,
                'item_id' => $item->item_id,
                'item_version' => $item->item_version,
                'item_current_version' => $item->item_id === null ? null : $currentItems->get($item->item_id)?->version,
                'item_max_discount' => $item->fixed_price && $item->item_id !== null
                    ? round((float) ($currentItems->get($item->item_id)->max_discount_percent ?? 0), 2)
                    : null,
                'line_role' => $item->line_role,
                'parent_id' => $item->parent_id,
                'is_chosen' => $item->is_chosen,
                'follows_main' => $item->follows_main,
                'per_main' => $item->per_main,
                'sub_label' => $item->sub_label,
                'note' => $item->note,
                'fixed_price' => $item->fixed_price,
                // The range allowed today, which the server checks on saving.
                'price_bounds' => $item->item_id === null ? null : $currentItems->get($item->item_id)?->priceBounds(),
                'brand_choice' => $item->item_id === null ? null : $currentItems->get($item->item_id)?->brandChoice(),
                'spec_rows' => $item->spec_rows ?? [],
                'spec_standard' => $item->spec_standard,
                'spec_changes' => $item->spec_changes,
                'item_category' => $item->item_category,
                'attach_datasheet' => $item->attach_datasheet,
                'hide_image' => $item->hide_image,
                'datasheet_urls' => array_map(fn (int $id): string => $imageUrl($id), $item->datasheet ?? []),
                'group_id' => $item->group_id,
                'image_id' => $item->image_id,
                'image_url' => $item->image_id === null ? null : $imageUrl($item->image_id),
                'name' => $item->name,
                'sku' => $item->sku,
                'description' => $item->description,
                'specifications' => $item->specifications,
                'currency' => $item->currency,
                'unit' => $item->unit,
                'unit_price' => round((float) $item->unit_price, 2),
                'quantity' => $item->quantity,
                'discount_percent' => round((float) $item->discount_percent, 2),
                'tax_rate' => round((float) $item->tax_rate, 2),
                'line_subtotal' => round((float) $item->line_subtotal, 2),
                'line_discount' => round((float) $item->line_discount, 2),
                'line_tax' => round((float) $item->line_tax, 2),
                'line_total' => round((float) $item->line_total, 2),
            ])->all(),
            'groups' => $quotation->groups->map(fn (QuotationGroup $group): array => [
                'id' => $group->id,
                'name' => $group->name,
                'subtotal' => $groupSubtotals[$group->id] ?? 0.0,
                'image_id' => $group->image_id,
                'image_url' => $group->image_id === null ? null : $imageUrl($group->image_id),
            ])->values()->all(),
            'additional_charges' => $quotation->additionalCharges->map(fn (QuotationAdditionalCharge $charge): array => [
                'id' => $charge->id,
                'name' => $charge->name,
                'description' => $charge->description,
                'amount' => round((float) $charge->amount, 2),
                'tax_treatment' => $charge->tax_treatment,
                'tax_rate' => round((float) $charge->tax_rate, 2),
                'line_tax' => round((float) $charge->line_tax, 2),
            ])->all(),
            'follow_ups' => $quotation->followUps->map(fn (QuotationFollowUp $followUp): array => [
                'id' => $followUp->id,
                'note' => $followUp->note,
                'follow_up_at' => $followUp->follow_up_at->toIso8601String(),
                'status' => $followUp->status,
            ])->all(),
            'links' => $quotation->links->map(fn (QuotationLink $link): array => [
                'id' => $link->id,
                'created_at' => $link->created_at?->toIso8601String(),
                'expires_at' => $link->expires_at?->toIso8601String(),
                'revoked_at' => $link->revoked_at?->toIso8601String(),
                'usable' => $link->isUsable(),
            ])->all(),
            'actions' => [
                // A hand-typed draft keeps the form locked until Back to the form (E4).
                'edit' => $quotation->status === Quotation::STATUS_DRAFT && ! $quotation->isHandEdited(),
                'hand_edit' => $quotation->status === Quotation::STATUS_DRAFT,
                'unlock' => in_array($quotation->status, [Quotation::STATUS_PENDING_APPROVAL, Quotation::STATUS_APPROVED], true),
                'revise' => $quotation->status === Quotation::STATUS_SENT,
                'submit' => $quotation->status === Quotation::STATUS_DRAFT,
                'send' => $quotation->status === Quotation::STATUS_APPROVED,
                'accept' => $quotation->status === Quotation::STATUS_SENT,
                'duplicate' => true,
                'delete' => $quotation->status === Quotation::STATUS_DRAFT,
                'reopen' => $quotation->status === Quotation::STATUS_REJECTED,
                'share' => $canShare,
                'approve' => $canApprove && ! $own && in_array($quotation->status, [Quotation::STATUS_PENDING_APPROVAL, Quotation::STATUS_REJECTED], true),
                'reject' => $canApprove && ! $own && $pending,
                'return' => $canApprove && ! $own && $pending,
                'own_approval_blocked' => $canApprove && $own && $pending,
            ],
        ];
    }

    /**
     * The quotation's history (P3.15) from the audit log: the last events
     * that changed it, newest first. Views and PDF downloads are left out,
     * and back-to-back saves by the same person count once.
     *
     * @return list<array{id:int, text:string, by:?string, at:?string}>
     */
    private function history(Quotation $quotation): array
    {
        $logs = AuditLog::query()
            ->with('actor:id,name')
            ->where('target_type', 'quotation')
            ->where('target_id', $quotation->id)
            ->where('department_id', $quotation->department_id)
            ->whereNotIn('action', ['quotation.pdf_viewed', 'quotation.pdf_downloaded', 'quotation.draft_saved', 'quotation.viewed', 'quotation.duplicated'])
            ->latest('id')
            ->limit(60)
            ->get();

        $events = [];
        $previous = null;
        foreach ($logs as $log) {
            if ($log->action === 'quotation.updated' && $previous?->action === 'quotation.updated' && $previous->actor_id === $log->actor_id) {
                continue;
            }
            $previous = $log;

            $text = $this->historyText($log);
            if ($text === null) {
                continue;
            }

            $events[] = [
                'id' => $log->id,
                'text' => $text,
                'by' => $log->actor->name ?? $log->actor_label,
                'at' => $log->created_at?->toIso8601String(),
            ];

            if (count($events) === 12) {
                break;
            }
        }

        return $events;
    }

    private function historyText(AuditLog $log): ?string
    {
        $meta = $log->metadata ?? [];
        $text = fn (string $key): string => is_scalar($meta[$key] ?? null) ? (string) $meta[$key] : '';

        return match ($log->action) {
            'quotation.created' => isset($meta['source_quotation_id'])
                ? 'Created as a copy of another quotation'
                : (($meta['autosave'] ?? false) ? 'Draft created (auto-save)' : 'Draft created'),
            'quotation.updated' => 'Changes saved',
            'quotation.submitted' => 'Submitted for approval'.($text('approver') !== '' ? ' to '.$text('approver') : ''),
            'quotation.returned' => 'Returned with a comment: "'.Str::limit($text('comment'), 160).'"',
            'quotation.approved' => 'Approved',
            'quotation.rejected' => 'Rejected',
            'quotation.unlocked' => $text('from') === Quotation::STATUS_APPROVED ? 'Approval cleared to make changes' : 'Withdrawn from approval',
            'quotation.sent' => 'Sent to the customer',
            'quotation.emailed' => 'Emailed to '.$text('to').($text('attachment') === QuotationEmail::ATTACH_LINK ? ' with a secure link' : ' with the PDF'),
            'quotation.accepted' => 'Marked accepted by the customer',
            'quotation.reopened' => 'Reopened as a draft',
            'quotation.revised' => 'Revision '.$text('revision').' created from the sent version',
            'quotation.link_generated' => 'Secure link generated (valid '.QuotationLink::EXPIRY_DAYS.' days)',
            'quotation.link_revoked' => 'Secure link revoked',
            'quotation.follow_up_recorded' => 'Follow-up recorded',
            'quotation.follow_up_completed' => 'Follow-up completed',
            'quotation.hand_edited' => 'Edited by hand',
            'quotation.hand_edits_removed' => 'Hand edits removed (back to the form)',
            default => null,
        };
    }

    private function imageUrl(int $id): string
    {
        return route('sales-executive.quotation-images.show', $id);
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
