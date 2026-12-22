import { Head, Link } from '@inertiajs/react';
import { useState } from 'react';
import { ChangePasswordCard } from '@/components/department-admin/change-password-card';
import { PermissionToggles } from '@/components/department-admin/permission-toggles';
import Heading from '@/components/heading';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';

type Dept = {
    id: number;
    name: string;
    code: string | null;
    description: string | null;
    status: string;
};

export default function DepartmentAdminSettings({
    department,
    features,
    employees,
    passwordRules,
}: {
    department: Dept;
    features: { label: string; description: string; enabled: boolean }[];
    employees: { id: number; name: string; email: string }[];
    passwordRules: string;
}) {
    const [selected, setSelected] = useState(employees[0]?.id ?? null);

    return (
        <>
            <Head title="Settings" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Department settings"
                    description={`Your password and the permissions of ${department.name} employees.`}
                />
                <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
                    The quotation logo, company name, GST number and state are
                    on{' '}
                    <Link
                        href="/department-admin/company"
                        className="font-medium text-blue-700 hover:underline"
                    >
                        Company details
                    </Link>
                    .
                </p>
                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Employee permissions
                        </CardTitle>
                        <CardDescription>
                            Choose an employee, then switch a feature on to give
                            it or off to revoke it.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {selected === null ? (
                            <p className="text-sm text-slate-500">
                                No employees yet.
                            </p>
                        ) : (
                            <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
                                <ul className="max-h-[30rem] space-y-1 overflow-y-auto">
                                    {employees.map((employee) => (
                                        <li key={employee.id}>
                                            <button
                                                type="button"
                                                aria-pressed={
                                                    selected === employee.id
                                                }
                                                onClick={() =>
                                                    setSelected(employee.id)
                                                }
                                                className={cn(
                                                    'w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100',
                                                    selected === employee.id &&
                                                        'bg-blue-50',
                                                )}
                                            >
                                                <span className="block truncate font-medium text-slate-800">
                                                    {employee.name}
                                                </span>
                                                <span className="block truncate text-xs text-slate-500">
                                                    {employee.email}
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                                <div className="min-w-0">
                                    <PermissionToggles
                                        key={selected}
                                        employeeId={selected}
                                    />
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>
                <div className="grid items-start gap-6 lg:grid-cols-2">
                    <ChangePasswordCard passwordRules={passwordRules} />
                    <div className="flex flex-col gap-6">
                        <Card className="rounded-2xl border-slate-200 shadow-sm">
                            <CardHeader>
                                <CardTitle>Assigned department</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-1 text-sm">
                                <p>
                                    <span className="text-muted-foreground">
                                        Name:
                                    </span>{' '}
                                    {department.name}
                                </p>
                                <p>
                                    <span className="text-muted-foreground">
                                        Code:
                                    </span>{' '}
                                    {department.code ?? '—'}
                                </p>
                                <p>
                                    <span className="text-muted-foreground">
                                        Status:
                                    </span>{' '}
                                    {department.status}
                                </p>
                                <p className="pt-2 text-muted-foreground">
                                    Department-level changes are managed by
                                    Super Admin. Department Admins cannot access
                                    other departments.
                                </p>
                            </CardContent>
                        </Card>
                        <Card className="rounded-2xl border-slate-200 shadow-sm">
                            <CardHeader>
                                <CardTitle>Features for your account</CardTitle>
                            </CardHeader>
                            <CardContent className="divide-y divide-slate-100 text-sm">
                                {features.map((feature) => (
                                    <div
                                        key={feature.label}
                                        className="flex items-start justify-between gap-3 py-2.5"
                                    >
                                        <div>
                                            <p className="font-medium text-slate-800">
                                                {feature.label}
                                            </p>
                                            <p className="text-muted-foreground">
                                                {feature.description}
                                            </p>
                                        </div>
                                        <span
                                            className={
                                                feature.enabled
                                                    ? 'font-medium text-green-700'
                                                    : 'text-slate-400'
                                            }
                                        >
                                            {feature.enabled ? 'On' : 'Off'}
                                        </span>
                                    </div>
                                ))}
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </div>
        </>
    );
}
