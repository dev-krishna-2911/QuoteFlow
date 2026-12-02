import { Link, router, usePage } from '@inertiajs/react';
import { Bell, ChevronRight, LogOut, Menu, Receipt } from 'lucide-react';
import { useState } from 'react';
import PlatformLogo from '@/components/platform-logo';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useInitials } from '@/hooks/use-initials';
import { cn } from '@/lib/utils';
import type { User } from '@/types';

const nav = [{ title: 'Dashboard', href: '/sales-executive', icon: Receipt }];

/** Shared layout for the Sales Executive module. Saved QuoteFlow theme. */
export default function SalesExecutiveLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const [mobileOpen, setMobileOpen] = useState(false);
    const { url, props } = usePage();
    const user = props.auth?.user as User | null;
    const { name: platformName } = props as { name?: string };
    const path = url.split('?')[0];
    const getInitials = useInitials();

    const sidebar = (
        <aside className="flex w-64 shrink-0 flex-col bg-[#0d1829] text-white">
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
                className="flex-1 px-3 py-4"
            >
                <ul className="flex flex-col gap-1">
                    {nav.map((item) => {
                        const isActive =
                            item.href === '/sales-executive'
                                ? path === '/sales-executive' ||
                                  path === '/sales-executive/dashboard'
                                : path.startsWith(item.href);
                        const Icon = item.icon;

                        return (
                            <li key={item.href}>
                                <Link
                                    href={item.href}
                                    onClick={() => setMobileOpen(false)}
                                    aria-current={isActive ? 'page' : undefined}
                                    className={cn(
                                        'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium',
                                        isActive
                                            ? 'bg-blue-600 text-white'
                                            : 'text-slate-300 hover:bg-white/5 hover:text-white',
                                    )}
                                >
                                    <Icon className="size-4" aria-hidden />
                                    {item.title}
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
                            <Menu className="size-5" />
                        </Button>
                        <PlatformLogo className="size-8 lg:hidden" />
                        <nav aria-label="Breadcrumb" className="min-w-0">
                            <ol className="flex items-center gap-1.5 text-sm text-slate-500">
                                <li className="truncate">
                                    {platformName || 'Sales Executive'}
                                </li>
                                <li aria-hidden className="text-slate-300">
                                    <ChevronRight className="size-3.5" />
                                </li>
                                <li className="font-medium text-slate-900">
                                    Dashboard
                                </li>
                            </ol>
                        </nav>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Notifications"
                            className="text-slate-500"
                        >
                            <Bell className="size-5" />
                        </Button>
                        <div className="flex items-center gap-2">
                            <Avatar className="size-8 rounded-full">
                                <AvatarFallback className="rounded-lg bg-blue-600 text-xs font-semibold text-white">
                                    {user ? getInitials(user.name) : '?'}
                                </AvatarFallback>
                            </Avatar>
                            <span className="hidden min-w-0 sm:grid sm:leading-tight">
                                <span className="truncate text-sm font-medium text-slate-900">
                                    {user?.name ?? 'Sales Executive'}
                                </span>
                                <span className="truncate text-xs text-slate-500">
                                    Sales Executive
                                </span>
                            </span>
                        </div>
                    </div>
                </header>
                <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
            </div>
        </div>
    );
}
