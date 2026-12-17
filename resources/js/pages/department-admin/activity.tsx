import { Head, router } from '@inertiajs/react';
import { SalesPagination } from '@/components/sales-executive/pagination';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';

type Props = {
    department: { id: number; name: string };
    events: {
        data: {
            id: number;
            actor: string | null;
            action: string;
            result: string;
            createdAt: string | null;
        }[];
        current_page: number;
        last_page: number;
        total: number;
    };
};

export default function DepartmentAdminActivity({ department, events }: Props) {
    return (
        <>
            <Head title="Activity" />
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Activity
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Who did what in {department.name}, newest first.
                    </p>
                </div>
                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardContent className="space-y-2 pt-6 text-sm">
                        {events.data.length === 0 ? (
                            <p className="text-slate-500">No activity yet.</p>
                        ) : (
                            events.data.map((e) => (
                                <div
                                    key={e.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 px-3 py-2"
                                >
                                    <span className="font-medium text-slate-800">
                                        {e.action}
                                    </span>
                                    <span className="flex items-center gap-2 text-slate-500">
                                        {e.actor ?? 'system'}
                                        <Badge
                                            variant={
                                                e.result === 'success'
                                                    ? 'secondary'
                                                    : 'destructive'
                                            }
                                        >
                                            {e.result}
                                        </Badge>
                                        {e.createdAt
                                            ? formatDateTime(e.createdAt)
                                            : ''}
                                    </span>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>
                <SalesPagination
                    page={events.current_page}
                    lastPage={events.last_page}
                    total={events.total}
                    onPageChange={(page) =>
                        router.get('/department-admin/activity', { page })
                    }
                />
            </div>
        </>
    );
}
