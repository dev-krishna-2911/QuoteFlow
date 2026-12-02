import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { DepartmentOption } from '@/types/super-admin';

export type FeatureHistoryRow = {
    id: number;
    timestamp: string | null;
    action: string;
    feature: string;
    featureKey: string;
    department: string | null;
    employee: string | null;
    scope: string;
    change: string;
    previousValue?: boolean | null;
    newValue?: boolean | null;
    admin: string | null;
    result: string;
    ipAddress: string | null;
};

export type FeatureHistoryPage = {
    data: FeatureHistoryRow[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
};

export function FeatureHistoryTable({
    history,
    departments,
    features,
    filters,
    setFilters,
    onFilter,
    onReset,
    onPage,
}: {
    history: FeatureHistoryPage;
    departments: DepartmentOption[];
    features: { key: string; label: string }[];
    filters: {
        history_search: string;
        history_department: string;
        history_feature: string;
        history_from: string;
        history_to: string;
    };
    setFilters: (next: typeof filters) => void;
    onFilter: () => void;
    onReset: () => void;
    onPage: (page: number) => void;
}) {
    return (
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
            <CardHeader className="gap-3">
                <CardTitle className="text-lg font-semibold text-slate-900">
                    Feature Configuration History
                </CardTitle>
                <div className="flex flex-wrap items-end gap-2">
                    <div className="grid min-w-[12rem] flex-1 gap-1">
                        <label className="text-xs font-medium text-slate-600">
                            Search
                        </label>
                        <Input
                            value={filters.history_search}
                            onChange={(e) =>
                                setFilters({
                                    ...filters,
                                    history_search: e.target.value,
                                })
                            }
                            placeholder="Search feature, admin…"
                            className="h-11 border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                        />
                    </div>
                    <div className="grid gap-1">
                        <label className="text-xs font-medium text-slate-600">
                            Department
                        </label>
                        <select
                            className="h-11 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                            value={filters.history_department}
                            onChange={(e) =>
                                setFilters({
                                    ...filters,
                                    history_department: e.target.value,
                                })
                            }
                        >
                            <option value="">All</option>
                            {departments.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="grid gap-1">
                        <label className="text-xs font-medium text-slate-600">
                            Feature
                        </label>
                        <select
                            className="h-11 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                            value={filters.history_feature}
                            onChange={(e) =>
                                setFilters({
                                    ...filters,
                                    history_feature: e.target.value,
                                })
                            }
                        >
                            <option value="">All</option>
                            {features.map((f) => (
                                <option key={f.key} value={f.key}>
                                    {f.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="grid gap-1">
                        <label className="text-xs font-medium text-slate-600">
                            From
                        </label>
                        <Input
                            type="date"
                            value={filters.history_from}
                            onChange={(e) =>
                                setFilters({
                                    ...filters,
                                    history_from: e.target.value,
                                })
                            }
                            className="h-11 border-slate-300 bg-white"
                        />
                    </div>
                    <div className="grid gap-1">
                        <label className="text-xs font-medium text-slate-600">
                            To
                        </label>
                        <Input
                            type="date"
                            value={filters.history_to}
                            onChange={(e) =>
                                setFilters({
                                    ...filters,
                                    history_to: e.target.value,
                                })
                            }
                            className="h-11 border-slate-300 bg-white"
                        />
                    </div>
                    <Button
                        type="button"
                        className="h-11 bg-blue-600 text-white hover:bg-blue-700"
                        onClick={onFilter}
                    >
                        Filter
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        className="h-11"
                        onClick={onReset}
                    >
                        Reset
                    </Button>
                </div>
            </CardHeader>
            <CardContent className="space-y-4">
                {history.data.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                        No feature changes recorded yet.
                    </p>
                ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full min-w-[70rem] text-sm">
                            <thead className="bg-slate-50 text-left text-xs tracking-wide text-slate-500 uppercase">
                                <tr>
                                    <th className="px-3 py-3 font-semibold">
                                        Timestamp
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Feature
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Action
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Department
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Employee
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Change
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Super Admin
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Result
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        IP address
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {history.data.map((row) => (
                                    <tr
                                        key={row.id}
                                        className="border-t border-slate-100"
                                    >
                                        <td className="px-3 py-3 text-xs text-slate-500">
                                            {row.timestamp
                                                ? new Date(
                                                      row.timestamp,
                                                  ).toLocaleString()
                                                : '—'}
                                        </td>
                                        <td className="px-3 py-3 font-medium text-slate-900">
                                            {row.feature}
                                            <span className="ml-1 text-[10px] text-slate-400">
                                                {row.scope}
                                            </span>
                                        </td>
                                        <td className="px-3 py-3 text-xs text-slate-500">
                                            {row.action}
                                        </td>
                                        <td className="px-3 py-3 text-slate-600">
                                            {row.department ?? '—'}
                                        </td>
                                        <td className="px-3 py-3 text-slate-600">
                                            {row.employee ?? '—'}
                                        </td>
                                        <td className="px-3 py-3 text-slate-700">
                                            {row.change}
                                            {row.previousValue !== null &&
                                            row.previousValue !== undefined ? (
                                                <div className="text-[10px] text-slate-400">
                                                    previous{' '}
                                                    {String(row.previousValue)}{' '}
                                                    · new {String(row.newValue)}
                                                </div>
                                            ) : null}
                                        </td>
                                        <td className="px-3 py-3 text-slate-600">
                                            {row.admin ?? '—'}
                                        </td>
                                        <td className="px-3 py-3">
                                            <Badge
                                                variant={
                                                    row.result === 'success'
                                                        ? 'default'
                                                        : 'destructive'
                                                }
                                                className="rounded-lg"
                                            >
                                                {row.result}
                                            </Badge>
                                        </td>
                                        <td className="px-3 py-3 text-xs text-slate-500">
                                            {row.ipAddress ?? '—'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                <div className="flex items-center justify-between text-sm text-slate-500">
                    <span>
                        Page {history.current_page} of {history.last_page} ·{' '}
                        {history.total} total
                    </span>
                    <div className="space-x-2">
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={history.current_page <= 1}
                            onClick={() => onPage(history.current_page - 1)}
                        >
                            Previous
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={history.current_page >= history.last_page}
                            onClick={() => onPage(history.current_page + 1)}
                        >
                            Next
                        </Button>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
