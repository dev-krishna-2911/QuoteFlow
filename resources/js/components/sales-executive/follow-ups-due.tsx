import { Link, router } from '@inertiajs/react';
import {
    AlarmClock,
    CalendarCheck2,
    CalendarClock,
    CalendarDays,
    CheckCircle2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { SalesStatusBadge } from '@/components/sales-executive/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { formatDate } from '@/lib/format';
import { LEAD_STATUS_TONE } from '@/lib/leads';
import type { LeadStatus } from '@/lib/leads';
import { cn } from '@/lib/utils';

export type DueWhen = 'overdue' | 'today' | 'upcoming';

export type DueRow = {
    key: string;
    kind: 'lead' | 'quotation';
    id: number;
    lead_id: number | null;
    quotation_id: number | null;
    date: string;
    time: string | null;
    type: string | null;
    type_label: string | null;
    customer: string | null;
    phone: string | null;
    subject: string;
    note: string | null;
    status: string;
    status_label: string;
    owner: string | null;
    when: DueWhen;
};

export type DueCounts = Record<DueWhen, number>;

/** Today as Y-m-d in the browser's own time zone (not UTC). */
export function localToday(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');

    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const CARDS: {
    when: DueWhen;
    label: string;
    icon: typeof AlarmClock;
    tone: string;
}[] = [
    {
        when: 'overdue',
        label: 'Overdue',
        icon: AlarmClock,
        tone: 'text-red-600 bg-red-50',
    },
    {
        when: 'today',
        label: 'Today',
        icon: CalendarCheck2,
        tone: 'text-blue-600 bg-blue-50',
    },
    {
        when: 'upcoming',
        label: 'Upcoming',
        icon: CalendarDays,
        tone: 'text-slate-600 bg-slate-100',
    },
];

/**
 * P10: the leads and quotations with a follow-up still to do, as three
 * cards (Overdue, Today, Upcoming) over one table. Done and Reschedule post
 * to the lead or the quotation follow-up the row came from.
 */
export function FollowUpsDue({
    rows,
    counts,
    canRecord,
    canManageLeads,
}: {
    rows: DueRow[];
    counts: DueCounts;
    canRecord: boolean;
    canManageLeads: boolean;
}) {
    const [when, setWhen] = useState<DueWhen | 'all'>('all');
    const [moving, setMoving] = useState<DueRow | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    const shown = useMemo(
        () => (when === 'all' ? rows : rows.filter((row) => row.when === when)),
        [rows, when],
    );

    const canAct = (row: DueRow) =>
        row.kind === 'lead' ? canManageLeads : canRecord;

    const done = (row: DueRow) => {
        setBusy(row.key);
        router.post(
            row.kind === 'lead'
                ? `/sales-executive/leads/${row.id}/follow-up/done`
                : `/sales-executive/follow-ups/${row.id}/complete`,
            {},
            { preserveScroll: true, onFinish: () => setBusy(null) },
        );
    };

    return (
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
            <CardHeader className="gap-4">
                <CardTitle className="text-base text-slate-900">
                    Due follow-ups
                </CardTitle>
                <div className="grid gap-3 sm:grid-cols-3">
                    {CARDS.map((card) => {
                        const Icon = card.icon;
                        const active = when === card.when;

                        return (
                            <button
                                key={card.when}
                                type="button"
                                onClick={() =>
                                    setWhen(active ? 'all' : card.when)
                                }
                                aria-pressed={active}
                                data-due-card={card.when}
                                className={cn(
                                    'flex items-center gap-3 rounded-xl border bg-white p-4 text-left transition-colors hover:bg-slate-50',
                                    active
                                        ? 'border-blue-500 ring-2 ring-blue-500/20'
                                        : 'border-slate-200',
                                )}
                            >
                                <span
                                    className={cn(
                                        'flex size-10 items-center justify-center rounded-lg',
                                        card.tone,
                                    )}
                                >
                                    <Icon className="size-5" aria-hidden />
                                </span>
                                <span className="grid leading-tight">
                                    <span className="text-2xl font-semibold text-slate-900">
                                        {counts[card.when]}
                                    </span>
                                    <span className="text-sm text-slate-500">
                                        {card.label}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </CardHeader>
            <CardContent>
                {shown.length === 0 ? (
                    <SalesEmptyState
                        icon={CalendarClock}
                        title="Nothing due"
                        description={
                            when === 'all'
                                ? 'Set a follow-up date on a lead or record one on a quotation, and it shows here.'
                                : 'No follow-up in this group.'
                        }
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[960px] text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                    <th className="py-3 pr-3">Customer</th>
                                    <th className="py-3 pr-3">
                                        Requirement and note
                                    </th>
                                    <th className="py-3 pr-3">Status</th>
                                    <th className="py-3 pr-3">Date</th>
                                    <th className="py-3 pr-3">Salesman</th>
                                    <th className="py-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {shown.map((row) => (
                                    <tr
                                        key={row.key}
                                        data-due-row={row.key}
                                        className="border-b border-slate-100 align-top last:border-0 hover:bg-slate-50/70"
                                    >
                                        <td className="py-3 pr-3">
                                            <span className="block font-medium text-slate-900">
                                                {row.customer ?? '—'}
                                            </span>
                                            <span className="block text-xs text-slate-400">
                                                {row.phone ?? ''}
                                            </span>
                                        </td>
                                        <td className="max-w-[320px] py-3 pr-3">
                                            <span className="mb-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                                                {row.kind === 'lead'
                                                    ? 'Lead'
                                                    : `Quotation · ${row.type_label ?? 'Call'}`}
                                            </span>
                                            <p className="truncate text-slate-800">
                                                {row.subject}
                                            </p>
                                            {row.note && (
                                                <p className="truncate text-xs text-slate-500">
                                                    {row.note}
                                                </p>
                                            )}
                                        </td>
                                        <td className="py-3 pr-3">
                                            {row.kind === 'lead' ? (
                                                <span
                                                    className={cn(
                                                        'inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1',
                                                        LEAD_STATUS_TONE[
                                                            row.status as LeadStatus
                                                        ] ??
                                                            'bg-slate-100 text-slate-700 ring-slate-200',
                                                    )}
                                                >
                                                    {row.status_label}
                                                </span>
                                            ) : (
                                                <SalesStatusBadge
                                                    status={row.status}
                                                    label={row.status_label}
                                                />
                                            )}
                                        </td>
                                        <td className="py-3 pr-3">
                                            <span
                                                className={
                                                    row.when === 'overdue'
                                                        ? 'font-medium text-red-600'
                                                        : 'text-slate-700'
                                                }
                                            >
                                                {formatDate(row.date)}
                                                {row.time ? ` ${row.time}` : ''}
                                            </span>
                                            {row.when === 'overdue' && (
                                                <span className="block text-xs text-red-500">
                                                    Overdue
                                                </span>
                                            )}
                                            {row.when === 'today' && (
                                                <span className="block text-xs text-blue-600">
                                                    Today
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-3 pr-3 text-slate-700">
                                            {row.owner ?? '—'}
                                        </td>
                                        <td className="py-3">
                                            <div className="flex flex-wrap items-center justify-end gap-1">
                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="sm"
                                                    className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                                >
                                                    <Link
                                                        href={
                                                            row.kind === 'lead'
                                                                ? `/sales-executive/leads?open=${row.id}`
                                                                : `/sales-executive/quotations/${row.quotation_id}`
                                                        }
                                                    >
                                                        {row.kind === 'lead'
                                                            ? 'Open lead'
                                                            : 'Open quotation'}
                                                    </Link>
                                                </Button>
                                                {canAct(row) && (
                                                    <>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="text-slate-600"
                                                            onClick={() =>
                                                                setMoving(row)
                                                            }
                                                        >
                                                            Reschedule
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="text-green-600"
                                                            disabled={
                                                                busy === row.key
                                                            }
                                                            onClick={() =>
                                                                done(row)
                                                            }
                                                        >
                                                            <CheckCircle2 className="size-3.5" />
                                                            Done
                                                        </Button>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </CardContent>

            <RescheduleDialog
                key={moving?.key ?? 'none'}
                row={moving}
                onClose={() => setMoving(null)}
            />
        </Card>
    );
}

function RescheduleDialog({
    row,
    onClose,
}: {
    row: DueRow | null;
    onClose: () => void;
}) {
    const today = localToday();
    const [date, setDate] = useState(
        row && row.date >= today ? row.date : today,
    );
    const [time, setTime] = useState(row?.time ?? '');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);

    const save = () => {
        if (!row) {
            return;
        }

        setSaving(true);
        const options = {
            preserveScroll: true,
            onSuccess: () => onClose(),
            onError: (next: Record<string, string>) => setErrors(next),
            onFinish: () => setSaving(false),
        };

        if (row.kind === 'lead') {
            router.post(
                `/sales-executive/leads/${row.id}/follow-up`,
                { next_follow_up_at: date, note: row.note ?? '' },
                options,
            );
        } else {
            router.post(
                `/sales-executive/follow-ups/${row.id}/reschedule`,
                { follow_up_at: date, follow_up_time: time },
                options,
            );
        }
    };

    const error = errors.next_follow_up_at ?? errors.follow_up_at;

    return (
        <Dialog
            open={row !== null}
            onOpenChange={(open) => {
                if (!open) {
                    onClose();
                }
            }}
        >
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Reschedule follow-up</DialogTitle>
                    <DialogDescription>
                        {row
                            ? `${row.customer ?? 'Customer'} · ${row.subject}`
                            : ''}
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                        <Label htmlFor="reschedule-date">New date</Label>
                        <Input
                            id="reschedule-date"
                            type="date"
                            min={today}
                            value={date}
                            onChange={(event) => setDate(event.target.value)}
                            className="mt-1 h-10 border-slate-300"
                        />
                    </div>
                    {row?.kind === 'quotation' && (
                        <div>
                            <Label htmlFor="reschedule-time">
                                Time (optional)
                            </Label>
                            <Input
                                id="reschedule-time"
                                type="time"
                                value={time}
                                onChange={(event) =>
                                    setTime(event.target.value)
                                }
                                className="mt-1 h-10 border-slate-300"
                            />
                        </div>
                    )}
                </div>
                {error && <p className="text-sm text-red-600">{error}</p>}
                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        onClick={onClose}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="bg-blue-600 hover:bg-blue-700"
                        disabled={saving || date === ''}
                        onClick={save}
                    >
                        Save date
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
