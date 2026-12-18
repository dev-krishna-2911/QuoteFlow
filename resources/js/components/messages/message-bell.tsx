import { Link, router, usePage } from '@inertiajs/react';
import { Bell } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** How often the badge asks the server for a fresh count while the tab is visible. */
const POLL_MS = 20000;

/*
 * The unread count comes with every page (the shared `unreadMessages` prop).
 * Between page loads the bell polls a tiny JSON endpoint, so a new message
 * shows up without a reload. The polled value wins until the next page
 * response arrives, which is at least as fresh.
 */
let polled: number | null = null;
const listeners = new Set<() => void>();

function setPolled(value: number | null) {
    if (polled === value) {
        return;
    }

    polled = value;
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}

export function useUnreadMessages(): number {
    const prop = Number(usePage().props.unreadMessages ?? 0);
    const live = useSyncExternalStore(
        subscribe,
        () => polled,
        () => null,
    );

    return live ?? prop;
}

/** Keeps the count fresh. Mount once per layout (the bell does it). */
function useUnreadMessagesPoll() {
    useEffect(() => {
        let stopped = false;
        let busy = false;

        const refresh = async () => {
            if (busy || document.hidden) {
                return;
            }

            busy = true;

            try {
                const response = await fetch('/messages/unread-count', {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                });

                if (response.ok) {
                    const data = (await response.json()) as {
                        unread?: unknown;
                    };

                    if (!stopped && typeof data.unread === 'number') {
                        setPolled(data.unread);
                    }
                }
            } catch {
                // Offline or signed out: keep the last known count.
            } finally {
                busy = false;
            }
        };

        const timer = window.setInterval(refresh, POLL_MS);
        const onVisible = () => {
            if (!document.hidden) {
                void refresh();
            }
        };
        document.addEventListener('visibilitychange', onVisible);
        // A page response carries its own fresh count.
        const stopListening = router.on('success', () => setPolled(null));

        return () => {
            stopped = true;
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
            stopListening();
        };
    }, []);
}

/** Red count pill for the Messages menu entry; renders nothing at zero. */
export function UnreadMessagesBadge({ className }: { className?: string }) {
    const unread = useUnreadMessages();

    if (unread <= 0) {
        return null;
    }

    const label = `${unread} unread ${unread === 1 ? 'message' : 'messages'}`;

    return (
        <span
            className={cn(
                'ml-auto min-w-5 rounded-full bg-red-500 px-1.5 py-0.5 text-center text-[11px] leading-4 font-semibold text-white',
                className,
            )}
            aria-label={label}
            title={label}
        >
            {unread > 99 ? '99+' : unread}
        </span>
    );
}

export function MessageBell({ href }: { href: string }) {
    useUnreadMessagesPoll();
    const unread = useUnreadMessages();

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
