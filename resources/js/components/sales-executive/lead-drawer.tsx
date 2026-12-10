import { Link, router } from '@inertiajs/react';
import {
    CalendarClock,
    CheckCircle2,
    FilePlus2,
    FileText,
    Loader2,
    MessageSquare,
    Phone,
    Mail,
    RotateCcw,
    Trophy,
    XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { formatDate, formatDateTime } from '@/lib/format';
import { LEAD_STATUS_TONE, requirementChips } from '@/lib/leads';
import type { LeadAbilities, LeadDetail, LeadOptions } from '@/lib/leads';

const textareaClass =
    'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30';

const ACTIVITY_ICON: Record<string, typeof Phone> = {
    call: Phone,
    email: Mail,
    note: MessageSquare,
    follow_up: CalendarClock,
    quotation: FileText,
    status: CheckCircle2,
};

/**
 * The lead drawer (P9): status and source, customer, requirement with the
 * fields found in it, the actions, follow-up, quotations and activity.
 */
export function LeadDrawer({
    leadId,
    onClose,
    options,
    abilities,
}: {
    leadId: number | null;
    onClose: () => void;
    options: LeadOptions;
    abilities: LeadAbilities;
}) {
    const [lead, setLead] = useState<LeadDetail | null>(null);
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [lostOpen, setLostOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [followDate, setFollowDate] = useState('');
    const [followNote, setFollowNote] = useState('');
    const [activityType, setActivityType] = useState('call');
    const [activityBody, setActivityBody] = useState('');

    const load = useCallback(async (id: number) => {
        setFailed(false);

        try {
            const response = await fetch(`/sales-executive/leads/${id}/json`, {
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
            });

            if (!response.ok) {
                throw new Error();
            }

            const body = (await response.json()) as { lead: LeadDetail };
            setLead(body.lead);
            setFollowDate(body.lead.next_follow_up_at ?? '');
            setFollowNote(body.lead.follow_up_note ?? '');
        } catch {
            setFailed(true);
        }
    }, []);

    useEffect(() => {
        setLead(null);
        setErrors({});
        setLostOpen(false);
        setReason('');
        setActivityBody('');

        if (leadId !== null) {
            void load(leadId);
        }
    }, [leadId, load]);

    const post = (
        path: string,
        data: Record<string, string>,
        done?: () => void,
    ) => {
        if (leadId === null) {
            return;
        }

        setBusy(true);
        setErrors({});
        router.post(`/sales-executive/leads/${leadId}${path}`, data, {
            preserveScroll: true,
            preserveState: true,
            onError: (problems) => setErrors(problems),
            onSuccess: () => {
                done?.();
                void load(leadId);
            },
            onFinish: () => setBusy(false),
        });
    };

    const latest = lead?.quotations[lead.quotations.length - 1];
    const closed = lead?.status === 'won' || lead?.status === 'lost';

    return (
        <Sheet
            open={leadId !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <SheetContent className="w-full overflow-y-auto border-slate-200 bg-white text-slate-900 sm:max-w-xl">
                <SheetHeader>
                    <SheetTitle className="text-slate-900">
                        {lead
                            ? lead.customer.company || lead.customer.name
                            : 'Lead'}
                    </SheetTitle>
                    <SheetDescription className="text-slate-600">
                        {lead
                            ? `Saved ${formatDate(lead.created_at)}${lead.created_by ? ` by ${lead.created_by}` : ''} · salesman ${lead.owner ?? 'none'}`
                            : 'Loading the lead…'}
                    </SheetDescription>
                </SheetHeader>

                {failed && (
                    <p className="px-4 text-sm text-red-600">
                        This lead could not be opened.
                    </p>
                )}
                {!lead && !failed && (
                    <p className="flex items-center gap-2 px-4 text-sm text-slate-500">
                        <Loader2 className="size-4 animate-spin" /> Loading…
                    </p>
                )}

                {lead && (
                    <div className="space-y-5 px-4 pb-6 text-sm">
                        <div className="flex flex-wrap gap-2">
                            <span
                                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${LEAD_STATUS_TONE[lead.status]}`}
                            >
                                {options.statuses[lead.status]}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                                {options.sources[lead.source] ?? lead.source}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                                {options.priorities[lead.priority] ??
                                    lead.priority}{' '}
                                priority
                            </span>
                        </div>
                        {lead.status === 'lost' && lead.lost_reason && (
                            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">
                                Lost: {lead.lost_reason}
                            </p>
                        )}

                        <section className="rounded-xl border border-slate-200 p-3">
                            <p className="font-semibold text-slate-900">
                                {lead.customer.name}
                                {lead.customer.company
                                    ? ` · ${lead.customer.company}`
                                    : ''}
                            </p>
                            <p className="text-slate-600">
                                {[
                                    lead.customer.phone,
                                    lead.customer.email,
                                    [lead.customer.city, lead.customer.country]
                                        .filter(Boolean)
                                        .join(', '),
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </p>
                        </section>

                        <section>
                            <h3 className="font-semibold text-slate-900">
                                Requirement
                            </h3>
                            <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 whitespace-pre-wrap text-slate-700">
                                {lead.requirement}
                            </p>
                            {requirementChips(lead.points).length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {requirementChips(lead.points).map(
                                        (chip) => (
                                            <span
                                                key={chip}
                                                className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800"
                                            >
                                                {chip}
                                            </span>
                                        ),
                                    )}
                                </div>
                            )}
                        </section>

                        <div className="flex flex-wrap gap-2">
                            {lead.status === 'new' &&
                                abilities.createQuotation && (
                                    <Button
                                        asChild
                                        size="sm"
                                        className="bg-blue-600 text-white hover:bg-blue-700"
                                    >
                                        <Link
                                            href={`/sales-executive/quotations/create?lead=${lead.id}`}
                                        >
                                            <FilePlus2 className="size-4" />
                                            Create quotation
                                        </Link>
                                    </Button>
                                )}
                            {latest && (
                                <Button
                                    asChild
                                    size="sm"
                                    variant="outline"
                                    className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                >
                                    <Link
                                        href={`/sales-executive/quotations/${latest.id}`}
                                    >
                                        <FileText className="size-4" />
                                        Open latest quotation
                                    </Link>
                                </Button>
                            )}
                            {abilities.manage && !closed && (
                                <>
                                    {lead.status !== 'follow_up' && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={busy}
                                            className="border-amber-300 bg-white text-amber-800 hover:bg-slate-50"
                                            onClick={() =>
                                                post('/status', {
                                                    status: 'follow_up',
                                                })
                                            }
                                        >
                                            <CalendarClock className="size-4" />
                                            Follow-up
                                        </Button>
                                    )}
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={busy}
                                        className="border-emerald-300 bg-white text-emerald-700 hover:bg-slate-50"
                                        onClick={() =>
                                            post('/status', { status: 'won' })
                                        }
                                    >
                                        <Trophy className="size-4" />
                                        Won
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={busy}
                                        className="border-red-300 bg-white text-red-700 hover:bg-slate-50"
                                        onClick={() => setLostOpen(true)}
                                    >
                                        <XCircle className="size-4" />
                                        Lost
                                    </Button>
                                </>
                            )}
                            {abilities.manage && closed && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busy}
                                    className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                    onClick={() =>
                                        post('/status', { status: 'reopen' })
                                    }
                                >
                                    <RotateCcw className="size-4" />
                                    Reopen
                                </Button>
                            )}
                        </div>

                        {lostOpen && (
                            <div className="rounded-xl border border-red-200 bg-red-50/60 p-3">
                                <label
                                    htmlFor="lead-lost-reason"
                                    className="font-medium text-slate-800"
                                >
                                    Why was this lead lost?
                                </label>
                                <Input
                                    id="lead-lost-reason"
                                    value={reason}
                                    maxLength={300}
                                    placeholder="Price too high, bought elsewhere"
                                    onChange={(event) =>
                                        setReason(event.target.value)
                                    }
                                    className="mt-1 h-9 border-slate-300 bg-white text-slate-900"
                                />
                                {errors.reason && (
                                    <p className="mt-1 text-red-600">
                                        {errors.reason}
                                    </p>
                                )}
                                <div className="mt-2 flex gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={busy}
                                        className="bg-red-600 text-white hover:bg-red-700"
                                        onClick={() =>
                                            post(
                                                '/status',
                                                { status: 'lost', reason },
                                                () => setLostOpen(false),
                                            )
                                        }
                                    >
                                        Mark lost
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="text-slate-600"
                                        onClick={() => setLostOpen(false)}
                                    >
                                        Cancel
                                    </Button>
                                </div>
                            </div>
                        )}

                        <section className="rounded-xl border border-slate-200 p-3">
                            <h3 className="font-semibold text-slate-900">
                                Follow-up
                            </h3>
                            {lead.next_follow_up_at && (
                                <p
                                    className={`mt-1 ${lead.overdue ? 'font-medium text-amber-700' : 'text-slate-600'}`}
                                >
                                    {lead.overdue ? 'Overdue · ' : 'Next: '}
                                    {formatDate(lead.next_follow_up_at)}
                                    {lead.follow_up_note
                                        ? ` · ${lead.follow_up_note}`
                                        : ''}
                                </p>
                            )}
                            {abilities.manage && (
                                <>
                                    <div className="mt-2 grid gap-2 sm:grid-cols-[160px_1fr]">
                                        <Input
                                            type="date"
                                            aria-label="Next follow-up date"
                                            value={followDate}
                                            onChange={(event) =>
                                                setFollowDate(
                                                    event.target.value,
                                                )
                                            }
                                            className="h-9 border-slate-300 bg-white text-slate-900"
                                        />
                                        <Input
                                            aria-label="Follow-up note"
                                            value={followNote}
                                            maxLength={500}
                                            placeholder="Note"
                                            onChange={(event) =>
                                                setFollowNote(
                                                    event.target.value,
                                                )
                                            }
                                            className="h-9 border-slate-300 bg-white text-slate-900"
                                        />
                                    </div>
                                    {errors.next_follow_up_at && (
                                        <p className="mt-1 text-red-600">
                                            {errors.next_follow_up_at}
                                        </p>
                                    )}
                                    <div className="mt-2 flex gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={busy || followDate === ''}
                                            className="bg-blue-600 text-white hover:bg-blue-700"
                                            onClick={() =>
                                                post('/follow-up', {
                                                    next_follow_up_at:
                                                        followDate,
                                                    note: followNote,
                                                })
                                            }
                                        >
                                            Save follow-up
                                        </Button>
                                        {lead.next_follow_up_at && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                disabled={busy}
                                                className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                                onClick={() =>
                                                    post('/follow-up/done', {})
                                                }
                                            >
                                                Mark done
                                            </Button>
                                        )}
                                    </div>
                                </>
                            )}
                        </section>

                        <section>
                            <h3 className="font-semibold text-slate-900">
                                Quotations
                            </h3>
                            {lead.quotations.length === 0 ? (
                                <p className="mt-1 text-slate-500">
                                    No quotation yet.
                                </p>
                            ) : (
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                    {lead.quotations.map((quotation) => (
                                        <Link
                                            key={quotation.id}
                                            href={`/sales-executive/quotations/${quotation.id}`}
                                            className="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                        >
                                            {quotation.number} ·{' '}
                                            {quotation.status_label}
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </section>

                        <section>
                            <h3 className="font-semibold text-slate-900">
                                Activity
                            </h3>
                            {abilities.manage && (
                                <div className="mt-2 rounded-xl border border-slate-200 p-3">
                                    <div className="flex gap-1.5">
                                        {(
                                            ['call', 'email', 'note'] as const
                                        ).map((type) => (
                                            <button
                                                key={type}
                                                type="button"
                                                aria-pressed={
                                                    activityType === type
                                                }
                                                onClick={() =>
                                                    setActivityType(type)
                                                }
                                                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                                    activityType === type
                                                        ? 'bg-slate-900 text-white'
                                                        : 'bg-slate-100 text-slate-700'
                                                }`}
                                            >
                                                {type === 'call'
                                                    ? 'Call'
                                                    : type === 'email'
                                                      ? 'Email'
                                                      : 'Note'}
                                            </button>
                                        ))}
                                    </div>
                                    <textarea
                                        aria-label="What happened?"
                                        rows={2}
                                        maxLength={1000}
                                        value={activityBody}
                                        placeholder="What happened?"
                                        onChange={(event) =>
                                            setActivityBody(event.target.value)
                                        }
                                        className={textareaClass}
                                    />
                                    {errors.body && (
                                        <p className="text-red-600">
                                            {errors.body}
                                        </p>
                                    )}
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={
                                            busy || activityBody.trim() === ''
                                        }
                                        className="mt-2 bg-slate-900 text-white hover:bg-slate-800"
                                        onClick={() =>
                                            post(
                                                '/activities',
                                                {
                                                    type: activityType,
                                                    body: activityBody,
                                                },
                                                () => setActivityBody(''),
                                            )
                                        }
                                    >
                                        Add
                                    </Button>
                                </div>
                            )}
                            <ol className="mt-3 space-y-3 border-l border-slate-200 pl-4">
                                {lead.activities.map((activity) => {
                                    const Icon =
                                        ACTIVITY_ICON[activity.type] ??
                                        MessageSquare;

                                    return (
                                        <li
                                            key={activity.id}
                                            className="relative"
                                        >
                                            <span className="absolute top-0.5 -left-[25px] grid size-4 place-items-center rounded-full bg-white text-slate-500">
                                                <Icon className="size-3.5" />
                                            </span>
                                            <p className="whitespace-pre-wrap text-slate-800">
                                                {activity.body}
                                            </p>
                                            <p className="text-xs text-slate-500">
                                                {formatDateTime(activity.at)}
                                                {activity.by
                                                    ? ` · ${activity.by}`
                                                    : ''}
                                            </p>
                                        </li>
                                    );
                                })}
                            </ol>
                        </section>
                    </div>
                )}
            </SheetContent>
        </Sheet>
    );
}
