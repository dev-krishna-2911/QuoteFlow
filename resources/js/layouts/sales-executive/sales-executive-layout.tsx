import { Link, router, usePage } from '@inertiajs/react';
import {
    BarChart3,
    Bell,
    CalendarClock,
    ChevronRight,
    ClipboardList,
    FilePlus2,
    Inbox,
    LayoutDashboard,
    LogOut,
    Menu,
    UserCircle,
} from 'lucide-react';
import { useState } from 'react';
import PlatformLogo from '@/components/platform-logo';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useInitials } from '@/hooks/use-initials';
import DepartmentAdminLayout from '@/layouts/department-admin/department-admin-layout';
import { cn } from '@/lib/utils';
import type { User } from '@/types';

type NavItem = {
    title: string;
    href: string;
    icon: typeof LayoutDashboard;
};

// Shared pages first, then the Sales Executive module's own pages.
const navigationGroups: { label: string; items: NavItem[] }[] = [
    {
        label: 'Workspace',
        items: [
            {
                title: 'Dashboard',
                href: '/sales-executive',
                icon: LayoutDashboard,
            },
            {
                title: 'Reports',
                href: '/sales-executive/reports',
                icon: BarChart3,
            },
            {
                title: 'My Profile',
                href: '/sales-executive/profile',
                icon: UserCircle,
            },
        ],
    },
    {
        label: 'Sales',
        items: [
            {
                title: 'Create Quotation',
                href: '/sales-executive/quotations/create',
                icon: FilePlus2,
            },
            {
                title: 'Manage Quotations',
                href: '/sales-executive/quotations',
                icon: ClipboardList,
            },
            {
                title: 'Lead Management',
                href: '/sales-executive/leads',
                icon: Inbox,
            },
            {
                title: 'Follow-ups Management',
                href: '/sales-executive/follow-ups',
                icon: CalendarClock,
            },
        ],
    },
];

const pageLabels: Record<string, string> = {
    dashboard: 'Dashboard',
    quotations: 'Manage Quotations',
    create: 'Create Quotation',
    edit: 'Edit Quotation',
    customers: 'Customers',
    products: 'Products & Services',
    layouts: 'Layouts',
    'quotation-profile': 'Quotation profile',
    items: 'Items',
    templates: 'Spec templates',
    fields: 'Fields and values',
    'follow-ups': 'Follow-ups',
    leads: 'Lead Management',
    reports: 'Reports',
    profile: 'My Profile',
    integrations: 'Integrations',
    erp: 'ERP Integration',
};

function breadcrumbFor(path: string): string[] {
    const segments = path
        .replace(/^\/sales-executive\/?/, '')
        .split('/')
        .filter(Boolean);

    if (segments.length === 0) {
        return ['Dashboard'];
    }

    const labels = segments.map((segment) => {
        if (/^\d+$/.test(segment)) {
            return 'Quotation #' + segment;
        }

        return pageLabels[segment] ?? segment.replace(/-/g, ' ');
    });

    if (segments[0] === 'quotations' && segments[1] === 'create') {
        return ['Create Quotation'];
    }

    // Customers and Products & Services are tabs of Manage Quotations.
    if (
        segments[0] === 'customers' ||
        segments[0] === 'products' ||
        segments[0] === 'layouts' ||
        segments[0] === 'items' ||
        segments[0] === 'quotation-profile'
    ) {
        if (segments[0] === 'items' && /^\d+$/.test(segments[1] ?? '')) {
            return ['Manage Quotations', 'Items', 'Edit item'];
        }

        if (segments[0] === 'items' && segments[1] === 'create') {
            return ['Manage Quotations', 'Items', 'New item'];
        }

        if (segments[0] === 'layouts' && /^\d+$/.test(segments[1] ?? '')) {
            return ['Manage Quotations', 'Layouts', 'Edit layout'];
        }

        if (segments[0] === 'layouts' && segments[1] === 'create') {
            return ['Manage Quotations', 'Layouts', 'New layout'];
        }

        return ['Manage Quotations', ...labels];
    }

    return labels;
}

