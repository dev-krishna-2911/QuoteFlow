import { Link, usePage } from '@inertiajs/react';
import {
    Boxes,
    ClipboardCheck,
    FileText,
    IdCard,
    LayoutTemplate,
    Paperclip,
    Package,
    Tags,
    Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const tabs = [
    {
        title: 'Quotations',
        href: '/sales-executive/quotations',
        icon: FileText,
    },
    { title: 'Customers', href: '/sales-executive/customers', icon: Users },
    { title: 'Items', href: '/sales-executive/items', icon: Boxes },
    {
        title: 'Products & Services',
        href: '/sales-executive/products',
        icon: Package,
    },
    {
        title: 'Layouts',
        href: '/sales-executive/layouts',
        icon: LayoutTemplate,
    },
    {
        title: 'Annexures',
        href: '/sales-executive/annexures',
        icon: Paperclip,
    },
    {
        title: 'Quotation profile',
        href: '/sales-executive/quotation-profile',
        icon: IdCard,
    },
];

// Pages only a Department Admin has, placed after the tab they belong beside.
const adminTabs = [
    {
        after: '/sales-executive/quotations',
        tab: {
            title: 'Approvals',
            href: '/department-admin/quotations',
            icon: ClipboardCheck,
        },
    },
    {
        after: '/sales-executive/products',
        tab: {
            title: 'Pricing',
            href: '/department-admin/pricing',
            icon: Tags,
        },
    },
];

/**
 * Tabs shared by the Manage Quotations pages. Each tab keeps its own address;
 * the server still checks access on every page.
 */
export function SalesManageTabs() {
    const { url, props } = usePage();
    const path = url.split('?')[0].replace(/\/$/, '');
    const isAdmin =
        (props as { salesWorkspace?: string }).salesWorkspace ===
            'department_admin' || path.startsWith('/department-admin');
    const visibleTabs = isAdmin
        ? tabs.flatMap((tab) => [
              tab,
              ...adminTabs
                  .filter((extra) => extra.after === tab.href)
                  .map((extra) => extra.tab),
          ])
        : tabs;
    // Sub-pages (a layout's editor) keep their tab lit.
    const isActive = (href: string) =>
        path === href ||
        ((href === '/department-admin/quotations' ||
            href === '/sales-executive/layouts' ||
            href === '/sales-executive/items') &&
            path.startsWith(href + '/'));

    return (
        <nav
            aria-label="Manage Quotations sections"
            className="-mb-2 flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_0_#e2e8f0]"
        >
            {visibleTabs.map((tab) => {
                const active = isActive(tab.href);
                const Icon = tab.icon;

                return (
                    <Link
                        key={tab.href}
                        href={tab.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                            'flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors',
                            active
                                ? 'border-blue-600 text-blue-700'
                                : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800',
                        )}
                    >
                        <Icon className="size-4" aria-hidden />
                        {tab.title}
                    </Link>
                );
            })}
        </nav>
    );
}
