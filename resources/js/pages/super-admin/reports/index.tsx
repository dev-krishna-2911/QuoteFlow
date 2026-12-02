import { Head, router, useForm } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { DepartmentOption } from '@/types/super-admin';

type Report = {
    totalDepartments: number;
    activeDepartments: number;
    inactiveDepartments: number;
    totalUsers: number;
    activeUsers: number;
    departmentAdmins: number;
    salesExecutives: number;
    totalMemberships: number;
    activeMemberships: number;
    enabledEntitlements: number;
    disabledEntitlements: number;
    auditEvents: number;
    auditByAction: { action: string; total: number }[];
    hasQuotationData: boolean;
};
type Comparison = {
    id: number;
    name: string;
    code: string | null;
    status: string;
    members: number;
    enabledFeatures: number;
    disabledFeatures: number;
    auditEvents: number;
};

export default function ReportsIndex({
    report,
    departmentComparison,
    departments,
    filters,
}: {
    report: Report;
    departmentComparison: Comparison[];
    departments: DepartmentOption[];
    filters: { from: string; to: string; department_id: number };
}) {
    const f = useForm({
        from: filters.from ?? '',
        to: filters.to ?? '',
        department_id: filters.department_id
            ? String(filters.department_id)
            : '',
    });

    const cards: { label: string; value: number }[] = [
        { label: 'Total departments', value: report.totalDepartments },
        { label: 'Active departments', value: report.activeDepartments },
        { label: 'Inactive departments', value: report.inactiveDepartments },
        { label: 'Total users', value: report.totalUsers },
        { label: 'Active users', value: report.activeUsers },
        { label: 'Department admins', value: report.departmentAdmins },
        { label: 'Sales executives', value: report.salesExecutives },
        { label: 'Total memberships', value: report.totalMemberships },
        { label: 'Active memberships', value: report.activeMemberships },
        { label: 'Enabled entitlements', value: report.enabledEntitlements },
        { label: 'Disabled entitlements', value: report.disabledEntitlements },
        { label: 'Audit events', value: report.auditEvents },
    ];

    return (
        <>
            <Head title="Reports & Analytics" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <div className="flex items-start justify-between gap-4">
                    <Heading
                        title="Reports & Analytics"
                        description="Aggregated from your live SQLite database."
                    />
                    <Button variant="outline" onClick={() => router.reload()}>
                        Refresh
                    </Button>
                </div>

                <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        router.get(
                            '/super-admin/reports',
                            { ...f.data },
                            { preserveState: true },
                        );
                    }}
                >
                    <div className="grid gap-1">
                        <label className="text-sm">From</label>
                        <Input
                            type="date"
                            value={f.data.from}
                            onChange={(e) => f.setData('from', e.target.value)}
                        />
                    </div>
                    <div className="grid gap-1">
                        <label className="text-sm">To</label>
                        <Input
                            type="date"
                            value={f.data.to}
                            onChange={(e) => f.setData('to', e.target.value)}
                        />
                    </div>
                    <div className="grid gap-1">
                        <label className="text-sm">Department</label>
                        <select
                            className="h-9 rounded-md border bg-background px-3 text-sm"
                            value={f.data.department_id}
                            onChange={(e) =>
                                f.setData('department_id', e.target.value)
                            }
                        >
                            <option value="">All</option>
                            {departments.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    <Button type="submit">Apply</Button>
                </form>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {cards.map((c) => (
                        <Card key={c.label}>
                            <CardContent className="pt-6">
                                <p className="text-sm text-muted-foreground">
                                    {c.label}
                                </p>
                                <p className="text-2xl font-semibold">
                                    {c.value}
                                </p>
                            </CardContent>
                        </Card>
                    ))}
                </div>

                {!report.hasQuotationData && (
                    <p className="text-sm text-muted-foreground">
                        Quotation/customer reports unavailable: no quotation or
                        customer tables in this codebase. No data invented.
                    </p>
                )}

                <div className="grid gap-4 lg:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle>
                                Department activity comparison
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <table className="w-full text-sm">
                                <thead className="text-left text-muted-foreground">
                                    <tr>
                                        <th className="py-2">Department</th>
                                        <th>Members</th>
                                        <th>Enabled</th>
                                        <th>Disabled</th>
                                        <th>Audit events</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {departmentComparison.map((d) => (
                                        <tr key={d.id} className="border-t">
                                            <td className="py-2">{d.name}</td>
                                            <td>{d.members}</td>
                                            <td>{d.enabledFeatures}</td>
                                            <td>{d.disabledFeatures}</td>
                                            <td>{d.auditEvents}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader>
                            <CardTitle>Audit activity by action</CardTitle>
                        </CardHeader>
                        <CardContent>
                            {report.auditByAction.length === 0 ? (
                                <p className="text-sm text-muted-foreground">
                                    No audit activity.
                                </p>
                            ) : (
                                <table className="w-full text-sm">
                                    <thead className="text-left text-muted-foreground">
                                        <tr>
                                            <th className="py-2">Action</th>
                                            <th>Count</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {report.auditByAction.map((a) => (
                                            <tr
                                                key={a.action}
                                                className="border-t"
                                            >
                                                <td className="py-2">
                                                    {a.action}
                                                </td>
                                                <td>{a.total}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </>
    );
}
