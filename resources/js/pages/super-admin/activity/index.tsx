import { Head, router, useForm } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type {
    AuditLog,
    DepartmentOption,
    UserOption,
} from '@/types/super-admin';

type Summary = {
    platformEvents: number;
    featureChanges: number;
    adminEvents: number;
    departmentEvents: number;
    userEvents: number;
};

export default function ActivityIndex({
    recentEvents,
    summary,
    departments,
    actors,
    filters,
    hasJobMonitoring,
    hasApiLogging,
}: {
    recentEvents: AuditLog[];
    summary: Summary;
    departments: DepartmentOption[];
    actors: UserOption[];
    filters: { department_id: number; actor_id: number };
    hasJobMonitoring: boolean;
    hasApiLogging: boolean;
}) {
    const f = useForm({
        department_id: filters.department_id
            ? String(filters.department_id)
            : '',
        actor_id: filters.actor_id ? String(filters.actor_id) : '',
    });

    const cards: { label: string; value: number }[] = [
        { label: 'Platform events', value: summary.platformEvents },
        { label: 'Feature changes', value: summary.featureChanges },
        { label: 'Department events', value: summary.departmentEvents },
        { label: 'Admin events', value: summary.adminEvents },
        { label: 'User events', value: summary.userEvents },
    ];

    return (
        <>
            <Head title="Activity Monitoring" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Activity Monitoring"
                    description="Platform, department, user, feature, and administration activity from audit_logs."
                />

                <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        router.get(
                            '/super-admin/activity',
                            {
                                department_id: f.data.department_id,
                                actor_id: f.data.actor_id,
                            },
                            { preserveState: true },
                        );
                    }}
                >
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
                    <Button type="submit">Apply</Button>
                    <Button variant="outline" onClick={() => router.reload()}>
                        Refresh
                    </Button>
                </form>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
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

                {!hasJobMonitoring && (
                    <p className="text-sm text-muted-foreground">
                        Background job monitoring unavailable: no job-log table
                        exists.{' '}
                        {!hasApiLogging
                            ? 'API logging unavailable: no API-log table exists.'
                            : ''}
                    </p>
                )}

                <Card>
                    <CardHeader>
                        <CardTitle>Recent events</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        {recentEvents.length === 0 ? (
                            <p className="text-muted-foreground">
                                No recent activity.
                            </p>
                        ) : (
                            recentEvents.map((event) => (
                                <div
                                    key={event.id}
                                    className="flex items-center justify-between rounded-md border px-3 py-2"
                                >
                                    <div>
                                        <span className="font-medium">
                                            {event.action}
                                        </span>{' '}
                                        <span className="text-muted-foreground">
                                            · {event.actor ?? 'system'}
                                            {event.department
                                                ? ` · ${event.department}`
                                                : ''}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2 text-muted-foreground">
                                        <Badge
                                            variant={
                                                event.result === 'success'
                                                    ? 'default'
                                                    : 'destructive'
                                            }
                                        >
                                            {event.result}
                                        </Badge>
                                        {event.createdAt
                                            ? new Date(
                                                  event.createdAt,
                                              ).toLocaleString()
                                            : ''}
                                    </div>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
