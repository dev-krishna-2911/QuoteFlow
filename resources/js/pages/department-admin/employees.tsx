import { PermissionsDialog } from '@/components/department-admin/permissions-dialog';
import { Head, router, useForm } from '@inertiajs/react';
import { useState } from 'react';
import { AddEmployeeModal } from '@/components/department-admin/add-employee-modal';
import { SimpleConfirm } from '@/components/department-admin/simple-confirm';

import { CSVImportModal } from '@/components/department-admin/csv-import-modal';
import { EmployeeStatusBadge } from '@/components/department-admin/employee-status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import type { Paginated } from '@/types/super-admin';

type Dept = { id: number; name: string; code: string | null; status: string };

type Employee = {
    id: number;
    membershipId: number;
    name: string | null;
    email: string | null;
    role: string | null;
    roleSlug: string | null;
    department: string | null;
    status: string | null;
    membershipStatus: string;
    userStatus: string | null;
    createdAt: string | null;
    addedBy: string | null;
    addedById: number | null;
};

type RoleOption = { id: number; name: string; slug: string };

export default function DepartmentAdminEmployees({
    department,
    employees,
    filters,
    canImportCsv,
    canAddEmployee = true,
}: {
    department: Dept;
    employees: Paginated<Employee>;
    filters: { search: string; status: string; role: string };
    roles?: RoleOption[];
    canImportCsv: boolean;
    canAddEmployee?: boolean;
}) {
    const [addOpen, setAddOpen] = useState(false);
    const [csvOpen, setCsvOpen] = useState(false);
    const [deactivateTarget, setDeactivateTarget] = useState<Employee | null>(
        null,
    );
    const [removeTarget, setRemoveTarget] = useState<Employee | null>(null);
    const [permissionTarget, setPermissionTarget] = useState<Employee | null>(
        null,
    );
    const [viewTarget, setViewTarget] = useState<Employee | null>(null);
    const [editTarget, setEditTarget] = useState<Employee | null>(null);
    const [editName, setEditName] = useState('');
    const [editEmail, setEditEmail] = useState('');

    const filter = useForm({
        search: filters.search ?? '',
        status: filters.status ?? '',
        role: filters.role ?? '',
    });

    const submitFilters = (e: React.FormEvent) => {
        e.preventDefault();
        filter.get('/department-admin/employees', {
            preserveState: true,
            preserveScroll: true,
        });
    };

    return (
        <>
            <Head title="Employees" />
            <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                            Employees
                        </h1>
                        <p className="mt-1 text-sm text-slate-500">
                            Manage employees belonging to your department.
                        </p>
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
                            disabled={!canAddEmployee}
                        >
                            Add Employee
                        </Button>
                    </div>
                </div>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Employee Management
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form
                            onSubmit={submitFilters}
                            className="flex flex-wrap items-end gap-2"
                        >
                            <div className="grid gap-1">
                                <label className="text-sm font-medium text-slate-700">
                                    Search
                                </label>
                                <Input
                                    value={filter.data.search}
                                    onChange={(e) =>
                                        filter.setData('search', e.target.value)
                                    }
                                    placeholder="Name or email"
                                    className="h-9 w-56 border-slate-300"
                                />
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm font-medium text-slate-700">
                                    Status
                                </label>
                                <select
                                    className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm"
                                    value={filter.data.status}
                                    onChange={(e) =>
                                        filter.setData('status', e.target.value)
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
                            >
                                Filter
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() =>
                                    router.get(
                                        '/department-admin/employees',
                                        { search: '', status: '', role: '' },
                                        { preserveState: true },
                                    )
                                }
                            >
                                Clear
                            </Button>
                        </form>

                        {employees.data.length === 0 ? (
                            <p className="py-6 text-center text-sm text-slate-500">
                                No employees found matching the selected
                                filters.
                            </p>
                        ) : (
                            <div className="overflow-x-auto rounded-lg border border-slate-200">
                                <table className="w-full text-sm">
                                    <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase">
                                        <tr>
                                            <th className="px-3 py-2 font-medium">
                                                Employee Name
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Email
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Employee Role
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Department
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Status
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Created Date
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Added By
                                            </th>
                                            <th className="px-3 py-2 font-medium">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {employees.data.map((emp) => (
                                            <tr
                                                key={emp.membershipId}
                                                className="border-t border-slate-100 hover:bg-slate-50"
                                            >
                                                <td className="px-3 py-2 font-medium text-slate-800">
                                                    {emp.name ?? '—'}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                    {emp.email ?? '—'}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                    {emp.role ?? '—'}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                    {emp.department ??
                                                        department.name}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <EmployeeStatusBadge
                                                        status={
                                                            emp.status ??
                                                            emp.userStatus
                                                        }
                                                    />
                                                </td>
                                                <td className="px-3 py-2 text-slate-500">
                                                    {emp.createdAt
                                                        ? formatDate(
                                                              emp.createdAt,
                                                          )
                                                        : '—'}
                                                </td>
                                                <td className="px-3 py-2 text-slate-500">
                                                    {emp.addedBy ?? '—'}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <div className="flex flex-wrap gap-1">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() =>
                                                                setViewTarget(
                                                                    emp,
                                                                )
                                                            }
                                                        >
                                                            View
                                                        </Button>
                                                        {emp.roleSlug !==
                                                        'department-admin' ? (
                                                            <>
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        setPermissionTarget(
                                                                            emp,
                                                                        )
                                                                    }
                                                                >
                                                                    Permissions
                                                                </Button>
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() => {
                                                                        setEditTarget(
                                                                            emp,
                                                                        );
                                                                        setEditName(
                                                                            emp.name ??
                                                                                '',
                                                                        );
                                                                        setEditEmail(
                                                                            emp.email ??
                                                                                '',
                                                                        );
                                                                    }}
                                                                >
                                                                    Edit
                                                                </Button>
                                                                {(emp.status ??
                                                                    emp.userStatus) ===
                                                                'active' ? (
                                                                    <Button
                                                                        variant="outline"
                                                                        size="sm"
                                                                        onClick={() =>
                                                                            setDeactivateTarget(
                                                                                emp,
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
                                                                                `/department-admin/employees/${emp.id}/activate`,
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
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    className="border-red-200 text-red-600 hover:bg-red-50"
                                                                    onClick={() =>
                                                                        setRemoveTarget(
                                                                            emp,
                                                                        )
                                                                    }
                                                                >
                                                                    Remove from
                                                                    Department
                                                                </Button>
                                                            </>
                                                        ) : null}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="flex items-center justify-between text-sm text-slate-500">
                            <span>
                                Page {employees.current_page} of{' '}
                                {employees.last_page} · {employees.total} total
                            </span>
                            <div className="space-x-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={employees.current_page <= 1}
                                    onClick={() =>
                                        router.get(
                                            '/department-admin/employees',
                                            {
                                                ...filter.data,
                                                page:
                                                    employees.current_page - 1,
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
                                        employees.current_page >=
                                        employees.last_page
                                    }
                                    onClick={() =>
                                        router.get(
                                            '/department-admin/employees',
                                            {
                                                ...filter.data,
                                                page:
                                                    employees.current_page + 1,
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

            {/* Deactivate confirmation */}
            <SimpleConfirm
                open={!!deactivateTarget}
                onOpenChange={(v) => !v && setDeactivateTarget(null)}
                title="Deactivate employee?"
                body={`Deactivate ${deactivateTarget?.name ?? ''} (${deactivateTarget?.email ?? ''})? Their membership and history are preserved; other employees are unaffected.`}
                confirm="Deactivate"
                onConfirm={() => {
                    if (deactivateTarget)
                        router.post(
                            `/department-admin/employees/${deactivateTarget.id}/deactivate`,
                            {},
                            { preserveScroll: true },
                        );
                    setDeactivateTarget(null);
                }}
            />

            {/* Remove from department confirmation */}
            <SimpleConfirm
                open={!!removeTarget}
                onOpenChange={(v) => !v && setRemoveTarget(null)}
                title="Remove from Department?"
                body={`Remove ${removeTarget?.name ?? ''} (${removeTarget?.email ?? ''}) from ${department.name}? The user account, other memberships, and history are preserved; this only removes their membership here.`}
                confirm="Remove from Department"
                onConfirm={() => {
                    if (removeTarget)
                        router.post(
                            `/department-admin/employees/${removeTarget.id}/remove`,
                            {},
                            { preserveScroll: true },
                        );
                    setRemoveTarget(null);
                }}
            />

            {/* View employee */}
            <SimpleConfirm
                open={!!viewTarget}
                onOpenChange={(v) => !v && setViewTarget(null)}
                title={viewTarget?.name ?? 'Employee'}
                body={null}
                confirm="Close"
                onConfirm={() => setViewTarget(null)}
            >
                {viewTarget ? (
                    <dl className="grid gap-1.5 text-sm">
                        <Row k="Email" v={viewTarget.email ?? '—'} />
                        <Row k="Role" v={viewTarget.role ?? '—'} />
                        <Row
                            k="Department"
                            v={viewTarget.department ?? department.name}
                        />
                        <Row
                            k="Status"
                            v={
                                viewTarget.status ??
                                viewTarget.userStatus ??
                                '—'
                            }
                        />
                        <Row
                            k="Created Date"
                            v={
                                viewTarget.createdAt
                                    ? formatDate(viewTarget.createdAt)
                                    : '—'
                            }
                        />
                        <Row k="Added By" v={viewTarget.addedBy ?? '—'} />
                    </dl>
                ) : null}
            </SimpleConfirm>

            {/* Edit employee */}
            <SimpleConfirm
                open={!!editTarget}
                onOpenChange={(v) => !v && setEditTarget(null)}
                title="Edit employee"
                body={null}
                confirm="Save"
                onConfirm={() => {
                    if (editTarget)
                        router.put(
                            `/department-admin/employees/${editTarget.id}`,
                            { name: editName, email: editEmail },
                            {
                                preserveScroll: true,
                                onSuccess: () => setEditTarget(null),
                            },
                        );
                }}
            >
                <div className="grid gap-3">
                    <div className="grid gap-1">
                        <label className="text-sm font-medium text-slate-700">
                            Name
                        </label>
                        <Input
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="border-slate-300"
                        />
                    </div>
                    <div className="grid gap-1">
                        <label className="text-sm font-medium text-slate-700">
                            Email
                        </label>
                        <Input
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            className="border-slate-300"
                        />
                    </div>
                    <p className="text-xs text-slate-500">
                        Cannot change department, role, or permissions.
                    </p>
                </div>
            </SimpleConfirm>
            <PermissionsDialog
                employee={permissionTarget}
                onClose={() => setPermissionTarget(null)}
            />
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
