import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function SalesEmptyState({
    icon: Icon,
    title,
    description,
    action,
}: {
    icon: LucideIcon;
    title: string;
    description: string;
    action?: ReactNode;
}) {
    return (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-white text-slate-400 shadow-sm">
                <Icon className="size-6" aria-hidden />
            </span>
            <p className="mt-4 text-sm font-semibold text-slate-900">{title}</p>
            <p className="mt-1 max-w-md text-sm text-slate-500">
                {description}
            </p>
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}
