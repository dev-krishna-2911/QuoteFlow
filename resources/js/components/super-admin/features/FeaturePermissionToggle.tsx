import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Accessible on/off toggle. `checked` reflects saved DB state; `loading`
 * disables interaction while a backend request is in flight. Only updates the
 * caller on a confirmed backend success (no optimistic commit inside).
 */
export function FeaturePermissionToggle({
    checked,
    onToggle,
    loading = false,
    disabled = false,
    label,
    id,
}: {
    checked: boolean;
    onToggle: (next: boolean) => void;
    loading?: boolean;
    disabled?: boolean;
    label: string;
    id?: string;
}) {
    const isDisabled = disabled || loading;

    return (
        <button
            type="button"
            id={id}
            role="switch"
            aria-checked={checked}
            aria-label={label}
            aria-busy={loading}
            disabled={isDisabled}
            onClick={() => !isDisabled && onToggle(!checked)}
            className={cn(
                'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:ring-[3px] focus-visible:ring-blue-500/30 focus-visible:outline-none disabled:opacity-60',
                checked
                    ? 'border-green-600 bg-green-600'
                    : 'border-slate-300 bg-slate-200',
            )}
        >
            {loading ? (
                <Loader2
                    className="absolute inset-0 m-auto size-3 animate-spin text-white"
                    aria-hidden
                />
            ) : null}
            <span
                aria-hidden
                className={cn(
                    'size-4 rounded-full bg-white shadow-sm transition-transform',
                    checked ? 'translate-x-4' : 'translate-x-0.5',
                )}
            />
        </button>
    );
}
