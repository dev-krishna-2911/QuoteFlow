import { Head, Link, router } from '@inertiajs/react';
import { useState } from 'react';
import { SalesPagination } from '@/components/sales-executive/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';

type Lead = {
    id: number;
    customer: string;
    phone: string | null;
    requirement: string;
    status_label: string;
    priority: string;
    owner: string | null;
    next_follow_up: string | null;
};

type Due = {
    key: string;
    kind: string;
    subject: string;
    note: string;
    owner: string | null;
    date: string | null;
    overdue: boolean;
    href: string | null;
};

type Props = {
    department: { id: number; name: string };
    filters: { status: string; owner: number | null; search: string };
    statuses: Record<string, string>;
    owners: { id: number; name: string }[];
    leads: {
        data: Lead[];
        current_page: number;
        last_page: number;
        total: number;
    };
    due: Due[];
};

const select =
    'h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700';

export default function DepartmentAdminLeads({
    department,
    filters,
    statuses,
    owners,
    leads,
    due,
}: Props) {
    const [search, setSearch] = useState(filters.search);
    const go = (change: Record<string, string | number>) =>
        router.get(
            '/department-admin/leads',
            {
                search,
                status: filters.status,
                owner: filters.owner ?? '',
                ...change,
            },
            { preserveState: true, preserveScroll: true },
        );
    const overdue = due.filter((row) => row.overdue).length;

    return (
        <>
            <Head title="Leads & Follow-ups" />
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Leads &amp; Follow-ups
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        What the sales team of {department.name} is working on.
                        Sales staff make the changes; this view is read-only.
                    </p>
                </div>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Follow-ups due
                        </CardTitle>
                        <CardDescription>
                            {due.length} pending, {overdue} overdue.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {due.length === 0 ? (
                            <p className="text-sm text-slate-500">
                                No pending follow-ups.
                            </p>
                        ) : (
                            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                                {due.map((row) => (
                                    <li
                                        key={row.key}
                                        className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="font-medium text-slate-800">
                                                {row.href ? (
                                                    <Link
                                                        href={row.href}
                                                        className="text-blue-700 hover:underline"
                                                    >
                                                        {row.subject}
                                                    </Link>
                                                ) : (
                                                    row.subject
                                                )}
                                            </p>
                                            <p className="truncate text-slate-500">
                                                {row.kind} ·{' '}
                                                {row.owner ?? 'Unassigned'} ·{' '}
                                                {row.note}
                                            </p>
                                        </div>
                                        <Badge
                                            variant="outline"
                                            className={
                                                row.overdue
                                                    ? 'border-red-200 bg-red-50 text-red-600'
                                                    : 'border-slate-200 bg-slate-50 text-slate-600'
                                            }
                                        >
                                            {row.overdue ? 'Overdue · ' : ''}
                                            {formatDate(row.date)}
                                        </Badge>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardContent>
                </Card>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Team leads
                        </CardTitle>
                        <form
                            className="flex flex-wrap gap-2 pt-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                go({});
                            }}
                        >
                            <Input
                                aria-label="Search leads"
                                placeholder="Search customer or requirement"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="max-w-xs"
                            />
                            <select
                                aria-label="Status"
                                className={select}
                                value={filters.status}
                                onChange={(e) => go({ status: e.target.value })}
                            >
                                <option value="">All statuses</option>
                                {Object.entries(statuses).map(
                                    ([value, label]) => (
                                        <option key={value} value={value}>
                                            {label}
                                        </option>
                                    ),
                                )}
                            </select>
                            <select
                                aria-label="Owner"
                                className={select}
                                value={filters.owner ?? ''}
                                onChange={(e) => go({ owner: e.target.value })}
                            >
                                <option value="">Everyone</option>
                                {owners.map((owner) => (
                                    <option key={owner.id} value={owner.id}>
                                        {owner.name}
                                    </option>
                                ))}
                            </select>
                            <Button type="submit" variant="outline">
                                Search
                            </Button>
                        </form>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {leads.data.length === 0 ? (
                            <p className="text-sm text-slate-500">
                                No leads found.
                            </p>
                        ) : (
                            <ul className="divide-y divide-slate-100">
                                {leads.data.map((lead) => (
                                    <li
                                        key={lead.id}
                                        className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="font-medium text-slate-800">
                                                {lead.customer}
                                                {lead.phone && (
                                                    <span className="font-normal text-slate-500">
                                                        {' '}
                                                        · {lead.phone}
                                                    </span>
                                                )}
                                            </p>
                                            <p className="line-clamp-2 text-slate-500">
                                                {lead.requirement}
                                            </p>
                                            <p className="text-xs text-slate-400">
                                                {lead.owner ?? 'Unassigned'} ·{' '}
                                                {lead.priority} priority
                                                {lead.next_follow_up &&
                                                    ` · follow up ${formatDate(lead.next_follow_up)}`}
                                            </p>
                                        </div>
                                        <Badge variant="outline">
                                            {lead.status_label}
                                        </Badge>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <SalesPagination
                            page={leads.current_page}
                            lastPage={leads.last_page}
                            total={leads.total}
                            onPageChange={(page) => go({ page })}
                        />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
