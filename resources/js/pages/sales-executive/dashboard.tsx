import { Head, Link, router } from '@inertiajs/react';
import { HandEditedChip } from '@/components/sales-executive/hand-text';
import {
    BadgeCheck,
    Ban,
    CheckCircle2,
    ClipboardPaste,
    Clock3,
    FilePlus2,
    FileText,
    Inbox,
    Search,
    Send,
    TrendingUp,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import {
    ApprovalQueue,
    type ApprovalRow,
} from '@/components/sales-executive/approval-queue';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { SalesPagination } from '@/components/sales-executive/pagination';
import { SalesStatCard } from '@/components/sales-executive/stat-card';
import { SalesStatusBadge } from '@/components/sales-executive/status-badge';
import { SalesTrendsChart } from '@/components/sales-executive/trends-chart';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatCurrency, formatDate } from '@/lib/format';
import { formatMoney } from '@/components/sales-executive/quotation-document';

type QuotationRow = {
    id: number;
    number: string;
    customer: string | null;
    customer_email: string | null;
    issue_date: string | null;
    valid_until: string | null;
    total: number;
    status: string;
    status_label: string;
    hand_edited?: boolean;
    title?: string | null;
    revision?: number;
    from_lead?: boolean;
    currency?: string;
    actions: {
        view: boolean;
        edit: boolean;
        submit: boolean;
        send: boolean;
        accept: boolean;
        duplicate: boolean;
        pdf: boolean;
        share: boolean;
        delete: boolean;
    };
};

type Paginated<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
};

const statusOptions = [
    { value: '', label: 'All statuses' },
    { value: 'draft', label: 'Draft' },
    { value: 'pending_approval', label: 'Pending approval' },
    { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'sent', label: 'Sent to customer' },
    { value: 'accepted', label: 'Accepted' },
];

