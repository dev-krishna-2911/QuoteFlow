import { router } from '@inertiajs/react';
import { Eye, PenLine, RotateCcw, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { HandEditDialog } from '@/components/sales-executive/hand-edit-dialog';
import { amountOf, plainOf } from '@/components/sales-executive/hand-text';
import type { HandEdits } from '@/components/sales-executive/hand-text';
import { gstLines } from '@/lib/gst';
import {
    QuotationDocument,
    formatMoney,
} from '@/components/sales-executive/quotation-document';
import type {
    QuotationDocumentCompany,
    QuotationDocumentData,
} from '@/components/sales-executive/quotation-document';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/format';
import { arrangeLines } from '@/lib/quotation-item-lines';

type CheckRow = {
    key: string;
    label: string;
    typed: string;
    calculated: string;
    differs: boolean;
};

/**
 * The typed amounts next to the server's own (D-L): every typed spot that
 * holds a number the server works out, flagged when the two differ. Rows
 * removed or added by hand are listed too.
 */
export function handDifferences(
    quotation: QuotationDocumentData,
    hand: HandEdits,
): { rows: CheckRow[]; removed: string[]; added: string[]; other: number } {
    const money = (value: number) => formatMoney(value, quotation.currency);
    const known = new Map<
        string,
        [string, number, (value: number) => string]
    >();
    const percent = (value: number) => `${value.toFixed(2)}%`;
    const plain = (value: number) => String(value);

    known.set('t.subtotal', ['Subtotal', quotation.subtotal, money]);
    known.set('t.discount', [
        'Item discounts',
        -quotation.discount_total,
        money,
    ]);
    known.set('t.charges', [
        'Additional charges',
        quotation.additional_charges_total,
        money,
    ]);
    known.set('t.chargetax', [
        'Additional charges tax',
        quotation.additional_tax_total,
        money,
    ]);
    known.set('t.tax', ['Tax', quotation.tax_total, money]);
    for (const line of gstLines(quotation.gst_split, quotation.tax_total)) {
        known.set(line.key, [line.label, line.amount, money]);
    }
    known.set('t.grand', ['Grand total', quotation.total, money]);

    const rows = arrangeLines(quotation.items).rows;
    rows.forEach((row, index) => {
        const item = row.item;
        const name = item.name;
        known.set(`r${index}.qty`, [`${name}: quantity`, item.quantity, plain]);
        known.set(`r${index}.price`, [
            `${name}: unit price`,
            item.unit_price,
            money,
        ]);
        known.set(`r${index}.disc`, [
            `${name}: discount`,
            item.discount_percent,
            percent,
        ]);
        known.set(`r${index}.tax`, [`${name}: tax`, item.tax_rate, percent]);
        known.set(`r${index}.cgst`, [
            `${name}: CGST`,
            item.tax_rate / 2,
            percent,
        ]);
        known.set(`r${index}.sgst`, [
            `${name}: SGST`,
            item.tax_rate / 2,
            percent,
        ]);
        known.set(`r${index}.amount`, [
            `${name}: line total`,
            item.line_total,
            money,
        ]);
    });
    quotation.additional_charges.forEach((charge, index) => {
        known.set(`c${index}.amount`, [
            `${charge.name}: amount`,
            charge.amount,
            money,
        ]);
        known.set(`c${index}.tax`, [
            `${charge.name}: tax`,
            charge.tax_rate,
            percent,
        ]);
        known.set(`c${index}.total`, [
            `${charge.name}: total`,
            charge.line_total,
            money,
        ]);
    });

    const result: CheckRow[] = [];
    let other = 0;

    Object.entries(hand.text).forEach(([key, runs]) => {
        if (key.startsWith('a.')) {
            return;
        }

        const entry = known.get(key);

        if (!entry) {
            other += 1;

            return;
        }

        const [label, value, show] = entry;
        const typed = plainOf(runs);
        const number = amountOf(typed);

        result.push({
            key,
            label,
            typed: typed === '' ? '(left empty)' : typed,
            calculated: show(value),
            differs: number === null || Math.abs(number - value) > 0.005,
        });
    });

    // The grand total first, then the order of the page.
    result.sort((a, b) =>
        a.key === 't.grand' ? -1 : b.key === 't.grand' ? 1 : 0,
    );

    const removed = hand.hide.map((row) => {
        const item = rows[Number(row.slice(1))]?.item;

        return item ? item.name : row;
    });
    const added = Object.entries(hand.add).flatMap(([row, count]) =>
        Array.from({ length: count }, (_, n) => {
            const prefix = `a.${row}.${n + 1}.`;
            const name = plainOf(hand.text[`${prefix}name`]);
            const amount = plainOf(hand.text[`${prefix}amount`]);

            return [name || '(no name)', amount].filter(Boolean).join(' · ');
        }),
    );

    return { rows: result, removed, added, other };
}

/**
 * "Edited by hand" on the quotation page: who typed it and when, the typed
 * amounts beside the calculated ones, the typed page itself, and for the
 * salesman on a draft, Edit manually and Back to the form.
 */
export function HandEditCheck({
    quotationId,
    document,
    company,
    editedBy,
    editedAt,
    canEdit,
}: {
    quotationId: number;
    document: QuotationDocumentData;
    company: QuotationDocumentCompany;
    editedBy: string | null;
    editedAt: string | null;
    canEdit: boolean;
}) {
    const [viewing, setViewing] = useState(false);
    const [editing, setEditing] = useState(false);
    const hand = document.manual;
    const check = useMemo(
        () => (hand ? handDifferences(document, hand) : null),
        [document, hand],
    );

    if (!hand || !check) {
        return null;
    }

    const differing = check.rows.filter((row) => row.differs).length;

    const back = () => {
        if (
            window.confirm(
                'Go back to the form? Every hand edit is removed, and the page follows the form again.',
            )
        ) {
            router.delete(
                `/sales-executive/quotations/${quotationId}/hand-edits`,
            );
        }
    };

    return (
        <section
            data-hand-check
            className="rounded-2xl border border-amber-300 bg-amber-50/60 p-5 text-slate-800 shadow-sm"
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                        <TriangleAlert className="size-4 text-amber-600" />
                        Edited by hand
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                        Typed on the page
                        {editedBy ? ` by ${editedBy}` : ''}
                        {editedAt ? ` on ${formatDateTime(editedAt)}` : ''}. The
                        typed page is what prints and what the customer sees.
                        Typed amounts are not recalculated: check them against
                        the calculated ones before approving.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        className="h-9 border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        onClick={() => setViewing(true)}
                    >
                        <Eye className="size-4" />
                        See the typed page
                    </Button>
                    {canEdit && (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-9 border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                onClick={() => setEditing(true)}
                            >
                                <PenLine className="size-4" />
                                Edit manually
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-9 border-red-200 bg-white text-red-700 hover:bg-red-50"
                                onClick={back}
                            >
                                <RotateCcw className="size-4" />
                                Back to the form
                            </Button>
                        </>
                    )}
                </div>
            </div>

            {check.rows.length > 0 ? (
                <div className="mt-4 overflow-x-auto rounded-xl border border-amber-200 bg-white">
                    <table className="w-full min-w-[520px] text-sm">
                        <thead>
                            <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                <th className="px-3 py-2">Typed amount</th>
                                <th className="px-3 py-2 text-right">Typed</th>
                                <th className="px-3 py-2 text-right">
                                    Calculated
                                </th>
                                <th className="px-3 py-2" />
                            </tr>
                        </thead>
                        <tbody>
                            {check.rows.map((row) => (
                                <tr
                                    key={row.key}
                                    data-hand-diff={row.differs ? '1' : '0'}
                                    className={`border-b border-slate-100 last:border-0 ${row.differs ? 'bg-red-50/60' : ''}`}
                                >
                                    <td className="px-3 py-2 text-slate-700">
                                        {row.label}
                                    </td>
                                    <td className="px-3 py-2 text-right font-medium whitespace-pre-line text-slate-900">
                                        {row.typed}
                                    </td>
                                    <td className="px-3 py-2 text-right text-slate-600 tabular-nums">
                                        {row.calculated}
                                    </td>
                                    <td className="px-3 py-2 text-right">
                                        {row.differs ? (
                                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                                                Differs
                                            </span>
                                        ) : (
                                            <span className="text-xs text-slate-400">
                                                Same
                                            </span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="mt-3 text-sm text-slate-600">
                    No amount was typed over; the calculated totals print.
                </p>
            )}

            <ul className="mt-3 space-y-1 text-sm text-slate-700">
                {differing > 0 && (
                    <li className="font-medium text-red-700">
                        {differing} typed{' '}
                        {differing === 1 ? 'amount differs' : 'amounts differ'}{' '}
                        from the calculation.
                    </li>
                )}
                {check.removed.length > 0 && (
                    <li>Rows taken off the page: {check.removed.join(', ')}</li>
                )}
                {check.added.length > 0 && (
                    <li>Rows typed in: {check.added.join('; ')}</li>
                )}
                {check.other > 0 && (
                    <li>
                        {check.other} other{' '}
                        {check.other === 1 ? 'text was' : 'texts were'} typed
                        over.
                    </li>
                )}
            </ul>

            <Dialog open={viewing} onOpenChange={setViewing}>
                <DialogContent className="flex h-[95vh] w-[min(940px,96vw)] max-w-none flex-col bg-white p-4 text-slate-900 sm:max-w-none">
                    <DialogHeader>
                        <DialogTitle className="text-slate-900">
                            The typed page
                        </DialogTitle>
                        <DialogDescription className="text-slate-500">
                            Exactly as it prints and as the customer sees it.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-slate-200 p-4">
                        <QuotationDocument
                            quotation={document}
                            company={company}
                            variant="page"
                        />
                    </div>
                </DialogContent>
            </Dialog>

            {canEdit && editing && (
                <HandEditDialog
                    open
                    onClose={() => setEditing(false)}
                    quotationId={quotationId}
                    quotation={document}
                    company={company}
                />
            )}
        </section>
    );
}
