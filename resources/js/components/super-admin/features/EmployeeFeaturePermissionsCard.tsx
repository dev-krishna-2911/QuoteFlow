import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/format';
import { FeaturePermissionToggle } from './FeaturePermissionToggle';
import { FeatureSearchFilters } from './FeatureSearchFilters';
import type { DepartmentOption } from '@/types/super-admin';

export type EmployeeFeature = { key: string; label: string };

export type EmployeePermissionRow = {
    id: number;
    name: string;
    email: string;
    status: string;
    role: string | null;
    roleSlug: string | null;
    department: string | null;
    departmentId: number | null;
    membershipStatus: string | null;
    features: Record<
        string,
        { enabled: boolean; explicit: boolean; effective: boolean }
    >;
    employeeManagementApplicable: boolean;
    lastUpdated: string | null;
};

export type EmployeePermissionPage = {
    data: EmployeePermissionRow[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
};

export function EmployeeFeaturePermissionsCard({
    data,
    features,
    departments,
    onToggle,
    pendingKey,
    filters,
    setFilters,
    onFilter,
    onReset,
}: {
    data: EmployeePermissionPage;
    features: EmployeeFeature[];
    departments: DepartmentOption[];
    onToggle: (
        userId: number,
        featureKey: string,
        enabled: boolean,
        departmentId: number | null,
    ) => void;
    pendingKey: string | null;
    filters: {
        employee_search: string;
        employee_name: string;
        employee_email: string;
        employee_department: string;
        employee_status: string;
        employee_feature: string;
    };
    setFilters: (next: EmployeePermissionCardFilters) => void;
    onFilter: () => void;
    onReset: () => void;
}) {
    return (
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
            <CardHeader className="gap-3">
                <CardTitle className="text-lg font-semibold text-slate-900">
                    Employee-Level Feature Permissions
                </CardTitle>
                <FeatureSearchFilters
                    search={filters.employee_search}
                    onSearchChange={(v) =>
                        setFilters({ ...filters, employee_search: v })
                    }
                    departments={departments}
                    showDepartment
                    departmentValue={filters.employee_department}
                    onDepartmentChange={(v) =>
                        setFilters({ ...filters, employee_department: v })
                    }
                    showStatus
                    statusValue={filters.employee_status}
                    onStatusChange={(v) =>
                        setFilters({ ...filters, employee_status: v })
                    }
                    showFeature
                    featureValue={filters.employee_feature}
                    onFeatureChange={(v) =>
                        setFilters({ ...filters, employee_feature: v })
                    }
                    features={features}
                    onFilter={onFilter}
                    onReset={onReset}
                    resetLabel="Reset filters"
                    searchPlaceholder="Search name, email, or department…"
                />
                {/* individual one-field filters: each works independently */}
                <div className="flex flex-wrap gap-2">
                    <input
                        aria-label="Employee name"
                        placeholder="Name only"
                        value={filters.employee_name}
                        onChange={(e) =>
                            setFilters({
                                ...filters,
                                employee_name: e.target.value,
                            })
                        }
                        className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-500 focus-visible:ring-blue-500/30 focus-visible:outline-none"
                    />
                    <input
                        aria-label="Employee email"
                        placeholder="Email only"
                        value={filters.employee_email}
                        onChange={(e) =>
                            setFilters({
                                ...filters,
                                employee_email: e.target.value,
                            })
                        }
                        className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-blue-500 focus-visible:ring-blue-500/30 focus-visible:outline-none"
                    />
                    <Button
                        type="button"
                        variant="outline"
                        className="h-10"
                        onClick={onFilter}
                    >
                        Apply
                    </Button>
                </div>
            </CardHeader>
            <CardContent className="space-y-4">
                {data.data.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
                        No employees match. Adjust filters.
                    </p>
                ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full min-w-[72rem] text-sm">
                            <thead className="bg-slate-50 text-left text-xs tracking-wide text-slate-500 uppercase">
                                <tr>
                                    <th className="px-3 py-3 font-semibold">
                                        Employee
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Email
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Department
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Role
                                    </th>
                                    <th className="px-3 py-3 font-semibold">
                                        Status
                                    </th>
                                    {features.map((f) => (
                                        <th
                                            key={f.key}
                                            className="px-3 py-3 font-semibold"
                                        >
                                            {f.label}
                                        </th>
                                    ))}
                                    <th className="px-3 py-3 font-semibold">
                                        Last Updated
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.data.map((emp) => (
                                    <tr
                                        key={emp.id}
                                        className="border-t border-slate-100 hover:bg-slate-50/60"
                                    >
                                        <td className="px-3 py-3 font-medium text-slate-900">
                                            {emp.name}
                                        </td>
                                        <td className="px-3 py-3 text-slate-600">
                                            {emp.email}
                                        </td>
                                        <td className="px-3 py-3 text-slate-600">
                                            {emp.department ?? '—'}
                                        </td>
                                        <td className="px-3 py-3 text-slate-600">
                                            {emp.role ?? '—'}
                                        </td>
                                        <td className="px-3 py-3">
                                            <Badge
                                                variant={
                                                    emp.status === 'active'
                                                        ? 'default'
                                                        : 'secondary'
                                                }
                                                className="rounded-lg"
                                            >
                                                {emp.status}
                                            </Badge>
                                        </td>
                                        {features.map((f) => {
                                            if (
                                                f.key ===
                                                    'EMPLOYEE_MANAGEMENT' &&
                                                !emp.employeeManagementApplicable
                                            ) {
                                                return (
                                                    <td
                                                        key={f.key}
                                                        className="px-3 py-3 text-xs text-slate-400"
                                                    >
                                                        N/A
                                                    </td>
                                                );
                                            }
                                            const cell = emp.features[
                                                f.key
                                            ] ?? {
                                                enabled: true,
                                                explicit: false,
                                                effective: false,
                                            };
                                            const key = `${emp.id}:${f.key}`;
                                            return (
                                                <td
                                                    key={f.key}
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
                                                            label={`${f.label} for ${emp.name}`}
                                                            onToggle={(next) =>
                                                                onToggle(
                                                                    emp.id,
                                                                    f.key,
                                                                    next,
                                                                    emp.departmentId,
                                                                )
                                                            }
                                                        />
                                                        {!cell.effective ? (
                                                            <span
                                                                className="text-[10px] text-slate-400"
                                                                title="Department-level disabled or not applicable"
                                                            >
                                                                blocked
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                </td>
                                            );
                                        })}
                                        <td className="px-3 py-3 text-xs text-slate-500">
                                            {emp.lastUpdated
                                                ? formatDateTime(
                                                      emp.lastUpdated,
                                                  )
                                                : '—'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <div className="flex items-center justify-between text-sm text-slate-500">
                    <span>
                        Page {data.current_page} of {data.last_page} ·{' '}
                        {data.total} total
                    </span>
                </div>
            </CardContent>
        </Card>
    );
}

export type EmployeePermissionCardFilters = {
    employee_search: string;
    employee_name: string;
    employee_email: string;
    employee_department: string;
    employee_status: string;
    employee_feature: string;
};
