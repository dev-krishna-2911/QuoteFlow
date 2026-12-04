<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\CompanyProfile;
use App\Actions\SalesExecutive\QuotationPdfRenderer;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Quotation;
use App\Models\QuotationAdditionalCharge;
use App\Models\QuotationLink;
use App\Models\QuotationViewLog;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Public, unauthenticated quotation view behind an unguessable hashed token.
 * Tokens are stored hashed; expiration and revocation are enforced here.
 */
class PublicQuotationController extends Controller
{
    public function __construct(
        private readonly CompanyProfile $companyProfile,
        private readonly QuotationPdfRenderer $pdfRenderer,
        private readonly RecordAuditLog $auditLog,
    ) {}

    public function show(Request $request, string $token): Response
    {
        $link = $this->resolveLink($token);

        $this->logView($link, QuotationViewLog::ACTION_VIEWED, $request);

        $quotation = $link->quotation->loadMissing([
            'customer',
            'items',
            'additionalCharges',
            'department',
            'assignedExecutive:id,name,email',
        ]);

        return Inertia::render('public/quotation', [
            'quotation' => $this->publicPayload($quotation),
            'company' => [
                ...$this->companyProfile->get(),
                'department' => $quotation->department?->name,
            ],
            'expires_at' => $link->expires_at?->toIso8601String(),
            'pdf_url' => route('quotations.public.pdf', ['token' => $token]),
            'pdf_download_url' => route('quotations.public.pdf.download', ['token' => $token]),
        ]);
    }

    public function pdf(Request $request, string $token): HttpResponse
    {
        $link = $this->resolveLink($token);

        $this->logView($link, QuotationViewLog::ACTION_PDF_VIEWED, $request);

        $pdf = $this->pdfRenderer->render($link->quotation);

        return response($pdf, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'inline; filename="'.$this->fileName($link->quotation).'"',
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    public function pdfDownload(Request $request, string $token): HttpResponse
    {
        $link = $this->resolveLink($token);

        $this->logView($link, QuotationViewLog::ACTION_PDF_DOWNLOADED, $request);

        $pdf = $this->pdfRenderer->render($link->quotation);

        return response($pdf, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$this->fileName($link->quotation).'"',
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    private function resolveLink(string $token): QuotationLink
    {
        $link = QuotationLink::query()
            ->where('token', hash('sha256', $token))
            ->with('quotation.department')
            ->first();

        if (! $link instanceof QuotationLink || ! $link->isUsable()) {
            abort(404, 'This quotation link is invalid or has expired.');
        }

        $quotation = $link->quotation;

        if (! $quotation instanceof Quotation || ! $quotation->department?->isActive()) {
            abort(404, 'This quotation link is no longer available.');
        }

        return $link;
    }

    private function logView(QuotationLink $link, string $action, Request $request): void
    {
        QuotationViewLog::create([
            'quotation_id' => $link->quotation_id,
            'quotation_link_id' => $link->id,
            'department_id' => $link->quotation->department_id,
            'action' => $action,
            'ip_address' => $request->ip(),
            'user_agent' => mb_substr((string) $request->userAgent(), 0, 1000),
        ]);

        ($this->auditLog)(
            match ($action) {
                QuotationViewLog::ACTION_VIEWED => 'quotation.viewed',
                QuotationViewLog::ACTION_PDF_VIEWED => 'quotation.pdf_viewed',
                default => 'quotation.pdf_downloaded',
            },
            null,
            'quotation',
            $link->quotation_id,
            $link->quotation->department_id,
            result: AuditLog::RESULT_SUCCESS,
            metadata: ['link_id' => $link->id],
            ipAddress: $request->ip(),
        );
    }

    private function fileName(Quotation $quotation): string
    {
        return 'quotation-'.$quotation->quotation_number.'.pdf';
    }

    /**
     * @return array<string, mixed>
     */
    private function publicPayload(Quotation $quotation): array
    {
        return [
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
            'sales_executive' => $quotation->assignedExecutive?->name,
            'customer' => $quotation->customerDetails(),
            'items' => $quotation->items->map(fn ($item): array => [
                'name' => $item->name,
                'sku' => $item->sku,
                'description' => $item->description,
                'specifications' => $item->specifications,
                'unit' => $item->unit,
                'currency' => $item->currency,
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
                'name' => $charge->name,
                'description' => $charge->description,
                'amount' => round((float) $charge->amount, 2),
                'tax_treatment' => $charge->tax_treatment,
                'tax_rate' => round((float) $charge->tax_rate, 2),
                'line_tax' => round((float) $charge->line_tax, 2),
                'line_total' => round((float) $charge->amount + (float) $charge->line_tax, 2),
            ])->all(),
        ];
    }
}
