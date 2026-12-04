import { Head, Link, router } from '@inertiajs/react';
import {
    BadgeCheck,
    Ban,
    CheckCircle2,
    Clock3,
    FilePlus2,
    FileText,
    Search,
    Send,
    TrendingUp,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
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
    filters,
    abilities,
}: {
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
    filters: { search: string; status: string; from: string; to: string };
    abilities: { createQuotation: boolean };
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
                            <Button
                                asChild
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                            >
                                <Link href="/sales-executive/quotations/create">
                                    <FilePlus2 className="size-4" />
                                    Create New Quotation
                                </Link>
                            </Button>
                        ) : undefined
                    }
                />

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
                                    Search by number, customer or email, then
                                    narrow by status and date.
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
                                    placeholder="Search number, customer or email"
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
                                                    {formatCurrency(row.total)}
                                                </td>
                                                <td className="py-3 pr-3">
                                                    <SalesStatusBadge
                                                        status={row.status}
                                                        label={row.status_label}
                                                    />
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
