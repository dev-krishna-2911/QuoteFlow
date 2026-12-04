<?php

namespace App\Actions\SalesExecutive;

use App\Models\Quotation;
use Illuminate\Validation\ValidationException;

/**
 * Quotation status transitions. Every transition validates the current status
 * on the server; the frontend never sets a status directly.
 */
class QuotationWorkflow
{
    public function submit(Quotation $quotation): void
    {
        $this->transition($quotation, [Quotation::STATUS_DRAFT], Quotation::STATUS_PENDING_APPROVAL);
    }

    public function approve(Quotation $quotation): void
    {
        $this->transition($quotation, [Quotation::STATUS_PENDING_APPROVAL, Quotation::STATUS_REJECTED], Quotation::STATUS_APPROVED);
        $quotation->forceFill(['approved_at' => now()])->save();
    }

    public function reject(Quotation $quotation): void
    {
        $this->transition($quotation, [Quotation::STATUS_PENDING_APPROVAL], Quotation::STATUS_REJECTED);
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
