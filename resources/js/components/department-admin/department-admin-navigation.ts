import type { LucideIcon } from 'lucide-react';
import {
    BarChart3,
    Building2,
    ClipboardList,
    History,
    LayoutDashboard,
    LogOut,
    MessageSquare,
    PhoneCall,
    Plug,
    Settings,
    Users,
} from 'lucide-react';

export type DepartmentAdminNavItem = {
    title: string;
    href: string;
    icon: LucideIcon;
};

/** Single source of truth for the shared Department Admin sidebar. */
export const departmentAdminNavigation: DepartmentAdminNavItem[] = [
    { title: 'Dashboard', href: '/department-admin', icon: LayoutDashboard },
    // Quotations, approvals, customers, items, pricing and layouts are tabs inside.
    {
        title: 'Manage Quotations',
        href: '/sales-executive/quotations',
        icon: ClipboardList,
    },
    { title: 'Employees', href: '/department-admin/employees', icon: Users },
    {
        title: 'Messages',
        href: '/department-admin/messages',
        icon: MessageSquare,
    },
    {
        title: 'Leads & Follow-ups',
        href: '/department-admin/leads',
        icon: PhoneCall,
    },
    { title: 'Reports', href: '/department-admin/reports', icon: BarChart3 },
    { title: 'Activity', href: '/department-admin/activity', icon: History },
    {
        title: 'Integrations',
        href: '/department-admin/integrations',
        icon: Plug,
    },
    {
        title: 'Company details',
        href: '/department-admin/company',
        icon: Building2,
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

    // Every Manage Quotations tab lights the same entry.
    if (
        path.startsWith('/sales-executive') ||
        path.startsWith('/department-admin/quotations') ||
        path.startsWith('/department-admin/pricing')
    ) {
        return (
            items.find((item) => item.href === '/sales-executive/quotations') ??
            null
        );
    }

    return null;
}

export const departmentAdminBreadcrumbRoot = 'Department Admin';
