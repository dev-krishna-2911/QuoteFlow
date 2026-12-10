import { Link } from '@inertiajs/react';
import { ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { formatDateTime, formatMoney } from '@/lib/format';

export type ApprovalRow = {
    id: number;
    number: string;
    customer: string | null;
    requested_by: string | null;
    for_you: boolean;
    own?: boolean;
    total: number;
    currency: string;
    submitted_at: string | null;
};

/**
 * "Waiting for your approval" (P2.3): pending quotations created by someone
 * else, with Review. Used on the Sales Executive dashboard for approvers and
 * on the Department Admin Quotations page.
 */
export function ApprovalQueue({
    rows,
    basePath,
    description = 'Quotations from your department that need a decision.',
}: {
    rows: ApprovalRow[];
    basePath: string;
    description?: string;
}) {
    return (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-slate-900">
                    <ShieldCheck className="size-4 text-blue-600" />
                    Waiting for your approval
                    {rows.length > 0 && (
                        <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                            {rows.length}
                        </Badge>
                    )}
                </CardTitle>
                <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent>
                {rows.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
                        Nothing waiting. All caught up.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                    <th className="py-2 pr-3">Quotation</th>
                                    <th className="py-2 pr-3">Customer</th>
                                    <th className="py-2 pr-3">Requested by</th>
                                    <th className="py-2 pr-3 text-right">
                                        Total
                                    </th>
                                    <th className="py-2 text-right">
                                        <span className="sr-only">Review</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row) => (
                                    <tr
                                        key={row.id}
                                        className="border-b border-slate-100 last:border-0"
                                    >
                                        <td className="py-2.5 pr-3">
                                            <div className="font-medium text-slate-900">
                                                {row.number}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                                                {formatDateTime(
                                                    row.submitted_at,
                                                )}
                                                {row.for_you && (
                                                    <Badge
                                                        variant="outline"
                                                        className="border-blue-200 text-blue-700"
                                                    >
                                                        Sent to you
                                                    </Badge>
                                                )}
                                                {row.own && (
                                                    <Badge
                                                        variant="outline"
                                                        className="border-slate-300 text-slate-600"
                                                    >
                                                        Yours, someone else
                                                        approves
                                                    </Badge>
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-2.5 pr-3 text-slate-700">
                                            {row.customer ?? '—'}
                                        </td>
                                        <td className="py-2.5 pr-3 text-slate-700">
                                            {row.requested_by ?? '—'}
                                        </td>
                                        <td className="py-2.5 pr-3 text-right font-medium text-slate-900 tabular-nums">
                                            {formatMoney(
                                                row.total,
                                                row.currency,
                                            )}
                                        </td>
                                        <td className="py-2.5 text-right">
                                            <Button
                                                asChild
                                                size="sm"
                                                variant="outline"
                                                className="border-slate-300"
                                            >
                                                <Link
                                                    href={`${basePath}/${row.id}`}
                                                >
                                                    Review
                                                </Link>
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
