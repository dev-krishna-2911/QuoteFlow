import { Head, Link, router, useForm } from '@inertiajs/react';
import { useState } from 'react';
import { ConfirmationModal } from '@/components/super-admin/confirmation-modal';
import { EmployeeManagement } from '@/components/super-admin/employee-management';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import type { Department, Paginated } from '@/types/super-admin';

export default function DepartmentsIndex({
    departments,
    filters,
}: {
    departments: Paginated<Department>;
    filters: { search: string; status: string };
    adminRoleSlug: string;
    users: { id: number; name: string; email: string }[];
}) {
    const { data, setData, get, processing } = useForm({
        search: filters.search ?? '',
        status: filters.status ?? '',
    });

    const [deactivateTarget, setDeactivateTarget] = useState<Department | null>(
        null,
    );

    function submit(e: React.FormEvent) {
        e.preventDefault();
        get('/super-admin/departments', {
            preserveState: true,
            preserveScroll: true,
        });
    }

    return (
        <>
            <Head title="Department Management" />
            <div className="flex flex-col gap-6">
                {/* heading */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                            Department Management
                        </h1>
                        <p className="mt-1 text-sm text-slate-500">
                            Create, view, edit, activate, and deactivate
                            departments.
                        </p>
                    </div>
                    <Button asChild className="bg-blue-600 hover:bg-blue-700">
                        <Link href="/super-admin/departments/create">
                            Create Department
                        </Link>
                    </Button>
                </div>

                {/* Departments card */}
                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Departments
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form
                            onSubmit={submit}
                            className="flex flex-wrap items-end gap-2"
                        >
                            <div className="grid gap-1">
                                <label className="text-sm font-medium text-slate-700">
                                    Search
                                </label>
                                <Input
                                    value={data.search}
                                    onChange={(e) =>
                                        setData('search', e.target.value)
                                    }
                                    placeholder="Department name or code"
                                    className="h-9 w-56 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                                />
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm font-medium text-slate-700">
                                    Status
                                </label>
                                <select
                                    className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm"
                                    value={data.status}
                                    onChange={(e) =>
                                        setData('status', e.target.value)
                                    }
                                >
                                    <option value="">All</option>
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                </select>
                            </div>
                            <Button
                                type="submit"
                                className="bg-blue-600 hover:bg-blue-700"
                                disabled={processing}
                            >
                                Filter
                            </Button>
                        </form>

                        {departments.data.length === 0 ? (
                            <p className="py-6 text-center text-sm text-slate-500">
                                No departments found.
                            </p>
                        ) : (
                            <div className="overflow-x-auto rounded-lg border border-slate-200">
                                <table className="w-full text-sm">
                                    <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase">
                                        <tr>
                                            <th className="px-3 py-2 font-medium">
                                                Department Name
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Department Code
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Status
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Department Admin
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Members
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Enabled Features
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Created Date
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {departments.data.map((d) => (
                                            <tr
                                                key={d.id}
                                                className="border-t border-slate-100 hover:bg-slate-50"
                                            >
                                                <td className="px-3 py-2 font-medium text-slate-800">
                                                    {d.name}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                    {d.code ?? '—'}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <Badge
                                                        variant="outline"
                                                        className={
                                                            d.status ===
                                                            'active'
                                                                ? 'border-green-200 bg-green-50 text-green-600'
                                                                : 'border-slate-200 bg-slate-50 text-slate-500'
                                                        }
                                                    >
                                                        {d.status}
                                                    </Badge>
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                    {d.admins
                                                        ?.map(
                                                            (a) =>
                                                                a.name ??
                                                                a.email,
                                                        )
                                                        .join(', ') || '—'}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                    {d.memberCount}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                    {d.enabledFeatureCount ??
                                                        '—'}
                                                </td>
                                                <td className="px-3 py-2 text-slate-500">
                                                    {d.createdAt
                                                        ? formatDate(
                                                              d.createdAt,
                                                          )
                                                        : '—'}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <div className="flex flex-wrap gap-1">
                                                        <Button
                                                            asChild
                                                            variant="outline"
                                                            size="sm"
                                                        >
                                                            <Link
                                                                href={`/super-admin/departments/${d.id}`}
                                                            >
                                                                View
                                                            </Link>
                                                        </Button>
                                                        <Button
                                                            asChild
                                                            variant="outline"
                                                            size="sm"
                                                        >
                                                            <Link
                                                                href={`/super-admin/departments/${d.id}/edit`}
                                                            >
                                                                Edit
                                                            </Link>
                                                        </Button>
                                                        {d.status ===
                                                        'active' ? (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={() =>
                                                                    setDeactivateTarget(
                                                                        d,
                                                                    )
                                                                }
                                                            >
                                                                Deactivate
                                                            </Button>
                                                        ) : (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={() =>
                                                                    router.post(
                                                                        `/super-admin/departments/${d.id}/activate`,
                                                                        {},
                                                                        {
                                                                            preserveScroll: true,
                                                                        },
                                                                    )
                                                                }
                                                            >
                                                                Activate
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

                        {/* pagination */}
                        <div className="flex items-center justify-between text-sm text-slate-500">
                            <span>
                                Page {departments.current_page} of{' '}
                                {departments.last_page} · {departments.total}{' '}
                                total
                            </span>
                            <div className="space-x-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={departments.current_page <= 1}
                                    onClick={() =>
                                        router.get(
                                            '/super-admin/departments',
                                            {
                                                ...data,
                                                page:
                                                    departments.current_page -
                                                    1,
                                            },
                                            { preserveState: true },
                                        )
                                    }
                                >
                                    Previous
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={
                                        departments.current_page >=
                                        departments.last_page
                                    }
                                    onClick={() =>
                                        router.get(
                                            '/super-admin/departments',
                                            {
                                                ...data,
                                                page:
                                                    departments.current_page +
                                                    1,
                                            },
                                            { preserveState: true },
                                        )
                                    }
                                >
                                    Next
                                </Button>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Employee Management card */}
                <EmployeeManagement />
            </div>

            {/* deactivate confirmation */}
            <ConfirmationModal
                open={!!deactivateTarget}
                onOpenChange={(v) => !v && setDeactivateTarget(null)}
                title="Deactivate department?"
                description={`Deactivate "${deactivateTarget?.name ?? ''}"? Memberships, features, and history are preserved; employees are not affected.`}
                confirmLabel="Deactivate"
                destructive
                onConfirm={() => {
                    if (deactivateTarget)
                        router.post(
                            `/super-admin/departments/${deactivateTarget.id}/deactivate`,
                            {},
                            { preserveScroll: true },
                        );
                    setDeactivateTarget(null);
                }}
            />
        </>
    );
}
