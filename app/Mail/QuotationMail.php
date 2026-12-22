<?php

namespace App\Mail;

use App\Actions\SalesExecutive\CompanyProfile;
use App\Actions\SalesExecutive\QuotationPdfRenderer;
use App\Models\QuotationEmail;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Attachment;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * One quotation email, built from its recorded row. Text written by people
 * (the message, the return comment) is printed escaped, never as HTML or
 * Markdown. The PDF is rendered from the saved quotation when sending.
 */
class QuotationMail extends Mailable
{
    public function __construct(
        public QuotationEmail $email,
        public ?string $actionUrl = null,
        public ?string $actionLabel = null,
        public ?string $replyToEmail = null,
        public ?string $replyToName = null,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: $this->email->subject,
            replyTo: $this->replyToEmail === null ? [] : [new Address($this->replyToEmail, $this->replyToName)],
        );
    }

    public function content(): Content
    {
        $quotation = $this->email->quotation;

        return new Content(
            view: 'mail.quotation',
            text: 'mail.quotation-text',
            with: [
                'company' => app(CompanyProfile::class)->get($quotation->department),
                'heading' => $this->email->subject,
                'body' => (string) $this->email->message,
                'number' => $quotation->quotation_number,
                'customer' => $quotation->customer_company ?: $quotation->customer_name,
                'total' => number_format((float) $quotation->total, 2).' '.($quotation->currency ?: 'USD'),
                'validUntil' => $quotation->valid_until?->format('M j, Y'),
                'actionUrl' => $this->actionUrl,
                'actionLabel' => $this->actionLabel,
                'attachedPdf' => $this->email->attachment === QuotationEmail::ATTACH_PDF,
            ],
        );
    }

    /**
     * @return list<Attachment>
     */
    public function attachments(): array
    {
        if ($this->email->attachment !== QuotationEmail::ATTACH_PDF) {
            return [];
        }

        $quotation = $this->email->quotation;

        return [
            Attachment::fromData(
                fn (): string => app(QuotationPdfRenderer::class)->render($quotation),
                'quotation-'.$quotation->quotation_number.'.pdf',
            )->withMime('application/pdf'),
        ];
    }
}
