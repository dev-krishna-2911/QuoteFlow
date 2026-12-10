import { Link, router, usePage } from '@inertiajs/react';
import { LogOut } from 'lucide-react';
import PlatformLogo from '@/components/platform-logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
    resolveActiveItem,
    superAdminNavigation,
} from '@/components/super-admin/super-admin-navigation';

/**
 * Shared navy Super Admin sidebar. One source of truth for all pages.
 * Follows the saved QuoteFlow dark-split theme (navy panel, blue-600 accent).
 */
export function SuperAdminSidebar({
    className,
    onNavigate,
}: {
    className?: string;
    onNavigate?: () => void;
}) {
    const { url, props } = usePage();
    const { name } = props as {
        name?: string;
    };
    const active = resolveActiveItem(url);

    const handleLogout = () => {
        onNavigate?.();
        router.flushAll();
        router.post('/logout');
    };

    return (
        <aside
            className={cn(
                'flex w-64 shrink-0 flex-col bg-[#0d1829] text-white',
                className,
            )}
        >
            <div className="flex h-16 items-center gap-3 border-b border-white/10 px-4">
                <PlatformLogo className="size-9" />
                <div className="grid leading-tight">
                    <span className="text-base leading-tight font-semibold text-white">
                        {name || 'QuoteFlow'}
                    </span>
                    <span className="text-xs text-slate-400">Super Admin</span>
                </div>
            </div>

            <nav
                aria-label="Super Admin navigation"
                className="flex-1 overflow-y-auto px-3 py-4"
            >
                <ul className="flex flex-col gap-1">
                    {superAdminNavigation.map((item) => {
                        const isActive = active?.href === item.href;
                        const Icon = item.icon;

                        return (
                            <li key={item.href}>
                                <Link
                                    href={item.href}
                                    onClick={onNavigate}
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
                <Button
                    type="button"
                    variant="ghost"
                    onClick={handleLogout}
                    className="h-10 w-full justify-start gap-3 px-3 text-slate-300 hover:bg-white/5 hover:text-white"
                >
                    <LogOut className="size-4 shrink-0" aria-hidden />
                    <span>Logout</span>
                </Button>
            </div>
        </aside>
    );
}
