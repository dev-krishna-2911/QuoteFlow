import { Head, Link, router, useForm } from '@inertiajs/react';
import { useState } from 'react';
import { DepartmentAdminDeleteModal } from '@/components/super-admin/department-admin-delete-modal';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type {
    AdminSummary,
    DepartmentOption,
    Paginated,
    UserOption,
} from '@/types/super-admin';

export default function AdminsIndex({
    admins,
    departments,
    users,
    filters,
}: {
    admins: Paginated<AdminSummary>;
    departments: DepartmentOption[];
    users: UserOption[];
    filters: { search: string; department_id: number; status: string };
}) {
    const filter = useForm({
        search: filters.search ?? '',
        department_id: filters.department_id
            ? String(filters.department_id)
            : '',
        status: filters.status ?? '',
    });
    const add = useForm({
        department_id: '',
        user_id: '',
        name: '',
        email: '',
        status: 'active',
    });
    const [deleteAdmin, setDeleteAdmin] = useState<AdminSummary | null>(null);

    function submitFilters(e: React.FormEvent) {
        e.preventDefault();
        filter.get('/super-admin/admins', {
            preserveState: true,
            preserveScroll: true,
        });
    }

    function submitAdd(e: React.FormEvent) {
        e.preventDefault();
        add.post('/super-admin/admins', { onSuccess: () => add.reset() });
    }

    return (
        <>
            <Head title="Department Admins" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Department Admin Management"
                    description="Assign Department Admins to active departments."
                />

                <Card>
                    <CardHeader>
                        <CardTitle>Administrators</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form
                            onSubmit={submitFilters}
                            className="flex flex-wrap items-end gap-2"
                        >
                            <div className="grid gap-1">
                                <label className="text-sm">Search</label>
                                <Input
                                    value={filter.data.search}
                                    onChange={(e) =>
                                        filter.setData('search', e.target.value)
                                    }
                                />
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">Department</label>
                                <select
                                    className="h-9 rounded-md border bg-background px-3 text-sm"
                                    value={filter.data.department_id}
                                    onChange={(e) =>
                                        filter.setData(
                                            'department_id',
                                            e.target.value,
                                        )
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
                            <div className="grid gap-1">
                                <label className="text-sm">Status</label>
                                <select
                                    className="h-9 rounded-md border bg-background px-3 text-sm"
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
                            <Button type="submit">Filter</Button>
                        </form>

                        {admins.data.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                                No Department Admins.
                            </p>
                        ) : (
                            <table className="w-full text-sm">
                                <thead className="text-left text-muted-foreground">
                                    <tr>
                                        <th className="py-2">Name</th>
                                        <th>Email</th>
                                        <th>Department</th>
                                        <th>Status</th>
                                        <th>Assigned</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {admins.data.map((a) => (
                                        <tr key={a.id} className="border-t">
                                            <td className="py-2 font-medium">
                                                {a.name ?? '—'}
                                            </td>
                                            <td>{a.email ?? '—'}</td>
                                            <td>{a.department ?? '—'}</td>
                                            <td>
                                                <Badge
                                                    variant={
                                                        a.membershipStatus ===
                                                        'active'
                                                            ? 'default'
                                                            : 'secondary'
                                                    }
                                                >
                                                    {a.membershipStatus}
                                                </Badge>
                                            </td>
                                            <td>
                                                {a.assignedAt
                                                    ? new Date(
                                                          a.assignedAt,
                                                      ).toLocaleDateString()
                                                    : '—'}
                                            </td>
                                            <td className="space-x-2 whitespace-nowrap">
                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="sm"
                                                >
                                                    <Link
                                                        href={`/super-admin/admins/${a.id}`}
                                                    >
                                                        View
                                                    </Link>
                                                </Button>
                                                {a.membershipStatus ===
                                                'active' ? (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() =>
                                                            router.post(
                                                                `/super-admin/admins/${a.id}/deactivate`,
                                                                {},
                                                                {
                                                                    preserveScroll: true,
                                                                },
                                                            )
                                                        }
                                                    >
                                                        Remove
                                                    </Button>
                                                ) : (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() =>
                                                            router.post(
                                                                `/super-admin/admins/${a.id}/activate`,
                                                                {},
                                                                {
                                                                    preserveScroll: true,
                                                                },
                                                            )
                                                        }
                                                    >
                                                        Restore
                                                    </Button>
                                                )}
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="border-red-200 text-red-600 hover:bg-red-50"
                                                    onClick={() =>
                                                        setDeleteAdmin(a)
                                                    }
                                                >
                                                    Delete Admin
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}

                        <div className="flex items-center justify-between text-sm text-muted-foreground">
                            <span>
                                Page {admins.current_page} of {admins.last_page}{' '}
                                · {admins.total} total
                            </span>
                            <div className="space-x-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={admins.current_page <= 1}
                                    onClick={() =>
                                        router.get(
                                            '/super-admin/admins',
                                            {
                                                ...filter.data,
                                                page: admins.current_page - 1,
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
                                        admins.current_page >= admins.last_page
                                    }
                                    onClick={() =>
                                        router.get(
                                            '/super-admin/admins',
                                            {
                                                ...filter.data,
                                                page: admins.current_page + 1,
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

                <Card className="max-w-2xl">
                    <CardHeader>
                        <CardTitle>Assign Department Admin</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={submitAdd} className="grid gap-3">
                            <div className="grid gap-1">
                                <label className="text-sm">Department</label>
                                <select
                                    className="h-9 rounded-md border bg-background px-3 text-sm"
                                    value={add.data.department_id}
                                    onChange={(e) =>
                                        add.setData(
                                            'department_id',
                                            e.target.value,
                                        )
                                    }
                                >
                                    <option value="">Select department</option>
                                    {departments
                                        .filter((d) => d.status !== 'inactive')
                                        .map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.name}
                                            </option>
                                        ))}
                                </select>
                                {add.errors.department_id && (
                                    <p className="text-sm text-destructive">
                                        {add.errors.department_id}
                                    </p>
                                )}
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">
                                    Existing user (or create below)
                                </label>
                                <select
                                    className="h-9 rounded-md border bg-background px-3 text-sm"
                                    value={add.data.user_id}
                                    onChange={(e) =>
                                        add.setData('user_id', e.target.value)
                                    }
                                >
                                    <option value="">No existing user</option>
                                    {users.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {u.name} ({u.email})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            {!add.data.user_id && (
                                <>
                                    <div className="grid gap-1">
                                        <label className="text-sm">Name</label>
                                        <Input
                                            value={add.data.name}
                                            onChange={(e) =>
                                                add.setData(
                                                    'name',
                                                    e.target.value,
                                                )
                                            }
                                        />
                                    </div>
                                    <div className="grid gap-1">
                                        <label className="text-sm">Email</label>
                                        <Input
                                            value={add.data.email}
                                            onChange={(e) =>
                                                add.setData(
                                                    'email',
                                                    e.target.value,
                                                )
                                            }
                                        />
                                        {add.errors.email && (
                                            <p className="text-sm text-destructive">
                                                {add.errors.email}
                                            </p>
                                        )}
                                    </div>
                                </>
                            )}
                            <Button type="submit" disabled={add.processing}>
                                Assign Department Admin
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <DepartmentAdminDeleteModal
                    open={!!deleteAdmin}
                    onOpenChange={(v) => !v && setDeleteAdmin(null)}
                    target={
                        deleteAdmin
                            ? {
                                  membershipId: deleteAdmin.id,
                                  name: deleteAdmin.name,
                                  email: deleteAdmin.email,
                                  department: deleteAdmin.department,
                              }
                            : null
                    }
                    onDeleted={() => router.reload({ only: ['admins'] })}
                />
            </div>
        </>
    );
}
