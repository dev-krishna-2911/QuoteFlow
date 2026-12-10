import { Head, Link, router, useForm } from '@inertiajs/react';
import { CalendarClock, CheckCircle2, Search } from 'lucide-react';
import { useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import {
    FollowUpsDue,
    localToday,
} from '@/components/sales-executive/follow-ups-due';
import type {
    DueCounts,
    DueRow,
} from '@/components/sales-executive/follow-ups-due';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { SalesPagination } from '@/components/sales-executive/pagination';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format';

type FollowUpRow = {
    id: number;
    number: string;
    customer: string | null;
    customer_email: string | null;
    status: string;
    status_label: string;
    total: number;
    issue_date: string | null;
    valid_until: string | null;
    overdue: boolean;
    latest_follow_up: {
        id: number;
        note: string;
        follow_up_at: string | null;
        status: string;
    } | null;
};

type Paginated<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
};

export default function FollowUpsIndex({
    department,
    due,
    dueCounts,
    types,
    followUps,
    filters,
    abilities,
}: {
    department: { id: number; name: string; code: string | null };
    due: DueRow[];
    dueCounts: DueCounts;
    types: Record<string, string>;
    followUps: Paginated<FollowUpRow>;
    filters: { search: string; status: string; overdue: boolean };
    abilities: {
        record: boolean;
        updateStatus: boolean;
        leads: boolean;
        manageLeads: boolean;
    };
}) {
    const [search, setSearch] = useState(filters.search);
    const [status, setStatus] = useState(filters.status);
    const [overdue, setOverdue] = useState(filters.overdue);
    const [target, setTarget] = useState<FollowUpRow | null>(null);

    const applyFilters = (overrides: Record<string, string> = {}) => {
        router.get(
            '/sales-executive/follow-ups',
            {
                search,
                status,
                overdue: overdue ? '1' : '',
                ...overrides,
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const goToPage = (page: number) => {
        router.get(
            '/sales-executive/follow-ups',
            {
                search,
                status,
                overdue: overdue ? '1' : '',
                follow_up_page: page,
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    return (
        <>
            <Head title="Follow-ups" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Follow-ups"
                    description={`${department.name}: ${abilities.leads ? 'lead and quotation' : 'quotation'} follow-ups, and quotations awaiting a response`}
                />

                <FollowUpsDue
                    rows={due}
                    counts={dueCounts}
                    canRecord={abilities.record}
                    canManageLeads={abilities.manageLeads}
                />

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Follow-up queue
                        </CardTitle>
                        <form
                            className="flex flex-wrap items-end gap-2 pt-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                applyFilters();
                            }}
                        >
                            <div className="relative min-w-[220px] flex-1">
                                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    placeholder="Search quotation or customer"
                                    className="h-10 border-slate-300 pl-9"
                                    aria-label="Search follow-ups"
                                />
                            </div>
                            <Select
                                value={status || 'all'}
                                onValueChange={(value) => {
                                    const next = value === 'all' ? '' : value;
                                    setStatus(next);
                                    applyFilters({ status: next });
                                }}
                            >
                                <SelectTrigger
                                    className="h-10 w-[190px] border-slate-300"
                                    aria-label="Filter by quotation status"
                                >
                                    <SelectValue placeholder="All open statuses" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All open statuses
                                    </SelectItem>
                                    <SelectItem value="pending_approval">
                                        Pending approval
                                    </SelectItem>
                                    <SelectItem value="approved">
                                        Approved
                                    </SelectItem>
                                    <SelectItem value="sent">
                                        Sent to customer
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                            <Button
                                type="button"
                                variant={overdue ? 'default' : 'outline'}
                                className={
                                    overdue
                                        ? 'h-10 bg-blue-600 hover:bg-blue-700'
                                        : 'h-10 border-slate-300'
                                }
                                onClick={() => {
                                    setOverdue(!overdue);
                                    applyFilters({
                                        overdue: !overdue ? '1' : '',
                                    });
                                }}
                                aria-pressed={overdue}
                            >
                                <CalendarClock className="size-4" />
                                Overdue only
                            </Button>
                            <Button
                                type="submit"
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                            >
                                Search
                            </Button>
                        </form>
                    </CardHeader>
                    <CardContent>
                        {followUps.data.length === 0 ? (
                            <SalesEmptyState
                                icon={CalendarClock}
                                title="Nothing to follow up"
                                description={
                                    filters.search || filters.status || overdue
                                        ? 'No quotation matches the current follow-up filters.'
                                        : 'Approved and sent quotations will appear here until they are accepted, rejected or expire.'
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[900px] text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-3 pr-3">
                                                Quotation
                                            </th>
                                            <th className="py-3 pr-3">
                                                Customer
                                            </th>
                                            <th className="py-3 pr-3 text-right">
                                                Amount
                                            </th>
                                            <th className="py-3 pr-3">
                                                Status
                                            </th>
                                            <th className="py-3 pr-3">
                                                Valid until
                                            </th>
                                            <th className="py-3 pr-3">
                                                Latest follow-up
                                            </th>
                                            <th className="py-3 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {followUps.data.map((row) => (
                                            <tr
                                                key={row.id}
                                                className="border-b border-slate-100 align-top last:border-0 hover:bg-slate-50/70"
                                            >
                                                <td className="py-3 pr-3">
                                                    <Link
                                                        href={`/sales-executive/quotations/${row.id}`}
                                                        className="font-medium text-slate-900 hover:text-blue-600"
                                                    >
                                                        {row.number}
                                                    </Link>
                                                    <span className="block text-xs text-slate-400">
                                                        Issued{' '}
                                                        {formatDate(
                                                            row.issue_date,
                                                        )}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-3">
                                                    <span className="block text-slate-800">
                                                        {row.customer ?? '—'}
                                                    </span>
                                                    <span className="block text-xs text-slate-400">
                                                        {row.customer_email ??
                                                            ''}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-3 text-right font-medium text-slate-900">
                                                    {formatCurrency(row.total)}
                                                </td>
                                                <td className="py-3 pr-3">
                                                    <SalesStatusBadge
                                                        status={row.status}
                                                        label={row.status_label}
                                                    />
                                                </td>
                                                <td className="py-3 pr-3">
                                                    <span
                                                        className={
                                                            row.overdue
                                                                ? 'font-medium text-red-600'
                                                                : 'text-slate-600'
                                                        }
                                                    >
                                                        {formatDate(
                                                            row.valid_until,
                                                        )}
                                                    </span>
                                                    {row.overdue && (
                                                        <span className="block text-xs text-red-500">
                                                            Overdue
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="max-w-[240px] py-3 pr-3">
                                                    {row.latest_follow_up ? (
                                                        <>
                                                            <p className="truncate text-slate-700">
                                                                {
                                                                    row
                                                                        .latest_follow_up
                                                                        .note
                                                                }
                                                            </p>
                                                            <p className="text-xs text-slate-400">
                                                                {formatDateTime(
                                                                    row
                                                                        .latest_follow_up
                                                                        .follow_up_at,
                                                                )}{' '}
                                                                ·{' '}
                                                                {
                                                                    row
                                                                        .latest_follow_up
                                                                        .status
                                                                }
                                                            </p>
                                                        </>
                                                    ) : (
                                                        <span className="text-xs text-slate-400">
                                                            No follow-up yet
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-3">
                                                    <div className="flex flex-wrap items-center justify-end gap-1">
                                                        <Button
                                                            asChild
                                                            variant="ghost"
                                                            size="sm"
                                                            className="text-slate-600"
                                                        >
                                                            <Link
                                                                href={`/sales-executive/quotations/${row.id}`}
                                                            >
                                                                View
                                                            </Link>
                                                        </Button>
                                                        {abilities.record && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                className="border-slate-300"
                                                                onClick={() =>
                                                                    setTarget(
                                                                        row,
                                                                    )
                                                                }
                                                            >
                                                                Record
                                                            </Button>
                                                        )}
                                                        {abilities.record &&
                                                            row.latest_follow_up &&
                                                            row.latest_follow_up
                                                                .status ===
                                                                'pending' && (
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className="text-green-600"
                                                                    onClick={() =>
                                                                        router.post(
                                                                            `/sales-executive/follow-ups/${row.latest_follow_up?.id}/complete`,
                                                                            {},
                                                                            {
                                                                                preserveScroll: true,
                                                                            },
                                                                        )
                                                                    }
                                                                >
                                                                    <CheckCircle2 className="size-3.5" />
                                                                    Done
                                                                </Button>
                                                            )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="mt-4">
                            <SalesPagination
                                page={followUps.current_page}
                                lastPage={followUps.last_page}
                                total={followUps.total}
                                onPageChange={goToPage}
                            />
                        </div>
                    </CardContent>
                </Card>
            </div>

            <RecordFollowUpDialog
                key={target?.id ?? 'none'}
                quotation={target}
                onOpenChange={(open) => {
                    if (!open) {
                        setTarget(null);
                    }
                }}
                canUpdateStatus={abilities.updateStatus}
                types={types}
            />
        </>
    );
}

function RecordFollowUpDialog({
    quotation,
    onOpenChange,
    canUpdateStatus,
    types,
}: {
    quotation: FollowUpRow | null;
    onOpenChange: (open: boolean) => void;
    canUpdateStatus: boolean;
    types: Record<string, string>;
}) {
    const form = useForm({
        quotation_id: quotation?.id ?? 0,
        note: '',
        type: 'call',
        follow_up_at: localToday(),
        follow_up_time: '',
        status: '',
    });

    const submit = () => {
        form.post('/sales-executive/follow-ups', {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onOpenChange(false);
            },
        });
    };

    return (
        <Dialog open={quotation !== null} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>
                        Record follow-up
                        {quotation ? ` · ${quotation.number}` : ''}
                    </DialogTitle>
                    <DialogDescription>
                        Add a note and schedule the next contact. Status changes
                        are validated against the quotation workflow.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-3">
                    <div>
                        <Label htmlFor="follow-up-note">Note</Label>
                        <textarea
                            id="follow-up-note"
                            rows={3}
                            value={form.data.note}
                            onChange={(event) =>
                                form.setData('note', event.target.value)
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
                            placeholder="What was discussed? What happens next?"
                        />
                        {form.errors.note && (
                            <p className="mt-1 text-sm text-red-600">
                                {form.errors.note}
                            </p>
                        )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                            <Label htmlFor="follow-up-type">Type</Label>
                            <Select
                                value={form.data.type}
                                onValueChange={(value) =>
                                    form.setData('type', value)
                                }
                            >
                                <SelectTrigger
                                    id="follow-up-type"
                                    className="mt-1 h-10 border-slate-300"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {Object.entries(types).map(
                                        ([value, label]) => (
                                            <SelectItem
                                                key={value}
                                                value={value}
                                            >
                                                {label}
                                            </SelectItem>
                                        ),
                                    )}
                                </SelectContent>
                            </Select>
                        </div>
                        <div>
                            <Label htmlFor="follow-up-date">
                                Follow-up date
                            </Label>
                            <Input
                                id="follow-up-date"
                                type="date"
                                value={form.data.follow_up_at}
                                onChange={(event) =>
                                    form.setData(
                                        'follow_up_at',
                                        event.target.value,
                                    )
                                }
                                className="mt-1 h-10 border-slate-300"
                            />
                        </div>
                        <div>
                            <Label htmlFor="follow-up-time">
                                Time (optional)
                            </Label>
                            <Input
                                id="follow-up-time"
                                type="time"
                                value={form.data.follow_up_time}
                                onChange={(event) =>
                                    form.setData(
                                        'follow_up_time',
                                        event.target.value,
                                    )
                                }
                                className="mt-1 h-10 border-slate-300"
                            />
                        </div>
                        {(form.errors.follow_up_at ||
                            form.errors.follow_up_time ||
                            form.errors.type) && (
                            <p className="text-sm text-red-600 sm:col-span-3">
                                {form.errors.follow_up_at ??
                                    form.errors.follow_up_time ??
                                    form.errors.type}
                            </p>
                        )}
                    </div>
                    {canUpdateStatus && (
                        <div>
                            <Label htmlFor="follow-up-status">
                                Update quotation status (optional)
                            </Label>
                            <Select
                                value={form.data.status || 'none'}
                                onValueChange={(value) =>
                                    form.setData(
                                        'status',
                                        value === 'none' ? '' : value,
                                    )
                                }
                            >
                                <SelectTrigger
                                    id="follow-up-status"
                                    className="mt-1 h-10 border-slate-300"
                                >
                                    <SelectValue placeholder="Keep current status" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">
                                        Keep current status
                                    </SelectItem>
                                    {quotation?.status === 'draft' && (
                                        <SelectItem value="pending_approval">
                                            Submit for approval
                                        </SelectItem>
                                    )}
                                    {quotation?.status === 'approved' && (
                                        <SelectItem value="sent">
                                            Mark as sent
                                        </SelectItem>
                                    )}
                                    {quotation?.status === 'sent' && (
                                        <SelectItem value="accepted">
                                            Mark as accepted
                                        </SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                            {form.errors.status && (
                                <p className="mt-1 text-sm text-red-600">
                                    {form.errors.status}
                                </p>
                            )}
                        </div>
                    )}
                </div>
                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        className="border-slate-300"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="bg-blue-600 hover:bg-blue-700"
                        disabled={form.processing}
                        onClick={submit}
                    >
                        Save follow-up
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
