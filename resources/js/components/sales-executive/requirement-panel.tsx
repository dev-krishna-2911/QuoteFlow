import {
    AlertTriangle,
    CheckCircle2,
    ClipboardPaste,
    Loader2,
    PenLine,
    Plus,
    XCircle,
} from 'lucide-react';
import { Link } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import {
    checkRequirement,
    readCustomerMessage,
    REQUIREMENT_SOURCE_LABEL,
} from '@/lib/quotation-requirement';
import type {
    MessageReading,
    RequirementLine,
    RequirementPoint,
    RequirementSource,
} from '@/lib/quotation-requirement';

const MAX_TEXT = 4000;

export type RequirementLead = {
    id: number;
    source_label: string;
    created_at: string | null;
};

/** Where a saved lead can come from (P9). */
const LEAD_SOURCES: Record<string, string> = {
    whatsapp: 'WhatsApp',
    email: 'Email',
    phone: 'Phone',
    walk_in: 'Walk-in',
    website: 'Website',
};

const textareaClass =
    'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30';

/**
 * Customer requirement (P3.12): what the customer asked for, and how much of
 * it is on the quotation. Never printed. Read-only for the approver.
 */
export function RequirementPanel({
    text,
    source,
    lead = null,
    points,
    lines,
    lineLabel,
    readOnly = false,
    busy = false,
    onPaste,
    onSaveText,
    onAddPoint,
    onJumpToLine,
}: {
    text: string;
    source: RequirementSource | null;
    /** The lead the requirement came from: the chip opens it. */
    lead?: RequirementLead | null;
    points: RequirementPoint[];
    lines: RequirementLine[];
    /** "Item 3": how the form numbers a line. */
    lineLabel: (index: number) => string;
    readOnly?: boolean;
    busy?: boolean;
    onPaste?: () => void;
    /** Typing: the panel sends the new text, the form reads it again. */
    onSaveText?: (text: string) => void;
    onAddPoint?: (point: RequirementPoint) => void;
    onJumpToLine?: (index: number) => void;
}) {
    const [typing, setTyping] = useState(false);
    const [draft, setDraft] = useState(text);
    const check = useMemo(
        () => checkRequirement(points, lines),
        [points, lines],
    );
    const empty = text.trim() === '';

    if (readOnly && empty) {
        return null;
    }

    const saveTyped = () => {
        onSaveText?.(draft.trim());
        setTyping(false);
    };

    return (
        <section
            id="customer-requirement"
            className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h2 className="text-base font-semibold text-slate-900">
                        Customer requirement
                    </h2>
                    <p className="text-sm text-slate-500">
                        What the customer asked for. Never printed.
                    </p>
                </div>
                {lead ? (
                    <Link
                        href={`/sales-executive/leads?open=${lead.id}`}
                        className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-800 hover:bg-blue-100"
                    >
                        Lead · {lead.source_label}
                        {lead.created_at
                            ? ` · ${formatDate(lead.created_at)}`
                            : ''}
                    </Link>
                ) : (
                    !empty &&
                    source && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                            {REQUIREMENT_SOURCE_LABEL[source]}
                        </span>
                    )
                )}
            </div>

            {typing ? (
                <div className="mt-3">
                    <label
                        htmlFor="requirement-text"
                        className="text-sm font-medium text-slate-700"
                    >
                        What the customer asked for
                    </label>
                    <textarea
                        id="requirement-text"
                        rows={6}
                        maxLength={MAX_TEXT}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder="2 nos laser 6 kW for up to 10 mm MS, chiller, AMC"
                        className={textareaClass}
                    />
                    <p className="mt-1 text-xs text-slate-500">
                        {draft.length} / 4,000 characters. One product per line.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        <Button
                            type="button"
                            size="sm"
                            className="bg-blue-600 text-white hover:bg-blue-700"
                            onClick={saveTyped}
                        >
                            Save requirement
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-slate-600"
                            onClick={() => {
                                setDraft(text);
                                setTyping(false);
                            }}
                        >
                            Cancel
                        </Button>
                    </div>
                </div>
            ) : empty ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-4 text-center">
                    <p className="text-sm text-slate-600">
                        Paste the customer&apos;s WhatsApp message, email or
                        call notes to fill the quotation and check nothing is
                        missed.
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            className="bg-blue-600 text-white hover:bg-blue-700"
                            onClick={onPaste}
                        >
                            <ClipboardPaste className="size-4" />
                            Paste customer message
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            onClick={() => {
                                setDraft('');
                                setTyping(true);
                            }}
                        >
                            <PenLine className="size-4" />
                            Type it instead
                        </Button>
                    </div>
                </div>
            ) : (
                <>
                    <blockquote className="mt-3 max-h-40 overflow-y-auto rounded-lg border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-sm whitespace-pre-wrap text-slate-700">
                        {text}
                    </blockquote>

                    {busy ? (
                        <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
                            <Loader2 className="size-4 animate-spin" />
                            Reading the requirement…
                        </p>
                    ) : check.total === 0 ? (
                        <p className="mt-3 text-sm text-slate-500">
                            No products found in this text, so there is nothing
                            to check against the lines.
                        </p>
                    ) : (
                        <>
                            <div className="mt-3">
                                <div className="flex items-center justify-between text-sm">
                                    <span className="font-medium text-slate-800">
                                        {check.done} of {check.total} on the
                                        quotation
                                    </span>
                                    {check.done === check.total && (
                                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                                            All covered
                                        </span>
                                    )}
                                </div>
                                <div
                                    className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"
                                    role="progressbar"
                                    aria-valuemin={0}
                                    aria-valuemax={check.total}
                                    aria-valuenow={check.done}
                                >
                                    <div
                                        className="h-full rounded-full bg-emerald-500"
                                        style={{
                                            width: `${(check.done / check.total) * 100}%`,
                                        }}
                                    />
                                </div>
                            </div>

                            <ul className="mt-3 space-y-2">
                                {check.results.map((result, index) => (
                                    <li
                                        key={index}
                                        className={`rounded-lg border px-3 py-2 text-sm ${
                                            result.status === 'ok'
                                                ? 'border-emerald-200 bg-emerald-50/60'
                                                : result.status === 'check'
                                                  ? 'border-amber-200 bg-amber-50/70'
                                                  : 'border-red-200 bg-red-50/60'
                                        }`}
                                    >
                                        <div className="flex items-start gap-2">
                                            {result.status === 'ok' ? (
                                                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                                            ) : result.status === 'check' ? (
                                                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                                            ) : (
                                                <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <p className="font-medium break-words text-slate-900">
                                                    {result.point.label}
                                                </p>
                                                {result.line !== null ? (
                                                    <button
                                                        type="button"
                                                        className="text-xs text-slate-600 underline-offset-2 hover:underline"
                                                        onClick={() =>
                                                            onJumpToLine?.(
                                                                result.line ??
                                                                    0,
                                                            )
                                                        }
                                                    >
                                                        {lineLabel(result.line)}
                                                        {', qty '}
                                                        {Math.floor(
                                                            Number(
                                                                lines[
                                                                    result.line
                                                                ]?.quantity,
                                                            ) || 0,
                                                        )}
                                                    </button>
                                                ) : (
                                                    <p className="text-xs text-red-700">
                                                        Not on the quotation yet
                                                        {result.point.item
                                                            ? ` · suggests ${result.point.item.name}`
                                                            : result.point
                                                                    .product
                                                              ? ` · ${result.point.product.name}`
                                                              : ''}
                                                    </p>
                                                )}
                                                {result.issues.map((issue) => (
                                                    <p
                                                        key={issue}
                                                        className="text-xs font-medium text-amber-800"
                                                    >
                                                        {issue}
                                                    </p>
                                                ))}
                                                {result.notes.map((note) => (
                                                    <p
                                                        key={note}
                                                        className="text-xs text-emerald-700"
                                                    >
                                                        {note}
                                                    </p>
                                                ))}
                                            </div>
                                            {result.status === 'missing' &&
                                                !readOnly &&
                                                onAddPoint && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-7 shrink-0 border-slate-300 bg-white px-2 text-xs text-slate-700"
                                                        onClick={() =>
                                                            onAddPoint(
                                                                result.point,
                                                            )
                                                        }
                                                    >
                                                        <Plus className="size-3.5" />
                                                        Add it
                                                    </Button>
                                                )}
                                        </div>
                                    </li>
                                ))}
                            </ul>

                            {check.extras.length > 0 && (
                                <p className="mt-3 text-xs text-slate-600">
                                    Not asked for:{' '}
                                    {check.extras
                                        .map(
                                            (index) =>
                                                `${lineLabel(index)}${
                                                    lines[index]?.name
                                                        ? ` (${lines[index]?.name})`
                                                        : ''
                                                }`,
                                        )
                                        .join(', ')}
                                    . Fine if you are suggesting it.
                                </p>
                            )}
                        </>
                    )}

                    {!readOnly && (
                        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                onClick={onPaste}
                            >
                                <ClipboardPaste className="size-4" />
                                Paste another message
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="text-slate-600"
                                onClick={() => {
                                    setDraft(text);
                                    setTyping(true);
                                }}
                            >
                                <PenLine className="size-4" />
                                Edit text
                            </Button>
                        </div>
                    )}
                </>
            )}
        </section>
    );
}

