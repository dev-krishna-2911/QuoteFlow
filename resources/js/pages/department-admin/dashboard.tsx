import { Head, Link } from '@inertiajs/react';
import { useState } from 'react';
import { AddEmployeeModal } from '@/components/department-admin/add-employee-modal';
import { CSVImportModal } from '@/components/department-admin/csv-import-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';

type Dept = {
    id: number;
    name: string;
    code: string | null;
    description: string | null;
    status: string;
};
type Stats = {
    totalEmployees: number;
    totalAdmins: number;
    totalProducts: number | null;
    totalCustomers: number | null;
    totalQuotations: number | null;
    pendingApproval: number | null;
    approved: number | null;
    rejected: number | null;
    totalQuotationValue: number | null;
    hasProductData: boolean;
    hasCustomerData: boolean;
    hasQuotationData: boolean;
};
type Activity = {
    id: number;
    actor: string | null;
    action: string;
    result: string;
    createdAt: string | null;
};

function kpi(label: string, value: number | string, hint?: string) {
    return { label, value, hint };
}

export default function DepartmentAdminDashboard({
    department,
    stats,
    recentDepartmentActivities,
    canImportCsv = false,
}: {
    department: Dept;
    stats: Stats;
    recentDepartmentActivities: Activity[];
    canImportCsv?: boolean;
}) {
    const [addOpen, setAddOpen] = useState(false);
    const [csvOpen, setCsvOpen] = useState(false);

    const unavailable = (
        has: boolean,
        v: number | null | undefined,
        _noTable: string,
    ) => (has ? (v ?? 0) : ('Unavailable' as const));

    const cards = [
        kpi('Total Employees', stats.totalEmployees),
        kpi(
            'Total Products',
            unavailable(stats.hasProductData, stats.totalProducts, 'products'),
            stats.hasProductData ? undefined : 'no products table',
        ),
        kpi(
            'Total Customers',
            unavailable(
                stats.hasCustomerData,
                stats.totalCustomers,
                'customers',
            ),
            stats.hasCustomerData ? undefined : 'no customers table',
        ),
        kpi(
            'Total Quotations',
            unavailable(
                stats.hasQuotationData,
                stats.totalQuotations,
                'quotations',
            ),
            stats.hasQuotationData ? undefined : 'no quotations table',
        ),
        kpi(
            'Pending Approval',
            unavailable(
                stats.hasQuotationData,
                stats.pendingApproval,
                'quotations',
            ),
            stats.hasQuotationData ? undefined : 'no quotations table',
        ),
        kpi(
            'Approved',
            unavailable(stats.hasQuotationData, stats.approved, 'quotations'),
            stats.hasQuotationData ? undefined : 'no quotations table',
        ),
        kpi(
            'Rejected',
            unavailable(stats.hasQuotationData, stats.rejected, 'quotations'),
            stats.hasQuotationData ? undefined : 'no quotations table',
        ),
        kpi(
            'Total Quotation Value',
            stats.hasQuotationData
                ? (stats.totalQuotationValue ?? '—')
                : 'Unavailable',
            stats.hasQuotationData ? undefined : 'no quotations table',
        ),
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
                    {cards.map((c) => (
                        <Card
                            key={c.label}
                            className="rounded-2xl border-slate-200 shadow-sm"
                        >
                            <CardContent className="p-5">
                                <p className="text-sm font-medium text-slate-500">
                                    {c.label}
                                </p>
                                <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                                    {c.value}
                                </p>
                                {c.hint ? (
                                    <p className="mt-1 text-xs text-slate-400">
                                        {c.hint}
                                    </p>
                                ) : null}
                            </CardContent>
                        </Card>
                    ))}
                </div>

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

                {!stats.hasQuotationData && (
                    <p className="text-sm text-slate-400">
                        Product, customer, and quotation metrics are
                        unavailable: no matching tables exist. Nothing is
                        invented; employee counts are real and
                        department-scoped.
                    </p>
                )}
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
