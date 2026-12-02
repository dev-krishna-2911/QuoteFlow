import { Head } from '@inertiajs/react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Membership = {
    id: number;
    department: string | null;
    department_code: string | null;
    role: string | null;
    role_slug: string | null;
    status: string;
    addedBy: number | null;
};

export default function SalesExecutiveDashboard({
    employee,
    memberships,
    recentActivity,
    departmentCount,
    hasQuotationData,
}: {
    employee: {
        id: number;
        name: string;
        email: string;
        status: string;
        role: string;
        createdAt: string | null;
    };
    memberships: Membership[];
    recentActivity: {
        id: number;
        action: string;
        result: string;
        createdAt: string | null;
    }[];
    departmentCount: number;
    hasQuotationData: boolean;
}) {
    return (
        <>
            <Head title="Sales Executive" />
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Sales Executive
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Welcome back, {employee.name}.
                    </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <Card className="rounded-2xl border-slate-200 shadow-sm">
                        <CardContent className="p-5">
                            <p className="text-sm font-medium text-slate-500">
                                Role
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-slate-900">
                                {employee.role}
                            </p>
                        </CardContent>
                    </Card>
                    <Card className="rounded-2xl border-slate-200 shadow-sm">
                        <CardContent className="p-5">
                            <p className="text-sm font-medium text-slate-500">
                                Departments
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-slate-900">
                                {departmentCount}
                            </p>
                        </CardContent>
                    </Card>
                    <Card className="rounded-2xl border-slate-200 shadow-sm">
                        <CardContent className="p-5">
                            <p className="text-sm font-medium text-slate-500">
                                Status
                            </p>
                            <Badge
                                variant="outline"
                                className={
                                    employee.status === 'active'
                                        ? 'border-green-200 bg-green-50 text-green-600'
                                        : 'border-slate-200 bg-slate-50 text-slate-500'
                                }
                            >
                                {employee.status}
                            </Badge>
                        </CardContent>
                    </Card>
                </div>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Your account
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <dl className="grid gap-1.5 text-sm">
                            <Row k="Name" v={employee.name} />
                            <Row k="Email" v={employee.email} />
                            <Row k="Role" v={employee.role} />
                            <Row
                                k="Created"
                                v={
                                    employee.createdAt
                                        ? new Date(
                                              employee.createdAt,
                                          ).toLocaleDateString()
                                        : '—'
                                }
                            />
                        </dl>
                    </CardContent>
                </Card>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Department memberships
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {memberships.length === 0 ? (
                            <p className="text-sm text-slate-500">
                                No memberships.
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {memberships.map((m) => (
                                    <li
                                        key={m.id}
                                        className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-sm"
                                    >
                                        <span>
                                            <span className="font-medium text-slate-800">
                                                {m.department ?? '—'}
                                            </span>
                                            {m.department_code ? (
                                                <span className="ml-1 text-slate-400">
                                                    ({m.department_code})
                                                </span>
                                            ) : null}
                                        </span>
                                        <span className="text-slate-500">
                                            {m.role ?? '—'} · {m.status}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardContent>
                </Card>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Recent activity
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        {recentActivity.length === 0 ? (
                            <p className="text-slate-500">
                                No recent activity.
                            </p>
                        ) : (
                            recentActivity.map((e) => (
                                <div
                                    key={e.id}
                                    className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2"
                                >
                                    <span className="font-medium text-slate-800">
                                        {e.action}
                                    </span>
                                    <span className="text-slate-500">
                                        {e.result}
                                        {e.createdAt
                                            ? ` · ${new Date(e.createdAt).toLocaleString()}`
                                            : ''}
                                    </span>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>

                {!hasQuotationData ? (
                    <p className="text-sm text-slate-400">
                        Quotation data is unavailable in this application;
                        nothing is invented.
                    </p>
                ) : null}
            </div>
        </>
    );
}

function Row({ k, v }: { k: string; v: string }) {
    return (
        <div className="flex justify-between border-t border-slate-100 py-1 first:border-t-0">
            <dt className="text-slate-500">{k}</dt>
            <dd className="font-medium text-slate-800">{v}</dd>
        </div>
    );
}
