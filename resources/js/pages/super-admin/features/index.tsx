import { Head } from '@inertiajs/react';
import { FeatureManagementPage } from '@/components/super-admin/features/FeatureManagementPage';
import type { DepartmentOption } from '@/types/super-admin';
import type {
    DepartmentPermissionRow,
    MvpFeature,
} from '@/components/super-admin/features/DepartmentFeaturePermissionsCard';
import type {
    EmployeeFeature,
    EmployeePermissionPage,
} from '@/components/super-admin/features/EmployeeFeaturePermissionsCard';
import type { FeatureHistoryPage } from '@/components/super-admin/features/FeatureHistoryTable';
import type { FeatureFilters } from '@/components/super-admin/features/FeatureManagementPage';

export default function FeatureManagementIndex({
    title = 'Feature Management',
    mvpFeatures = [],
    employeeFeatures = [],
    departmentPermissions = [],
    employeePermissions = {
        data: [],
        current_page: 1,
        last_page: 1,
        per_page: 15,
        total: 0,
    },
    history = {
        data: [],
        current_page: 1,
        last_page: 1,
        per_page: 15,
        total: 0,
    },
    departments = [],
    filters,
}: {
    title?: string;
    mvpFeatures?: MvpFeature[];
    employeeFeatures?: EmployeeFeature[];
    departmentPermissions?: DepartmentPermissionRow[];
    employeePermissions?: EmployeePermissionPage;
    history?: FeatureHistoryPage;
    departments?: DepartmentOption[];
    filters: FeatureFilters;
}) {
    return (
        <>
            <Head title="Feature Management" />
            <FeatureManagementPage
                title={title}
                description="Grant or revoke module access independently for each department"
                mvpFeatures={mvpFeatures}
                employeeFeatures={employeeFeatures}
                departmentPermissions={departmentPermissions}
                employeePermissions={employeePermissions}
                history={history}
                departments={departments}
                filters={filters}
                isSuperAdmin
            />
        </>
    );
}
