import { Head, Link, router } from '@inertiajs/react';
import { useState } from 'react';
import { ConfirmationModal } from '@/components/super-admin/confirmation-modal';
import { DepartmentAdminDeleteModal } from '@/components/super-admin/department-admin-delete-modal';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type {
    AuditLog,
    Department,
    FeatureEntitlement,
} from '@/types/super-admin';

export default function DepartmentShow({
    department,
    recentAudit,
}: {
    department: Department;
    recentAudit: AuditLog[];
}) {
    const members = department.members ?? [];
    const features = (department.featureEntitlements ??
        []) as FeatureEntitlement[];
    const [deactivateOpen, setDeactivateOpen] = useState(false);
    const [deleteAdmin, setDeleteAdmin] = useState<{
        membershipId: number;
        name: string | null;
        email: string | null;
        department: string | null;
    } | null>(null);

    return (
        <>
            <Head title={department.name} />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <div className="flex items-start justify-between gap-4">
                    <Heading
                        title={department.name}
                        description={department.code ?? undefined}
                    />
                    <div className="flex gap-2">
                        <Button asChild variant="outline">
                            <Link
                                href={`/super-admin/departments/${department.id}/edit`}
                            >
                                Edit
                            </Link>
                        </Button>
                        {department.status === 'active' ? (
                            <Button
                                variant="outline"
                                onClick={() => setDeactivateOpen(true)}
                            >
                                Deactivate
                            </Button>
                        ) : (
                            <Button
                                variant="outline"
                                onClick={() =>
                                    router.post(
                                        `/super-admin/departments/${department.id}/activate`,
                                    )
                                }
                            >
                                Activate
                            </Button>
                        )}
                    </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle>Details</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                            <div className="flex items-center gap-2">
                                Status{' '}
                                <Badge
                                    variant={
                                        department.status === 'active'
                                            ? 'default'
                                            : 'secondary'
                                    }
                                >
                                    {department.status}
                                </Badge>
                            </div>
                            <p>
                                <span className="text-muted-foreground">
                                    Code:
                                </span>{' '}
                                {department.code ?? '—'}
                            </p>
                            <p>
                                <span className="text-muted-foreground">
                                    Description:
                                </span>{' '}
                                {department.description ?? '—'}
                            </p>
                            <p>
                                <span className="text-muted-foreground">
                                    Created:
                                </span>{' '}
                                {department.createdAt
                                    ? new Date(
                                          department.createdAt,
                                      ).toLocaleString()
                                    : '—'}
                            </p>
                            <p>
                                <span className="text-muted-foreground">
                                    Department Admins:
                                </span>{' '}
                                {department.admins
                                    .map((a) => a.name ?? a.email)
                                    .join(', ') || '—'}
                            </p>
                            <p>
                                <span className="text-muted-foreground">
                                    Members:
                                </span>{' '}
                                {members.length}
                            </p>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Feature entitlements</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-1 text-sm">
                            {features.length === 0 ? (
                                <p className="text-muted-foreground">
                                    No feature entitlements.
                                </p>
                            ) : (
                                features.map((f) => (
                                    <div
                                        key={f.id}
                                        className="flex items-center justify-between rounded-md border px-2 py-1"
                                    >
                                        <span>{f.feature}</span>
                                        <Badge
                                            variant={
                                                f.enabled
                                                    ? 'default'
                                                    : 'secondary'
                                            }
                                        >
                                            {f.enabled ? 'enabled' : 'disabled'}
                                        </Badge>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Department members</CardTitle>
                    </CardHeader>
                    <CardContent>
                        {members.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                                No members.
                            </p>
                        ) : (
                            <table className="w-full text-sm">
                                <thead className="text-left text-muted-foreground">
                                    <tr>
                                        <th className="py-2">Name</th>
                                        <th>Email</th>
                                        <th>Role</th>
                                        <th>Status</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {members.map((m) => (
                                        <tr key={m.id} className="border-t">
                                            <td className="py-2">
                                                {m.name ?? '—'}
                                            </td>
                                            <td>{m.email ?? '—'}</td>
                                            <td>{m.role ?? '—'}</td>
                                            <td>{m.status}</td>
                                            <td className="whitespace-nowrap">
                                                {m.roleSlug ===
                                                'department-admin' ? (
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        className="border-red-200 text-red-600 hover:bg-red-50"
                                                        onClick={() =>
                                                            setDeleteAdmin({
                                                                membershipId:
                                                                    m.id,
                                                                name:
                                                                    m.name ??
                                                                    null,
                                                                email:
                                                                    m.email ??
                                                                    null,
                                                                department:
                                                                    department.name,
                                                            })
                                                        }
                                                    >
                                                        Delete Admin
                                                    </Button>
                                                ) : null}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Recent audit events</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        {recentAudit.length === 0 ? (
                            <p className="text-muted-foreground">
                                No recent events.
                            </p>
                        ) : (
                            recentAudit.map((event) => (
                                <div
                                    key={event.id}
                                    className="rounded-md border px-3 py-2"
                                >
                                    <span className="font-medium">
                                        {event.action}
                                    </span>{' '}
                                    · {event.actor ?? 'system'} ·{' '}
                                    {event.createdAt
                                        ? new Date(
                                              event.createdAt,
                                          ).toLocaleString()
                                        : ''}
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>

                <ConfirmationModal
                    open={deactivateOpen}
                    onOpenChange={setDeactivateOpen}
                    title="Deactivate department?"
                    description={`Deactivate "${department.name}"? Memberships, features, and history are preserved; employees are not affected.`}
                    confirmLabel="Deactivate"
                    destructive
                    onConfirm={() => {
                        router.post(
                            `/super-admin/departments/${department.id}/deactivate`,
                        );
                        setDeactivateOpen(false);
                    }}
                />

                <DepartmentAdminDeleteModal
                    open={!!deleteAdmin}
                    onOpenChange={(v) => !v && setDeleteAdmin(null)}
                    target={deleteAdmin}
                    onDeleted={() => router.reload()}
                />
            </div>
        </>
    );
}