export default function SalesExecutiveDashboard({
    employee,
    department,
    stats,
    trends,
    conversion,
    quotations,
    approvals,
    continueDraft,
    leadsCard,
    filters,
    abilities,
}: {
    /** "Leads to quote" (P2); null without leads.view. */
    leadsCard?: { new: number; sentThisMonth: number } | null;
    continueDraft?: {
        id: number;
        number: string;
        title: string | null;
        customer: string | null;
        total: number;
        currency: string;
        updated_at: string | null;
    } | null;
    employee: { name: string };
    department: { id: number; name: string; code: string | null };
    stats: {
        totalQuotations: number;
        draft: number;
        pendingApproval: number;
        approved: number;
        rejected: number;
        sent: number;
        accepted: number;
        totalValue: number;
        acceptedValue: number;
    };
    trends: {
        month: string;
        label: string;
        created: number;
        accepted: number;
    }[];
    conversion: {
        rate: number;
        breakdown: { status: string; label: string; count: number }[];
    };
    quotations: Paginated<QuotationRow>;
    approvals?: ApprovalRow[] | null;
    filters: { search: string; status: string; from: string; to: string };
    abilities: { createQuotation: boolean; pasteMessage?: boolean };
}) {
    const [search, setSearch] = useState(filters.search);
    const [status, setStatus] = useState(filters.status);
    const [from, setFrom] = useState(filters.from);
    const [to, setTo] = useState(filters.to);

    const applyFilters = (overrides: Record<string, string> = {}) => {
        router.get(
            '/sales-executive',
            {
                search,
                status,
                from,
                to,
                ...overrides,
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const goToPage = (page: number) => {
        router.get(
            '/sales-executive',
            { search, status, from, to, quotation_page: page },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const resetFilters = () => {
        setSearch('');
        setStatus('');
        setFrom('');
        setTo('');
        router.get(
            '/sales-executive',
            {},
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const maxBreakdown = Math.max(
        ...conversion.breakdown.map((b) => b.count),
        1,
    );

    return (
        <>
            <Head title="Sales Dashboard" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title={`Welcome back, ${employee.name.split(' ')[0]}`}
                    description={`${department.name}${department.code ? ` (${department.code})` : ''} · department-scoped sales pipeline`}
                    actions={
                        abilities.createQuotation ? (
                            <div className="flex flex-wrap gap-2">
                                {abilities.pasteMessage && (
                                    <Button
                                        asChild
                                        variant="outline"
                                        className="h-10 border-slate-300 bg-white text-slate-800"
                                    >
                                        <Link href="/sales-executive/quotations/create?paste=1">
                                            <ClipboardPaste className="size-4" />
                                            Paste customer message
                                        </Link>
                                    </Button>
                                )}
                                <Button
                                    asChild
                                    className="h-10 bg-blue-600 hover:bg-blue-700"
                                >
                                    <Link href="/sales-executive/quotations/create">
                                        <FilePlus2 className="size-4" />
                                        Create New Quotation
                                    </Link>
                                </Button>
                            </div>
                        ) : undefined
                    }
                />

                {continueDraft && abilities.createQuotation && (
                    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4">
                        <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900">
                                Continue your draft {continueDraft.number}
                            </p>
                            <p className="truncate text-sm text-slate-600">
                                {[
                                    continueDraft.title,
                                    continueDraft.customer,
                                    formatMoney(
                                        continueDraft.total,
                                        continueDraft.currency,
                                    ),
                                    continueDraft.updated_at
                                        ? `changed ${formatDate(continueDraft.updated_at)}`
                                        : null,
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </p>
                        </div>
                        <Button
                            asChild
                            className="h-10 bg-blue-600 hover:bg-blue-700"
                        >
                            <Link
                                href={`/sales-executive/quotations/${continueDraft.id}/edit`}
                            >
                                Continue draft
                            </Link>
                        </Button>
                    </section>
                )}

                {approvals && (
                    <ApprovalQueue
                        rows={approvals}
                        basePath="/sales-executive/quotations"
                    />
                )}

                <div
                    className={
                        leadsCard
                            ? 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3'
                            : 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4'
                    }
                >
                    <SalesStatCard
                        label="Total Quotations"
                        value={stats.totalQuotations}
                        icon={FileText}
                        accent="blue"
                        hint="All quotations in this department"
                    />
                    <SalesStatCard
                        label="Draft"
                        value={stats.draft}
                        icon={FilePlus2}
                        accent="slate"
                        hint="Not yet submitted"
                    />
                    <SalesStatCard
                        label="Pending Approval"
                        value={stats.pendingApproval}
                        icon={Clock3}
                        accent="amber"
                        hint="Awaiting department approval"
                    />
                    <SalesStatCard
                        label="Approved"
                        value={stats.approved}
                        icon={BadgeCheck}
                        accent="blue"
                        hint="Ready to send"
                    />
                    <SalesStatCard
                        label="Rejected"
                        value={stats.rejected}
                        icon={Ban}
                        accent="red"
                        hint="Needs revision or reopening"
                    />
                    <SalesStatCard
                        label="Sent to Customers"
                        value={stats.sent}
                        icon={Send}
                        accent="indigo"
                        hint="Awaiting customer response"
                    />
                    <SalesStatCard
                        label="Accepted"
                        value={stats.accepted}
                        icon={CheckCircle2}
                        accent="green"
                        hint="Won quotations"
                    />
                    <SalesStatCard
                        label="Total Quotation Value"
                        value={formatCurrency(stats.totalValue)}
                        icon={Wallet}
                        accent="blue"
                        hint={`${formatCurrency(stats.acceptedValue)} accepted`}
                    />
                    {leadsCard && (
                        <Link
                            href="/sales-executive/leads"
                            className="rounded-2xl focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
                        >
                            <SalesStatCard
                                label="Leads to quote"
                                value={leadsCard.new}
                                icon={Inbox}
                                accent="indigo"
                                hint={`${leadsCard.sentThisMonth} sent this month`}
                                className="h-full transition hover:border-blue-300"
                            />
                        </Link>
                    )}
                </div>

                <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader className="flex flex-row items-start justify-between gap-3">
                            <div>
                                <CardTitle className="text-base text-slate-900">
                                    Monthly Quotation Trends
                                </CardTitle>
                                <p className="text-sm text-slate-500">
                                    Created vs accepted over the last six months
                                </p>
                            </div>
                            <span className="flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700">
                                <TrendingUp className="size-3.5" />
                                {conversion.rate}% conversion
                            </span>
                        </CardHeader>
                        <CardContent>
                            <SalesTrendsChart trends={trends} />
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Status Distribution
                            </CardTitle>
                            <p className="text-sm text-slate-500">
                                Share of quotations by current status
                            </p>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {stats.totalQuotations === 0 ? (
                                <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">
                                    No quotations yet. Create one to see the
                                    distribution.
                                </p>
                            ) : (
                                conversion.breakdown.map((entry) => (
                                    <div key={entry.status}>
                                        <div className="mb-1 flex items-center justify-between text-sm">
                                            <span className="flex items-center gap-2 text-slate-600">
                                                <SalesStatusBadge
                                                    status={entry.status}
                                                    label={entry.label}
                                                />
                                            </span>
                                            <span className="font-medium text-slate-900">
                                                {entry.count}
                                            </span>
                                        </div>
                                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                                            <div
                                                className="h-full rounded-full bg-blue-600"
                                                style={{
                                                    width: `${Math.round((entry.count / maxBreakdown) * 100)}%`,
                                                }}
                                            />
                                        </div>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </div>

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardHeader className="gap-4">
                        <div className="flex flex-wrap items-end justify-between gap-3">
                            <div>
                                <CardTitle className="text-base text-slate-900">
                                    Recent Quotations
                                </CardTitle>
                                <p className="text-sm text-slate-500">
                                    Search by number, title, customer or email,
                                    then narrow by status and date.
                                </p>
                            </div>
                        </div>
                        <form
                            className="flex flex-wrap items-end gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                applyFilters();
                            }}
                        >
                            <div className="relative min-w-[220px] flex-1">
                                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    placeholder="Search number, title, customer or email"
                                    className="h-10 border-slate-300 pl-9 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                                    aria-label="Search quotations"
                                />
                            </div>
                            <Select
                                value={status || 'all'}
                                onValueChange={(value) => {
                                    const next = value === 'all' ? '' : value;
                                    setStatus(next);
                                    applyFilters({ status: next });
                                }}
                            >
                                <SelectTrigger
                                    className="h-10 w-[180px] border-slate-300"
                                    aria-label="Filter by status"
                                >
                                    <SelectValue placeholder="All statuses" />
                                </SelectTrigger>
                                <SelectContent>
                                    {statusOptions.map((option) => (
                                        <SelectItem
                                            key={option.value || 'all'}
                                            value={option.value || 'all'}
                                        >
                                            {option.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Input
                                type="date"
                                value={from}
                                onChange={(event) => {
                                    setFrom(event.target.value);
                                    applyFilters({ from: event.target.value });
                                }}
                                className="h-10 w-[150px] border-slate-300"
                                aria-label="From date"
                            />
                            <Input
                                type="date"
                                value={to}
                                onChange={(event) => {
                                    setTo(event.target.value);
                                    applyFilters({ to: event.target.value });
                                }}
                                className="h-10 w-[150px] border-slate-300"
                                aria-label="To date"
                            />
                            <Button
                                type="submit"
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                            >
                                Search
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-10 border-slate-300"
                                onClick={resetFilters}
                            >
                                Reset
                            </Button>
                        </form>
                    </CardHeader>
                    <CardContent>
                        {quotations.data.length === 0 ? (
                            <SalesEmptyState
                                icon={FileText}
                                title="No quotations found"
                                description={
                                    filters.search || filters.status
                                        ? 'No quotation matches the current filters. Try clearing them.'
                                        : 'Create your first quotation for this department to start tracking your pipeline.'
                                }
                                action={
                                    abilities.createQuotation ? (
                                        <Button
                                            asChild
                                            className="bg-blue-600 hover:bg-blue-700"
                                        >
                                            <Link href="/sales-executive/quotations/create">
                                                <FilePlus2 className="size-4" />
                                                Create New Quotation
                                            </Link>
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[840px] text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-3 pr-3">
                                                Number
                                            </th>
                                            <th className="py-3 pr-3">
                                                Customer
                                            </th>
                                            <th className="py-3 pr-3">Date</th>
                                            <th className="py-3 pr-3 text-right">
                                                Amount
                                            </th>
                                            <th className="py-3 pr-3">
                                                Status
                                            </th>
                                            <th className="py-3 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {quotations.data.map((row) => (
                                            <tr
                                                key={row.id}
                                                className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                                            >
                                                <td className="py-3 pr-3 font-medium text-slate-900">
                                                    <Link
                                                        href={`/sales-executive/quotations/${row.id}`}
                                                        className="hover:text-blue-600"
                                                    >
                                                        {row.number}
                                                    </Link>
                                                    {(row.revision ?? 0) >
                                                        0 && (
                                                        <span className="ml-1.5 rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">
                                                            Rev {row.revision}
                                                        </span>
                                                    )}
                                                    {row.from_lead && (
                                                        <span className="ml-1.5 rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                                                            Lead
                                                        </span>
                                                    )}
                                                    {row.title && (
                                                        <span
                                                            className="block max-w-[260px] truncate text-xs font-normal text-slate-500"
                                                            title={row.title}
                                                        >
                                                            {row.title}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-3 pr-3">
                                                    <span className="block text-slate-800">
                                                        {row.customer ?? '—'}
                                                    </span>
                                                    <span className="block text-xs text-slate-400">
                                                        {row.customer_email ??
                                                            ''}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    {formatDate(row.issue_date)}
                                                </td>
                                                <td className="py-3 pr-3 text-right font-medium text-slate-900">
                                                    {formatMoney(
                                                        row.total,
                                                        row.currency ?? 'USD',
                                                    )}
                                                </td>
                                                <td className="py-3 pr-3">
                                                    <SalesStatusBadge
                                                        status={row.status}
                                                        label={row.status_label}
                                                    />
                                                    {row.hand_edited && (
                                                        <HandEditedChip />
                                                    )}
                                                </td>
                                                <td className="py-3">
                                                    <div className="flex flex-wrap items-center justify-end gap-1">
                                                        <Button
                                                            asChild
                                                            variant="ghost"
                                                            size="sm"
                                                            className="text-slate-600"
                                                        >
                                                            <Link
                                                                href={`/sales-executive/quotations/${row.id}`}
                                                            >
                                                                View
                                                            </Link>
                                                        </Button>
                                                        {row.actions.edit && (
                                                            <Button
                                                                asChild
                                                                variant="ghost"
                                                                size="sm"
                                                                className="text-slate-600"
                                                            >
                                                                <Link
                                                                    href={`/sales-executive/quotations/${row.id}/edit`}
                                                                >
                                                                    Edit
                                                                </Link>
                                                            </Button>
                                                        )}
                                                        {row.actions.pdf && (
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="text-slate-600"
                                                                onClick={() =>
                                                                    window.open(
                                                                        `/sales-executive/quotations/${row.id}/print`,
                                                                        '_blank',
                                                                        'noopener',
                                                                    )
                                                                }
                                                            >
                                                                PDF
                                                            </Button>
                                                        )}
                                                        {row.actions
                                                            .duplicate && (
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="text-slate-600"
                                                                onClick={() => {
                                                                    if (
                                                                        window.confirm(
                                                                            'Duplicate this quotation as a new draft?',
                                                                        )
                                                                    ) {
                                                                        router.post(
                                                                            `/sales-executive/quotations/${row.id}/duplicate`,
                                                                        );
                                                                    }
                                                                }}
                                                            >
                                                                Duplicate
                                                            </Button>
                                                        )}
                                                        {row.actions.delete && (
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="text-red-600 hover:text-red-700"
                                                                onClick={() => {
                                                                    if (
                                                                        window.confirm(
                                                                            'Delete this draft quotation? This cannot be undone.',
                                                                        )
                                                                    ) {
                                                                        router.delete(
                                                                            `/sales-executive/quotations/${row.id}`,
                                                                        );
                                                                    }
                                                                }}
                                                            >
                                                                Delete
                                                            </Button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="mt-4">
                            <SalesPagination
                                page={quotations.current_page}
                                lastPage={quotations.last_page}
                                total={quotations.total}
                                onPageChange={goToPage}
                            />
                        </div>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
