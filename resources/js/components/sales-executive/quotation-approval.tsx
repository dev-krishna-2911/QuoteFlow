import { Link, router } from '@inertiajs/react';
import {
    Check,
    CornerUpLeft,
    Info,
    Lock,
    Mail,
    MessageSquareWarning,
    Pencil,
    Send,
    Plus,
    ShieldCheck,
    X,
} from 'lucide-react';
import { useState } from 'react';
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
import { Label } from '@/components/ui/label';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export type ApprovalInfo = {
    approver: { id: number; name: string } | null;
    submitted_by: string | null;
    submitted_at: string | null;
    message: string | null;
    approved_by: string | null;
    returned_by: string | null;
    returned_at: string | null;
    return_comment: string | null;
};

export type ApproverChoices = {
    approvers: { id: number; name: string; email: string }[];
    last_approver_id: number | null;
    /** May copies go to other addresses (needs quotation email). */
    can_copy?: boolean;
    max_approvers?: number;
    max_copies?: number;
    message: string;
};

export type CustomerEmailDefaults = {
    to: string;
    message: string;
    links: boolean;
};

export type QuotationEmailRow = {
    id: number;
    kind: string;
    kind_label: string;
    to: string;
    attachment: 'none' | 'pdf' | 'link';
    status: 'queued' | 'sent' | 'failed';
    by: string | null;
    at: string | null;
};

export type QuotationVersion = {
    id: number;
    number: string;
    revision: number;
    status: string;
    status_label: string;
    current: boolean;
};

const textareaClass =
    'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30';

const MESSAGE_LIMIT = 2000;

/**
 * Submit for approval (P4): choose the approver (never yourself, D13), the
 * last one is preselected, and an editable message. Locks on the first click.
 */
