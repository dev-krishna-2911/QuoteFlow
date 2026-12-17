import { Link, router } from '@inertiajs/react';
import { Check, Eye, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDateTime, formatMoney } from '@/lib/format';

export type ApprovalRequest = {
    id: number;
    number: string;
    customer: string | null;
    requested_by: string | null;
    message: string | null;
    own: boolean;
    total: number;
    currency: string;
    submitted_at: string | null;
};

/** Approval requests on the admin's Messages page: view, approve or reject. */
export function ApprovalRequests({ rows }: { rows: ApprovalRequest[] }) {
    const [decision, setDecision] = useState<{
        row: ApprovalRequest;
        approve: boolean;
    } | null>(null);
    const [reason, setReason] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const open = (row: ApprovalRequest, approve: boolean) => {
        setReason('');
        setError(null);
        setDecision({ row, approve });
    };

    const confirm = () => {
        if (!decision) {
            return;
        }

        const base = `/sales-executive/quotations/${decision.row.id}`;
        setBusy(true);
        router.post(
            decision.approve ? `${base}/approve` : `${base}/return`,
            decision.approve ? {} : { comment: reason },
            {
                preserveScroll: true,
                onSuccess: () => setDecision(null),
                onError: (bag) => setError(Object.values(bag)[0] ?? null),
                onFinish: () => setBusy(false),
            },
        );
    };

    return (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-slate-900">
                    <ShieldCheck className="size-4 text-blue-600" />
                    Approval requests
                    {rows.length > 0 && (
                        <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                            {rows.length}
                        </Badge>
                    )}
                </CardTitle>
                <CardDescription>
                    Quotations your employees sent to be approved.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {rows.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
                        No quotation is waiting for approval.
                    </p>
                ) : (
                    <ul className="max-h-[30rem] divide-y divide-slate-100 overflow-y-auto">
                        {rows.map((row) => (
                            <li
                                key={row.id}
                                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 lg:flex-row lg:items-center lg:justify-between"
                            >
                                <div className="min-w-0 text-sm">
                                    <p className="font-medium text-slate-900">
                                        {row.requested_by ?? 'An employee'} asks
                                        to approve {row.number}
                                    </p>
                                    <p className="text-xs text-slate-500">
                                        {[
                                            row.customer,
                                            formatMoney(
                                                row.total,
                                                row.currency,
                                            ),
                                            formatDateTime(row.submitted_at),
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </p>
                                    {row.message && (
                                        <p className="mt-1 rounded-lg bg-slate-100 px-3 py-2 break-words whitespace-pre-line text-slate-700">
                                            {row.message}
                                        </p>
                                    )}
                                </div>
                                <div className="flex shrink-0 flex-wrap items-center gap-2">
                                    <Button asChild size="sm" variant="outline">
                                        <Link
                                            href={`/department-admin/quotations/${row.id}`}
                                        >
                                            <Eye className="size-4" />
                                            View quotation
                                        </Link>
                                    </Button>
                                    {row.own ? (
                                        <span className="text-xs text-slate-500">
                                            Yours, someone else approves
                                        </span>
                                    ) : (
                                        <>
                                            <Button
                                                type="button"
                                                size="sm"
                                                className="bg-green-600 hover:bg-green-700"
                                                onClick={() => open(row, true)}
                                            >
                                                <Check className="size-4" />
                                                Approve
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                                                onClick={() => open(row, false)}
                                            >
                                                <X className="size-4" />
                                                Reject
                                            </Button>
                                        </>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </CardContent>

            <Dialog
                open={decision !== null}
                onOpenChange={(value) => !value && setDecision(null)}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            {decision?.approve ? 'Approve' : 'Reject'}{' '}
                            {decision?.row.number}?
                        </DialogTitle>
                        <DialogDescription>
                            {decision?.approve
                                ? 'The employee can then send it to the customer.'
                                : 'It goes back to the employee as a draft with your reason, so they can change it and send it again.'}
                        </DialogDescription>
                    </DialogHeader>
                    {decision && !decision.approve && (
                        <textarea
                            aria-label="Reason for rejecting"
                            placeholder="Why is it rejected? What should change?"
                            rows={3}
                            maxLength={2000}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
                        />
                    )}
                    {error && <p className="text-sm text-red-600">{error}</p>}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDecision(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            className={
                                decision?.approve
                                    ? 'bg-green-600 hover:bg-green-700'
                                    : 'bg-red-600 hover:bg-red-700'
                            }
                            disabled={
                                busy ||
                                (!decision?.approve && reason.trim() === '')
                            }
                            onClick={confirm}
                        >
                            {decision?.approve ? 'Approve' : 'Reject'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
