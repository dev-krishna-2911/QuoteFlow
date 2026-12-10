import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function StatCard({
    label,
    value,
    icon: Icon,
    supporting,
    unavailable = false,
    className,
}: {
    label: string;
    value: number | string | null;
    icon: LucideIcon;
    supporting?: string;
    unavailable?: boolean;
    className?: string;
}) {
    const display =
        value === null || value === undefined || unavailable ? '—' : value;

    return (
        <Card
            className={cn('rounded-2xl border-slate-200 shadow-sm', className)}
        >
            <CardContent className="flex items-start justify-between gap-3 p-5">
                <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-500">
                        {label}
                    </p>
                    <p className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
                        {display}
                    </p>
                    {supporting ? (
                        <p className="mt-1 text-xs text-slate-500">
                            {supporting}
                        </p>
                    ) : null}
                </div>
                <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600"
                    aria-hidden
                >
                    <Icon className="size-5" />
                </span>
            </CardContent>
        </Card>
    );
}
