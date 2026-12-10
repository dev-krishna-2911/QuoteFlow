import { Head, Link, router, useForm } from '@inertiajs/react';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import Heading from '@/components/heading';
import { AuditLogDeleteAllModal } from '@/components/super-admin/audit-log-delete-all-modal';
import { AuditLogDeleteModal } from '@/components/super-admin/audit-log-delete-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/lib/format';
import type {
    AuditLog,
    DepartmentOption,
    Paginated,
    UserOption,
} from '@/types/super-admin';

type Filters = {
    search: string;
    action: string;
    department_id: number;
    actor_id: number;
    from: string;
    to: string;
};

export default function AuditIndex({
    logs,
    totalLogs,
    departments,
    actors,
    actions,
    filters,
}: {
    logs: Paginated<AuditLog>;
    totalLogs: number;
    departments: DepartmentOption[];
    actors: UserOption[];
    actions: string[];
    filters: Filters;
}) {
    const f = useForm({
        search: filters.search ?? '',
        action: filters.action ?? '',
        department_id: filters.department_id
            ? String(filters.department_id)
            : '',
        actor_id: filters.actor_id ? String(filters.actor_id) : '',
        from: filters.from ?? '',
        to: filters.to ?? '',
    });

    const [deleteTarget, setDeleteTarget] = useState<AuditLog | null>(null);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [deleteAllOpen, setDeleteAllOpen] = useState(false);

    function submit(e: React.FormEvent) {
        e.preventDefault();
        f.get('/super-admin/audit-logs', {
            preserveState: true,
            preserveScroll: true,
        });
    }

    return (
        <>
            <Head title="Audit Logs" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Audit Logs"
                    description="Administrative activity history. Deletion is permanent, password-verified, and itself audited."
                />
                <Card>
                    <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <CardTitle>Events</CardTitle>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700"
                                aria-label="Delete all audit logs"
                                disabled={totalLogs === 0}
                                onClick={() => setDeleteAllOpen(true)}
                            >
                                <Trash2 className="size-3.5" aria-hidden />
                                Delete All Logs
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form
                            onSubmit={submit}
                            className="flex flex-wrap items-end gap-2"
                        >
                            <div className="grid gap-1">
                                <label className="text-sm">Search</label>
                                <Input
                                    value={f.data.search}
                                    onChange={(e) =>
                                        f.setData('search', e.target.value)
                                    }
                                />
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">Action</label>
                                <select
                                    className="h-9 rounded-md border bg-background px-3 text-sm"
                                    value={f.data.action}
                                    onChange={(e) =>
                                        f.setData('action', e.target.value)
                                    }
                                >
                                    <option value="">All</option>
                                    {actions.map((a) => (
                                        <option key={a} value={a}>
                                            {a}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">Department</label>
                                <select
                                    className="h-9 rounded-md border bg-background px-3 text-sm"
                                    value={f.data.department_id}
                                    onChange={(e) =>
                                        f.setData(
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
                                <label className="text-sm">Actor</label>
                                <select
                                    className="h-9 rounded-md border bg-background px-3 text-sm"
                                    value={f.data.actor_id}
                                    onChange={(e) =>
                                        f.setData('actor_id', e.target.value)
                                    }
                                >
                                    <option value="">All</option>
                                    {actors.map((a) => (
                                        <option key={a.id} value={a.id}>
                                            {a.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">From</label>
                                <Input
                                    type="date"
                                    value={f.data.from}
                                    onChange={(e) =>
                                        f.setData('from', e.target.value)
                                    }
                                />
                            </div>
                            <div className="grid gap-1">
                                <label className="text-sm">To</label>
                                <Input
                                    type="date"
                                    value={f.data.to}
                                    onChange={(e) =>
                                        f.setData('to', e.target.value)
                                    }
                                />
                            </div>
                            <Button type="submit">Filter</Button>
                        </form>

                        {logs.data.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                                No audit events.
                            </p>
                        ) : (
                            <table className="w-full text-sm">
                                <thead className="text-left text-muted-foreground">
                                    <tr>
                                        <th className="py-2">Actor</th>
                                        <th>Action</th>
                                        <th>Target</th>
                                        <th>Department</th>
                                        <th>Result</th>
                                        <th>When</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {logs.data.map((l) => (
                                        <tr key={l.id} className="border-t">
                                            <td className="py-2">
                                                {l.actor ?? 'system'}
                                            </td>
                                            <td className="font-medium">
                                                {l.action}
                                            </td>
                                            <td>
                                                {l.targetType
                                                    ? `${l.targetType}#${l.targetId ?? ''}`
                                                    : '—'}
                                            </td>
                                            <td>{l.department ?? '—'}</td>
                                            <td>
                                                <Badge
                                                    variant={
                                                        l.result === 'success'
                                                            ? 'default'
                                                            : 'destructive'
                                                    }
                                                >
                                                    {l.result}
                                                </Badge>
                                            </td>
                                            <td>
                                                {l.createdAt
                                                    ? formatDateTime(
                                                          l.createdAt,
                                                      )
                                                    : '—'}
                                            </td>
                                            <td>
                                                <div className="flex items-center gap-2">
                                                    <Button
                                                        asChild
                                                        variant="outline"
                                                        size="sm"
                                                    >
                                                        <Link
                                                            href={`/super-admin/audit-logs/${l.id}`}
                                                        >
                                                            View
                                                        </Link>
                                                    </Button>
                                                    <span
                                                        className="text-slate-300"
                                                        aria-hidden
                                                    >
                                                        ·
                                                    </span>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700"
                                                        aria-label={`Delete audit log #${l.id}`}
                                                        onClick={() => {
                                                            setDeleteTarget(l);
                                                            setDeleteOpen(true);
                                                        }}
                                                    >
                                                        <Trash2
                                                            className="size-3.5"
                                                            aria-hidden
                                                        />
                                                        Delete
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}

                        <div className="flex items-center justify-between text-sm text-muted-foreground">
                            <span>
                                Page {logs.current_page} of {logs.last_page} ·{' '}
                                {logs.total} total
                            </span>
                            <div className="space-x-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={logs.current_page <= 1}
                                    onClick={() =>
                                        router.get(
                                            '/super-admin/audit-logs',
                                            {
                                                ...f.data,
                                                page: logs.current_page - 1,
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
                                        logs.current_page >= logs.last_page
                                    }
                                    onClick={() =>
                                        router.get(
                                            '/super-admin/audit-logs',
                                            {
                                                ...f.data,
                                                page: logs.current_page + 1,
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

            <AuditLogDeleteModal
                log={deleteTarget}
                open={deleteOpen}
                onOpenChange={(open) => {
                    setDeleteOpen(open);

                    if (!open) {
                        setDeleteTarget(null);
                    }
                }}
            />

            <AuditLogDeleteAllModal
                open={deleteAllOpen}
                total={totalLogs}
                onOpenChange={setDeleteAllOpen}
            />
        </>
    );
}