export function SubmitForApprovalButton({
    quotationId,
    choices,
    openOnLoad = false,
}: {
    quotationId: number;
    choices: ApproverChoices | null;
    openOnLoad?: boolean;
}) {
    const [open, setOpen] = useState(openOnLoad);
    // Several approvers may be ticked; any of them can approve.
    const [picked, setPicked] = useState<number[]>(
        choices?.last_approver_id ? [choices.last_approver_id] : [],
    );
    const [copies, setCopies] = useState<string[]>([]);
    const [copyText, setCopyText] = useState('');
    const [copyError, setCopyError] = useState<string | null>(null);
    const maxApprovers = choices?.max_approvers ?? 10;
    const maxCopies = choices?.max_copies ?? 10;
    const [message, setMessage] = useState(choices?.message ?? '');
    const [attachPdf, setAttachPdf] = useState(true);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [sending, setSending] = useState(false);
    const approvers = choices?.approvers ?? [];

    const copyErrorFromServer =
        errors.cc ??
        Object.entries(errors).find(([key]) => key.startsWith('cc.'))?.[1];
    const addCopy = () => {
        const address = copyText.trim().replace(/,$/, '');

        if (address === '') {
            return;
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
            setCopyError('Enter a valid email address.');

            return;
        }

        // An approver's own address picks them as an approver.
        const approver = approvers.find(
            (person) => person.email.toLowerCase() === address.toLowerCase(),
        );

        if (approver) {
            setPicked((current) =>
                current.includes(approver.id)
                    ? current
                    : [...current, approver.id],
            );
            setCopyText('');

            return;
        }

        if (
            copies.some((item) => item.toLowerCase() === address.toLowerCase())
        ) {
            setCopyText('');

            return;
        }

        setCopies((current) => [...current, address].slice(0, maxCopies));
        setCopyText('');
    };

    const send = () => {
        if (sending) {
            return;
        }

        // A typed address not yet added still goes with the request.
        const pending = copyText.trim();
        const allCopies =
            pending !== '' && !copies.includes(pending)
                ? [...copies, pending]
                : copies;

        setSending(true);
        router.post(
            `/sales-executive/quotations/${quotationId}/submit`,
            {
                approver_ids: picked,
                cc: allCopies,
                message,
                attach_pdf: attachPdf,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setOpen(false);
                    setCopies([]);
                    setCopyText('');
                },
                onError: (bag) => setErrors(bag),
                onFinish: () => setSending(false),
            },
        );
    };

    return (
        <>
            <Button
                className="h-10 bg-blue-600 hover:bg-blue-700"
                onClick={() => {
                    setErrors({});
                    setOpen(true);
                }}
            >
                <Send className="size-4" />
                Submit for approval
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>Submit for approval</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            The quotation is locked while it waits. You can
                            withdraw it with Edit.
                        </DialogDescription>
                    </DialogHeader>
                    {errors.quotation && (
                        <p
                            role="alert"
                            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                        >
                            {errors.quotation}
                        </p>
                    )}
                    {approvers.length === 0 ? (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                            Nobody else in your department can approve
                            quotations yet. Ask your Department Admin to give
                            someone the approval permission.
                        </p>
                    ) : (
                        <div className="space-y-4">
                            <div>
                                <Label htmlFor="approval-copy">To</Label>
                                <p className="text-xs text-slate-500">
                                    Type any email address and press Enter, or
                                    pick an approver below. Only approvers in
                                    your department can approve; everyone else
                                    gets the message and the PDF.
                                </p>
                                <div
                                    className={cn(
                                        'mt-2 flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border bg-white px-2 py-1.5 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20',
                                        copyError ||
                                            copyErrorFromServer ||
                                            errors.approver_id
                                            ? 'border-red-400'
                                            : 'border-slate-300',
                                    )}
                                    onClick={() =>
                                        document
                                            .getElementById('approval-copy')
                                            ?.focus()
                                    }
                                >
                                    {approvers
                                        .filter((person) =>
                                            picked.includes(person.id),
                                        )
                                        .map((person) => (
                                            <span
                                                key={`a-${person.id}`}
                                                className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 py-0.5 pr-1 pl-2.5 text-xs text-blue-800"
                                                title={`${person.email} · can approve`}
                                            >
                                                <ShieldCheck className="size-3" />
                                                {person.name}
                                                <button
                                                    type="button"
                                                    className="rounded-full p-0.5 text-blue-600 hover:bg-blue-100"
                                                    aria-label={`Remove ${person.name}`}
                                                    onClick={() =>
                                                        setPicked((current) =>
                                                            current.filter(
                                                                (id) =>
                                                                    id !==
                                                                    person.id,
                                                            ),
                                                        )
                                                    }
                                                >
                                                    <X className="size-3" />
                                                </button>
                                            </span>
                                        ))}
                                    {copies.map((address) => (
                                        <span
                                            key={address}
                                            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-0.5 pr-1 pl-2.5 text-xs text-slate-700"
                                        >
                                            {address}
                                            <button
                                                type="button"
                                                className="rounded-full p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                                                aria-label={`Remove ${address}`}
                                                onClick={() =>
                                                    setCopies((current) =>
                                                        current.filter(
                                                            (item) =>
                                                                item !==
                                                                address,
                                                        ),
                                                    )
                                                }
                                            >
                                                <X className="size-3" />
                                            </button>
                                        </span>
                                    ))}
                                    <input
                                        id="approval-copy"
                                        type="email"
                                        value={copyText}
                                        autoComplete="off"
                                        placeholder={
                                            picked.length + copies.length === 0
                                                ? 'name@company.com'
                                                : 'Add another email'
                                        }
                                        disabled={copies.length >= maxCopies}
                                        onChange={(event) => {
                                            setCopyText(event.target.value);
                                            setCopyError(null);
                                        }}
                                        onKeyDown={(event) => {
                                            if (
                                                event.key === 'Enter' ||
                                                event.key === ',' ||
                                                event.key === ' '
                                            ) {
                                                event.preventDefault();
                                                addCopy();
                                            } else if (
                                                event.key === 'Backspace' &&
                                                copyText === '' &&
                                                copies.length > 0
                                            ) {
                                                setCopies((current) =>
                                                    current.slice(0, -1),
                                                );
                                            }
                                        }}
                                        onBlur={addCopy}
                                        className="h-8 min-w-[12rem] flex-1 border-0 bg-transparent px-1 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                                    />
                                </div>
                                {(copyError ??
                                    copyErrorFromServer ??
                                    errors.approver_id ??
                                    errors.approver_ids) && (
                                    <p className="mt-1 text-sm text-red-600">
                                        {copyError ??
                                            copyErrorFromServer ??
                                            errors.approver_id ??
                                            errors.approver_ids}
                                    </p>
                                )}
                                {approvers.length > 0 && (
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                        <span className="text-xs text-slate-500">
                                            Approvers:
                                        </span>
                                        {approvers.map((person) => {
                                            const on = picked.includes(
                                                person.id,
                                            );

                                            return (
                                                <button
                                                    key={person.id}
                                                    type="button"
                                                    aria-pressed={on}
                                                    disabled={
                                                        !on &&
                                                        picked.length >=
                                                            maxApprovers
                                                    }
                                                    title={person.email}
                                                    className={cn(
                                                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs',
                                                        on
                                                            ? 'border-blue-600 bg-blue-600 text-white'
                                                            : 'border-slate-300 bg-white text-slate-700 hover:border-blue-500 hover:text-blue-700',
                                                    )}
                                                    onClick={() =>
                                                        setPicked((current) =>
                                                            on
                                                                ? current.filter(
                                                                      (id) =>
                                                                          id !==
                                                                          person.id,
                                                                  )
                                                                : [
                                                                      ...current,
                                                                      person.id,
                                                                  ],
                                                        )
                                                    }
                                                >
                                                    {on ? (
                                                        <Check className="size-3" />
                                                    ) : (
                                                        <Plus className="size-3" />
                                                    )}
                                                    {person.name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                            <div>
                                <Label htmlFor="approval-message">
                                    Message
                                </Label>
                                <textarea
                                    id="approval-message"
                                    rows={4}
                                    maxLength={MESSAGE_LIMIT}
                                    value={message}
                                    onChange={(event) =>
                                        setMessage(event.target.value)
                                    }
                                    className={textareaClass}
                                />
                                <p className="mt-1 text-xs text-slate-500">
                                    {message.length} / {MESSAGE_LIMIT}
                                </p>
                                {errors.message && (
                                    <p className="mt-1 text-sm text-red-600">
                                        {errors.message}
                                    </p>
                                )}
                            </div>
                            <label className="flex items-center gap-2 text-sm text-slate-700">
                                <Checkbox
                                    checked={attachPdf}
                                    onCheckedChange={(value) =>
                                        setAttachPdf(value === true)
                                    }
                                />
                                Attach the quotation PDF to the email
                            </label>
                            {errors.status && (
                                <p className="text-sm text-red-600">
                                    {errors.status}
                                </p>
                            )}
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={
                                sending ||
                                approvers.length === 0 ||
                                (picked.length === 0 &&
                                    copies.length === 0 &&
                                    copyText.trim() === '')
                            }
                            onClick={send}
                        >
                            <Send className="size-4" />
                            {sending ? 'Sending…' : 'Send for approval'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

/**
 * Send to customer (P4): pre-filled email and message, the PDF or a new
 * 15-day link. Locks on the first click so a double click cannot send twice.
 */
export function SendToCustomerButton({
    quotationId,
    defaults,
    resend,
}: {
    quotationId: number;
    defaults: CustomerEmailDefaults;
    resend: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [to, setTo] = useState(defaults.to);
    const [message, setMessage] = useState(defaults.message);
    const [attachment, setAttachment] = useState<'pdf' | 'link'>('pdf');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [sending, setSending] = useState(false);

    const send = () => {
        if (sending) {
            return;
        }

        setSending(true);
        router.post(
            `/sales-executive/quotations/${quotationId}/email`,
            { to, message, attachment },
            {
                preserveScroll: true,
                onSuccess: () => setOpen(false),
                onError: (bag) => setErrors(bag),
                onFinish: () => setSending(false),
            },
        );
    };

    const otherError = errors.status ?? errors.items;

    return (
        <>
            <Button
                className={
                    resend
                        ? 'h-10 border-slate-300'
                        : 'h-10 bg-indigo-600 hover:bg-indigo-700'
                }
                variant={resend ? 'outline' : 'default'}
                onClick={() => {
                    setErrors({});
                    setOpen(true);
                }}
            >
                <Mail className="size-4" />
                {resend ? 'Email again' : 'Send to customer'}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>Send to customer</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            {resend
                                ? 'Emails the quotation again. Its status stays the same.'
                                : 'Emails the quotation and marks it Sent to Customer.'}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div>
                            <Label htmlFor="customer-email-to">
                                To (customer email)
                            </Label>
                            <Input
                                id="customer-email-to"
                                type="email"
                                value={to}
                                maxLength={255}
                                onChange={(event) => setTo(event.target.value)}
                                className="mt-1 h-10 border-slate-300"
                            />
                            {errors.to && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.to}
                                </p>
                            )}
                        </div>
                        <div>
                            <Label htmlFor="customer-email-message">
                                Message
                            </Label>
                            <textarea
                                id="customer-email-message"
                                rows={6}
                                maxLength={MESSAGE_LIMIT}
                                value={message}
                                onChange={(event) =>
                                    setMessage(event.target.value)
                                }
                                className={textareaClass}
                            />
                            <p className="mt-1 text-xs text-slate-500">
                                {message.length} / {MESSAGE_LIMIT}
                            </p>
                            {errors.message && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.message}
                                </p>
                            )}
                        </div>
                        <fieldset>
                            <legend className="text-sm font-medium text-slate-900">
                                Attach
                            </legend>
                            <div className="mt-2 flex flex-wrap gap-4 text-sm text-slate-700">
                                <label className="flex items-center gap-2">
                                    <input
                                        type="radio"
                                        name="customer-email-attachment"
                                        checked={attachment === 'pdf'}
                                        onChange={() => setAttachment('pdf')}
                                    />
                                    Quotation PDF
                                </label>
                                {defaults.links && (
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            name="customer-email-attachment"
                                            checked={attachment === 'link'}
                                            onChange={() =>
                                                setAttachment('link')
                                            }
                                        />
                                        Secure link (valid 15 days)
                                    </label>
                                )}
                            </div>
                            {errors.attachment && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.attachment}
                                </p>
                            )}
                        </fieldset>
                        {otherError && (
                            <p className="text-sm text-red-600">{otherError}</p>
                        )}
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            className="bg-indigo-600 hover:bg-indigo-700"
                            disabled={
                                sending ||
                                to.trim() === '' ||
                                message.trim() === ''
                            }
                            onClick={send}
                        >
                            <Send className="size-4" />
                            {sending ? 'Sending…' : 'Send email'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

const EMAIL_STATUS: Record<string, { label: string; tone: string }> = {
    queued: { label: 'Queued', tone: 'text-amber-700' },
    sent: { label: 'Sent', tone: 'text-green-700' },
    failed: { label: 'Failed', tone: 'text-red-600' },
};

/** Email history (P3.15): type, recipient, time, attachment and status. */
export function EmailHistory({ emails }: { emails: QuotationEmailRow[] }) {
    if (emails.length === 0) {
        return <p className="text-sm text-slate-500">No emails sent yet.</p>;
    }

    return (
        <ul className="space-y-2">
            {emails.map((email) => (
                <li
                    key={email.id}
                    className="rounded-lg border border-slate-100 px-3 py-2 text-xs"
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">
                            {email.kind_label}
                        </span>
                        <span
                            className={cn(
                                'font-medium',
                                EMAIL_STATUS[email.status]?.tone,
                            )}
                        >
                            {EMAIL_STATUS[email.status]?.label ?? email.status}
                        </span>
                    </div>
                    <p className="mt-1 break-all text-slate-600">
                        To {email.to}
                        {email.attachment === 'pdf'
                            ? ' · PDF attached'
                            : email.attachment === 'link'
                              ? ' · Secure link'
                              : ''}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                        {email.by ? `${email.by} · ` : ''}
                        {formatDateTime(email.at)}
                    </p>
                </li>
            ))}
        </ul>
    );
}

/** Approve, with the question from P4: "Approve {number} for {customer}, total …?" */
export function ApproveButton({
    quotationId,
    summary,
}: {
    quotationId: number;
    summary: string;
}) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    return (
        <>
            <Button
                className="h-10 bg-green-600 hover:bg-green-700"
                onClick={() => {
                    setError(null);
                    setOpen(true);
                }}
            >
                <ShieldCheck className="size-4" />
                Approve
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>Approve this quotation?</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            {summary}
                        </DialogDescription>
                    </DialogHeader>
                    {error && <p className="text-sm text-red-600">{error}</p>}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            className="bg-green-600 hover:bg-green-700"
                            disabled={busy}
                            onClick={() => {
                                setBusy(true);
                                router.post(
                                    `/sales-executive/quotations/${quotationId}/approve`,
                                    {},
                                    {
                                        preserveScroll: true,
                                        onSuccess: () => setOpen(false),
                                        onError: (bag) =>
                                            setError(
                                                Object.values(bag)[0] ?? null,
                                            ),
                                        onFinish: () => setBusy(false),
                                    },
                                );
                            }}
                        >
                            <ShieldCheck className="size-4" />
                            Approve
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

/** Return with comment (D6): back to Draft; the comment is required. */
export function ReturnWithCommentButton({
    quotationId,
}: {
    quotationId: number;
}) {
    const [open, setOpen] = useState(false);
    const [comment, setComment] = useState('');
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    return (
        <>
            <Button
                variant="outline"
                className="h-10 border-amber-300 text-amber-800 hover:text-amber-900"
                onClick={() => {
                    setErrors({});
                    setOpen(true);
                }}
            >
                <CornerUpLeft className="size-4" />
                Return with comment
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>Return with comment</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            It goes back to Draft. The salesman sees your
                            comment at the top of the quotation.
                        </DialogDescription>
                    </DialogHeader>
                    <div>
                        <Label htmlFor="return-comment">
                            What should change?
                        </Label>
                        <textarea
                            id="return-comment"
                            rows={4}
                            maxLength={MESSAGE_LIMIT}
                            value={comment}
                            onChange={(event) => setComment(event.target.value)}
                            className={textareaClass}
                        />
                        {(errors.comment || errors.status) && (
                            <p className="mt-1 text-sm text-red-600">
                                {errors.comment ?? errors.status}
                            </p>
                        )}
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            className="bg-amber-600 hover:bg-amber-700"
                            disabled={busy || comment.trim() === ''}
                            onClick={() => {
                                setBusy(true);
                                router.post(
                                    `/sales-executive/quotations/${quotationId}/return`,
                                    { comment },
                                    {
                                        preserveScroll: true,
                                        onSuccess: () => {
                                            setOpen(false);
                                            setComment('');
                                        },
                                        onError: (bag) => setErrors(bag),
                                        onFinish: () => setBusy(false),
                                    },
                                );
                            }}
                        >
                            <CornerUpLeft className="size-4" />
                            Return to draft
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

/**
 * Edit on a locked quotation (P4): Pending Approval is withdrawn, Approved
 * loses its approval, Sent gets a new revision and stays unchanged.
 */
export function UnlockEditButton({
    quotationId,
    status,
}: {
    quotationId: number;
    status: string;
}) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const revise = status === 'sent';
    const text =
        status === 'pending_approval'
            ? 'This withdraws it from approval. It becomes a draft and needs to be submitted again.'
            : status === 'approved'
              ? 'The approval is cleared. It becomes a draft and will need approval again.'
              : 'The sent version stays unchanged. A new draft revision is created with everything copied, including pictures. The secure link and the return comment are not copied.';

    return (
        <>
            <Button
                variant="outline"
                className="h-10 border-slate-300"
                onClick={() => {
                    setError(null);
                    setOpen(true);
                }}
            >
                <Pencil className="size-4" />
                {revise ? 'Edit (new revision)' : 'Edit'}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>
                            {revise
                                ? 'Create a revision?'
                                : 'Edit this quotation?'}
                        </DialogTitle>
                        <DialogDescription className="text-slate-600">
                            {text}
                        </DialogDescription>
                    </DialogHeader>
                    {error && <p className="text-sm text-red-600">{error}</p>}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={busy}
                            onClick={() => {
                                setBusy(true);
                                router.post(
                                    `/sales-executive/quotations/${quotationId}/${revise ? 'revise' : 'unlock'}`,
                                    {},
                                    {
                                        onError: (bag) =>
                                            setError(
                                                Object.values(bag)[0] ?? null,
                                            ),
                                        onFinish: () => setBusy(false),
                                    },
                                );
                            }}
                        >
                            <Pencil className="size-4" />
                            {revise ? 'Create revision' : 'Edit as draft'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

const LOCKED_TEXT: Record<string, string> = {
    pending_approval:
        'This quotation is waiting for approval and is locked. Edit withdraws it and makes it a draft again.',
    approved:
        'This quotation is approved and locked. Edit clears the approval; it will need approval again.',
    sent: 'This quotation was sent to the customer and is locked. Edit creates a new revision and keeps this version.',
    accepted:
        'This quotation was accepted by the customer and cannot be changed.',
};

/** The banners of P3.14 for the quotation page. */
export function ApprovalBanners({
    status,
    approval,
    ownApprovalBlocked,
    reviewing,
}: {
    status: string;
    approval: ApprovalInfo;
    ownApprovalBlocked: boolean;
    reviewing: boolean;
}) {
    const banners: { tone: string; icon: typeof Info; text: string }[] = [];

    if (status === 'draft' && approval.return_comment) {
        banners.push({
            tone: 'border-amber-200 bg-amber-50 text-amber-900',
            icon: MessageSquareWarning,
            text: `Returned by ${approval.returned_by ?? 'an approver'} ${formatDateTime(approval.returned_at)}: “${approval.return_comment}”`,
        });
    }

    if (status === 'pending_approval') {
        const to = approval.approver ? ` to ${approval.approver.name}` : '';
        const by = approval.submitted_by ? ` by ${approval.submitted_by}` : '';
        banners.push({
            tone: 'border-blue-200 bg-blue-50 text-blue-900',
            icon: Send,
            text: `Submitted${to}${by}${approval.submitted_at ? ` ${formatDateTime(approval.submitted_at)}` : ''}.${approval.message ? ` “${approval.message}”` : ''}`,
        });
    }

    if (status === 'approved' && approval.approved_by) {
        banners.push({
            tone: 'border-green-200 bg-green-50 text-green-900',
            icon: ShieldCheck,
            text: `Approved by ${approval.approved_by}.`,
        });
    }

    if (ownApprovalBlocked) {
        banners.push({
            tone: 'border-slate-200 bg-slate-50 text-slate-700',
            icon: Info,
            text: 'You created this quotation, so you cannot approve it.',
        });
    }

    if (!reviewing && LOCKED_TEXT[status]) {
        banners.push({
            tone: 'border-slate-200 bg-slate-50 text-slate-700',
            icon: Lock,
            text: LOCKED_TEXT[status],
        });
    }

    if (reviewing) {
        banners.push({
            tone: 'border-slate-200 bg-slate-50 text-slate-700',
            icon: Info,
            text: 'You are viewing as an approver. The quotation is read-only.',
        });
    }

    if (banners.length === 0) {
        return null;
    }

    return (
        <div className="space-y-2">
            {banners.map((banner) => (
                <div
                    key={banner.text}
                    className={cn(
                        'flex items-start gap-2 rounded-xl border px-4 py-3 text-sm whitespace-pre-line',
                        banner.tone,
                    )}
                >
                    <banner.icon className="mt-0.5 size-4 shrink-0" />
                    <span>{banner.text}</span>
                </div>
            ))}
        </div>
    );
}

/** "Original · Sent", "Rev 1 · Draft" … each opening that version (P3.15). */
export function VersionChips({
    versions,
    basePath,
}: {
    versions: QuotationVersion[];
    basePath: string;
}) {
    if (versions.length < 2) {
        return null;
    }

    return (
        <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Versions:</span>
            {versions.map((version) => (
                <Link
                    key={version.id}
                    href={`${basePath}/${version.id}`}
                    aria-current={version.current ? 'page' : undefined}
                    className={cn(
                        'rounded-full border px-2.5 py-1',
                        version.current
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 text-slate-700 hover:border-blue-400',
                    )}
                >
                    {version.revision === 0
                        ? 'Original'
                        : `Rev ${version.revision}`}{' '}
                    · {version.status_label}
                </Link>
            ))}
        </div>
    );
}
