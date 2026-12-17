import { Link, usePage } from '@inertiajs/react';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function MessageBell({ href }: { href: string }) {
    const unread = Number(usePage().props.unreadMessages ?? 0);

    return (
        <Button
            asChild
            variant="ghost"
            size="icon"
            className="relative text-slate-500 hover:text-slate-700"
        >
            <Link
                href={href}
                aria-label={
                    unread > 0 ? `${unread} unread messages` : 'Messages'
                }
            >
                <Bell className="size-5" aria-hidden />
                {unread > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] leading-4 font-semibold text-white">
                        {unread > 99 ? '99+' : unread}
                    </span>
                )}
            </Link>
        </Button>
    );
}
