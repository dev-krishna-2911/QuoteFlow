import { Head, Link } from '@inertiajs/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Membership = {
    id: number;
    department_id: number;
    department: string | null;
    department_code: string | null;
    role: string | null;
    role_slug: string | null;
    status: string;
};

type Employee = {
    id: number;
    name: string;
    email: string;
    status: string;
    role: string | null;
    roles: string[];
    is_department_admin: boolean;
    memberships: Membership[];
    department: string | null;
    createdAt: string | null;
};

export default function EmployeeShow({ employee }: { employee: Employee }) {
    return (
        <>
            <Head title={employee.name} />
            <div className="flex flex-col gap-6">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                            {employee.name}
                        </h1>
                        <p className="mt-1 text-sm text-slate-500">
                            {employee.email}
                        </p>
                    </div>
                    <Button asChild variant="outline">
                        <Link href="/super-admin/departments">
                            Back to Department Management
                        </Link>
                    </Button>
                </div>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Employee details
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
                        <Row label="Status">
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
                        </Row>
                        <Row label="Role">{employee.role ?? '—'}</Row>
                        <Row label="Department Admin">
                            {employee.is_department_admin ? 'Yes' : 'No'}
                        </Row>
                        <Row label="Created">
                            {employee.createdAt
                                ? new Date(
                                      employee.createdAt,
                                  ).toLocaleDateString()
                                : '—'}
                        </Row>
                    </CardContent>
                </Card>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Department memberships
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {employee.memberships.length === 0 ? (
                            <p className="text-sm text-slate-500">
                                No memberships.
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {employee.memberships.map((m) => (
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
                                        <span className="flex items-center gap-2 text-slate-500">
                                            {m.role ?? '—'}
                                            <Badge
                                                variant="outline"
                                                className={
                                                    m.status === 'active'
                                                        ? 'border-green-200 bg-green-50 text-green-600'
                                                        : 'border-slate-200 bg-slate-50 text-slate-500'
                                                }
                                            >
                                                {m.status}
                                            </Badge>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardContent>
                </Card>
            </div>
        </>
    );
}

function Row({
    label,
    children,
}: {
    label: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex items-center justify-between border-t border-slate-100 py-1 first:border-t-0">
            <span className="text-slate-500">{label}</span>
            <span className="font-medium text-slate-800">{children}</span>
        </div>
    );
}
