import type { LucideIcon } from 'lucide-react';
import {
    Activity,
    BarChart3,
    Building2,
    LayoutDashboard,
    ScrollText,
    Settings,
    ShieldCheck,
    Users,
} from 'lucide-react';

export type SuperAdminNavItem = {
    title: string;
    href: string;
    icon: LucideIcon;
    /** Extra route prefixes that should also mark this item active. */
    match?: string[];
};

/**
 * Single source of truth for the shared Super Admin sidebar navigation.
 * Every page inside `super-admin/*` reuses this list.
 */
export const superAdminNavigation: SuperAdminNavItem[] = [
    { title: 'Dashboard', href: '/super-admin', icon: LayoutDashboard },
    {
        title: 'Department Management',
        href: '/super-admin/departments',
        icon: Building2,
    },
    { title: 'Admin Management', href: '/super-admin/admins', icon: Users },
    {
        title: 'Feature Management',
        href: '/super-admin/features',
        icon: ShieldCheck,
    },
    {
        title: 'Activity Monitoring',
        href: '/super-admin/activity',
        icon: Activity,
    },
    { title: 'Reports', href: '/super-admin/reports', icon: BarChart3 },
    { title: 'Audit Logs', href: '/super-admin/audit-logs', icon: ScrollText },
    { title: 'Settings', href: '/super-admin/settings', icon: Settings },
];

export const superAdminBreadcrumbRoot = 'Platform Admin';

/** Map a current URL to its active nav item. */
export function resolveActiveItem(
    url: string,
    items: SuperAdminNavItem[] = superAdminNavigation,
): SuperAdminNavItem | null {
    const path = url.split('?')[0].split('#')[0];
    const sorted = [...items].sort((a, b) => b.href.length - a.href.length);

    for (const item of sorted) {
        const candidates = [item.href, ...(item.match ?? [])];

        for (const candidate of candidates) {
            if (item.href === '/super-admin') {
                if (path === '/super-admin') {
                    return item;
                }

                continue;
            }

            if (path === candidate || path.startsWith(`${candidate}/`)) {
                return item;
            }
        }
    }

    return null;
}
