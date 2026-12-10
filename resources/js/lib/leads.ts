// Leads (P9): types and labels shared by the Leads page, its drawer and the
// New lead dialog.
import type { RequirementPoint } from '@/lib/quotation-requirement';

export type LeadStatus =
    | 'new'
    | 'draft'
    | 'complete'
    | 'follow_up'
    | 'won'
    | 'lost';

export type LeadRow = {
    id: number;
    customer: {
        id: number;
        name: string;
        company: string | null;
        phone: string | null;
    };
    owner: string | null;
    requirement: string;
    source: string;
    status: LeadStatus;
    priority: string;
    created_at: string | null;
    next_follow_up_at: string | null;
    overdue: boolean;
    latest: { id: number; number: string; status: string } | null;
};

export type LeadDetail = LeadRow & {
    assigned_to: number | null;
    lost_reason: string | null;
    follow_up_note: string | null;
    created_by: string | null;
    customer: LeadRow['customer'] & {
        email: string | null;
        contact_person: string | null;
        city: string | null;
        country: string | null;
    };
    points: RequirementPoint[];
    quotations: {
        id: number;
        number: string;
        status: string;
        status_label: string;
    }[];
    activities: {
        id: number;
        type: string;
        body: string;
        by: string | null;
        at: string | null;
    }[];
};

export type LeadOptions = {
    statuses: Record<string, string>;
    sources: Record<string, string>;
    priorities: Record<string, string>;
    owners: { id: number; name: string }[];
};

export type LeadAbilities = {
    manage: boolean;
    createCustomer: boolean;
    createQuotation: boolean;
    revise: boolean;
};

export const LEAD_STATUS_TONE: Record<LeadStatus, string> = {
    new: 'bg-blue-50 text-blue-700 ring-blue-200',
    draft: 'bg-slate-100 text-slate-700 ring-slate-200',
    complete: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    follow_up: 'bg-amber-50 text-amber-800 ring-amber-200',
    won: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    lost: 'bg-red-50 text-red-700 ring-red-200',
};

/** Chips for the requirement: the items, products and specs it names. */
export function requirementChips(points: RequirementPoint[]): string[] {
    const chips = new Set<string>();

    for (const point of points) {
        if (point.item) {
            chips.add(point.item.name);
        }

        if (point.product) {
            chips.add(point.product.name);
        }

        if (point.category && !point.item) {
            chips.add(point.category);
        }

        for (const ask of point.asks) {
            chips.add(ask.name ? `${ask.name}: ${ask.label}` : ask.label);
        }

        if (point.quantity_given) {
            chips.add(`Qty ${point.quantity}`);
        }
    }

    return [...chips];
}
