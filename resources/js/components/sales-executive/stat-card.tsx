import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function SalesStatCard({
    label,
    value,
    hint,
    icon: Icon,
    accent = 'blue',
    className,
}: {
    label: string;
    value: number | string;
    hint?: string;
    icon: LucideIcon;
    accent?: 'blue' | 'slate' | 'amber' | 'red' | 'green' | 'indigo';
    className?: string;
}) {
    const accents: Record<string, string> = {
        blue: 'bg-blue-50 text-blue-600',
        slate: 'bg-slate-100 text-slate-600',
        amber: 'bg-amber-50 text-amber-600',
        red: 'bg-red-50 text-red-600',
        green: 'bg-green-50 text-green-600',
        indigo: 'bg-indigo-50 text-indigo-600',
    };

    return (
        <Card
            className={cn(
                'rounded-2xl border-slate-200 bg-white shadow-sm',
                className,
            )}
        >
            <CardContent className="flex items-start justify-between gap-3 p-5">
                <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-500">
                        {label}
                    </p>
                    <p className="mt-1 truncate text-2xl font-semibold tracking-tight text-slate-900">
                        {value}
                    </p>
                    {hint && (
                        <p className="mt-1 text-xs text-slate-400">{hint}</p>
                    )}
                </div>
                <span
                    className={cn(
                        'grid size-10 shrink-0 place-items-center rounded-xl',
                        accents[accent] ?? accents.blue,
                    )}
                >
                    <Icon className="size-5" aria-hidden />
                </span>
            </CardContent>
        </Card>
    );
}
