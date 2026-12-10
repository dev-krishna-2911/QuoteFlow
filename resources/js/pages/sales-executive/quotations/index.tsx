import { Head, Link, router } from '@inertiajs/react';
import { HandEditedChip } from '@/components/sales-executive/hand-text';
import {
    ArrowDownUp,
    Copy,
    FilePlus2,
    FileText,
    MoreHorizontal,
    Search,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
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
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatDate, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

type QuotationRow = {
    id: number;
    number: string;
    title: string | null;
    customer: string | null;
    customer_company: string | null;
    created_by: string | null;
    issue_date: string;
    valid_until: string | null;
    expired: boolean;
    total: number;
    currency: string;
    status: string;
    status_label: string;
    hand_edited?: boolean;
    updated_at: string | null;
    actions: { edit: boolean; duplicate: boolean; delete: boolean };
};

type Filters = {
    search: string;
    status: string;
    owner: string;
    from: string;
    to: string;
    sort: string;
    direction: string;
};

const LIST_URL = '/sales-executive/quotations';

const statusChips = [
    { value: '', label: 'All' },
    { value: 'draft', label: 'Draft' },
    { value: 'pending_approval', label: 'Pending Approval' },
    { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'sent', label: 'Sent' },
    { value: 'accepted', label: 'Accepted' },
    { value: 'expired', label: 'Expired' },
];

const sortOptions = [
    { value: 'updated', label: 'Last updated' },
    { value: 'created', label: 'Date created' },
    { value: 'issue_date', label: 'Issue date' },
    { value: 'valid_until', label: 'Valid until' },
    { value: 'number', label: 'Number' },
    { value: 'total', label: 'Amount' },
    { value: 'status', label: 'Status' },
];

export default function ManageQuotations({
    quotations,
    counts,
    totalCount,
    filters,
    drafts,
    abilities,
}: {
    quotations: {
        data: QuotationRow[];
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
    };
    counts: Record<string, number>;
    totalCount: number;
    filters: Filters;
    drafts: { deletable: number; others: number };
    abilities: { createQuotation: boolean; deleteDrafts: boolean };
}) {
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const deleteDrafts = () => {
        router.post(
            '/sales-executive/quotations/delete-drafts',
            {
                expected: drafts.deletable,
                search: filters.search,
                status: filters.status,
                owner: filters.owner,
                from: filters.from,
                to: filters.to,
            },
            {
                preserveScroll: true,
                onStart: () => setDeleting(true),
                onFinish: () => setDeleting(false),
                onError: (errors) =>
                    setDeleteError(
                        errors.expected ??
                            'The drafts could not be deleted. Try again.',
                    ),
                onSuccess: () => setDeleteOpen(false),
            },
        );
    };
    const [search, setSearch] = useState(filters.search);
    const [from, setFrom] = useState(filters.from);
    const [to, setTo] = useState(filters.to);

    const visit = (changes: Partial<Filters> & { page?: number }) => {
        const next = { ...filters, search, from, to, ...changes };
        const query: Record<string, string | number> = {};

        (Object.keys(next) as (keyof typeof next)[]).forEach((key) => {
            const value = next[key];

            if (value !== '' && value !== undefined && value !== null) {
                query[key] = value;
            }
        });

        if (query.owner === 'all') {
            delete query.owner;
        }

        if (query.sort === 'updated' && query.direction === 'desc') {
            delete query.sort;
            delete query.direction;
        }

        router.get(LIST_URL, query, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const reset = () => {
        setSearch('');
        setFrom('');
        setTo('');
        router.get(LIST_URL, {}, { preserveScroll: true, replace: true });
    };

    const filtered =
        filters.search !== '' ||
        filters.status !== '' ||
        filters.owner === 'mine' ||
        filters.from !== '' ||
        filters.to !== '';

    return (
        <>
            <Head title="Manage Quotations" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Manage Quotations"
                    description="Every quotation in your department, with the customers and products they use."
                    actions={
                        abilities.createQuotation ? (
                            <Button
                                asChild
                                className="bg-blue-600 hover:bg-blue-700"
                            >
                                <Link href="/sales-executive/quotations/create">
                                    <FilePlus2 className="size-4" />
                                    Create Quotation
                                </Link>
                            </Button>
                        ) : undefined
                    }
                />

                <SalesManageTabs />

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardHeader className="gap-4">
                        <div>
                            <CardTitle className="text-base text-slate-900">
                                Quotations
                            </CardTitle>
                            <p className="text-sm text-slate-500">
                                Search by number, title or customer, then narrow
                                by status, owner and issue date.
                            </p>
                        </div>

                        <div
                            className="flex flex-wrap gap-2"
                            role="group"
                            aria-label="Filter by status"
                        >
                            {statusChips.map((chip) => {
                                const active = filters.status === chip.value;
                                const count =
                                    chip.value === ''
                                        ? totalCount
                                        : (counts[chip.value] ?? 0);

                                return (
                                    <button
                                        key={chip.value || 'all'}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() =>
                                            visit({
                                                status: chip.value,
                                                page: undefined,
                                            })
                                        }
                                        className={cn(
                                            'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                                            active
                                                ? 'border-blue-600 bg-blue-600 text-white'
                                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900',
                                        )}
                                    >
                                        {chip.label}
                                        <span
                                            className={cn(
                                                'tabular-nums',
                                                active
                                                    ? 'text-blue-100'
                                                    : 'text-slate-400',
                                            )}
                                        >
                                            {count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        <form
                            className="flex flex-wrap items-end gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                visit({ page: undefined });
                            }}
                        >
                            <div className="relative min-w-[220px] flex-1">
                                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    placeholder="Search number, title or customer"
                                    className="h-10 border-slate-300 pl-9 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                                    aria-label="Search quotations"
                                />
                            </div>
                            <Select
                                value={filters.owner}
                                onValueChange={(value) =>
                                    visit({ owner: value })
                                }
                            >
                                <SelectTrigger
                                    className="h-10 w-[170px] border-slate-300"
                                    aria-label="Filter by owner"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        Whole department
                                    </SelectItem>
                                    <SelectItem value="mine">
                                        Created by me
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                            <Input
                                type="date"
                                value={from}
                                onChange={(event) => {
                                    setFrom(event.target.value);
                                    visit({ from: event.target.value });
                                }}
                                className="h-10 w-[150px] border-slate-300"
                                aria-label="Issued from"
                            />
                            <Input
                                type="date"
                                value={to}
                                onChange={(event) => {
                                    setTo(event.target.value);
                                    visit({ to: event.target.value });
                                }}
                                className="h-10 w-[150px] border-slate-300"
                                aria-label="Issued to"
                            />
                            <Select
                                value={filters.sort}
                                onValueChange={(value) =>
                                    visit({ sort: value })
                                }
                            >
                                <SelectTrigger
                                    className="h-10 w-[160px] border-slate-300"
                                    aria-label="Sort by"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {sortOptions.map((option) => (
                                        <SelectItem
                                            key={option.value}
                                            value={option.value}
                                        >
                                            {option.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-10 border-slate-300"
                                onClick={() =>
                                    visit({
                                        direction:
                                            filters.direction === 'asc'
                                                ? 'desc'
                                                : 'asc',
                                    })
                                }
                                aria-label={
                                    filters.direction === 'asc'
                                        ? 'Sorted ascending; switch to descending'
                                        : 'Sorted descending; switch to ascending'
                                }
                            >
                                <ArrowDownUp className="size-4" />
                                {filters.direction === 'asc'
                                    ? 'Ascending'
                                    : 'Descending'}
                            </Button>
                            <Button
                                type="submit"
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                            >
                                Search
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-10 border-slate-300"
                                onClick={reset}
                            >
                                Reset
                            </Button>
                            {abilities.deleteDrafts && drafts.deletable > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-10 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 sm:ml-auto"
                                    onClick={() => {
                                        setDeleteError(null);
                                        setDeleteOpen(true);
                                    }}
                                >
                                    <Trash2 className="size-4" />
                                    Delete all drafts ({drafts.deletable})
                                </Button>
                            )}
                        </form>
                        <Dialog
                            open={deleteOpen}
                            onOpenChange={(open) =>
                                !deleting && setDeleteOpen(open)
                            }
                        >
                            <DialogContent className="sm:max-w-md">
                                <DialogHeader>
                                    <DialogTitle>
                                        Delete {drafts.deletable} draft
                                        {drafts.deletable === 1 ? '' : 's'}?
                                    </DialogTitle>
                                    <DialogDescription>
                                        Every draft quotation{' '}
                                        {filtered
                                            ? 'matching the current search and filters'
                                            : 'in this list'}{' '}
                                        is deleted at once. This cannot be
                                        undone.
                                    </DialogDescription>
                                </DialogHeader>
                                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                                    {drafts.others > 0 && (
                                        <li>
                                            {drafts.others} of them{' '}
                                            {drafts.others === 1
                                                ? 'was'
                                                : 'were'}{' '}
                                            made by others in your department.
                                            Choose &quot;Created by me&quot;
                                            first to delete just yours.
                                        </li>
                                    )}
                                    <li>
                                        Pending approval, approved, sent,
                                        accepted and rejected quotations are
                                        kept: only drafts can be deleted.
                                    </li>
                                </ul>
                                {deleteError && (
                                    <p
                                        role="alert"
                                        className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                                    >
                                        {deleteError}
                                    </p>
                                )}
                                <DialogFooter>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={deleting}
                                        onClick={() => setDeleteOpen(false)}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        type="button"
                                        disabled={deleting}
                                        onClick={deleteDrafts}
                                        className="bg-red-600 text-white hover:bg-red-700"
                                    >
                                        <Trash2 className="size-4" />
                                        {deleting
                                            ? 'Deleting…'
                                            : `Delete ${drafts.deletable} draft${drafts.deletable === 1 ? '' : 's'}`}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    </CardHeader>
                    <CardContent>
                        {quotations.data.length === 0 ? (
                            <SalesEmptyState
                                icon={FileText}
                                title="No quotations found"
                                description={
                                    filtered
                                        ? 'No quotation matches these filters. Try Reset.'
                                        : 'Your department has no quotations yet.'
                                }
                                action={
                                    !filtered && abilities.createQuotation ? (
                                        <Button
                                            asChild
                                            className="bg-blue-600 hover:bg-blue-700"
                                        >
                                            <Link href="/sales-executive/quotations/create">
                                                <FilePlus2 className="size-4" />
                                                Create Quotation
                                            </Link>
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[960px] text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-3 pr-3">
                                                Number
                                            </th>
                                            <th className="min-w-[200px] py-3 pr-3">
                                                Customer
                                            </th>
                                            <th className="py-3 pr-3">
                                                Created by
                                            </th>
                                            <th className="py-3 pr-3">
                                                Issued / valid until
                                            </th>
                                            <th className="py-3 pr-3 text-right">
                                                Amount
                                            </th>
                                            <th className="py-3 pr-3">
                                                Status
                                            </th>
                                            <th className="py-3 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {quotations.data.map((row) => (
                                            <QuotationTableRow
                                                key={row.id}
                                                row={row}
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="mt-4">
                            <SalesPagination
                                page={quotations.current_page}
                                lastPage={quotations.last_page}
                                total={quotations.total}
                                onPageChange={(page) => visit({ page })}
                            />
                        </div>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}

function QuotationTableRow({ row }: { row: QuotationRow }) {
    const href = `/sales-executive/quotations/${row.id}`;

    return (
        <tr className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
            <td className="py-3 pr-3">
                <Link
                    href={href}
                    className="font-medium whitespace-nowrap text-slate-900 hover:text-blue-600"
                >
                    {row.number}
                </Link>
                {row.title && (
                    <span className="block max-w-[220px] truncate text-xs text-slate-500">
                        {row.title}
                    </span>
                )}
            </td>
            <td className="py-3 pr-3">
                <span className="block text-slate-800">
                    {row.customer ?? '—'}
                </span>
                {row.customer_company && (
                    <span className="block text-xs text-slate-400">
                        {row.customer_company}
                    </span>
                )}
            </td>
            <td className="py-3 pr-3 text-slate-600">
                {row.created_by ?? '—'}
            </td>
            <td className="py-3 pr-3 whitespace-nowrap">
                <span className="block text-slate-700">
                    {formatDate(row.issue_date)}
                </span>
                <span
                    className={
                        row.expired
                            ? 'block text-xs font-medium text-red-600'
                            : 'block text-xs text-slate-400'
                    }
                >
                    {row.valid_until
                        ? `${row.expired ? 'Expired' : 'Valid until'} ${formatDate(row.valid_until)}`
                        : 'No expiry date'}
                </span>
            </td>
            <td className="py-3 pr-3 text-right font-medium whitespace-nowrap text-slate-900 tabular-nums">
                {formatMoney(row.total, row.currency)}
            </td>
            <td className="py-3 pr-3">
                <SalesStatusBadge
                    status={row.status}
                    label={row.status_label}
                />
                {row.hand_edited && <HandEditedChip />}
            </td>
            <td className="py-3">
                <div className="flex items-center justify-end gap-1">
                    <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="text-slate-600"
                    >
                        <Link href={href}>View</Link>
                    </Button>
                    {row.actions.edit && (
                        <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="text-slate-600"
                        >
                            <Link href={`${href}/edit`}>Edit</Link>
                        </Button>
                    )}
                    <Button
                        variant="ghost"
                        size="sm"
                        className="text-slate-600"
                        onClick={() =>
                            window.open(`${href}/pdf`, '_blank', 'noopener')
                        }
                    >
                        PDF
                    </Button>
                    {(row.actions.duplicate || row.actions.delete) && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-8 text-slate-600"
                                    aria-label={`More actions for ${row.number}`}
                                >
                                    <MoreHorizontal className="size-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                {row.actions.duplicate && (
                                    <DropdownMenuItem
                                        onSelect={() => {
                                            if (
                                                window.confirm(
                                                    `Duplicate ${row.number} as a new draft?`,
                                                )
                                            ) {
                                                router.post(
                                                    `${href}/duplicate`,
                                                );
                                            }
                                        }}
                                    >
                                        <Copy className="size-4" />
                                        Duplicate
                                    </DropdownMenuItem>
                                )}
                                {row.actions.delete && (
                                    <DropdownMenuItem
                                        className="text-red-600 focus:text-red-700"
                                        onSelect={() => {
                                            if (
                                                window.confirm(
                                                    `Delete draft ${row.number}? This cannot be undone.`,
                                                )
                                            ) {
                                                router.delete(href, {
                                                    data: {
                                                        return_to: 'manage',
                                                    },
                                                    preserveScroll: true,
                                                });
                                            }
                                        }}
                                    >
                                        <Trash2 className="size-4" />
                                        Delete draft
                                    </DropdownMenuItem>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>
            </td>
        </tr>
    );
}
