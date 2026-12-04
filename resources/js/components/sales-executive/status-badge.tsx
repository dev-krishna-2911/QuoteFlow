import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const styles: Record<string, string> = {
    draft: 'border-slate-200 bg-slate-50 text-slate-600',
    pending_approval: 'border-amber-200 bg-amber-50 text-amber-700',
    approved: 'border-blue-200 bg-blue-50 text-blue-700',
    rejected: 'border-red-200 bg-red-50 text-red-600',
    sent: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    accepted: 'border-green-200 bg-green-50 text-green-700',
    pending: 'border-amber-200 bg-amber-50 text-amber-700',
    completed: 'border-green-200 bg-green-50 text-green-700',
    active: 'border-green-200 bg-green-50 text-green-700',
    inactive: 'border-slate-200 bg-slate-50 text-slate-500',
};

export function SalesStatusBadge({
    status,
    label,
    className,
}: {
    status: string;
    label?: string;
    className?: string;
}) {
    return (
        <Badge
            variant="outline"
            className={cn(
                'font-medium',
                styles[status] ?? 'border-slate-200 bg-slate-50 text-slate-500',
                className,
            )}
        >
            {label ?? status.replace(/_/g, ' ')}
        </Badge>
    );
}
