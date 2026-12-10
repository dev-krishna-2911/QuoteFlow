<?php

namespace App\Actions\SalesExecutive;

use App\Jobs\SendQuotationEmail;
use App\Models\Quotation;
use App\Models\QuotationEmail;
use App\Models\User;
use Illuminate\Support\Str;

/**
 * Records and queues the emails of the approval workflow and the email to
 * the customer (D-M). Every email is a `quotation_emails` row first, so the
 * quotation's history shows it even while the queue or SMTP is down.
 */
class QuotationMailer
{
    /** The approval request to the chosen approver, linking to the review page. */
    public function approvalRequest(Quotation $quotation, User $approver, User $sender, ?string $message, bool $attachPdf): QuotationEmail
    {
        $url = $approver->hasDepartmentAdminRole() && ! $approver->hasSalesExecutiveRole()
            ? route('department-admin.quotations.show', $quotation)
            : route('sales-executive.quotations.show', $quotation);

        return $this->queue($quotation, [
            'kind' => QuotationEmail::KIND_APPROVAL_REQUEST,
            'to_email' => $approver->email,
            'to_name' => $approver->name,
            'subject' => 'Approval needed: '.$quotation->quotation_number.$this->customerSuffix($quotation),
            'message' => $message,
            'attachment' => $attachPdf ? QuotationEmail::ATTACH_PDF : QuotationEmail::ATTACH_NONE,
            'sent_by' => $sender->id,
        ], $url, 'Review the quotation', $sender);
    }

    /**
     * A copy of an approval request, for information, to an address that is
     * not an approver. It has no review link: only approvers can act on it.
     *
     * @param  list<User>  $approvers
     */
    public function approvalCopy(Quotation $quotation, string $address, array $approvers, User $sender, ?string $message, bool $attachPdf): QuotationEmail
    {
        $names = implode(', ', array_map(fn (User $approver): string => $approver->name, $approvers));
        $note = $names === ''
            ? $sender->name.' sent this quotation for approval and shared it with you for your information.'
            : $sender->name.' asked '.$names.' to approve this quotation. This copy is for your information.';

        return $this->queue($quotation, [
            'kind' => QuotationEmail::KIND_APPROVAL_COPY,
            'to_email' => $address,
            'to_name' => null,
            'subject' => 'For information: '.$quotation->quotation_number.' sent for approval'.$this->customerSuffix($quotation),
            'message' => $message === null ? $note : $note."\n\n".$message,
            'attachment' => $attachPdf ? QuotationEmail::ATTACH_PDF : QuotationEmail::ATTACH_NONE,
            'sent_by' => $sender->id,
        ], null, null, $sender);
    }

    /** "Approved" notice to the person who submitted the quotation. */
    public function approved(Quotation $quotation, User $approver): ?QuotationEmail
    {
        $recipient = $this->salesman($quotation, $approver);

        if (! $recipient instanceof User) {
            return null;
        }

        return $this->queue($quotation, [
            'kind' => QuotationEmail::KIND_APPROVED,
            'to_email' => $recipient->email,
            'to_name' => $recipient->name,
            'subject' => 'Approved: '.$quotation->quotation_number.$this->customerSuffix($quotation),
            'message' => $approver->name.' approved this quotation. You can now send it to the customer.',
            'attachment' => QuotationEmail::ATTACH_NONE,
            'sent_by' => $approver->id,
        ], route('sales-executive.quotations.show', $quotation), 'Open the quotation', $approver);
    }

    /** "Returned" notice with the approver's comment. */
    public function returned(Quotation $quotation, User $approver, string $comment): ?QuotationEmail
    {
        $recipient = $this->salesman($quotation, $approver);

        if (! $recipient instanceof User) {
            return null;
        }

        return $this->queue($quotation, [
            'kind' => QuotationEmail::KIND_RETURNED,
            'to_email' => $recipient->email,
            'to_name' => $recipient->name,
            'subject' => 'Returned: '.$quotation->quotation_number.$this->customerSuffix($quotation),
            'message' => $approver->name.' returned this quotation with a comment:'."\n\n".$comment,
            'attachment' => QuotationEmail::ATTACH_NONE,
            'sent_by' => $approver->id,
        ], route('sales-executive.quotations.edit', $quotation), 'Edit the quotation', $approver);
    }

    /**
     * The quotation to the customer, with the PDF or a secure link.
     *
     * @param  array{id:int, url:string, expires_at:string}|null  $link
     */
    public function customer(Quotation $quotation, User $sender, string $to, ?string $toName, string $message, string $attachment, ?array $link, string $companyName): QuotationEmail
    {
        return $this->queue($quotation, [
            'kind' => QuotationEmail::KIND_CUSTOMER,
            'to_email' => $to,
            'to_name' => $toName,
            'subject' => 'Quotation '.$quotation->quotation_number.' from '.$companyName,
            'message' => $message,
            'attachment' => $attachment,
            'link_id' => $link['id'] ?? null,
            'sent_by' => $sender->id,
        ], $link['url'] ?? null, $link === null ? null : 'View the quotation', $sender);
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function queue(Quotation $quotation, array $attributes, ?string $actionUrl, ?string $actionLabel, User $replyTo): QuotationEmail
    {
        $attributes['subject'] = Str::limit($this->oneLine((string) $attributes['subject']), 195);
        $attributes['to_name'] = $attributes['to_name'] === null ? null : Str::limit($this->oneLine((string) $attributes['to_name']), 120);

        $email = QuotationEmail::create([
            ...$attributes,
            'department_id' => $quotation->department_id,
            'quotation_id' => $quotation->id,
            'status' => QuotationEmail::STATUS_QUEUED,
        ]);

        SendQuotationEmail::dispatch($email->id, $actionUrl, $actionLabel, $replyTo->email, $replyTo->name)->afterCommit();

        return $email;
    }

    /** The salesman to notify: the submitter, else the creator; never the approver. */
    private function salesman(Quotation $quotation, User $approver): ?User
    {
        $id = $quotation->submitted_by ?? $quotation->created_by;

        if ($id === null || $id === $approver->id) {
            return null;
        }

        $user = User::query()->find($id);

        return $user instanceof User && $user->isActive() ? $user : null;
    }

    private function customerSuffix(Quotation $quotation): string
    {
        $customer = $quotation->customer_company ?: $quotation->customer_name;

        return $customer ? ' for '.$customer : '';
    }

    /** No line breaks or control characters in a header value. */
    private function oneLine(string $value): string
    {
        return trim((string) preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $value));
    }
}
