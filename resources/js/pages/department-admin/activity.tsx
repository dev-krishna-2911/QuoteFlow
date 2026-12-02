import { Head } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type Dept = { id: number; name: string; code: string | null; status: string };

export default function DepartmentAdminActivity({
    department,
    events,
    hasJobMonitoring,
}: {
    department: Dept;
    events: {
        id: number;
        action: string;
        result: string;
        created_at: string | null;
        actor_label: string | null;
    }[];
    hasJobMonitoring: boolean;
}) {
    return (
        <>
            <Head title="Activity" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Department activity"
                    description={`Only events for ${department.name}.`}
                />
                {!hasJobMonitoring && (
                    <p className="text-sm text-muted-foreground">
                        Background-job monitoring unavailable; showing
                        audit_logs only.
                    </p>
                )}
                <Card>
                    <CardHeader>
                        <CardTitle>Events</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        {events.length === 0 ? (
                            <p className="text-muted-foreground">
                                No activity.
                            </p>
                        ) : (
                            events.map((e) => (
                                <div
                                    key={e.id}
                                    className="flex items-center justify-between rounded-md border px-3 py-2"
                                >
                                    <span className="font-medium">
                                        {e.action}
                                    </span>
                                    <span className="flex items-center gap-2 text-muted-foreground">
                                        <Badge
                                            variant={
                                                e.result === 'success'
                                                    ? 'default'
                                                    : 'destructive'
                                            }
                                        >
                                            {e.result}
                                        </Badge>
                                        {e.created_at
                                            ? new Date(
                                                  e.created_at,
                                              ).toLocaleString()
                                            : ''}
                                    </span>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
