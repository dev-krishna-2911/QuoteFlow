import type { LucideIcon } from 'lucide-react';
import {
    BarChart3,
    Boxes,
    FileText,
    LayoutDashboard,
    LogOut,
    Plug,
    Receipt,
    Settings,
    Tags,
    UserCircle,
    Users,
} from 'lucide-react';

export type DepartmentAdminNavItem = {
    title: string;
    href: string;
    icon: LucideIcon;
    /** When true, no backend table/module exists; route shows an honest unavailable page. */
    unavailable?: boolean;
};

/** Single source of truth for the shared Department Admin sidebar. */
export const departmentAdminNavigation: DepartmentAdminNavItem[] = [
    { title: 'Dashboard', href: '/department-admin', icon: LayoutDashboard },
    { title: 'Employees', href: '/department-admin/employees', icon: Users },
    {
        title: 'Products & Services',
        href: '/department-admin/products-services',
        icon: Boxes,
        unavailable: true,
    },
    {
        title: 'Customers',
        href: '/department-admin/customers',
        icon: UserCircle,
        unavailable: true,
    },
    {
        title: 'Pricing',
        href: '/department-admin/pricing',
        icon: Tags,
        unavailable: true,
    },
    {
        title: 'Quotation Templates',
        href: '/department-admin/quotation-templates',
        icon: FileText,
        unavailable: true,
    },
    {
        title: 'Integrations',
        href: '/department-admin/integrations',
        icon: Plug,
        unavailable: true,
    },
    { title: 'Reports', href: '/department-admin/reports', icon: BarChart3 },
    {
        title: 'Quotations',
        href: '/department-admin/quotations',
        icon: Receipt,
        unavailable: true,
    },
    { title: 'Settings', href: '/department-admin/settings', icon: Settings },
];

export const departmentAdminLogout = { title: 'Logout', icon: LogOut };

export function resolveDepartmentAdminActive(
    url: string,
    items: DepartmentAdminNavItem[] = departmentAdminNavigation,
): DepartmentAdminNavItem | null {
    const path = url.split('?')[0].split('#')[0];
    const sorted = [...items].sort((a, b) => b.href.length - a.href.length);

    for (const item of sorted) {
        if (item.href === '/department-admin') {
            if (
                path === '/department-admin' ||
                path === '/department-admin/dashboard'
            ) {
                return item;
            }

            continue;
        }

        if (path === item.href || path.startsWith(`${item.href}/`)) {
            return item;
        }
    }

    return null;
}

export const departmentAdminBreadcrumbRoot = 'Department Admin';
