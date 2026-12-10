<?php

namespace App\Actions\SalesExecutive;

use App\Models\Quotation;
use App\Models\User;
use Illuminate\Validation\ValidationException;

/**
 * Quotation status transitions. Every transition validates the current status
 * on the server; the frontend never sets a status directly.
 */
class QuotationWorkflow
{
    /**
     * Draft → Pending Approval. The chosen approver and the message are kept;
     * an earlier return comment and approval are cleared.
     */
    public function submit(Quotation $quotation, ?User $submitter = null, ?User $approver = null, ?string $message = null): void
    {
        $this->transition($quotation, [Quotation::STATUS_DRAFT], Quotation::STATUS_PENDING_APPROVAL);
        $quotation->forceFill([
            'approver_id' => $approver?->id,
            'submitted_by' => $submitter?->id,
            'submitted_at' => now(),
            'submit_message' => $message,
            'approved_by' => null,
            'approved_at' => null,
            'returned_by' => null,
            'returned_at' => null,
            'return_comment' => null,
        ])->save();
    }

    public function approve(Quotation $quotation, ?User $approver = null): void
    {
        $this->refuseOwnApproval($quotation, $approver);
        $this->transition($quotation, [Quotation::STATUS_PENDING_APPROVAL, Quotation::STATUS_REJECTED], Quotation::STATUS_APPROVED);
        $quotation->forceFill(['approved_at' => now(), 'approved_by' => $approver?->id])->save();
    }

    public function reject(Quotation $quotation, ?User $approver = null): void
    {
        $this->refuseOwnApproval($quotation, $approver);
        $this->transition($quotation, [Quotation::STATUS_PENDING_APPROVAL], Quotation::STATUS_REJECTED);
    }

    /**
     * Pending Approval → Draft with a required comment, shown on the draft (D6).
     */
    public function returnToDraft(Quotation $quotation, User $approver, string $comment): void
    {
        $this->refuseOwnApproval($quotation, $approver);
        $this->transition($quotation, [Quotation::STATUS_PENDING_APPROVAL], Quotation::STATUS_DRAFT);
        $quotation->forceFill([
            'returned_by' => $approver->id,
            'returned_at' => now(),
            'return_comment' => $comment,
        ])->save();
    }

    /**
     * Pending Approval or Approved → Draft, so the salesman can change it.
     * An approval is cleared: the quotation needs approval again.
     */
    public function unlock(Quotation $quotation): void
    {
        $this->transition($quotation, [Quotation::STATUS_PENDING_APPROVAL, Quotation::STATUS_APPROVED], Quotation::STATUS_DRAFT);
        $quotation->forceFill(['approved_at' => null, 'approved_by' => null])->save();
    }

    public function send(Quotation $quotation): void
    {
        $this->transition($quotation, [Quotation::STATUS_APPROVED], Quotation::STATUS_SENT);
    }

    public function accept(Quotation $quotation): void
    {
        $this->transition($quotation, [Quotation::STATUS_SENT], Quotation::STATUS_ACCEPTED);
        $quotation->forceFill(['accepted_at' => now()])->save();
    }

    public function reopen(Quotation $quotation): void
    {
        $this->transition($quotation, [Quotation::STATUS_REJECTED], Quotation::STATUS_DRAFT);
    }

    /**
     * Allowed status updates recorded from the follow-up workflow.
     */
    public function applyFollowUpStatus(Quotation $quotation, string $status): void
    {
        match ($status) {
            Quotation::STATUS_PENDING_APPROVAL => $this->submit($quotation),
            Quotation::STATUS_SENT => $this->send($quotation),
            Quotation::STATUS_ACCEPTED => $this->accept($quotation),
            default => throw ValidationException::withMessages([
                'status' => 'That status cannot be set from the follow-up workflow.',
            ]),
        };
    }

    private function refuseOwnApproval(Quotation $quotation, ?User $approver): void
    {
        if ($approver instanceof User && $quotation->isOwnedBy($approver->id)) {
            throw ValidationException::withMessages([
                'status' => 'You created this quotation, so you cannot approve it.',
            ]);
        }
    }

    /**
     * @param  list<string>  $from
     */
    private function transition(Quotation $quotation, array $from, string $to): void
    {
        $current = $quotation->status;

        if (! in_array($current, $from, true)) {
            throw ValidationException::withMessages([
                'status' => 'This quotation cannot move from '.Quotation::label($current).' to '.Quotation::label($to).'.',
            ]);
        }

        $quotation->forceFill(['status' => $to])->save();
    }
}