function isActive(path: string, href: string): boolean {
    if (href === '/sales-executive') {
        return (
            path === '/sales-executive' || path === '/sales-executive/dashboard'
        );
    }

    if (href === '/sales-executive/quotations/create') {
        return path === href;
    }

    // Manage Quotations covers the list, each quotation, and its tabs.
    if (href === '/sales-executive/quotations') {
        return (
            (path.startsWith(href) && path !== href + '/create') ||
            path.startsWith('/sales-executive/customers') ||
            path.startsWith('/sales-executive/products') ||
            path.startsWith('/sales-executive/layouts') ||
            path.startsWith('/sales-executive/items')
        );
    }

    return path.startsWith(href);
}

/** Shared layout for the Sales Executive module. Saved QuoteFlow theme. */
/** A Department Admin sees the same pages inside their own sidebar. */
export default function SalesExecutiveLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const { props } = usePage();

    if (
        (props as { salesWorkspace?: string }).salesWorkspace ===
        'department_admin'
    ) {
        return <DepartmentAdminLayout>{children}</DepartmentAdminLayout>;
    }

    return <SalesExecutiveShell>{children}</SalesExecutiveShell>;
}

function SalesExecutiveShell({ children }: { children: React.ReactNode }) {
    const [mobileOpen, setMobileOpen] = useState(false);
    const { url, props } = usePage();
    const user = props.auth?.user as User | null;
    const { name: platformName } = props as { name?: string };
    const department = (props as { department?: { name?: string | null } })
        .department;
    const followUpsOverdue =
        (props as { followUpsOverdue?: number | null }).followUpsOverdue ?? 0;
    const path = url.split('?')[0];
    const getInitials = useInitials();
    const crumbs = breadcrumbFor(path);

    const logout = () => {
        setMobileOpen(false);
        router.flushAll();
        router.post('/logout');
    };

    const sidebar = (
        <aside className="flex h-full w-64 shrink-0 flex-col bg-[#0d1829] text-white">
            <div className="flex h-16 items-center gap-3 border-b border-white/10 px-4">
                <PlatformLogo className="size-9" />
                <div className="grid leading-tight">
                    <span className="text-base font-semibold text-white">
                        {platformName || 'QuoteFlow'}
                    </span>
                    <span className="text-xs text-slate-400">
                        Sales Executive
                    </span>
                </div>
            </div>
            <nav
                aria-label="Sales Executive navigation"
                className="flex-1 overflow-y-auto px-3 py-4"
            >
                {navigationGroups.map((group, groupIndex) => (
                    <div
                        key={group.label}
                        className={cn(groupIndex > 0 && 'mt-5')}
                    >
                        <p className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                            {group.label}
                        </p>
                        <ul className="flex flex-col gap-1">
                            {group.items.map((item) => {
                                const active = isActive(path, item.href);
                                const Icon = item.icon;

                                return (
                                    <li key={item.href}>
                                        <Link
                                            href={item.href}
                                            onClick={() => setMobileOpen(false)}
                                            aria-current={
                                                active ? 'page' : undefined
                                            }
                                            className={cn(
                                                'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
                                                active
                                                    ? 'bg-blue-600 text-white shadow-sm'
                                                    : 'text-slate-300 hover:bg-white/5 hover:text-white',
                                            )}
                                        >
                                            <Icon
                                                className="size-4"
                                                aria-hidden
                                            />
                                            {item.title}
                                            {item.href ===
                                                '/sales-executive/follow-ups' &&
                                                followUpsOverdue > 0 && (
                                                    <span
                                                        className="ml-auto rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-semibold text-white"
                                                        aria-label={`${followUpsOverdue} overdue`}
                                                        title={`${followUpsOverdue} overdue`}
                                                    >
                                                        {followUpsOverdue}
                                                    </span>
                                                )}
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </nav>
            <div className="border-t border-white/10 p-3">
                <div className="mb-2 flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2">
                    <Avatar className="size-8">
                        <AvatarFallback className="bg-blue-600 text-xs font-semibold text-white">
                            {user ? getInitials(user.name) : '?'}
                        </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 leading-tight">
                        <p className="truncate text-sm font-medium text-white">
                            {user?.name ?? 'Sales Executive'}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                            {department?.name ?? 'Sales Executive'}
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={logout}
                    className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
                >
                    <LogOut className="size-4" aria-hidden />
                    Logout
                </button>
            </div>
        </aside>
    );

    return (
        <div className="flex min-h-svh w-full bg-slate-100">
            <div className="hidden lg:sticky lg:top-0 lg:flex lg:h-svh">
                {sidebar}
            </div>
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetContent
                    side="left"
                    className="w-64 gap-0 border-white/10 bg-[#0d1829] p-0 text-white [&>button]:text-white"
                >
                    <SheetTitle className="sr-only">
                        Sales Executive navigation
                    </SheetTitle>
                    {sidebar}
                </SheetContent>
            </Sheet>
            <div className="flex min-w-0 flex-1 flex-col">
                <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="lg:hidden"
                            onClick={() => setMobileOpen(true)}
                            aria-label="Open navigation"
                        >
                            <Menu className="size-5" />
                        </Button>
                        <PlatformLogo className="size-8 lg:hidden" />
                        <nav aria-label="Breadcrumb" className="min-w-0">
                            <ol className="flex items-center gap-1.5 text-sm text-slate-500">
                                <li className="hidden truncate sm:block">
                                    {platformName || 'QuoteFlow'}
                                </li>
                                <li
                                    aria-hidden
                                    className="hidden text-slate-300 sm:block"
                                >
                                    <ChevronRight className="size-3.5" />
                                </li>
                                {crumbs.map((crumb, index) => (
                                    <li
                                        key={`${crumb}-${index}`}
                                        className={cn(
                                            'flex min-w-0 items-center gap-1.5',
                                            index === crumbs.length - 1
                                                ? 'font-medium text-slate-900'
                                                : 'text-slate-500',
                                        )}
                                    >
                                        {index > 0 && (
                                            <span
                                                aria-hidden
                                                className="text-slate-300"
                                            >
                                                <ChevronRight className="size-3.5" />
                                            </span>
                                        )}
                                        <span className="truncate">
                                            {crumb}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </nav>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Notifications"
                                    className="relative text-slate-500"
                                >
                                    <Bell className="size-5" />
                                    <span className="absolute top-2 right-2 size-1.5 rounded-full bg-blue-600" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-72">
                                <DropdownMenuLabel>
                                    Notifications
                                </DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <div className="px-2 py-3 text-sm text-slate-500">
                                    No new notifications. Follow-up reminders
                                    appear here once scheduled.
                                </div>
                            </DropdownMenuContent>
                        </DropdownMenu>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    className="flex items-center gap-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                                    aria-label="Open profile menu"
                                >
                                    <Avatar className="size-9">
                                        <AvatarFallback className="bg-blue-600 text-xs font-semibold text-white">
                                            {user
                                                ? getInitials(user.name)
                                                : '?'}
                                        </AvatarFallback>
                                    </Avatar>
                                    <span className="hidden min-w-0 text-left sm:grid sm:leading-tight">
                                        <span className="truncate text-sm font-medium text-slate-900">
                                            {user?.name ?? 'Sales Executive'}
                                        </span>
                                        <span className="truncate text-xs text-slate-500">
                                            {department?.name ??
                                                'Sales Executive'}
                                        </span>
                                    </span>
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-60">
                                <DropdownMenuLabel className="font-normal">
                                    <div className="grid leading-tight">
                                        <span className="truncate text-sm font-medium text-slate-900">
                                            {user?.name ?? 'Sales Executive'}
                                        </span>
                                        <span className="truncate text-xs text-slate-500">
                                            {user?.email}
                                        </span>
                                        <span className="mt-1 text-xs font-medium text-blue-600">
                                            Sales Executive
                                            {department?.name
                                                ? ` · ${department.name}`
                                                : ''}
                                        </span>
                                    </div>
                                </DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem asChild>
                                    <Link href="/sales-executive/profile">
                                        <UserCircle className="size-4" />
                                        My Profile
                                    </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                    <Link href="/settings/security">
                                        Security & password
                                    </Link>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onSelect={logout}
                                    className="text-red-600 focus:text-red-600"
                                >
                                    <LogOut className="size-4" />
                                    Logout
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </header>
                <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
            </div>
        </div>
    );
}
