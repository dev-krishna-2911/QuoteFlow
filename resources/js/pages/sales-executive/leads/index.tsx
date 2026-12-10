import { Head, Link, router } from '@inertiajs/react';
import {
    CalendarClock,
    FilePen,
    FilePlus2,
    Inbox,
    Plus,
    Search,
    Send,
    Trophy,
} from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { LeadDrawer } from '@/components/sales-executive/lead-drawer';
import { NewLeadDialog } from '@/components/sales-executive/new-lead-dialog';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { SalesPagination } from '@/components/sales-executive/pagination';
import { SalesStatCard } from '@/components/sales-executive/stat-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import { LEAD_STATUS_TONE } from '@/lib/leads';
import type {
    LeadAbilities,
    LeadOptions,
    LeadRow,
    LeadStatus,
} from '@/lib/leads';

type Filters = {
    search: string;
    status: string;
    source: string;
    owner: string;
    from: string;
    to: string;
};

const selectClass =
    'h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900';

/** Marks the searched words in the one-line requirement. */
function Highlight({ text, term }: { text: string; term: string }) {
    const words = term
        .trim()
        .split(/\s+/)
        .filter((word) => word.length >= 2)
        .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

    if (words.length === 0) {
        return <>{text}</>;
    }

    const pattern = new RegExp(`(${words.join('|')})`, 'gi');

    return (
        <>
            {text.split(pattern).map((part, index) =>
                index % 2 === 1 ? (
                    <mark
                        key={index}
                        className="rounded bg-amber-100 px-0.5 text-slate-900"
                    >
                        {part}
                    </mark>
                ) : (
                    <Fragment key={index}>{part}</Fragment>
                ),
            )}
        </>
    );
}

