import { Head, router } from '@inertiajs/react';
import { CheckCircle2, FileText, Percent, Send } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { SalesStatCard } from '@/components/sales-executive/stat-card';
import { SalesStatusBadge } from '@/components/sales-executive/status-badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatMoney } from '@/lib/format';

type Props = {
    department: { id: number; name: string };
    filters: { from: string; to: string };
    summary: {
        quotations: number;
        accepted: number;
        conversion: number;
        open: number;
    };
    money: {
        currency: string;
        total: number;
        open: number;
        accepted: number;
    }[];
    byStatus: { status: string; label: string; count: number }[];
    salesPeople: {
        name: string;
        currency: string;
        quotations: number;
        accepted: number;
        conversion: number;
        total_value: number;
        accepted_value: number;
    }[];
    topCustomers: {
        name: string;
        currency: string;
        quotations: number;
        total_value: number;
    }[];
    monthly: { label: string; created: number; accepted: number }[];
    canExport: boolean;
};

function Table({
    title,
    description,
    head,
    rows,
}: {
    title: string;
    description?: string;
    head: string[];
    rows: ReactNode[][];
}) {
    return (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
                <CardTitle className="text-base text-slate-900">
                    {title}
                </CardTitle>
                {description && (
                    <CardDescription>{description}</CardDescription>
                )}
            </CardHeader>
            <CardContent className="overflow-x-auto">
                {rows.length === 0 ? (
                    <p className="text-sm text-slate-500">
                        Nothing in this period.
                    </p>
                ) : (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-200 text-left text-slate-500">
                                {head.map((cell, i) => (
                                    <th
                                        key={cell}
                                        className={`py-2 pr-3 font-medium ${i > 0 ? 'text-right' : ''}`}
                                    >
                                        {cell}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {rows.map((row, r) => (
                                <tr key={r}>
                                    {row.map((cell, i) => (
                                        <td
                                            key={i}
                                            className={`py-2.5 pr-3 ${i > 0 ? 'text-right tabular-nums' : 'font-medium text-slate-800'}`}
                                        >
                                            {cell}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </CardContent>
        </Card>
    );
}

export default function DepartmentAdminReports({
    department,
    filters,
    summary,
    money,
    byStatus,
    salesPeople,
    topCustomers,
    monthly,
    canExport,
}: Props) {
    const [from, setFrom] = useState(filters.from);
    const [to, setTo] = useState(filters.to);
    const query = new URLSearchParams(
        Object.entries(filters).filter(([, value]) => value !== ''),
    ).toString();

    return (
        <>
            <Head title="Reports" />
            <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                            Reports
                        </h1>
                        <p className="mt-1 text-sm text-slate-500">
                            The whole sales team of {department.name}.
                        </p>
                    </div>
                    <form
                        className="flex flex-wrap items-end gap-2"
                        onSubmit={(event) => {
                            event.preventDefault();
                            router.get(
                                '/department-admin/reports',
                                { from, to },
                                { preserveState: true },
                            );
                        }}
                    >
                        <div>
                            <Label htmlFor="report-from">From</Label>
                            <Input
                                id="report-from"
                                type="date"
                                value={from}
                                onChange={(e) => setFrom(e.target.value)}
                                className="bg-white"
                            />
                        </div>
                        <div>
                            <Label htmlFor="report-to">To</Label>
                            <Input
                                id="report-to"
                                type="date"
                                value={to}
                                onChange={(e) => setTo(e.target.value)}
                                className="bg-white"
                            />
                        </div>
                        <Button
                            type="submit"
                            className="bg-blue-600 hover:bg-blue-700"
                        >
                            Apply
                        </Button>
                        {canExport && (
                            <Button asChild variant="outline">
                                <a
                                    href={`/department-admin/reports/export${query ? `?${query}` : ''}`}
                                >
                                    Export CSV
                                </a>
                            </Button>
                        )}
                    </form>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <SalesStatCard
                        label="Quotations"
                        value={summary.quotations}
                        hint="Revisions count once"
                        icon={FileText}
                    />
                    <SalesStatCard
                        label="Open"
                        value={summary.open}
                        hint="Pending, approved or sent"
                        icon={Send}
                        accent="amber"
                    />
                    <SalesStatCard
                        label="Accepted"
                        value={summary.accepted}
                        icon={CheckCircle2}
                        accent="green"
                    />
                    <SalesStatCard
                        label="Conversion"
                        value={`${summary.conversion}%`}
                        hint="Accepted of all quotations"
                        icon={Percent}
                        accent="indigo"
                    />
                </div>

                <Table
                    title="Value by currency"
                    head={['Currency', 'All quotations', 'Open', 'Accepted']}
                    rows={money.map((row) => [
                        row.currency,
                        formatMoney(row.total, row.currency),
                        formatMoney(row.open, row.currency),
                        formatMoney(row.accepted, row.currency),
                    ])}
                />

                <Table
                    title="Sales team"
                    description="By the person a quotation is assigned to, else its creator."
                    head={[
                        'Name',
                        'Quotations',
                        'Accepted',
                        'Conversion',
                        'Total value',
                        'Accepted value',
                    ]}
                    rows={salesPeople.map((row) => [
                        row.name,
                        row.quotations,
                        row.accepted,
                        `${row.conversion}%`,
                        formatMoney(row.total_value, row.currency),
                        formatMoney(row.accepted_value, row.currency),
                    ])}
                />

                <div className="grid gap-6 lg:grid-cols-2">
                    <Table
                        title="Last 6 months"
                        head={['Month', 'Made', 'Accepted']}
                        rows={monthly.map((row) => [
                            row.label,
                            row.created,
                            row.accepted,
                        ])}
                    />
                    <Table
                        title="By status"
                        head={['Status', 'Quotations']}
                        rows={byStatus.map((row) => [
                            <SalesStatusBadge
                                key={row.status}
                                status={row.status}
                                label={row.label}
                            />,
                            row.count,
                        ])}
                    />
                </div>

                <Table
                    title="Top customers"
                    head={['Customer', 'Quotations', 'Total value']}
                    rows={topCustomers.map((row) => [
                        row.name,
                        row.quotations,
                        formatMoney(row.total_value, row.currency),
                    ])}
                />
            </div>
        </>
    );
}
