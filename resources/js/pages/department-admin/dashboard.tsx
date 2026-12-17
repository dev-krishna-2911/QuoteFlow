import { Head, Link } from '@inertiajs/react';
import { useState } from 'react';
import { AddEmployeeModal } from '@/components/department-admin/add-employee-modal';
import { CSVImportModal } from '@/components/department-admin/csv-import-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTime, formatMoney } from '@/lib/format';

type Dept = {
    id: number;
    name: string;
    code: string | null;
    description: string | null;
    status: string;
};
type Stats = {
    totalEmployees: number;
    totalItems: number;
    totalCustomers: number;
    totalQuotations: number;
    pendingApproval: number;
    accepted: number;
    openLeads: number;
};
type Pending = {
    id: number;
    number: string;
    customer: string | null;
    total: number;
    currency: string;
};
type Activity = {
    id: number;
    actor: string | null;
    action: string;
    result: string;
    createdAt: string | null;
};

export default function DepartmentAdminDashboard({
    department,
    stats,
    recentDepartmentActivities,
    values,
    pending,
    canImportCsv = false,
}: {
    department: Dept;
    stats: Stats;
    recentDepartmentActivities: Activity[];
    values: { currency: string; value: number }[];
    pending: Pending[];
    canImportCsv?: boolean;
}) {
    const [addOpen, setAddOpen] = useState(false);
    const [csvOpen, setCsvOpen] = useState(false);

    const cards: [string, number, string][] = [
        ['Employees', stats.totalEmployees, '/department-admin/employees'],
        ['Products & Services', stats.totalItems, '/sales-executive/items'],
        ['Customers', stats.totalCustomers, '/sales-executive/customers'],
        ['Quotations', stats.totalQuotations, '/sales-executive/quotations'],
        [
            'Pending Approval',
            stats.pendingApproval,
            '/department-admin/quotations',
        ],
        ['Accepted', stats.accepted, '/department-admin/reports'],
        ['Open Leads', stats.openLeads, '/department-admin/leads'],
    ];

    return (
        <>
            <Head title="Department Admin" />
            <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                            Department Admin Dashboard
                        </h1>
                        <p className="mt-1 text-sm text-slate-500">
                            Only data for {department.name}
                            {department.code ? ` (${department.code})` : ''}.
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                            <Badge
                                variant={
                                    department.status === 'active'
                                        ? 'default'
                                        : 'secondary'
                                }
                            >
                                {department.status}
                            </Badge>
                            <Button asChild variant="outline" size="sm">
                                <Link href="/department-admin/employees">
                                    Employees
                                </Link>
                            </Button>
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCsvOpen(true)}
                            disabled={!canImportCsv}
                        >
                            Import CSV
                        </Button>
                        <Button
                            type="button"
                            className="bg-blue-600 hover:bg-blue-700"
                            onClick={() => setAddOpen(true)}
                        >
                            Add Employee
                        </Button>
                    </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {cards.map(([label, value, href]) => (
                        <Link key={label} href={href}>
                            <Card className="h-full rounded-2xl border-slate-200 shadow-sm transition-colors hover:border-blue-300">
                                <CardContent className="p-5">
                                    <p className="text-sm font-medium text-slate-500">
                                        {label}
                                    </p>
                                    <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                                        {value}
                                    </p>
                                </CardContent>
                            </Card>
                        </Link>
                    ))}
                    <Card className="h-full rounded-2xl border-slate-200 shadow-sm">
                        <CardContent className="p-5">
                            <p className="text-sm font-medium text-slate-500">
                                Quotation value
                            </p>
                            {values.length === 0 ? (
                                <p className="mt-1 text-2xl font-semibold text-slate-900">
                                    —
                                </p>
                            ) : (
                                values.map((row) => (
                                    <p
                                        key={row.currency}
                                        className="mt-1 text-lg font-semibold tracking-tight text-slate-900"
                                    >
                                        {formatMoney(row.value, row.currency)}
                                    </p>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </div>

                {pending.length > 0 && (
                    <Card className="rounded-2xl border-amber-200 shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Waiting for approval
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 text-sm">
                            {pending.map((row) => (
                                <Link
                                    key={row.id}
                                    href={`/department-admin/quotations/${row.id}`}
                                    className="flex flex-wrap justify-between gap-2 py-2.5 hover:text-blue-700"
                                >
                                    <span className="font-medium">
                                        {row.number} · {row.customer}
                                    </span>
                                    <span className="tabular-nums">
                                        {formatMoney(row.total, row.currency)}
                                    </span>
                                </Link>
                            ))}
                        </CardContent>
                    </Card>
                )}

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Recent department activities
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        {recentDepartmentActivities.length === 0 ? (
                            <p className="text-slate-500">
                                No recent activity.
                            </p>
                        ) : (
                            recentDepartmentActivities.map((e) => (
                                <div
                                    key={e.id}
                                    className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2"
                                >
                                    <span className="font-medium text-slate-800">
                                        {e.action}
                                    </span>
                                    <span className="text-slate-500">
                                        {e.actor ?? 'system'} · {e.result}
                                        {e.createdAt
                                            ? ` · ${formatDateTime(e.createdAt)}`
                                            : ''}
                                    </span>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>
            </div>

            <AddEmployeeModal
                open={addOpen}
                onOpenChange={setAddOpen}
                departmentName={department.name}
                canImportCsv={canImportCsv}
            />
            <CSVImportModal
                open={csvOpen}
                onOpenChange={setCsvOpen}
                canImportCsv={canImportCsv}
            />
        </>
    );
}
