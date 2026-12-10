<?php

namespace App\Actions\SalesExecutive;

use App\Models\Department;
use App\Models\Lead;
use App\Models\Quotation;
use App\Models\QuotationFollowUp;
use Illuminate\Support\Carbon;

/**
 * P10: everything with a follow-up still to do in one department, in date
 * order. Lead follow-ups (leads.next_follow_up_at) and pending quotation
 * follow-ups (quotation_follow_ups, decision D-E) are merged. Won, Lost and
 * archived leads are left out, and so are quotations already accepted or
 * rejected.
 */
class FollowUpDueList
{
    /** Enough for one screen; the oldest overdue rows come first. */
    public const LIMIT = 200;

    /**
     * @return list<array<string, mixed>>
     */
    public function rows(Department $department, bool $withLeads, bool $withQuotations): array
    {
        $today = Carbon::today();
        $rows = [];

        if ($withLeads) {
            $leads = Lead::query()
                ->where('department_id', $department->id)
                ->whereNotNull('next_follow_up_at')
                ->whereNull('archived_at')
                ->whereNotIn('status', [Lead::STATUS_WON, Lead::STATUS_LOST])
                ->with(['customer:id,name,company,phone', 'owner:id,name'])
                ->orderBy('next_follow_up_at')
                ->limit(self::LIMIT)
                ->get();

            foreach ($leads as $lead) {
                $date = $lead->next_follow_up_at;

                if ($date === null) {
                    continue;
                }

                $rows[] = [
                    'key' => 'lead-'.$lead->id,
                    'kind' => 'lead',
                    'id' => $lead->id,
                    'lead_id' => $lead->id,
                    'quotation_id' => null,
                    'date' => $date->toDateString(),
                    'time' => null,
                    'type' => null,
                    'type_label' => null,
                    'customer' => $lead->customer?->company ?: $lead->customer?->name,
                    'phone' => $lead->customer?->phone,
                    'subject' => $this->short($lead->requirement),
                    'note' => $lead->follow_up_note,
                    'status' => $lead->status,
                    'status_label' => Lead::STATUSES[$lead->status] ?? ucfirst($lead->status),
                    'owner' => $lead->owner?->name,
                    'when' => $this->when($date, $today),
                ];
            }
        }

        if ($withQuotations) {
            $followUps = QuotationFollowUp::query()
                ->where('department_id', $department->id)
                ->where('status', QuotationFollowUp::STATUS_PENDING)
                ->whereHas('quotation', fn ($builder) => $builder
                    ->where('department_id', $department->id)
                    ->whereNotIn('status', [Quotation::STATUS_ACCEPTED, Quotation::STATUS_REJECTED]))
                ->with(['quotation:id,quotation_number,status,customer_id,lead_id,customer_name,customer_company,customer_phone', 'user:id,name'])
                ->orderBy('follow_up_at')
                ->limit(self::LIMIT)
                ->get();

            foreach ($followUps as $followUp) {
                $quotation = $followUp->quotation;

                if (! $quotation instanceof Quotation) {
                    continue;
                }

                $at = $followUp->follow_up_at;
                $time = $at->format('H:i');

                $rows[] = [
                    'key' => 'quotation-'.$followUp->id,
                    'kind' => 'quotation',
                    'id' => $followUp->id,
                    'lead_id' => $quotation->lead_id,
                    'quotation_id' => $quotation->id,
                    'date' => $at->toDateString(),
                    'time' => $time === '00:00' ? null : $time,
                    'type' => $followUp->type,
                    'type_label' => QuotationFollowUp::TYPES[$followUp->type] ?? ucfirst($followUp->type),
                    'customer' => $quotation->customer_company ?: $quotation->customer_name,
                    'phone' => $quotation->customer_phone,
                    'subject' => $quotation->quotation_number,
                    'note' => $followUp->note,
                    'status' => $quotation->status,
                    'status_label' => Quotation::label($quotation->status),
                    'owner' => $followUp->user?->name,
                    'when' => $this->when($at, $today),
                ];
            }
        }

        usort($rows, fn (array $a, array $b): int => [$a['date'], $a['time'] ?? ''] <=> [$b['date'], $b['time'] ?? '']);

        return array_slice($rows, 0, self::LIMIT);
    }

    /** Overdue count for the menu badge: one cheap count per source. */
    public function overdueCount(Department $department, bool $withLeads, bool $withQuotations): int
    {
        $today = Carbon::today()->toDateString();
        $count = 0;

        if ($withLeads) {
            $count += Lead::query()
                ->where('department_id', $department->id)
                ->whereNotNull('next_follow_up_at')
                ->whereDate('next_follow_up_at', '<', $today)
                ->whereNull('archived_at')
                ->whereNotIn('status', [Lead::STATUS_WON, Lead::STATUS_LOST])
                ->count();
        }

        if ($withQuotations) {
            $count += QuotationFollowUp::query()
                ->where('department_id', $department->id)
                ->where('status', QuotationFollowUp::STATUS_PENDING)
                ->whereDate('follow_up_at', '<', $today)
                ->whereHas('quotation', fn ($builder) => $builder
                    ->where('department_id', $department->id)
                    ->whereNotIn('status', [Quotation::STATUS_ACCEPTED, Quotation::STATUS_REJECTED]))
                ->count();
        }

        return $count;
    }

    private function when(\DateTimeInterface $date, Carbon $today): string
    {
        $day = Carbon::parse($date->format('Y-m-d'));

        return $day->lt($today) ? 'overdue' : ($day->equalTo($today) ? 'today' : 'upcoming');
    }

    private function short(string $text): string
    {
        $line = trim((string) preg_replace('/\s+/', ' ', $text));

        return mb_strlen($line) > 120 ? mb_substr($line, 0, 117).'...' : $line;
    }
}
