import { Badge } from '@/components/ui/badge';

export function EmployeeStatusBadge({ status }: { status: string | null }) {
    const active = status === 'active';

    return (
        <Badge
            variant="outline"
            className={
                active
                    ? 'border-green-200 bg-green-50 text-green-600'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
            }
        >
            {status ?? 'unknown'}
        </Badge>
    );
}
