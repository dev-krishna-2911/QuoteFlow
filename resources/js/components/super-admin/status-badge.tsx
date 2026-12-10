import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export type ActivityStatus = 'Completed' | 'Updated' | 'Inactive' | 'Failed';

const styles: Record<string, string> = {
    Completed: 'border-green-200 bg-green-50 text-green-600',
    Updated: 'border-blue-200 bg-blue-50 text-blue-600',
    Inactive: 'border-slate-200 bg-slate-50 text-slate-500',
    Failed: 'border-red-200 bg-red-50 text-red-600',
};

export function StatusBadge({ status }: { status: string }) {
    return (
        <Badge
            variant="outline"
            className={cn('font-medium', styles[status] ?? styles.Inactive)}
        >
            {status}
        </Badge>
    );
}
