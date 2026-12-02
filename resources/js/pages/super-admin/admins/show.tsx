import { Head, Link, router, useForm } from '@inertiajs/react';
import { useState } from 'react';
import { DepartmentAdminDeleteModal } from '@/components/super-admin/department-admin-delete-modal';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DepartmentOption, MembershipStatus } from '@/types/super-admin';

type AdminDetail = {
    id: number;
    userId: number;
    name: string | null;
    email: string | null;
    userStatus: string | null;
    department: DepartmentOption | null;
    membershipStatus: MembershipStatus;
    assignedAt: string | null;
};

export default function AdminShow({
    admin,
    activity,
    departments,
}: {
    admin: AdminDetail;
    activity: {
        id: number;
        action: string;
        created_at: string | null;
        actor_label: string | null;
    }[];
    departments?: DepartmentOption[];
}) {
    const { data, setData, put, processing } = useForm({
        department_id: String(admin.department?.id ?? ''),
        status: admin.membershipStatus,
    });
    const [deleteOpen, setDeleteOpen] = useState(false);

    function submit(e: React.FormEvent) {
        e.preventDefault();
        put(`/super-admin/admins/${admin.id}`);
    }

    return (
        <>
            <Head title={admin.name ?? 'Department Admin'} />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <div className="flex items-start justify-between gap-4">
                    <Heading
                        title={admin.name ?? admin.email ?? 'Department Admin'}
                        description={admin.email ?? undefined}
                    />
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="border-red-200 text-red-600 hover:bg-red-50"
                            onClick={() => setDeleteOpen(true)}
                        >
                            Delete Admin
                        </Button>
                        <Button asChild variant="outline">
                            <Link href="/super-admin/admins">Back</Link>
                        </Button>
                    </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle>Details</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                            <div className="flex items-center gap-2">
                                Membership{' '}
                                <Badge
                                    variant={
                                        admin.membershipStatus === 'active'
                                            ? 'default'
                                            : 'secondary'
                                    }
                                >
                                    {admin.membershipStatus}
                                </Badge>
                            </div>
                            <div className="flex items-center gap-2">
                                User status{' '}
                                <Badge
                                    variant={
                                        admin.userStatus === 'active'
                                            ? 'default'
                                            : 'secondary'
                                    }
                                >
                                    {admin.userStatus ?? '—'}
                                </Badge>
                            </div>
                            <p>
                                <span className="text-muted-foreground">
                                    Department:
                                </span>{' '}
                                {admin.department?.name ?? '—'}
                            </p>
                            <p>
                                <span className="text-muted-foreground">
                                    Assigned:
                                </span>{' '}
                                {admin.assignedAt
                                    ? new Date(
                                          admin.assignedAt,
                                      ).toLocaleString()
                                    : '—'}
                            </p>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Change assignment</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={submit} className="grid gap-3">
                                {departments && departments.length > 0 && (
                                    <div className="grid gap-1">
                                        <label className="text-sm">
                                            Department
                                        </label>
                                        <select
                                            className="h-9 rounded-md border bg-background px-3 text-sm"
                                            value={data.department_id}
                                            onChange={(e) =>
                                                setData(
                                                    'department_id',
                                                    e.target.value,
                                                )
                                            }
                                        >
                                            {departments.map((d) => (
                                                <option key={d.id} value={d.id}>
                                                    {d.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                <div className="grid gap-1">
                                    <label className="text-sm">Status</label>
                                    <select
                                        className="h-9 rounded-md border bg-background px-3 text-sm"
                                        value={data.status}
                                        onChange={(e) =>
                                            setData(
                                                'status',
                                                e.target
                                                    .value as MembershipStatus,
                                            )
                                        }
                                    >
                                        <option value="active">Active</option>
                                        <option value="inactive">
                                            Inactive
                                        </option>
                                    </select>
                                </div>
                                <Button type="submit" disabled={processing}>
                                    Save
                                </Button>
                            </form>
                        </CardContent>
                    </Card>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Administrator activity</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        {activity.length === 0 ? (
                            <p className="text-muted-foreground">
                                No recorded activity.
                            </p>
                        ) : (
                            activity.map((event) => (
                                <div
                                    key={event.id}
                                    className="rounded-md border px-3 py-2"
                                >
                                    <span className="font-medium">
                                        {event.action}
                                    </span>{' '}
                                    · {event.actor_label ?? 'system'} ·{' '}
                                    {event.created_at
                                        ? new Date(
                                              event.created_at,
                                          ).toLocaleString()
                                        : ''}
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>

                <DepartmentAdminDeleteModal
                    open={deleteOpen}
                    onOpenChange={setDeleteOpen}
                    target={{
                        membershipId: admin.id,
                        name: admin.name,
                        email: admin.email,
                        department: admin.department?.name ?? null,
                    }}
                    onDeleted={() => router.visit('/super-admin/admins')}
                />
            </div>
        </>
    );
}
