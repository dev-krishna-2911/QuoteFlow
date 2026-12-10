import { Bell, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SettingsSection = 'general' | 'security' | 'notifications';

const ITEMS: {
    key: SettingsSection;
    label: string;
    icon: typeof SlidersHorizontal;
}[] = [
    { key: 'general', label: 'General Settings', icon: SlidersHorizontal },
    { key: 'security', label: 'User & Security Settings', icon: ShieldCheck },
    { key: 'notifications', label: 'Notification Settings', icon: Bell },
];

/**
 * Compact left settings navigation. Selecting an item highlights it and swaps
 * the right content panel without touching the shared sidebar/topbar.
 */
export function SettingsNavigation({
    active,
    onSelect,
}: {
    active: SettingsSection;
    onSelect: (section: SettingsSection) => void;
}) {
    return (
        <nav
            aria-label="Settings sections"
            className="w-full shrink-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:w-64"
        >
            <ul className="flex flex-col gap-1">
                {ITEMS.map((item) => {
                    const isActive = active === item.key;
                    const Icon = item.icon;

                    return (
                        <li key={item.key}>
                            <button
                                type="button"
                                onClick={() => onSelect(item.key)}
                                aria-current={isActive ? 'page' : undefined}
                                className={cn(
                                    'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors',
                                    isActive
                                        ? 'bg-blue-600 text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                                )}
                            >
                                <Icon className="size-4 shrink-0" aria-hidden />
                                <span className="truncate">{item.label}</span>
                            </button>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
