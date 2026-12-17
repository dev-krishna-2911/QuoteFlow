import { Head, Link } from '@inertiajs/react';
import { HandEditedChip } from '@/components/sales-executive/hand-text';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import {
    ApprovalQueue,
    type ApprovalRow,
} from '@/components/sales-executive/approval-queue';
import { SalesStatusBadge } from '@/components/sales-executive/status-badge';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { formatDateTime, formatMoney } from '@/lib/format';

type DecidedRow = ApprovalRow & {
    status: string;
    status_label: string;
    hand_edited?: boolean;
    decided_at: string | null;
    decision: 'approved' | 'returned';
};

/**
 * Department Admin → Quotations: what waits for approval in the department,
 * and what this approver decided lately (D-F).
 */
export default function DepartmentAdminQuotations({
    department,
    pending,
    decided,
}: {
    department: { id: number; name: string };
    pending: (ApprovalRow & { own: boolean })[];
    decided: DecidedRow[];
}) {
    return (
        <>
            <Head title="Quotations" />
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Quotations
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Approvals for {department.name}. Open a quotation to
                        approve it or return it with a comment.
                    </p>
                </div>

                <SalesManageTabs />

                <ApprovalQueue
                    rows={pending}
                    basePath="/department-admin/quotations"
                    description="Pending quotations in your department. Ones sent to you come first."
                />

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Your recent decisions
                        </CardTitle>
                        <CardDescription>
                            The last 10 quotations you approved or returned.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {decided.length === 0 ? (
                            <p className="text-sm text-slate-500">
                                No decisions yet.
                            </p>
                        ) : (
                            <ul className="divide-y divide-slate-100">
                                {decided.map((row) => (
                                    <li
                                        key={row.id}
                                        className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
                                    >
                                        <div>
                                            <Link
                                                href={`/department-admin/quotations/${row.id}`}
                                                className="font-medium text-blue-700 hover:underline"
                                            >
                                                {row.number}
                                            </Link>
                                            <span className="ml-2 text-slate-500">
                                                {row.customer ?? '—'}
                                            </span>
                                            <div className="text-xs text-slate-500">
                                                {row.decision === 'returned'
                                                    ? 'Returned'
                                                    : 'Approved'}{' '}
                                                {formatDateTime(row.decided_at)}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className="font-medium text-slate-900 tabular-nums">
                                                {formatMoney(
                                                    row.total,
                                                    row.currency,
                                                )}
                                            </span>
                                            <SalesStatusBadge
                                                status={row.status}
                                                label={row.status_label}
                                            />
                                            {row.hand_edited && (
                                                <HandEditedChip />
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
