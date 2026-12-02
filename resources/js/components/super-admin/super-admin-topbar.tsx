import { Link, usePage } from '@inertiajs/react';
import { Bell, ChevronRight, Menu } from 'lucide-react';
import PlatformLogo from '@/components/platform-logo';
import { UserMenuContent } from '@/components/user-menu-content';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useInitials } from '@/hooks/use-initials';
import { cn } from '@/lib/utils';
import {
    resolveActiveItem,
    superAdminBreadcrumbRoot,
} from '@/components/super-admin/super-admin-navigation';
import type { User } from '@/types';

/**
 * Shared topbar: breadcrumb `Platform Admin > X`, page title, notifications,
 * and authenticated user profile dropdown. One source of truth for all pages.
 */
export function SuperAdminTopbar({
    onOpenMobileNav,
}: {
    onOpenMobileNav?: () => void;
}) {
    const { url, props } = usePage();
    const user = props.auth?.user as User | null;
    const { name: platformName } = props as { name?: string };
    const active = resolveActiveItem(url);
    const title = active?.title ?? 'Dashboard';
    const getInitials = useInitials();

    return (
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="lg:hidden"
                    onClick={onOpenMobileNav}
                    aria-label="Open navigation"
                >
                    <Menu className="size-5" aria-hidden />
                </Button>

                <PlatformLogo className="size-8 lg:hidden" />

                <nav aria-label="Breadcrumb" className="min-w-0">
                    <ol className="flex items-center gap-1.5 text-sm text-slate-500">
                        <li className="truncate">
                            {platformName || superAdminBreadcrumbRoot}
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
                            className={cn(
                                'flex items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-slate-100 focus-visible:ring-[3px] focus-visible:ring-blue-500/30',
                            )}
                        >
                            {user ? (
                                <>
                                    <Avatar className="size-8 overflow-hidden rounded-full">
                                        <AvatarImage
                                            src={user.avatar}
                                            alt={user.name}
                                        />
                                        <AvatarFallback className="rounded-lg bg-blue-600 text-xs font-semibold text-white">
                                            {getInitials(user.name)}
                                        </AvatarFallback>
                                    </Avatar>
                                    <span className="hidden min-w-0 sm:grid sm:leading-tight">
                                        <span className="truncate text-sm font-medium text-slate-900">
                                            {user.name}
                                        </span>
                                        <span className="truncate text-xs text-slate-500">
                                            Super Admin
                                        </span>
                                    </span>
                                </>
                            ) : (
                                <span className="text-sm text-slate-500">
                                    Account
                                </span>
                            )}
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
    );
}
