import { Head, router } from '@inertiajs/react';
import { AlertTriangle, RefreshCw, Server } from 'lucide-react';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { SalesStatusBadge } from '@/components/sales-executive/status-badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';

export default function ErpIntegration({
    department,
    integration,
}: {
    department: { id: number; name: string };
    integration: {
        feature_enabled: boolean;
        configured: boolean;
        connected: boolean;
        last_attempt_at: string | null;
    };
}) {
    return (
        <>
            <Head title="ERP Integration" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="ERP / API Integration"
                    description={`${department.name} integration status`}
                />

                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <p>
                        No ERP/API connection is configured for this deployment.
                        The feature entitlement is enabled and enforced
                        server-side, but no external sync is performed and no
                        data is invented.
                    </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
                                <Server className="size-4 text-slate-400" />
                                Connection
                            </CardTitle>
                            <CardDescription>
                                Server-side feature gate: ERP_API_INTEGRATION
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3 text-sm">
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">
                                    Feature enabled
                                </span>
                                <SalesStatusBadge
                                    status={
                                        integration.feature_enabled
                                            ? 'active'
                                            : 'inactive'
                                    }
                                    label={
                                        integration.feature_enabled
                                            ? 'Enabled'
                                            : 'Disabled'
                                    }
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">
                                    Configured
                                </span>
                                <SalesStatusBadge
                                    status={
                                        integration.configured
                                            ? 'active'
                                            : 'inactive'
                                    }
                                    label={
                                        integration.configured
                                            ? 'Configured'
                                            : 'Not configured'
                                    }
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">
                                    Connected
                                </span>
                                <SalesStatusBadge
                                    status={
                                        integration.connected
                                            ? 'active'
                                            : 'inactive'
                                    }
                                    label={
                                        integration.connected
                                            ? 'Connected'
                                            : 'Disconnected'
                                    }
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">
                                    Last sync attempt
                                </span>
                                <span className="text-slate-700">
                                    {formatDateTime(
                                        integration.last_attempt_at,
                                    )}
                                </span>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Sync
                            </CardTitle>
                            <CardDescription>
                                Attempts are audited. Nothing is sent without a
                                configured connection.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Button
                                variant="outline"
                                className="h-10 border-slate-300"
                                onClick={() =>
                                    router.post(
                                        '/sales-executive/integrations/erp/sync',
                                    )
                                }
                            >
                                <RefreshCw className="size-4" />
                                Attempt sync
                            </Button>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </>
    );
}
