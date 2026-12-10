import { Head, router } from '@inertiajs/react';
import { BarChart3, Download, Inbox, Trophy, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { SalesStatCard } from '@/components/sales-executive/stat-card';
import { SalesStatusBadge } from '@/components/sales-executive/status-badge';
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
import { formatMoney } from '@/lib/format';

type Monthly = {
    month: string;
    label: string;
    created: number;
    accepted: number;
    value: number;
};

export default function ReportsIndex({
    department,
    filters,
    summary,
    byStatus,
    monthly,
    topCustomers,
    salesPerformance,
    leadsBySource = null,
    currency = 'USD',
    abilities,
}: {
    department: { id: number; name: string; code: string | null };
    filters: { from: string; to: string; status: string };
    summary: {
        totalQuotations: number;
        withRevisions: number;
        pipelineValue: number;
        pipelineCount: number;
        leadWinRate: number | null;
        leadsWon: number;
        leadsLost: number;
        totalValue: number;
        accepted: number;
        acceptedValue: number;
        conversionRate: number;
    };
    byStatus: { status: string; label: string; count: number; value: number }[];
    leadsBySource?:
        | { source: string; label: string; leads: number; won: number }[]
        | null;
    currency?: string;
    monthly: Monthly[];
    topCustomers: {
        customer_id: number | null;
        name: string | null;
        quotations_count: number;
        accepted_count: number;
        total_value: number;
    }[];
    salesPerformance: {
        user_id: number | null;
        name: string;
        quotations_count: number;
        sent_count: number;
        accepted_count: number;
        accepted_value: number;
        total_value: number;
    }[];
    abilities: { export: boolean };
}) {
    const [from, setFrom] = useState(filters.from);
    const [to, setTo] = useState(filters.to);
    const [status, setStatus] = useState(filters.status);

    const query = (extra: Record<string, string> = {}) => ({
        from,
        to,
        status,
        ...extra,
    });

    const applyFilters = (overrides: Record<string, string> = {}) => {
        router.get('/sales-executive/reports', query(overrides), {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const exportHref = `/sales-executive/reports/export?${new URLSearchParams(
        query(),
    ).toString()}`;

    const maxCreated = Math.max(...monthly.map((month) => month.created), 1);
    const formatCurrency = (value: number) => formatMoney(value, currency);

    return (
        <>
            <Head title="Reports" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Reports"
                    description={`${department.name} quotation reporting with date and status filters`}
                    actions={
                        abilities.export ? (
                            <Button
                                asChild
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                            >
                                <a href={exportHref}>
                                    <Download className="size-4" />
                                    Export CSV
                                </a>
                            </Button>
                        ) : undefined
                    }
                />

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Filters
                        </CardTitle>
                        <form
                            className="flex flex-wrap items-end gap-2 pt-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                applyFilters();
                            }}
                        >
                            <div>
                                <label
                                    htmlFor="report-from"
                                    className="text-xs font-medium text-slate-500"
                                >
                                    From
                                </label>
                                <Input
                                    id="report-from"
                                    type="date"
                                    value={from}
                                    onChange={(event) =>
                                        setFrom(event.target.value)
                                    }
                                    className="mt-1 h-10 w-[160px] border-slate-300"
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor="report-to"
                                    className="text-xs font-medium text-slate-500"
                                >
                                    To
                                </label>
                                <Input
                                    id="report-to"
                                    type="date"
                                    value={to}
                                    onChange={(event) =>
                                        setTo(event.target.value)
                                    }
                                    className="mt-1 h-10 w-[160px] border-slate-300"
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
                                    <SelectItem value="all">
                                        All statuses
                                    </SelectItem>
                                    <SelectItem value="draft">Draft</SelectItem>
                                    <SelectItem value="pending_approval">
                                        Pending approval
                                    </SelectItem>
                                    <SelectItem value="approved">
                                        Approved
                                    </SelectItem>
                                    <SelectItem value="rejected">
                                        Rejected
                                    </SelectItem>
                                    <SelectItem value="sent">
                                        Sent to customer
                                    </SelectItem>
                                    <SelectItem value="accepted">
                                        Accepted
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                            <Button
                                type="submit"
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                            >
                                Apply
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-10 border-slate-300"
                                onClick={() => {
                                    setFrom('');
                                    setTo('');
                                    setStatus('');
                                    router.get(
                                        '/sales-executive/reports',
                                        {},
                                        {
                                            preserveState: true,
                                            preserveScroll: true,
                                            replace: true,
                                        },
                                    );
                                }}
                            >
                                Reset
                            </Button>
                        </form>
                    </CardHeader>
                </Card>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <SalesStatCard
                        label="Quotations"
                        value={summary.totalQuotations}
                        icon={BarChart3}
                        hint={`${summary.withRevisions} including revisions`}
                    />
                    <SalesStatCard
                        label="Open pipeline"
                        value={formatCurrency(summary.pipelineValue)}
                        icon={TrendingUp}
                        hint={`${summary.pipelineCount} pending, approved or sent`}
                    />
                    <SalesStatCard
                        label="Accepted value"
                        value={formatCurrency(summary.acceptedValue)}
                        icon={TrendingUp}
                        accent="green"
                        hint={`${summary.accepted} accepted · ${summary.conversionRate}% of quotations`}
                    />
                    {leadsBySource ? (
                        <SalesStatCard
                            label="Lead win rate"
                            value={
                                summary.leadWinRate === null
                                    ? '—'
                                    : `${summary.leadWinRate}%`
                            }
                            icon={Trophy}
                            accent="blue"
                            hint={`Won ÷ won or lost (${summary.leadsWon} won, ${summary.leadsLost} lost)`}
                        />
                    ) : (
                        <SalesStatCard
                            label="Conversion rate"
                            value={`${summary.conversionRate}%`}
                            icon={TrendingUp}
                            accent="blue"
                            hint="Accepted ÷ total (0% when empty)"
                        />
                    )}
                </div>

                <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Monthly trend (last six months)
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="flex h-56 items-end gap-3">
                                {monthly.map((month) => (
                                    <div
                                        key={month.month}
                                        className="flex min-w-0 flex-1 flex-col items-center gap-2"
                                    >
                                        <div className="flex h-40 w-full items-end justify-center gap-1">
                                            <div
                                                className="w-1/3 rounded-t bg-blue-600"
                                                style={{
                                                    height: `${Math.max(3, Math.round((month.created / maxCreated) * 100))}%`,
                                                }}
                                                title={`${month.created} created`}
                                            />
                                            <div
                                                className="w-1/3 rounded-t bg-green-500"
                                                style={{
                                                    height: `${Math.max(3, Math.round((month.accepted / maxCreated) * 100))}%`,
                                                }}
                                                title={`${month.accepted} accepted`}
                                            />
                                        </div>
                                        <span className="truncate text-[11px] text-slate-500">
                                            {month.label}
                                        </span>
                                        <span className="text-[10px] text-slate-400">
                                            {formatCurrency(month.value)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                            <p className="mt-2 text-xs text-slate-400">
                                Blue = created, green = accepted. Values use the
                                current filters.
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Quotations by status
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            {byStatus.map((entry) => (
                                <div
                                    key={entry.status}
                                    className="flex items-center justify-between text-sm"
                                >
                                    <SalesStatusBadge
                                        status={entry.status}
                                        label={entry.label}
                                    />
                                    <span className="flex items-baseline gap-3">
                                        <span className="font-medium text-slate-900">
                                            {entry.count}
                                        </span>
                                        <span className="w-28 text-right text-slate-500 tabular-nums">
                                            {formatCurrency(entry.value)}
                                        </span>
                                    </span>
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                </div>

                <div className="grid gap-4 xl:grid-cols-2">
                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Top customers
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            {topCustomers.length === 0 ? (
                                <p className="text-sm text-slate-500">
                                    No customer activity for these filters.
                                </p>
                            ) : (
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-2 pr-3">
                                                Customer
                                            </th>
                                            <th className="py-2 pr-3 text-right">
                                                Quotes
                                            </th>
                                            <th className="py-2 pr-3 text-right">
                                                Accepted
                                            </th>
                                            <th className="py-2 text-right">
                                                Value
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {topCustomers.map((customer) => (
                                            <tr
                                                key={
                                                    customer.customer_id ??
                                                    customer.name
                                                }
                                                className="border-b border-slate-100 last:border-0"
                                            >
                                                <td className="py-2 pr-3 font-medium text-slate-800">
                                                    {customer.name ?? '—'}
                                                </td>
                                                <td className="py-2 pr-3 text-right text-slate-600">
                                                    {customer.quotations_count}
                                                </td>
                                                <td className="py-2 pr-3 text-right text-slate-600">
                                                    {customer.accepted_count}
                                                </td>
                                                <td className="py-2 text-right font-medium text-slate-900">
                                                    {formatCurrency(
                                                        customer.total_value,
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                By salesman
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            {salesPerformance.length === 0 ? (
                                <p className="text-sm text-slate-500">
                                    No sales activity for these filters.
                                </p>
                            ) : (
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-2 pr-3">
                                                Salesman
                                            </th>
                                            <th className="py-2 pr-3 text-right">
                                                Quotations
                                            </th>
                                            <th className="py-2 pr-3 text-right">
                                                Sent
                                            </th>
                                            <th className="py-2 pr-3 text-right">
                                                Accepted
                                            </th>
                                            <th className="py-2 text-right">
                                                Accepted value
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {salesPerformance.map((row) => (
                                            <tr
                                                key={row.user_id ?? row.name}
                                                className="border-b border-slate-100 last:border-0"
                                            >
                                                <td className="py-2 pr-3 font-medium text-slate-800">
                                                    {row.name}
                                                </td>
                                                <td className="py-2 pr-3 text-right text-slate-600">
                                                    {row.quotations_count}
                                                </td>
                                                <td className="py-2 pr-3 text-right text-slate-600">
                                                    {row.sent_count}
                                                </td>
                                                <td className="py-2 pr-3 text-right text-slate-600">
                                                    {row.accepted_count}
                                                </td>
                                                <td className="py-2 text-right font-medium text-slate-900">
                                                    {formatCurrency(
                                                        row.accepted_value,
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </CardContent>
                    </Card>
                </div>

                {leadsBySource && (
                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
                                <Inbox className="size-4 text-slate-500" />
                                Leads by source
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                        <th className="py-2 pr-3">Source</th>
                                        <th className="py-2 pr-3 text-right">
                                            Leads
                                        </th>
                                        <th className="py-2 text-right">Won</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {leadsBySource.map((row) => (
                                        <tr
                                            key={row.source}
                                            className="border-b border-slate-100 last:border-0"
                                        >
                                            <td className="py-2 pr-3 font-medium text-slate-800">
                                                {row.label}
                                            </td>
                                            <td className="py-2 pr-3 text-right text-slate-600">
                                                {row.leads}
                                            </td>
                                            <td className="py-2 text-right text-slate-600">
                                                {row.won}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                )}
            </div>
        </>
    );
}
