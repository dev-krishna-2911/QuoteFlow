import { Head } from '@inertiajs/react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';

export default function DepartmentAdminIntegrations({
    department,
    lastAttemptAt,
}: {
    department: { id: number; name: string };
    lastAttemptAt: string | null;
}) {
    const rows = [
        ['ERP / API feature', 'Enabled'],
        ['Connection', 'Not configured'],
        [
            'Last sync attempt',
            lastAttemptAt ? formatDateTime(lastAttemptAt) : 'Never',
        ],
    ];

    return (
        <>
            <Head title="Integrations" />
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Integrations
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        ERP / API connection of {department.name}.
                    </p>
                </div>
                <Card className="max-w-2xl rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Status
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                        {rows.map(([label, value]) => (
                            <div
                                key={label}
                                className="flex justify-between gap-3"
                            >
                                <span className="text-slate-500">{label}</span>
                                <span className="font-medium text-slate-800">
                                    {value}
                                </span>
                            </div>
                        ))}
                        <p className="border-t border-slate-100 pt-3 text-slate-500">
                            No external system is connected, so no data is sent
                            or received. A connection has to be set up for your
                            ERP before syncing can start.
                        </p>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
