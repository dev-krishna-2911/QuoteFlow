<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\QuotationCalculator;
use App\Actions\SalesExecutive\QuotationPdfRenderer;
use App\Actions\SalesExecutive\QuotationWorkflow;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\PlatformSetting;
use App\Models\Product;
use App\Models\Quotation;
use App\Models\QuotationAdditionalCharge;
use App\Models\QuotationFollowUp;
use App\Models\QuotationLink;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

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
    ) {}

    public function create(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $user = $this->context->user($request);

        return Inertia::render('sales-executive/quotations/create', [
            'department' => $this->departmentPayload($department),
            'customers' => $this->customerOptions($department),
            'products' => $this->productOptions($department),
            'executives' => $this->executiveOptions($department),
            'defaults' => [
                'issue_date' => now()->toDateString(),
                'valid_until' => now()->addDays(14)->toDateString(),
                'assigned_to' => $user->id,
                'currency' => PlatformSetting::get('currency', 'USD') ?: 'USD',
            ],
            'maxDiscountPercent' => QuotationCalculator::MAX_DISCOUNT_PERCENT,
            'linkExpiryDays' => 15,
            'apiIntegrationEnabled' => $this->context->featureEnabled($request, Feature::ERP_API_INTEGRATION),
            'abilities' => [
                'createCustomer' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_CREATE),
                'generateLink' => $this->context->can($request, SalesExecutivePermissions::QUOTATION_LINKS_MANAGE, Feature::SECURE_QUOTATION_LINKS),
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $user = $this->context->user($request);
        $department = $this->context->department($request);
        $data = $this->validatePayload($request, $department);

        $customer = $this->resolveCustomer($department, $data['customer_id']);
        $assignedTo = $this->resolveAssignee($department, $data['assigned_to']);
        $calculation = $this->calculator->calculate(
            $department,
            $this->normalizeItems($request->input('items')),
            $this->normalizeCharges($request->input('additional_charges')),
        );

        $quotation = DB::transaction(function () use ($request, $data, $department, $user, $customer, $assignedTo, $calculation): Quotation {
            $quotation = Quotation::create([
                'department_id' => $department->id,
                'customer_id' => $customer->id,
                ...Quotation::customerSnapshot($customer),
                'created_by' => $user->id,
                'assigned_to' => $assignedTo->id,
                'quotation_number' => $this->nextNumber(),
                'title' => $data['title'],
                'status' => Quotation::STATUS_DRAFT,
                'currency' => $data['currency'],
                'issue_date' => $data['issue_date'],
                'valid_until' => $data['valid_until'] ?? null,
                'subtotal' => $calculation['subtotal'],
                'discount_total' => $calculation['discount_total'],
                'additional_charges_total' => $calculation['additional_charges_total'],
                'additional_tax_total' => $calculation['additional_tax_total'],
                'tax_total' => $calculation['tax_total'],
                'total' => $calculation['total'],
                'notes' => $data['notes'] ?? null,
                'terms' => $data['terms'] ?? null,
                'payment_terms' => $data['payment_terms'] ?? null,
                'delivery_terms' => $data['delivery_terms'] ?? null,
                'warranty_terms' => $data['warranty_terms'] ?? null,
            ]);

            $this->syncLines($quotation, $department, $calculation);

            if ($request->boolean('submit')) {
                $this->workflow->submit($quotation);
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

        if (! $request->boolean('submit')) {
            $this->audit($request, 'quotation.draft_saved', $user, $quotation, $department, [
                'quotation_number' => $quotation->quotation_number,
                'total' => $quotation->total,
            ]);
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $request->boolean('generate_link')
                ? 'Quotation saved and secure link generated.'
                : ($request->boolean('submit') ? 'Quotation submitted for approval.' : 'Quotation saved as draft.'),
        ]);

        return to_route('sales-executive.quotations.show', $quotation);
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

        return Inertia::render('sales-executive/quotations/show', [
            'quotation' => $this->quotationPayload($quotation, $canShare, $this->context->canApprove($user, $department)),
            'abilities' => [
                'update' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION),
                'share' => $canShare,
                'approve' => $this->context->canApprove($user, $department),
                'print' => true,
                'pdf' => true,
            ],
            'department' => $this->departmentPayload($department),
            'company' => $this->companyProfile(),
        ]);
    }

    public function edit(Request $request, Quotation $quotation): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        if ($quotation->status !== Quotation::STATUS_DRAFT) {
            abort(403, 'Only draft quotations can be edited.');
        }

        $quotation->load(['items', 'additionalCharges', 'customer', 'assignedExecutive:id,name,email']);

        return Inertia::render('sales-executive/quotations/edit', [
            'quotation' => $this->quotationPayload($quotation, false, false),
            'department' => $this->departmentPayload($department),
            'customers' => $this->customerOptions($department),
            'products' => $this->productOptions($department),
            'executives' => $this->executiveOptions($department),
            'maxDiscountPercent' => QuotationCalculator::MAX_DISCOUNT_PERCENT,
            'linkExpiryDays' => 15,
            'apiIntegrationEnabled' => $this->context->featureEnabled($request, Feature::ERP_API_INTEGRATION),
            'abilities' => [
                'createCustomer' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_CREATE),
                'generateLink' => $this->context->can($request, SalesExecutivePermissions::QUOTATION_LINKS_MANAGE, Feature::SECURE_QUOTATION_LINKS),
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

        $data = $this->validatePayload($request, $department);
        $customer = $this->resolveCustomer($department, $data['customer_id']);
        $assignedTo = $this->resolveAssignee($department, $data['assigned_to']);
        $calculation = $this->calculator->calculate(
            $department,
            $this->normalizeItems($request->input('items')),
            $this->normalizeCharges($request->input('additional_charges')),
        );

        DB::transaction(function () use ($quotation, $data, $customer, $assignedTo, $department, $calculation, $request): void {
            $quotation->forceFill([
                'customer_id' => $customer->id,
                ...Quotation::customerSnapshot($customer),
                'assigned_to' => $assignedTo->id,
                'title' => $data['title'],
                'currency' => $data['currency'],
                'issue_date' => $data['issue_date'],
                'valid_until' => $data['valid_until'] ?? null,
                'subtotal' => $calculation['subtotal'],
                'discount_total' => $calculation['discount_total'],
                'additional_charges_total' => $calculation['additional_charges_total'],
                'additional_tax_total' => $calculation['additional_tax_total'],
                'tax_total' => $calculation['tax_total'],
                'total' => $calculation['total'],
                'notes' => $data['notes'] ?? null,
                'terms' => $data['terms'] ?? null,
                'payment_terms' => $data['payment_terms'] ?? null,
                'delivery_terms' => $data['delivery_terms'] ?? null,
                'warranty_terms' => $data['warranty_terms'] ?? null,
            ])->save();

            $this->syncLines($quotation->refresh(), $department, $calculation);

            if ($request->boolean('submit')) {
                $this->workflow->submit($quotation->refresh());
            }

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

        if (! $request->boolean('submit')) {
            $this->audit($request, 'quotation.draft_saved', $this->context->user($request), $quotation, $department, [
                'quotation_number' => $quotation->quotation_number,
                'total' => $quotation->total,
            ]);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Quotation updated.']);

        return to_route('sales-executive.quotations.show', $quotation);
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

        return to_route('sales-executive.dashboard');
    }

    public function submit(Request $request, Quotation $quotation): RedirectResponse
    {
        return $this->transition($request, $quotation, 'quotation.submitted', 'Quotation submitted for approval.', fn () => $this->workflow->submit($quotation));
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

        $quotation->load(['items', 'additionalCharges']);

        $copy = DB::transaction(function () use ($quotation, $department, $user): Quotation {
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
                'quotation_number' => $this->nextNumber(),
                'title' => $quotation->title,
                'status' => Quotation::STATUS_DRAFT,
                'currency' => $quotation->currency,
                'issue_date' => now()->toDateString(),
                'valid_until' => now()->addDays(14)->toDateString(),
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
            ]);

            foreach ($quotation->items as $item) {
                $copy->items()->create($item->only([
                    'product_id', 'name', 'sku', 'description', 'specifications',
                    'currency', 'unit', 'unit_price', 'quantity', 'discount_percent',
                    'tax_rate', 'line_subtotal', 'line_discount', 'line_tax', 'line_total',
                ]));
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

    public function print(Request $request, Quotation $quotation): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_VIEW);
        $department = $this->context->department($request);
        $this->ensureDepartment($quotation, $department);

        $quotation->load(['customer', 'items', 'additionalCharges', 'assignedExecutive:id,name,email']);

        return Inertia::render('print/quotation', [
            'quotation' => $this->quotationPayload($quotation, false, false),
            'department' => $this->departmentPayload($department),
            'company' => $this->companyProfile(),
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
        $this->workflow->approve($quotation);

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

        $this->workflow->reject($quotation);

        $this->audit($request, 'quotation.rejected', $this->context->user($request), $quotation, $department, [
            'quotation_number' => $quotation->quotation_number,
            'reason' => $validated['reason'] ?? null,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Quotation rejected.']);

        return back();
    }

    /**
     * @return array{
     *     title:string, customer_id:int, assigned_to:int, currency:string,
     *     issue_date:string, valid_until:?string, notes:?string, terms:?string,
     *     payment_terms:?string, delivery_terms:?string, warranty_terms:?string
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
            'notes' => ['nullable', 'string', 'max:2000'],
            'terms' => ['nullable', 'string', 'max:5000'],
            'payment_terms' => ['nullable', 'string', 'max:2000'],
            'delivery_terms' => ['nullable', 'string', 'max:2000'],
            'warranty_terms' => ['nullable', 'string', 'max:2000'],
            'items' => ['required', 'array', 'min:1', 'max:'.QuotationCalculator::MAX_ITEMS],
            'items.*.product_id' => ['required', 'integer'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:'.QuotationCalculator::MAX_QUANTITY],
            'items.*.discount_percent' => ['nullable', 'numeric', 'min:0', 'max:'.QuotationCalculator::MAX_DISCOUNT_PERCENT],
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
            'valid_until' => isset($validated['valid_until']) ? (string) $validated['valid_until'] : null,
            'customer_id' => (int) $validated['customer_id'],
            'assigned_to' => isset($validated['assigned_to']) ? (int) $validated['assigned_to'] : $this->context->user($request)->id,
            'currency' => (string) ($validated['currency'] ?? $defaultCurrency),
            'notes' => isset($validated['notes']) ? (string) $validated['notes'] : null,
            'terms' => isset($validated['terms']) ? (string) $validated['terms'] : null,
            'payment_terms' => isset($validated['payment_terms']) ? (string) $validated['payment_terms'] : null,
            'delivery_terms' => isset($validated['delivery_terms']) ? (string) $validated['delivery_terms'] : null,
            'warranty_terms' => isset($validated['warranty_terms']) ? (string) $validated['warranty_terms'] : null,
        ];
    }

    /**
     * @return list<array{product_id:int, quantity:int, discount_percent:float}>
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

            $normalized[] = [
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
     * @param  array<string, mixed>  $calculation
     */
    private function syncLines(Quotation $quotation, Department $department, array $calculation): void
    {
        $quotation->items()->delete();
        $quotation->additionalCharges()->delete();

        foreach ($calculation['lines'] as $line) {
            $quotation->items()->create($line);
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
    private function customerOptions(Department $department): array
    {
        return array_values(
            Customer::query()
                ->where('department_id', $department->id)
                ->orderBy('name')
                ->get()
                ->map(fn (Customer $customer): array => [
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
                ])->all(),
        );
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

    /**
     * @return array{name:string, email:?string, phone:?string, address:?string, logo_url:?string}
     */
    private function companyProfile(): array
    {
        return [
            'name' => PlatformSetting::get('company_name', (string) config('app.name', 'QuoteFlow')) ?: 'QuoteFlow',
            'email' => PlatformSetting::get('company_email', ''),
            'phone' => PlatformSetting::get('contact_number', ''),
            'address' => PlatformSetting::get('company_address', ''),
            'logo_url' => PlatformSetting::get('company_logo') ? asset('storage/'.PlatformSetting::get('company_logo')) : null,
        ];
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

    private function approvalDepartment(Request $request, Quotation $quotation): Department
    {
        $user = $this->context->user($request);

        $department = $user->hasSalesExecutiveRole()
            ? $this->context->membership($request)->department
            : $user->departmentAdminDepartment();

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
     * @return array<string, mixed>
     */
    private function quotationPayload(Quotation $quotation, bool $canShare, bool $canApprove): array
    {
        $quotation->loadMissing(['customer', 'items', 'additionalCharges', 'followUps', 'links', 'assignedExecutive']);

        return [
            'id' => $quotation->id,
            'number' => $quotation->quotation_number,
            'title' => $quotation->title,
            'status' => $quotation->status,
            'status_label' => Quotation::label($quotation->status),
            'currency' => $quotation->currency ?: 'USD',
            'issue_date' => $quotation->issue_date->toDateString(),
            'valid_until' => $quotation->valid_until?->toDateString(),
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
                'edit' => $quotation->status === Quotation::STATUS_DRAFT,
                'submit' => $quotation->status === Quotation::STATUS_DRAFT,
                'send' => $quotation->status === Quotation::STATUS_APPROVED,
                'accept' => $quotation->status === Quotation::STATUS_SENT,
                'duplicate' => true,
                'delete' => $quotation->status === Quotation::STATUS_DRAFT,
                'reopen' => $quotation->status === Quotation::STATUS_REJECTED,
                'share' => $canShare,
                'approve' => $canApprove && in_array($quotation->status, [Quotation::STATUS_PENDING_APPROVAL, Quotation::STATUS_REJECTED], true),
                'reject' => $canApprove && $quotation->status === Quotation::STATUS_PENDING_APPROVAL,
            ],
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
