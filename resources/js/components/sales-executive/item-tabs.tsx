import { Link, usePage } from '@inertiajs/react';
import { cn } from '@/lib/utils';

/**
 * Sub-tabs of the Items page: the items themselves, the spec templates they
 * start from and the field names and values their spec grid suggests.
 */
export function ItemSubTabs({
    itemCount,
    templateCount,
}: {
    itemCount?: number;
    templateCount?: number;
}) {
    const { url } = usePage();
    const path = url.split('?')[0].replace(/\/$/, '');
    const tabs = [
        {
            title: 'Items',
            href: '/sales-executive/items',
            count: itemCount,
        },
        {
            title: 'Spec templates',
            href: '/sales-executive/items/templates',
            count: templateCount,
        },
        {
            title: 'Fields and values',
            href: '/sales-executive/items/fields',
            count: undefined,
        },
    ];

    return (
        <nav
            aria-label="Items sections"
            className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1"
        >
            {tabs.map((tab) => {
                const active = path === tab.href;

                return (
                    <Link
                        key={tab.href}
                        href={tab.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                            'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                            active
                                ? 'bg-white text-blue-700 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900',
                        )}
                    >
                        {tab.title}
                        {tab.count !== undefined && (
                            <span className="ml-1.5 text-xs text-slate-400">
                                {tab.count}
                            </span>
                        )}
                    </Link>
                );
            })}
        </nav>
    );
}
