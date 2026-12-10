import { Head, Link } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';
import type { AuditLog } from '@/types/super-admin';

export default function AuditShow({ log }: { log: AuditLog }) {
    return (
        <>
            <Head title={`Audit #${log.id}`} />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <div className="flex items-start justify-between gap-4">
                    <Heading
                        title={log.action}
                        description={`Audit event #${log.id}`}
                    />
                    <Button asChild variant="outline">
                        <Link href="/super-admin/audit-logs">Back</Link>
                    </Button>
                </div>
                <Card className="max-w-2xl">
                    <CardHeader>
                        <CardTitle>Details</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        <div className="flex items-center gap-2">
                            Result{' '}
                            <Badge
                                variant={
                                    log.result === 'success'
                                        ? 'default'
                                        : 'destructive'
                                }
                            >
                                {log.result}
                            </Badge>
                        </div>
                        <p>
                            <span className="text-muted-foreground">
                                Actor:
                            </span>{' '}
                            {log.actor ?? 'system'}
                        </p>
                        <p>
                            <span className="text-muted-foreground">
                                Target:
                            </span>{' '}
                            {log.targetType
                                ? `${log.targetType}#${log.targetId ?? ''}`
                                : '—'}
                        </p>
                        <p>
                            <span className="text-muted-foreground">
                                Department:
                            </span>{' '}
                            {log.department ?? '—'}
                        </p>
                        <p>
                            <span className="text-muted-foreground">IP:</span>{' '}
                            {log.ipAddress ?? '—'}
                        </p>
                        <p>
                            <span className="text-muted-foreground">When:</span>{' '}
                            {log.createdAt
                                ? formatDateTime(log.createdAt)
                                : '—'}
                        </p>
                        <div>
                            <p className="text-muted-foreground">
                                Safe metadata
                            </p>
                            <pre className="mt-1 overflow-x-auto rounded-md border bg-muted p-2 text-xs">
                                {JSON.stringify(log.metadata ?? {}, null, 2)}
                            </pre>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
