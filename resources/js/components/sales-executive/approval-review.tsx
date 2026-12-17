import { ExternalLink, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

type Reviewed = {
    currency: string;
    total: number;
    subtotal: number;
    discount_total: number;
    tax_total: number;
    valid_until: string | null;
    payment_terms?: string | null;
    delivery_terms?: string | null;
    warranty_terms?: string | null;
    creator?: { name: string } | null;
    approval?: {
        submitted_by: string | null;
        submitted_at: string | null;
        message: string | null;
    } | null;
    items: { discount_percent: number; is_chosen?: boolean }[];
};

/** What an approver needs to decide: the key figures and the PDF itself. */
export function ApprovalReview({
    quotation,
    customer,
    pdfUrl,
}: {
    quotation: Reviewed;
    customer: string | null;
    pdfUrl: string;
}) {
    const money = (value: number) => formatMoney(value, quotation.currency);
    const lines = quotation.items.filter((item) => item.is_chosen !== false);
    const highest = Math.max(0, ...lines.map((line) => line.discount_percent));
    const missing = [
        ['payment', quotation.payment_terms],
        ['delivery', quotation.delivery_terms],
        ['warranty', quotation.warranty_terms],
    ]
        .filter(([, value]) => !value)
        .map(([name]) => name);

    const facts: [string, string][] = [
        ['Customer', customer ?? '—'],
        [
            'Requested by',
            quotation.approval?.submitted_by ?? quotation.creator?.name ?? '—',
        ],
        [
            'Sent for approval',
            quotation.approval?.submitted_at
                ? formatDateTime(quotation.approval.submitted_at)
                : 'Not recorded',
        ],
        ['Valid until', formatDate(quotation.valid_until)],
        ['Lines', String(lines.length)],
        ['Subtotal', money(quotation.subtotal)],
        [
            'Discount',
            `${money(quotation.discount_total)} (highest line ${highest}%)`,
        ],
        ['Tax', money(quotation.tax_total)],
        ['Total', money(quotation.total)],
    ];

    return (
        <>
            <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                    <CardTitle className="text-base text-slate-900">
                        Before you decide
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                        {facts.map(([label, value]) => (
                            <div key={label}>
                                <dt className="text-slate-500">{label}</dt>
                                <dd className="font-medium text-slate-900">
                                    {value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                    {quotation.approval?.message && (
                        <p className="rounded-lg bg-slate-100 px-3 py-2 whitespace-pre-line text-slate-700">
                            {quotation.approval.message}
                        </p>
                    )}
                    {missing.length > 0 && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                            No {missing.join(', ')} terms written on this
                            quotation.
                        </p>
                    )}
                </CardContent>
            </Card>

            <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                    <div>
                        <CardTitle className="flex items-center gap-2 text-base text-slate-900">
                            <FileText className="size-4 text-blue-600" />
                            Quotation PDF
                        </CardTitle>
                        <CardDescription>
                            Exactly what the customer would receive.
                        </CardDescription>
                    </div>
                    <Button asChild size="sm" variant="outline">
                        <a href={pdfUrl} target="_blank" rel="noreferrer">
                            <ExternalLink className="size-4" />
                            Open in new tab
                        </a>
                    </Button>
                </CardHeader>
                <CardContent>
                    <iframe
                        src={`${pdfUrl}#navpanes=0&view=FitH`}
                        title="Quotation PDF"
                        className="h-[80vh] w-full rounded-lg border border-slate-200"
                    />
                </CardContent>
            </Card>
        </>
    );
}