export default function LeadsIndex({
    leads,
    counts,
    filters,
    open,
    options,
    me,
    abilities,
}: {
    leads: {
        data: LeadRow[];
        current_page: number;
        last_page: number;
        total: number;
    };
    counts: {
        new: number;
        drafts: number;
        sent_month: number;
        won_month: number;
        won_total: number;
    };
    filters: Filters;
    open: number | null;
    options: LeadOptions;
    me: number;
    abilities: LeadAbilities;
}) {
    const [values, setValues] = useState<Filters>(filters);
    const [newOpen, setNewOpen] = useState(false);
    const [openId, setOpenId] = useState<number | null>(open);

    // A saved lead comes back with ?open={id}: show it.
    useEffect(() => {
        if (open !== null) {
            setOpenId(open);
        }
    }, [open]);

    const apply = (patch: Partial<Filters> = {}, page = 1) => {
        const next = { ...values, ...patch };
        setValues(next);
        router.get(
            '/sales-executive/leads',
            {
                ...Object.fromEntries(
                    Object.entries(next).filter(([, value]) => value !== ''),
                ),
                ...(page > 1 ? { page } : {}),
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const openLead = (id: number | null) => {
        setOpenId(id);
        const url = new URL(window.location.href);

        if (id === null) {
            url.searchParams.delete('open');
        } else {
            url.searchParams.set('open', String(id));
        }

        window.history.replaceState(window.history.state, '', url);
    };

    const action = (lead: LeadRow) => {
        const latest = lead.latest;
        const view = latest ? (
            <Button
                asChild
                size="sm"
                variant="outline"
                className="h-8 border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
                <Link href={`/sales-executive/quotations/${latest.id}`}>
                    View
                </Link>
            </Button>
        ) : null;

        if (lead.status === 'new') {
            return abilities.createQuotation ? (
                <Button
                    asChild
                    size="sm"
                    className="h-8 bg-blue-600 text-white hover:bg-blue-700"
                >
                    <Link
                        href={`/sales-executive/quotations/create?lead=${lead.id}`}
                    >
                        <FilePlus2 className="size-3.5" />
                        Create quotation
                    </Link>
                </Button>
            ) : null;
        }

        if (lead.status === 'draft' && latest) {
            return (
                <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="h-8 border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                >
                    <Link
                        href={
                            latest.status === 'draft'
                                ? `/sales-executive/quotations/${latest.id}/edit`
                                : `/sales-executive/quotations/${latest.id}`
                        }
                    >
                        <FilePen className="size-3.5" />
                        Open draft
                    </Link>
                </Button>
            );
        }

        if (
            (lead.status === 'complete' || lead.status === 'follow_up') &&
            latest
        ) {
            return (
                <div className="flex gap-1.5">
                    {view}
                    {abilities.revise && latest.status === 'sent' && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            onClick={() =>
                                router.post(
                                    `/sales-executive/quotations/${latest.id}/revise`,
                                )
                            }
                        >
                            Revise
                        </Button>
                    )}
                </div>
            );
        }

        return view;
    };

    return (
        <>
            <Head title="Leads" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Leads"
                    description="Every saved customer requirement, and which quotations still have to be made and sent."
                    actions={
                        abilities.manage ? (
                            <Button
                                type="button"
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                                onClick={() => setNewOpen(true)}
                            >
                                <Plus className="size-4" />
                                New lead
                            </Button>
                        ) : undefined
                    }
                />

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <SalesStatCard
                        label="New leads"
                        value={counts.new}
                        icon={Inbox}
                        accent="blue"
                        hint="No quotation yet"
                    />
                    <SalesStatCard
                        label="Drafts waiting to be sent"
                        value={counts.drafts}
                        icon={FilePen}
                        accent="slate"
                        hint="Quotation made, not emailed"
                    />
                    <SalesStatCard
                        label="Sent this month"
                        value={counts.sent_month}
                        icon={Send}
                        accent="indigo"
                        hint="Leads with a quotation sent"
                    />
                    <SalesStatCard
                        label="Won this month"
                        value={counts.won_month}
                        icon={Trophy}
                        accent="green"
                        hint={`${counts.won_total} won in total`}
                    />
                </div>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <form
                        className="flex flex-wrap items-end gap-2"
                        onSubmit={(event) => {
                            event.preventDefault();
                            apply();
                        }}
                    >
                        <div className="relative min-w-[220px] flex-1">
                            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                            <Input
                                value={values.search}
                                onChange={(event) =>
                                    setValues({
                                        ...values,
                                        search: event.target.value,
                                    })
                                }
                                placeholder="Search customer or requirement"
                                aria-label="Search leads"
                                className="h-10 border-slate-300 bg-white pl-9 text-slate-900"
                            />
                        </div>
                        <select
                            aria-label="Status"
                            value={values.status}
                            onChange={(event) =>
                                apply({ status: event.target.value })
                            }
                            className={selectClass}
                        >
                            <option value="">All statuses</option>
                            {Object.entries(options.statuses).map(
                                ([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ),
                            )}
                        </select>
                        <select
                            aria-label="Source"
                            value={values.source}
                            onChange={(event) =>
                                apply({ source: event.target.value })
                            }
                            className={selectClass}
                        >
                            <option value="">All sources</option>
                            {Object.entries(options.sources).map(
                                ([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ),
                            )}
                        </select>
                        <select
                            aria-label="Salesman"
                            value={values.owner}
                            onChange={(event) =>
                                apply({ owner: event.target.value })
                            }
                            className={selectClass}
                        >
                            <option value="mine">Mine</option>
                            <option value="all">All salesmen</option>
                            {options.owners
                                .filter((owner) => owner.id !== me)
                                .map((owner) => (
                                    <option key={owner.id} value={owner.id}>
                                        {owner.name}
                                    </option>
                                ))}
                        </select>
                        <label className="text-xs text-slate-600">
                            From
                            <Input
                                type="date"
                                value={values.from}
                                onChange={(event) =>
                                    apply({ from: event.target.value })
                                }
                                className="h-10 border-slate-300 bg-white text-slate-900"
                            />
                        </label>
                        <label className="text-xs text-slate-600">
                            To
                            <Input
                                type="date"
                                value={values.to}
                                onChange={(event) =>
                                    apply({ to: event.target.value })
                                }
                                className="h-10 border-slate-300 bg-white text-slate-900"
                            />
                        </label>
                        <Button
                            type="submit"
                            variant="outline"
                            className="h-10 border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        >
                            Search
                        </Button>
                    </form>
                    <p className="mt-2 text-xs text-slate-500">
                        Leads are visible to the whole department.
                    </p>

                    <div className="mt-4">
                        {leads.data.length === 0 ? (
                            <SalesEmptyState
                                icon={Inbox}
                                title="No leads here"
                                description={
                                    values.owner === 'mine'
                                        ? 'No leads of yours match. Try "All salesmen", or save a new lead.'
                                        : 'No leads match these filters.'
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[860px] text-left text-sm">
                                    <thead className="border-b border-slate-200 text-xs tracking-wide text-slate-500 uppercase">
                                        <tr>
                                            <th className="py-2 pr-3 font-medium">
                                                Customer
                                            </th>
                                            <th className="py-2 pr-3 font-medium">
                                                Requirement
                                            </th>
                                            <th className="py-2 pr-3 font-medium">
                                                Source
                                            </th>
                                            <th className="py-2 pr-3 font-medium">
                                                Date
                                            </th>
                                            <th className="py-2 pr-3 font-medium">
                                                Status
                                            </th>
                                            <th className="py-2 pr-3 font-medium">
                                                Next follow-up
                                            </th>
                                            <th className="py-2 font-medium">
                                                Action
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {leads.data.map((lead) => (
                                            <tr
                                                key={lead.id}
                                                onClick={() =>
                                                    openLead(lead.id)
                                                }
                                                className="cursor-pointer align-top hover:bg-slate-50"
                                            >
                                                <td className="py-3 pr-3">
                                                    <button
                                                        type="button"
                                                        className="text-left font-medium text-slate-900 hover:underline"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            openLead(lead.id);
                                                        }}
                                                    >
                                                        {lead.customer
                                                            .company ||
                                                            lead.customer.name}
                                                    </button>
                                                    <p className="text-xs text-slate-500">
                                                        {lead.owner ?? '—'}
                                                        {lead.priority ===
                                                            'high' && (
                                                            <span className="ml-1.5 rounded bg-red-50 px-1 font-semibold text-red-700">
                                                                High
                                                            </span>
                                                        )}
                                                    </p>
                                                </td>
                                                <td className="max-w-[320px] py-3 pr-3 text-slate-700">
                                                    <p className="truncate">
                                                        <Highlight
                                                            text={lead.requirement.replace(
                                                                /\s+/g,
                                                                ' ',
                                                            )}
                                                            term={
                                                                filters.search
                                                            }
                                                        />
                                                    </p>
                                                </td>
                                                <td className="py-3 pr-3 text-slate-700">
                                                    {options.sources[
                                                        lead.source
                                                    ] ?? lead.source}
                                                </td>
                                                <td className="py-3 pr-3 whitespace-nowrap text-slate-700">
                                                    {formatDate(
                                                        lead.created_at,
                                                    )}
                                                </td>
                                                <td className="py-3 pr-3">
                                                    <span
                                                        className={`rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ${LEAD_STATUS_TONE[lead.status as LeadStatus]}`}
                                                    >
                                                        {
                                                            options.statuses[
                                                                lead.status
                                                            ]
                                                        }
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-3 whitespace-nowrap">
                                                    {lead.next_follow_up_at ? (
                                                        <span
                                                            className={
                                                                lead.overdue
                                                                    ? 'inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 font-medium text-amber-800'
                                                                    : 'text-slate-700'
                                                            }
                                                        >
                                                            {lead.overdue && (
                                                                <CalendarClock className="size-3.5" />
                                                            )}
                                                            {lead.overdue
                                                                ? 'Overdue · '
                                                                : ''}
                                                            {formatDate(
                                                                lead.next_follow_up_at,
                                                            )}
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-400">
                                                            —
                                                        </span>
                                                    )}
                                                </td>
                                                <td
                                                    className="py-3"
                                                    onClick={(event) =>
                                                        event.stopPropagation()
                                                    }
                                                >
                                                    {action(lead)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    <div className="mt-4">
                        <SalesPagination
                            page={leads.current_page}
                            lastPage={leads.last_page}
                            total={leads.total}
                            onPageChange={(page) => apply({}, page)}
                        />
                    </div>
                </section>
            </div>

            <NewLeadDialog
                open={newOpen}
                onOpenChange={setNewOpen}
                options={options}
                me={me}
                canCreateCustomer={abilities.createCustomer}
            />
            <LeadDrawer
                leadId={openId}
                onClose={() => openLead(null)}
                options={options}
                abilities={abilities}
            />
        </>
    );
}
