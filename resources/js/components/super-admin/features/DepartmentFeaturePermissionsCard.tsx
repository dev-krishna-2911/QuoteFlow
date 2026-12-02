import { useMemo } from 'react';
import { Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
import {
    SearchableSelect,
    type SearchableOption,
} from '@/components/super-admin/searchable-select';
import { FeaturePermissionToggle } from './FeaturePermissionToggle';
import type { DepartmentOption } from '@/types/super-admin';

export type MvpFeature = { key: string; label: string; description?: string };

export type DepartmentPermissionRow = {
    id: number;
    name: string;
    code: string | null;
    status: string;
    features: Record<string, { enabled: boolean; lastUpdated: string | null }>;
    lastUpdated: string | null;
};

export type DepartmentCardFilters = {
    department_search: string;
    department_status: string;
    department_id: string;
    feature_search: string;
};

function formatTimestamp(value: string | null): string {
    if (!value) {
        return '—';
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

/**
 * Department-level permission matrix. Departments, toggles, statuses and last
 * updated values all come from the database (Inertia props). The department
 * dropdown only selects/search existing departments — it never creates them.
 */
export function DepartmentFeaturePermissionsCard({
    departments,
    features,
    allDepartments,
    onToggle,
    pendingKey,
    filters,
    onFiltersChange,
    onApply,
    onReset,
    onSelectDepartment,
}: {
    departments: DepartmentPermissionRow[];
    features: MvpFeature[];
    allDepartments: DepartmentOption[];
    onToggle: (
        departmentId: number,
        featureKey: string,
        enabled: boolean,
    ) => void;
    pendingKey: string | null;
    filters: DepartmentCardFilters;
    onFiltersChange: (patch: Partial<DepartmentCardFilters>) => void;
    onApply: () => void;
    onReset: () => void;
    onSelectDepartment: (departmentId: string) => void;
}) {
    const departmentOptions = useMemo<SearchableOption[]>(
        () =>
            allDepartments.map((department) => ({
                value: String(department.id),
                label:
                    department.name ??
                    department.code ??
                    `Department #${department.id}`,
                description: [department.code, department.status]
                    .filter((part): part is string => Boolean(part))
                    .join(' · '),
            })),
        [allDepartments],
    );

    const selectedDepartment = useMemo(
        () =>
            allDepartments.find(
                (department) => String(department.id) === filters.department_id,
            ) ?? null,
        [allDepartments, filters.department_id],
    );

    const featureQuery = filters.feature_search.trim().toLowerCase();

    const visibleFeatures = useMemo(
        () =>
            featureQuery === ''
                ? features
                : features.filter(
                      (feature) =>
                          feature.label.toLowerCase().includes(featureQuery) ||
                          feature.key.toLowerCase().includes(featureQuery) ||
                          (feature.description ?? '')
                              .toLowerCase()
                              .includes(featureQuery),
                  ),
        [features, featureQuery],
    );

    const hasFilters =
        filters.department_search.trim() !== '' ||
        filters.department_status !== '' ||
        filters.department_id !== '' ||
        filters.feature_search.trim() !== '';

    const emptyMessage = hasFilters
        ? 'No departments found. Adjust or reset the filters.'
        : 'No departments available. Create a department in Department Management.';

    return (
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
            <CardHeader className="gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-lg font-semibold text-slate-900">
                        Department-Level Feature Permissions
                    </CardTitle>
                    <Badge variant="secondary" className="rounded-lg">
                        {departments.length} department
                        {departments.length === 1 ? '' : 's'}
                    </Badge>
                </div>

                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        onApply();
                    }}
                    className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_10rem_auto_auto] lg:items-end"
                >
                    <div className="grid gap-1">
                        <label
                            htmlFor="department-dropdown"
                            className="text-xs font-medium text-slate-600"
                        >
                            Department
                        </label>
                        <SearchableSelect
                            id="department-dropdown"
                            aria-label="Department"
                            value={filters.department_id}
                            onChange={(value) => onSelectDepartment(value)}
                            options={departmentOptions}
                            placeholder="All departments"
                            searchPlaceholder="Search name or code…"
                            emptyText="No departments found"
                            triggerClassName="h-11"
                            allowClear
                        />
                    </div>

                    <div className="grid gap-1">
                        <label
                            htmlFor="department-status"
                            className="text-xs font-medium text-slate-600"
                        >
                            Status
                        </label>
                        <Select
                            value={filters.department_status || 'all'}
                            onValueChange={(value) =>
                                onFiltersChange({
                                    department_status:
                                        value === 'all' ? '' : value,
                                })
                            }
                        >
                            <SelectTrigger
                                id="department-status"
                                className="h-11 w-full border-slate-300 bg-white"
                            >
                                <SelectValue placeholder="All" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All</SelectItem>
                                <SelectItem value="active">Active</SelectItem>
                                <SelectItem value="inactive">
                                    Inactive
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <Button
                        type="submit"
                        className="h-11 bg-blue-600 text-white shadow-xs hover:bg-blue-700"
                    >
                        Filter
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        className="h-11"
                        onClick={onReset}
                    >
                        Reset filters
                    </Button>
                </form>

                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1">
                        <label
                            htmlFor="department-search"
                            className="text-xs font-medium text-slate-600"
                        >
                            Department search
                        </label>
                        <div className="relative">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                                aria-hidden
                            />
                            <Input
                                id="department-search"
                                value={filters.department_search}
                                onChange={(event) =>
                                    onFiltersChange({
                                        department_search: event.target.value,
                                    })
                                }
                                placeholder="Search departments or code…"
                                className="h-11 border-slate-300 bg-white pl-9 text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                            />
                        </div>
                    </div>
                    <div className="grid gap-1">
                        <label
                            htmlFor="feature-search"
                            className="text-xs font-medium text-slate-600"
                        >
                            Feature search
                        </label>
                        <div className="relative">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                                aria-hidden
                            />
                            <Input
                                id="feature-search"
                                value={filters.feature_search}
                                onChange={(event) =>
                                    onFiltersChange({
                                        feature_search: event.target.value,
                                    })
                                }
                                placeholder="Search features…"
                                className="h-11 border-slate-300 bg-white pl-9 text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                            />
                        </div>
                    </div>
                </div>

                {selectedDepartment ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
                        <span className="font-medium text-blue-900">
                            {selectedDepartment.name}
                        </span>
                        {selectedDepartment.code ? (
                            <span className="text-blue-700">
                                ({selectedDepartment.code})
                            </span>
                        ) : null}
                        <Badge
                            variant="secondary"
                            className="rounded-lg border border-blue-200 bg-white text-blue-700"
                        >
                            {selectedDepartment.status ?? 'unknown'}
                        </Badge>
                        <span className="text-xs text-blue-700">
                            Showing saved permissions from the database
                        </span>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="ml-auto h-8 text-blue-700 hover:bg-blue-100 hover:text-blue-800"
                            onClick={() => onSelectDepartment('')}
                        >
                            Clear selection
                        </Button>
                    </div>
                ) : null}
            </CardHeader>

            <CardContent className="space-y-4">
                {visibleFeatures.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                        No features match “{filters.feature_search}”. Clear the
                        feature search to show all features.
                    </p>
                ) : null}

                {departments.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                        {emptyMessage}
                    </p>
                ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full min-w-[72rem] text-sm">
                            <thead className="bg-slate-50 text-left text-xs tracking-wide text-slate-500 uppercase">
                                <tr>
                                    <th className="px-3 py-3 font-semibold">
                                        Department name
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Code
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Status
                                    </th>
                                    {visibleFeatures.map((feature) => (
                                        <th
                                            key={feature.key}
                                            className="px-3 py-3 font-semibold"
                                            title={feature.description}
                                        >
                                            {feature.label}
                                        </th>
                                    ))}
                                    <th className="px-3 py-3 font-semibold">
                                        Last Updated
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {departments.map((department) => (
                                    <tr
                                        key={department.id}
                                        className="border-t border-slate-100 hover:bg-slate-50/60"
                                    >
                                        <td className="px-3 py-3 font-medium text-slate-900">
                                            {department.name || '—'}
                                        </td>
                                        <td className="px-3 py-3 text-slate-600">
                                            {department.code ?? '—'}
                                        </td>
                                        <td className="px-3 py-3">
                                            <Badge
                                                variant={
                                                    department.status ===
                                                    'active'
                                                        ? 'default'
                                                        : 'secondary'
                                                }
                                                className="rounded-lg"
                                            >
                                                {department.status}
                                            </Badge>
                                        </td>
                                        {visibleFeatures.map((feature) => {
                                            const cell = department.features[
                                                feature.key
                                            ] ?? {
                                                enabled: false,
                                                lastUpdated: null,
                                            };
                                            const key = `${department.id}:${feature.key}`;

                                            return (
                                                <td
                                                    key={feature.key}
                                                    className="px-3 py-3"
                                                >
                                                    <div className="flex items-center gap-2">
                                                        <FeaturePermissionToggle
                                                            checked={
                                                                cell.enabled
                                                            }
                                                            loading={
                                                                pendingKey ===
                                                                key
                                                            }
                                                            label={`${feature.label} for ${department.name}`}
                                                            onToggle={(next) =>
                                                                onToggle(
                                                                    department.id,
                                                                    feature.key,
                                                                    next,
                                                                )
                                                            }
                                                        />
                                                        {cell.lastUpdated ? (
                                                            <span
                                                                className="text-[10px] text-slate-400"
                                                                title={`Last updated ${formatTimestamp(cell.lastUpdated)}`}
                                                            >
                                                                {new Date(
                                                                    cell.lastUpdated,
                                                                ).toLocaleDateString()}
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                </td>
                                            );
                                        })}
                                        <td className="px-3 py-3 text-xs text-slate-500">
                                            {formatTimestamp(
                                                department.lastUpdated,
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
