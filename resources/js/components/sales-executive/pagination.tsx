import { Button } from '@/components/ui/button';

export function SalesPagination({
    page,
    lastPage,
    total,
    onPageChange,
}: {
    page: number;
    lastPage: number;
    total: number;
    onPageChange: (page: number) => void;
}) {
    if (total === 0) {
        return null;
    }

    return (
        <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
                Page {page} of {Math.max(lastPage, 1)} · {total} total
            </p>
            <div className="flex items-center gap-2">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => onPageChange(page - 1)}
                    className="border-slate-300"
                >
                    Previous
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= lastPage}
                    onClick={() => onPageChange(page + 1)}
                    className="border-slate-300"
                >
                    Next
                </Button>
            </div>
        </div>
    );
}
