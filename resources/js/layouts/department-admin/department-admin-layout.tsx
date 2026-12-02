import { Link, router, usePage } from '@inertiajs/react';
import { Bell, ChevronRight, Menu } from 'lucide-react';
import { useState } from 'react';
import PlatformLogo from '@/components/platform-logo';
import { UserMenuContent } from '@/components/user-menu-content';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useInitials } from '@/hooks/use-initials';
import { cn } from '@/lib/utils';
import {
    departmentAdminBreadcrumbRoot,
    departmentAdminLogout,
    departmentAdminNavigation,
    resolveDepartmentAdminActive,
} from '@/components/department-admin/department-admin-navigation';
import type { User } from '@/types';

/**
 * Single shared layout for every Department Admin page. Navy sidebar + light
 * content, saved QuoteFlow theme. Same nav everywhere; active auto; mobile drawer.
 */
export default function DepartmentAdminLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const [mobileOpen, setMobileOpen] = useState(false);
    const { url, props } = usePage();
    const user = props.auth?.user as User | null;
    const { name: platformName } = props as { name?: string };
    const active = resolveDepartmentAdminActive(url);
    const title = active?.title ?? 'Dashboard';
    const getInitials = useInitials();

    // Department name from shared prop if a page provides it; else neutral.
    const departmentName =
        (props as { department?: { name?: string } }).department?.name ?? null;

    const sidebar = (
        <aside className="flex w-64 shrink-0 flex-col bg-[#0d1829] text-white">
            <div className="flex h-16 items-center gap-3 border-b border-white/10 px-4">
                <PlatformLogo className="size-9" />
                <div className="grid leading-tight">
                    <span className="text-base leading-tight font-semibold text-white">
                        {platformName || 'QuoteFlow'}
                    </span>
                    <span className="text-xs text-slate-400">
                        Department Admin
                    </span>
                </div>
            </div>

            <nav
                aria-label="Department Admin navigation"
                className="flex-1 overflow-y-auto px-3 py-4"
            >
                <ul className="flex flex-col gap-1">
                    {departmentAdminNavigation.map((item) => {
                        const isActive = active?.href === item.href;
                        const Icon = item.icon;

                        return (
                            <li key={item.href}>
                                <Link
                                    href={item.href}
                                    onClick={() => setMobileOpen(false)}
                                    aria-current={isActive ? 'page' : undefined}
                                    className={cn(
                                        'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
                                        isActive
                                            ? 'bg-blue-600 text-white shadow-xs'
                                            : 'text-slate-300 hover:bg-white/5 hover:text-white',
                                    )}
                                >
                                    <Icon
                                        className="size-4 shrink-0"
                                        aria-hidden
                                    />
                                    <span className="truncate">
                                        {item.title}
                                    </span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            </nav>

            <div className="border-t border-white/10 p-3">
                <button
                    type="button"
                    onClick={() => {
                        setMobileOpen(false);
                        router.flushAll();
                        router.post('/logout');
                    }}
                    className={cn(
                        'flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white',
                    )}
                >
                    <departmentAdminLogout.icon
                        className="size-4 shrink-0"
                        aria-hidden
                    />
                    <span>{departmentAdminLogout.title}</span>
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
                        Department Admin navigation
                    </SheetTitle>
                    <div className="w-full [&>aside]:w-full">{sidebar}</div>
                </SheetContent>
            </Sheet>

            <div className="flex min-w-0 flex-1 flex-col">
                <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="lg:hidden"
                            onClick={() => setMobileOpen(true)}
                            aria-label="Open navigation"
                        >
                            <Menu className="size-5" aria-hidden />
                        </Button>
                        <PlatformLogo className="size-8 lg:hidden" />
                        <div className="min-w-0">
                            {departmentName ? (
                                <p className="truncate text-xs text-slate-500">
                                    {departmentName}
                                </p>
                            ) : null}
                            <nav aria-label="Breadcrumb" className="min-w-0">
                                <ol className="flex items-center gap-1.5 text-sm text-slate-500">
                                    <li className="truncate">
                                        {platformName ||
                                            departmentAdminBreadcrumbRoot}
                                    </li>
                                    <li aria-hidden className="text-slate-300">
                                        <ChevronRight className="size-3.5" />
                                    </li>
                                    <li
                                        className="truncate font-medium text-slate-900"
                                        aria-current="page"
                                    >
                                        {title}
                                    </li>
                                </ol>
                            </nav>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Notifications"
                            className="relative text-slate-500 hover:text-slate-700"
                        >
                            <Bell className="size-5" aria-hidden />
                        </Button>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-slate-100 focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
                                >
                                    <Avatar className="size-8 overflow-hidden rounded-full">
                                        <AvatarImage
                                            src={user?.avatar}
                                            alt={user?.name ?? 'Admin'}
                                        />
                                        <AvatarFallback className="rounded-lg bg-blue-600 text-xs font-semibold text-white">
                                            {user
                                                ? getInitials(user.name)
                                                : '?'}
                                        </AvatarFallback>
                                    </Avatar>
                                    <span className="hidden min-w-0 sm:grid sm:leading-tight">
                                        <span className="truncate text-sm font-medium text-slate-900">
                                            {user?.name ?? 'Admin'}
                                        </span>
                                        <span className="truncate text-xs text-slate-500">
                                            Department Admin
                                        </span>
                                    </span>
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                className="w-56 rounded-lg"
                                align="end"
                            >
                                {user ? (
                                    <UserMenuContent user={user} />
                                ) : (
                                    <Link
                                        href="/login"
                                        className="block px-2 py-1.5 text-sm"
                                    >
                                        Log in
                                    </Link>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </header>

                <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
            </div>
        </div>
    );
}
