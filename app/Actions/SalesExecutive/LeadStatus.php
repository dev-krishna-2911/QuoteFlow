<?php

namespace App\Actions\SalesExecutive;

use App\Models\Lead;
use App\Models\LeadActivity;
use App\Models\Quotation;

/**
 * A lead's status follows its latest quotation (P9 rules):
 * none → New, draft / pending / approved / rejected → Draft,
 * sent → Complete (Follow-up, Won and Lost are kept), accepted → Won.
 * Won and Lost set by hand are kept, except that an accepted quotation wins.
 */
class LeadStatus
{
    /** Called whenever a linked quotation is made, moves or is deleted. */
    public function quotationChanged(Quotation $quotation, bool $created, bool $deleted = false): void
    {
        $lead = Lead::query()->find($quotation->lead_id);
        if (! $lead instanceof Lead) {
            return;
        }

        $this->record($lead, 'quotation', match (true) {
            $deleted => "Quotation {$quotation->quotation_number} deleted",
            $created => "Quotation {$quotation->quotation_number} made (".Quotation::label($quotation->status).')',
            default => "Quotation {$quotation->quotation_number}: ".Quotation::label($quotation->status),
        });

        $this->sync($lead);
    }

    public function sync(Lead $lead): void
    {
        $this->move($lead, $this->target($lead));
    }

    /** Reopen: forget Follow-up, Won and Lost set by hand; the quotations decide again. */
    public function reopen(Lead $lead): void
    {
        $from = $lead->status;
        $lead->status = Lead::STATUS_NEW;
        $target = $this->target($lead);
        $lead->status = $from;

        $this->move($lead, $target);
    }

    private function target(Lead $lead): string
    {
        $latest = Quotation::query()->where('lead_id', $lead->id)->latest('id')->first();
        $status = $lead->status;

        if (! $latest instanceof Quotation) {
            $status = $lead->isClosed() ? $status : Lead::STATUS_NEW;
        } elseif ($latest->status === Quotation::STATUS_ACCEPTED) {
            $status = Lead::STATUS_WON;
        } elseif ($latest->status === Quotation::STATUS_SENT) {
            $status = in_array($status, [Lead::STATUS_FOLLOW_UP, Lead::STATUS_WON, Lead::STATUS_LOST], true) ? $status : Lead::STATUS_COMPLETE;
        } elseif (! $lead->isClosed()) {
            $status = Lead::STATUS_DRAFT;
        }

        return $status;
    }

    /** Sets the status, stamps closing, and records the change on the timeline. */
    public function move(Lead $lead, string $status, ?string $reason = null): void
    {
        if ($status === $lead->status && $reason === null) {
            return;
        }

        $from = $lead->status;
        $lead->forceFill([
            'status' => $status,
            'lost_reason' => $status === Lead::STATUS_LOST ? $reason : null,
            'closed_at' => in_array($status, [Lead::STATUS_WON, Lead::STATUS_LOST], true) ? ($lead->isClosed() && $from === $status ? $lead->closed_at : now()) : null,
        ])->save();

        $this->record($lead, 'status', 'Status: '.(Lead::STATUSES[$from] ?? $from).' → '.Lead::STATUSES[$status].($reason !== null ? ". Reason: {$reason}" : ''));
    }

    public function record(Lead $lead, string $type, string $body): LeadActivity
    {
        return $lead->activities()->create([
            'type' => $type,
            'body' => mb_substr($body, 0, 1000),
            'created_by' => auth()->id(),
            'created_at' => now(),
        ]);
    }
}
