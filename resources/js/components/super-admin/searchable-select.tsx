import { useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SearchableOption = {
    value: string;
    label: string;
    description?: string;
    disabled?: boolean;
    [key: string]: unknown;
};

/**
 * Lightweight searchable dropdown (no new dependency). Partial match,
 * keyboard accessible, click to select. Suggestions are provided by caller.
 */
export function SearchableSelect({
    value,
    onChange,
    options,
    placeholder = 'Select…',
    searchPlaceholder = 'Search…',
    emptyText = 'No results.',
    disabled = false,
    allowClear = false,
    onSearch,
    className,
    triggerClassName,
    id,
    'aria-label': ariaLabel,
}: {
    value: string;
    onChange: (value: string, option?: SearchableOption) => void;
    options: SearchableOption[];
    placeholder?: string;
    searchPlaceholder?: string;
    emptyText?: string;
    disabled?: boolean;
    allowClear?: boolean;
    onSearch?: (term: string) => void;
    className?: string;
    triggerClassName?: string;
    id?: string;
    'aria-label'?: string;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');

    const selected = options.find((o) => o.value === value);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();

        if (q === '') {
            return options;
        }

        return options.filter(
            (o) =>
                o.label.toLowerCase().includes(q) ||
                (o.description?.toLowerCase().includes(q) ?? false) ||
                o.value.toLowerCase().includes(q),
        );
    }, [options, query]);

    return (
        <div className={cn('relative', className)}>
            <button
                type="button"
                id={id}
                disabled={disabled}
                aria-label={ariaLabel}
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
                className={cn(
                    'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none hover:border-slate-400 focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30 disabled:opacity-50',
                    triggerClassName,
                )}
            >
                <span className={cn('truncate', !selected && 'text-slate-400')}>
                    {selected?.label ?? placeholder}
                </span>
                <ChevronDown className="size-4 shrink-0 text-slate-400" />
            </button>

            {open && !disabled ? (
                <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg">
                    <div className="flex items-center gap-2 border-b border-slate-100 px-2 py-1.5">
                        <Search className="size-3.5 text-slate-400" />
                        <input
                            autoFocus
                            value={query}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                onSearch?.(e.target.value);
                            }}
                            placeholder={searchPlaceholder}
                            className="h-7 w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                        />
                    </div>
                    {allowClear ? (
                        <button
                            type="button"
                            className="block w-full px-3 py-1.5 text-left text-sm text-slate-500 hover:bg-slate-50"
                            onClick={() => {
                                onChange('');
                                setOpen(false);
                                setQuery('');
                            }}
                        >
                            {placeholder}
                        </button>
                    ) : null}
                    <ul
                        className="max-h-56 overflow-y-auto py-1"
                        role="listbox"
                    >
                        {filtered.length === 0 ? (
                            <li className="px-3 py-2 text-sm text-slate-400">
                                {emptyText}
                            </li>
                        ) : (
                            filtered.map((o) => (
                                <li key={o.value} role="option">
                                    <button
                                        type="button"
                                        disabled={o.disabled}
                                        className={cn(
                                            'flex w-full flex-col items-start px-3 py-1.5 text-left text-sm hover:bg-slate-50 disabled:opacity-50',
                                            o.value === value &&
                                                'bg-blue-50 text-blue-700',
                                        )}
                                        onClick={() => {
                                            onChange(o.value, o);
                                            setOpen(false);
                                            setQuery('');
                                        }}
                                    >
                                        <span className="truncate font-medium">
                                            {o.label}
                                        </span>
                                        {o.description ? (
                                            <span className="truncate text-xs text-slate-400">
                                                {o.description}
                                            </span>
                                        ) : null}
                                    </button>
                                </li>
                            ))
                        )}
                    </ul>
                </div>
            ) : null}

            {/* close on outside click */}
            {open ? (
                <div
                    className="fixed inset-0 z-40"
                    onClick={() => setOpen(false)}
                />
            ) : null}
        </div>
    );
}
