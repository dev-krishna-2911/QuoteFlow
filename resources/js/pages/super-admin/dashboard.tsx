import { Head, Link, router } from '@inertiajs/react';
import {
    Activity,
    Building2,
    CalendarClock,
    CircleCheck,
    Plus,
    Receipt,
    RefreshCw,
    ShieldCheck,
    TrendingUp,
    Users,
    UsersRound,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { QuotationTrendsChart } from '@/components/super-admin/quotation-trends-chart';
import { StatCard } from '@/components/super-admin/stat-card';
import { StatusBadge } from '@/components/super-admin/status-badge';
import type {
    ActivityFeed,
    AuditActivity,
    DashboardStats,
    TopDepartment,
    TrendPoint,
} from '@/types/super-admin';

type DepartmentOverview = {
    id: number;
    name: string;
    code: string | null;
    status: string;
    members: number;
    features: number;
};

function formatDate(value: string | null): string {
    if (!value) {
        return '—';
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function ActivityRow({ event }: { event: AuditActivity }) {
    return (
        <tr className="border-t border-slate-100 hover:bg-slate-50">
            <td className="px-3 py-2.5 whitespace-nowrap text-slate-500">
                {formatDate(event.createdAt)}
            </td>
            <td className="px-3 py-2.5 text-slate-700">
                {event.actor ?? 'system'}
            </td>
            <td className="px-3 py-2.5 text-slate-600">
                {event.department ?? '—'}
            </td>
            <td className="px-3 py-2.5 font-medium text-slate-800">
                {event.action}
            </td>
            <td className="px-3 py-2.5">
                <StatusBadge status={event.status ?? 'Completed'} />
            </td>
            <td className="px-3 py-2.5 text-right">
                <Link
                    href={`/super-admin/audit-logs/${event.id}`}
                    className="text-sm font-medium text-blue-600 hover:underline"
                >
                    View
                </Link>
            </td>
        </tr>
    );
}

export default function SuperAdminDashboard({
    stats,
    generatedAt,
    monthlyQuotationTrends,
    topDepartments,
    activities,
}: {
    stats: DashboardStats;
    recentAuditEvents: AuditActivity[];
    departmentsOverview: DepartmentOverview[];
    generatedAt: string;
    monthlyQuotationTrends: { hasQuotationData: boolean; trends: TrendPoint[] };
    topDepartments: {
        hasQuotationData: boolean;
        rankedBy: string;
        items: TopDepartment[];
    };
    activities: ActivityFeed;
}) {
    const [search, setSearch] = useState(activities.filters.search ?? '');

    const applyFilters = (overrides: Record<string, string | number>) => {
        router.get(
            '/super-admin',
            {
                search: activities.filters.search,
                action: activities.filters.action,
                department_id: activities.filters.department_id || '',
                from: activities.filters.from,
                to: activities.filters.to,
                status: activities.filters.status,
                ...overrides,
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const maxTop = Math.max(1, ...topDepartments.items.map((d) => d.value));

    return (
        <>
            <Head title="Platform Overview" />
            <div className="flex flex-col gap-6">
                {/* Platform Overview */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                            Platform Overview
                        </h1>
                        <p className="mt-1 text-sm text-slate-500">
                            Monitor enterprise departments, admin assignments,
                            and global quotation throughput.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                                router.reload({
                                    only: [
                                        'stats',
                                        'recentAuditEvents',
                                        'departmentsOverview',
                                        'generatedAt',
                                        'monthlyQuotationTrends',
                                        'topDepartments',
                                        'activities',
                                    ],
                                })
                            }
                        >
                            <RefreshCw className="size-4" aria-hidden />
                            Refresh
                        </Button>
                        <Button
                            asChild
                            className="bg-blue-600 hover:bg-blue-700"
                        >
                            <Link href="/super-admin/departments/create">
                                <Plus className="size-4" aria-hidden />
                                Create Department
                            </Link>
                        </Button>
                    </div>
                </div>

                {/* KPI cards */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <StatCard
                        label="Total Departments"
                        value={stats.totalDepartments}
                        icon={Building2}
                        supporting={`${stats.inactiveDepartments} inactive`}
                    />
                    <StatCard
                        label="Active Departments"
                        value={stats.activeDepartments}
                        icon={CircleCheck}
                        supporting="Currently active"
                    />
                    <StatCard
                        label="Department Admins"
                        value={stats.departmentAdmins}
                        icon={ShieldCheck}
                        supporting="Active assignments"
                    />
                    <StatCard
                        label="Total Employees"
                        value={stats.totalEmployees}
                        icon={UsersRound}
                        supporting="With active membership"
                    />
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <StatCard
                        label="Total Quotations"
                        value={stats.totalQuotations}
                        icon={Receipt}
                        unavailable={!stats.hasQuotationData}
                        supporting={
                            stats.hasQuotationData
                                ? 'All time'
                                : 'No quotation table'
                        }
                    />
                    <StatCard
                        label="Total Customers"
                        value={stats.totalCustomers}
                        icon={Users}
                        unavailable={!stats.hasQuotationData}
                        supporting={
                            stats.hasQuotationData
                                ? 'All time'
                                : 'No customer table'
                        }
                    />
                    <StatCard
                        label="Platform Activity (24h)"
                        value={stats.platformActivity24h}
                        icon={Activity}
                        supporting="Audit events, last 24h"
                    />
                </div>

                {/* Monthly Quotation Trends + Top Departments */}
                <div className="grid gap-4 lg:grid-cols-3">
                    <Card className="rounded-2xl border-slate-200 shadow-sm lg:col-span-2">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Monthly Quotation Trends
                            </CardTitle>
                            <p className="text-sm text-slate-500">
                                Platform-wide quotation volume across all active
                                departments.
                            </p>
                        </CardHeader>
                        <CardContent>
                            <QuotationTrendsChart
                                trends={monthlyQuotationTrends.trends}
                                hasQuotationData={
                                    monthlyQuotationTrends.hasQuotationData
                                }
                            />
                        </CardContent>
                    </Card>

                    <Card className="rounded-2xl border-slate-200 shadow-sm">
                        <CardHeader>
                            <CardTitle className="text-base text-slate-900">
                                Top Departments
                            </CardTitle>
                            <p className="text-sm text-slate-500">
                                Ranked by quotation volume
                                {topDepartments.rankedBy === 'members'
                                    ? ' — no quotation data; showing member counts'
                                    : ''}
                            </p>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {topDepartments.items.length === 0 ? (
                                <p className="text-sm text-slate-500">
                                    No departments yet.
                                </p>
                            ) : (
                                topDepartments.items.map((d) => (
                                    <Link
                                        key={d.id}
                                        href={`/super-admin/departments/${d.id}`}
                                        className="block rounded-lg p-1 hover:bg-slate-50"
                                    >
                                        <div className="flex items-center justify-between gap-2 text-sm">
                                            <span className="truncate font-medium text-slate-800">
                                                {d.name}
                                            </span>
                                            <span className="text-slate-500">
                                                {`${d.members} members`}
                                            </span>
                                        </div>
                                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                            <div
                                                className="h-full rounded-full bg-blue-600"
                                                style={{
                                                    width: `${Math.round(
                                                        (d.value / maxTop) *
                                                            100,
                                                    )}%`,
                                                }}
                                            />
                                        </div>
                                    </Link>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </div>

                {/* Recent Platform Activities */}
                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Recent Platform Activities
                        </CardTitle>
                        <p className="text-sm text-slate-500">
                            Live events from your audit log.
                        </p>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {/* filters */}
                        <div className="flex flex-wrap items-end gap-2">
                            <div className="min-w-48 flex-1">
                                <label className="mb-1 block text-xs font-medium text-slate-500">
                                    Search
                                </label>
                                <Input
                                    value={search}
                                    placeholder="User, department, action…"
                                    onChange={(e) => setSearch(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            applyFilters({
                                                search,
                                                activity_page: 1,
                                            });
                                        }
                                    }}
                                    className="h-9 border-slate-300"
                                />
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-9"
                                onClick={() =>
                                    applyFilters({ search, activity_page: 1 })
                                }
                            >
                                Search
                            </Button>
                            <div className="w-44">
                                <label className="mb-1 block text-xs font-medium text-slate-500">
                                    Action
                                </label>
                                <Select
                                    value={activities.filters.action || 'all'}
                                    onValueChange={(v) =>
                                        applyFilters({
                                            action: v === 'all' ? '' : v,
                                            activity_page: 1,
                                        })
                                    }
                                >
                                    <SelectTrigger className="h-9">
                                        <SelectValue placeholder="All actions" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All actions
                                        </SelectItem>
                                        {activities.actions.map((a) => (
                                            <SelectItem key={a} value={a}>
                                                {a}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="w-40">
                                <label className="mb-1 block text-xs font-medium text-slate-500">
                                    Status
                                </label>
                                <Select
                                    value={activities.filters.status || 'all'}
                                    onValueChange={(v) =>
                                        applyFilters({
                                            status: v === 'all' ? '' : v,
                                            activity_page: 1,
                                        })
                                    }
                                >
                                    <SelectTrigger className="h-9">
                                        <SelectValue placeholder="All" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All</SelectItem>
                                        <SelectItem value="success">
                                            Success
                                        </SelectItem>
                                        <SelectItem value="failure">
                                            Failure
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="w-40">
                                <label className="mb-1 block text-xs font-medium text-slate-500">
                                    From
                                </label>
                                <Input
                                    type="date"
                                    value={activities.filters.from || ''}
                                    onChange={(e) =>
                                        applyFilters({
                                            from: e.target.value,
                                            activity_page: 1,
                                        })
                                    }
                                    className="h-9 border-slate-300"
                                />
                            </div>
                            <div className="w-40">
                                <label className="mb-1 block text-xs font-medium text-slate-500">
                                    To
                                </label>
                                <Input
                                    type="date"
                                    value={activities.filters.to || ''}
                                    onChange={(e) =>
                                        applyFilters({
                                            to: e.target.value,
                                            activity_page: 1,
                                        })
                                    }
                                    className="h-9 border-slate-300"
                                />
                            </div>
                        </div>

                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase">
                                    <tr>
                                        <th className="px-3 py-2 font-medium">
                                            Timestamp
                                        </th>
                                        <th className="px-3 py-2 font-medium">
                                            User
                                        </th>
                                        <th className="px-3 py-2 font-medium">
                                            Department
                                        </th>
                                        <th className="px-3 py-2 font-medium">
                                            Action
                                        </th>
                                        <th className="px-3 py-2 font-medium">
                                            Status
                                        </th>
                                        <th className="px-3 py-2 text-right font-medium">
                                            <span className="sr-only">
                                                View
                                            </span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {activities.data.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={6}
                                                className="px-3 py-8 text-center text-slate-500"
                                            >
                                                No activity matches your
                                                filters.
                                            </td>
                                        </tr>
                                    ) : (
                                        activities.data.map((event) => (
                                            <ActivityRow
                                                key={event.id}
                                                event={event}
                                            />
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* pagination */}
                        <div className="flex items-center justify-between text-sm text-slate-500">
                            <span>
                                Page {activities.current_page} of{' '}
                                {activities.last_page} · {activities.total}{' '}
                                events
                            </span>
                            <div className="flex items-center gap-1">
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-8"
                                    disabled={activities.current_page <= 1}
                                    onClick={() =>
                                        applyFilters({
                                            activity_page:
                                                activities.current_page - 1,
                                        })
                                    }
                                >
                                    Previous
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-8"
                                    disabled={
                                        activities.current_page >=
                                        activities.last_page
                                    }
                                    onClick={() =>
                                        applyFilters({
                                            activity_page:
                                                activities.current_page + 1,
                                        })
                                    }
                                >
                                    Next
                                </Button>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* extra real stats kept for completeness */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <StatCard
                        label="Total Users"
                        value={stats.totalUsers}
                        icon={Users}
                    />
                    <StatCard
                        label="Total Memberships"
                        value={stats.totalMemberships}
                        icon={UsersRound}
                    />
                    <StatCard
                        label="Enabled Feature Entitlements"
                        value={stats.enabledFeatures}
                        icon={TrendingUp}
                    />
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <CalendarClock className="size-3.5" aria-hidden />
                    Generated {formatDate(generatedAt)}
                </div>
            </div>
        </>
    );
}
