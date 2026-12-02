import { useState } from 'react';
import { router } from '@inertiajs/react';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import {
    FeatureHistoryTable,
    type FeatureHistoryPage,
} from './FeatureHistoryTable';
import {
    DepartmentFeaturePermissionsCard,
    type DepartmentCardFilters,
    type DepartmentPermissionRow,
    type MvpFeature,
} from './DepartmentFeaturePermissionsCard';
import {
    EmployeeFeaturePermissionsCard,
    type EmployeeFeature,
    type EmployeePermissionPage,
    type EmployeePermissionCardFilters,
} from './EmployeeFeaturePermissionsCard';
import type { DepartmentOption } from '@/types/super-admin';

const TOGGLE_FAILED =
    'Could not save the feature permission. The previous value has been restored.';

export type FeatureFilters = {
    department_id?: number | string | null;
    department_search: string;
    department_status: string;
    feature_search?: string;
    employee_search: string;
    employee_name: string;
    employee_email: string;
    employee_department: string;
    employee_status: string;
    employee_feature: string;
    history_search: string;
    history_department: string;
    history_feature: string;
    history_from: string;
    history_to: string;
};

function firstError(errors: Record<string, string>): string | undefined {
    return Object.values(errors)[0];
}

export function FeatureManagementPage({
    title = 'Feature Management',
    description = 'Grant or revoke module access independently for each department',
    mvpFeatures,
    employeeFeatures,
    departmentPermissions,
    employeePermissions,
    history,
    departments,
    filters,
    isSuperAdmin = true,
}: {
    title?: string;
    description?: string;
    mvpFeatures: MvpFeature[];
    employeeFeatures: EmployeeFeature[];
    departmentPermissions: DepartmentPermissionRow[];
    employeePermissions: EmployeePermissionPage;
    history: FeatureHistoryPage;
    departments: DepartmentOption[];
    filters: FeatureFilters;
    isSuperAdmin?: boolean;
}) {
    const [pendingKey, setPendingKey] = useState<string | null>(null);
    const [deptFilters, setDeptFilters] = useState<DepartmentCardFilters>({
        department_search: filters.department_search ?? '',
        department_status: filters.department_status ?? '',
        department_id:
            filters.department_id !== null &&
            filters.department_id !== undefined &&
            String(filters.department_id) !== '0'
                ? String(filters.department_id)
                : '',
        feature_search: filters.feature_search ?? '',
    });
    const [empFilters, setEmpFilters] = useState<EmployeePermissionCardFilters>(
        {
            employee_search: filters.employee_search ?? '',
            employee_name: filters.employee_name ?? '',
            employee_email: filters.employee_email ?? '',
            employee_department: filters.employee_department ?? '',
            employee_status: filters.employee_status ?? '',
            employee_feature: filters.employee_feature ?? '',
        },
    );
    const [historyFilters, setHistoryFilters] = useState({
        history_search: filters.history_search ?? '',
        history_department: filters.history_department ?? '',
        history_feature: filters.history_feature ?? '',
        history_from: filters.history_from ?? '',
        history_to: filters.history_to ?? '',
    });

    function updateDeptFilters(patch: Partial<DepartmentCardFilters>) {
        setDeptFilters((current) => ({ ...current, ...patch }));
    }

    function toggleDepartment(
        departmentId: number,
        featureKey: string,
        enabled: boolean,
    ) {
        const key = `${departmentId}:${featureKey}`;
        if (pendingKey !== null) {
            return; // prevent accidental duplicate requests
        }

        setPendingKey(key);
        router.put(
            '/super-admin/features',
            { department_id: departmentId, feature: featureKey, enabled },
            {
                preserveScroll: true,
                preserveState: true,
                // No optimistic update: the toggle keeps showing the saved
                // value until the backend confirms. On failure it is unchanged.
                onSuccess: () =>
                    toast.success(
                        `${enabled ? 'Enabled' : 'Disabled'} ${featureKey}`,
                    ),
                onError: (errors) =>
                    toast.error(firstError(errors) ?? TOGGLE_FAILED),
                onFinish: () => setPendingKey(null),
            },
        );
    }

    function toggleEmployee(
        userId: number,
        featureKey: string,
        enabled: boolean,
        departmentId: number | null,
    ) {
        const key = `${userId}:${featureKey}`;
        if (pendingKey !== null) {
            return;
        }

        setPendingKey(key);
        router.put(
            `/super-admin/features/employees/${userId}`,
            { feature: featureKey, enabled, department_id: departmentId },
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () =>
                    toast.success(
                        `${enabled ? 'Enabled' : 'Disabled'} ${featureKey} for employee`,
                    ),
                onError: (errors) =>
                    toast.error(firstError(errors) ?? TOGGLE_FAILED),
                onFinish: () => setPendingKey(null),
            },
        );
    }

    function applyDepartmentFilters() {
        router.get(
            '/super-admin/features',
            { ...filters, ...deptFilters },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    }

    function resetDepartmentFilters() {
        const cleared: DepartmentCardFilters = {
            department_search: '',
            department_status: '',
            department_id: '',
            feature_search: '',
        };
        setDeptFilters(cleared);
        router.get(
            '/super-admin/features',
            { ...filters, ...cleared },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    }

    /**
     * Selecting an existing department loads its saved entitlements from the
     * backend immediately (never resets or fakes them). Clearing the selection
     * restores the full list.
     */
    function selectDepartment(departmentId: string) {
        const next: DepartmentCardFilters = {
            ...deptFilters,
            department_id: departmentId,
        };
        setDeptFilters(next);
        router.get(
            '/super-admin/features',
            { ...filters, ...next },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    }

    function applyEmployeeFilters() {
        router.get(
            '/super-admin/features',
            { ...filters, ...empFilters },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    }

    function resetEmployeeFilters() {
        const cleared: EmployeePermissionCardFilters = {
            employee_search: '',
            employee_name: '',
            employee_email: '',
            employee_department: '',
            employee_status: '',
            employee_feature: '',
        };
        setEmpFilters(cleared);
        router.get(
            '/super-admin/features',
            { ...filters, ...cleared },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    }

    function applyHistoryFilters() {
        router.get(
            '/super-admin/features',
            { ...filters, ...historyFilters },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    }

    function resetHistoryFilters() {
        const cleared = {
            history_search: '',
            history_department: '',
            history_feature: '',
            history_from: '',
            history_to: '',
        };
        setHistoryFilters(cleared);
        router.get(
            '/super-admin/features',
            { ...filters, ...cleared },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    }

    function historyPage(page: number) {
        router.get(
            '/super-admin/features',
            { ...filters, ...historyFilters, history_page: page },
            { preserveState: true, preserveScroll: true },
        );
    }

    return (
        <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        {title}
                    </h1>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                        {description}
                    </p>
                </div>
                <Badge
                    variant="secondary"
                    className="rounded-lg border border-slate-200 bg-slate-100 text-slate-700"
                >
                    <span
                        className="size-2 rounded-full bg-blue-600"
                        aria-hidden
                    />{' '}
                    Super Admin Only
                </Badge>
            </div>

            <DepartmentFeaturePermissionsCard
                departments={departmentPermissions}
                features={mvpFeatures}
                allDepartments={departments}
                onToggle={toggleDepartment}
                pendingKey={pendingKey}
                filters={deptFilters}
                onFiltersChange={updateDeptFilters}
                onApply={applyDepartmentFilters}
                onReset={resetDepartmentFilters}
                onSelectDepartment={selectDepartment}
            />

            {isSuperAdmin ? (
                <EmployeeFeaturePermissionsCard
                    data={employeePermissions}
                    features={employeeFeatures}
                    departments={departments}
                    onToggle={(userId, featureKey, enabled, departmentId) =>
                        toggleEmployee(
                            userId,
                            featureKey,
                            enabled,
                            departmentId,
                        )
                    }
                    pendingKey={pendingKey}
                    filters={empFilters}
                    setFilters={setEmpFilters}
                    onFilter={applyEmployeeFilters}
                    onReset={resetEmployeeFilters}
                />
            ) : null}

            <FeatureHistoryTable
                history={history}
                departments={departments}
                features={mvpFeatures}
                filters={historyFilters}
                setFilters={setHistoryFilters}
                onFilter={applyHistoryFilters}
                onReset={resetHistoryFilters}
                onPage={historyPage}
            />
        </div>
    );
}