export type MessageFill = {
    text: string;
    reading: MessageReading;
    points: { point: RequirementPoint; quantity: number }[];
    useCustomer: boolean;
    /** "Also save it as a lead", with where the message came from. */
    saveAsLead: boolean;
    leadSource: string;
};

/**
 * Paste customer message (P3.16): reads the text on the server, then the
 * salesman ticks what to use. Nothing changes until Fill quotation.
 */
export function PasteMessageDialog({
    open,
    onOpenChange,
    hasCustomer,
    lineRoom,
    onFill,
    canSaveLead = false,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The user may save leads and this quotation has none yet. */
    canSaveLead?: boolean;
    /** The customer found is used only when none is chosen yet. */
    hasCustomer: boolean;
    lineRoom: number;
    onFill: (fill: MessageFill) => Promise<void>;
}) {
    const [text, setText] = useState('');
    const [reading, setReading] = useState<MessageReading | null>(null);
    const [ticked, setTicked] = useState<boolean[]>([]);
    const [quantities, setQuantities] = useState<string[]>([]);
    const [useCustomer, setUseCustomer] = useState(true);
    const [saveAsLead, setSaveAsLead] = useState(false);
    const [leadSource, setLeadSource] = useState('whatsapp');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (open) {
            return;
        }

        setText('');
        setReading(null);
        setError(null);
    }, [open]);

    const read = async () => {
        setBusy(true);
        setError(null);

        try {
            const result = await readCustomerMessage(text);
            setReading(result);
            setTicked(result.points.map(() => true));
            setQuantities(result.points.map((point) => String(point.quantity)));
            setUseCustomer(!hasCustomer);
        } catch (problem) {
            setError(
                problem instanceof Error
                    ? problem.message
                    : 'The message could not be read.',
            );
        } finally {
            setBusy(false);
        }
    };

    const chosen = reading
        ? reading.points
              .map((point, index) => ({
                  point,
                  quantity: Math.min(
                      100000,
                      Math.max(1, Math.floor(Number(quantities[index]) || 1)),
                  ),
                  on: ticked[index],
              }))
              .filter((row) => row.on)
        : [];

    const fill = async () => {
        if (!reading) {
            return;
        }

        setBusy(true);

        try {
            await onFill({
                text: text.trim(),
                reading,
                points: chosen.map(({ point, quantity }) => ({
                    point,
                    quantity,
                })),
                useCustomer: useCustomer && !hasCustomer,
                saveAsLead: canSaveLead && saveAsLead,
                leadSource,
            });
            onOpenChange(false);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90svh] max-w-2xl overflow-y-auto border-slate-200 bg-white text-slate-900">
                <DialogHeader>
                    <DialogTitle>Paste customer message</DialogTitle>
                    <DialogDescription className="text-slate-600">
                        A WhatsApp message, an email or call notes. The phone,
                        email, saved customer and each product asked for are
                        found for you; tick what to use.
                    </DialogDescription>
                </DialogHeader>

                {!reading ? (
                    <div>
                        <label
                            htmlFor="paste-message"
                            className="text-sm font-medium text-slate-700"
                        >
                            Customer message
                        </label>
                        <textarea
                            id="paste-message"
                            rows={9}
                            maxLength={MAX_TEXT}
                            value={text}
                            autoFocus
                            onChange={(event) => setText(event.target.value)}
                            placeholder={
                                'Hi, need 2 nos laser 6 kW for up to 10 mm MS\nAlso need chiller and AMC\nRavi, 98765 43210'
                            }
                            className={textareaClass}
                        />
                        <p className="mt-1 text-xs text-slate-500">
                            {text.length} / 4,000 characters
                        </p>
                        {error && (
                            <p className="mt-2 text-sm text-red-600">{error}</p>
                        )}
                    </div>
                ) : (
                    <div className="space-y-4">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                            <p className="font-medium text-slate-800">
                                Customer
                            </p>
                            {reading.customer ? (
                                <label className="mt-1 flex items-start gap-2 text-slate-700">
                                    <Checkbox
                                        checked={useCustomer && !hasCustomer}
                                        disabled={hasCustomer}
                                        onCheckedChange={(value) =>
                                            setUseCustomer(value === true)
                                        }
                                        className="mt-0.5 border-slate-400"
                                    />
                                    <span>
                                        Saved customer{' '}
                                        <strong>
                                            {reading.customer.company ||
                                                reading.customer.name}
                                        </strong>
                                        {reading.customer.company
                                            ? ` (${reading.customer.name})`
                                            : ''}
                                        {hasCustomer && (
                                            <span className="block text-xs text-slate-500">
                                                Not used: this quotation already
                                                has a customer.
                                            </span>
                                        )}
                                    </span>
                                </label>
                            ) : (
                                <p className="mt-1 text-slate-600">
                                    No saved customer found
                                    {reading.phone || reading.email
                                        ? ` for ${[reading.phone, reading.email].filter(Boolean).join(' · ')}`
                                        : ''}
                                    . Choose or add one on the form.
                                </p>
                            )}
                        </div>

                        <div>
                            <p className="text-sm font-medium text-slate-800">
                                Products asked for ({reading.points.length})
                            </p>
                            {reading.points.length === 0 ? (
                                <p className="mt-1 text-sm text-slate-600">
                                    No products found. Fill quotation still
                                    keeps the message as the customer
                                    requirement.
                                </p>
                            ) : (
                                <ul className="mt-2 space-y-2">
                                    {reading.points.map((point, index) => (
                                        <li
                                            key={index}
                                            className="flex items-start gap-3 rounded-lg border border-slate-200 p-2.5"
                                        >
                                            <Checkbox
                                                aria-label={`Use ${point.label}`}
                                                checked={ticked[index]}
                                                onCheckedChange={(value) =>
                                                    setTicked((current) =>
                                                        current.map((on, i) =>
                                                            i === index
                                                                ? value === true
                                                                : on,
                                                        ),
                                                    )
                                                }
                                                className="mt-1 border-slate-400"
                                            />
                                            <div className="min-w-0 flex-1 text-sm">
                                                <p className="font-medium break-words text-slate-900">
                                                    {point.label}
                                                </p>
                                                <p className="text-xs text-slate-600">
                                                    {point.item
                                                        ? `Item: ${point.item.name}`
                                                        : point.product
                                                          ? `Catalog: ${point.product.name}`
                                                          : 'Typed line'}
                                                    {point.asks.length > 0 &&
                                                        ` · asks ${point.asks.map((ask) => ask.label).join(', ')}`}
                                                </p>
                                            </div>
                                            <label className="flex items-center gap-1 text-xs text-slate-600">
                                                Qty
                                                <Input
                                                    type="number"
                                                    min={1}
                                                    max={100000}
                                                    value={quantities[index]}
                                                    onChange={(event) =>
                                                        setQuantities(
                                                            (current) =>
                                                                current.map(
                                                                    (q, i) =>
                                                                        i ===
                                                                        index
                                                                            ? event
                                                                                  .target
                                                                                  .value
                                                                            : q,
                                                                ),
                                                        )
                                                    }
                                                    className="h-8 w-20 bg-white text-slate-900"
                                                />
                                            </label>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {canSaveLead && (
                                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm text-slate-700">
                                    <label className="flex items-center gap-2">
                                        <Checkbox
                                            checked={saveAsLead}
                                            onCheckedChange={(value) =>
                                                setSaveAsLead(value === true)
                                            }
                                            className="border-slate-400"
                                        />
                                        Also save it as a lead
                                    </label>
                                    {saveAsLead && (
                                        <select
                                            aria-label="Where the message came from"
                                            value={leadSource}
                                            onChange={(event) =>
                                                setLeadSource(
                                                    event.target.value,
                                                )
                                            }
                                            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900"
                                        >
                                            {Object.entries(LEAD_SOURCES).map(
                                                ([value, label]) => (
                                                    <option
                                                        key={value}
                                                        value={value}
                                                    >
                                                        {label}
                                                    </option>
                                                ),
                                            )}
                                        </select>
                                    )}
                                    {saveAsLead && (
                                        <span className="w-full text-xs text-slate-500">
                                            Saved with the quotation&apos;s
                                            customer when the quotation is first
                                            saved.
                                        </span>
                                    )}
                                </div>
                            )}
                            {chosen.length > lineRoom && (
                                <p className="mt-2 text-sm text-amber-700">
                                    Only {Math.max(0, lineRoom)} more line
                                    {lineRoom === 1 ? '' : 's'} fit: a quotation
                                    holds at most 50 lines.
                                </p>
                            )}
                        </div>
                    </div>
                )}

                <DialogFooter className="gap-2">
                    {reading ? (
                        <>
                            <Button
                                type="button"
                                variant="ghost"
                                className="text-slate-600"
                                onClick={() => setReading(null)}
                            >
                                Back to the message
                            </Button>
                            <Button
                                type="button"
                                disabled={busy}
                                className="bg-blue-600 text-white hover:bg-blue-700"
                                onClick={() => void fill()}
                            >
                                {busy && (
                                    <Loader2 className="size-4 animate-spin" />
                                )}
                                Fill quotation
                            </Button>
                        </>
                    ) : (
                        <Button
                            type="button"
                            disabled={busy || text.trim().length < 3}
                            className="bg-blue-600 text-white hover:bg-blue-700"
                            onClick={() => void read()}
                        >
                            {busy && (
                                <Loader2 className="size-4 animate-spin" />
                            )}
                            Read message
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
