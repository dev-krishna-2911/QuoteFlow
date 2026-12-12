import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export type SelectOption = {
    value: string;
    label: string;
    /** Smaller text under the label; also searched. */
    hint?: string;
    image?: string | null;
};

/**
 * A dropdown with a search box: the list narrows as you type (every word you
 * type must be somewhere in the name or hint), the arrow keys move, Enter
 * picks and Escape closes. Plain markup, no extra package.
 */
export function SearchSelect({
    options,
    value,
    onChange,
    placeholder = 'Choose…',
    searchPlaceholder = 'Type to search…',
    emptyText = 'Nothing matches.',
    disabled = false,
    clearable = false,
    ariaLabel,
    id,
}: {
    options: SelectOption[];
    value: string | null;
    onChange: (value: string | null) => void;
    placeholder?: string;
    searchPlaceholder?: string;
    emptyText?: string;
    disabled?: boolean;
    clearable?: boolean;
    ariaLabel: string;
    id?: string;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(0);
    const root = useRef<HTMLDivElement>(null);
    const search = useRef<HTMLInputElement>(null);
    const rows = useRef<Map<number, HTMLLIElement>>(new Map());

    const selected = options.find((option) => option.value === value) ?? null;

    const shown = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);

        if (words.length === 0) {
            return options;
        }

        return options.filter((option) => {
            const text = `${option.label} ${option.hint ?? ''}`.toLowerCase();

            return words.every((word) => text.includes(word));
        });
    }, [options, query]);

    const close = () => {
        setOpen(false);
        setQuery('');
    };

    useEffect(() => {
        if (!open) {
            return;
        }

        const away = (event: MouseEvent) => {
            if (root.current && !root.current.contains(event.target as Node)) {
                setOpen(false);
                setQuery('');
            }
        };

        document.addEventListener('mousedown', away);

        return () => document.removeEventListener('mousedown', away);
    }, [open]);

    useEffect(() => {
        rows.current.get(active)?.scrollIntoView({ block: 'nearest' });
    }, [active, open]);

    const choose = (option: SelectOption) => {
        onChange(option.value);
        close();
    };

    return (
        <div ref={root} className="relative">
            <button
                id={id}
                type="button"
                role="combobox"
                aria-label={ariaLabel}
                aria-expanded={open}
                aria-haspopup="listbox"
                disabled={disabled}
                className={cn(
                    'flex h-10 w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-left text-sm text-slate-900 transition-colors hover:border-slate-400 focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400',
                    open && 'border-blue-500',
                )}
                onClick={() => {
                    setOpen((current) => !current);
                    setActive(
                        Math.max(
                            0,
                            options.findIndex((o) => o.value === value),
                        ),
                    );
                    window.setTimeout(() => search.current?.focus(), 0);
                }}
            >
                {selected?.image ? (
                    <img
                        src={selected.image}
                        alt=""
                        className="size-6 shrink-0 rounded border border-slate-200 bg-white object-contain"
                    />
                ) : null}
                <span
                    className={cn(
                        'min-w-0 flex-1 truncate',
                        !selected && 'text-slate-400',
                    )}
                >
                    {selected ? selected.label : placeholder}
                </span>
                {clearable && selected && !disabled ? (
                    <span
                        role="button"
                        tabIndex={-1}
                        aria-label="Clear choice"
                        className="grid size-5 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        onClick={(event) => {
                            event.stopPropagation();
                            onChange(null);
                        }}
                    >
                        <X className="size-3.5" />
                    </span>
                ) : null}
                <ChevronDown className="size-4 shrink-0 text-slate-400" />
            </button>

            {open ? (
                <div className="absolute top-full right-0 left-0 z-30 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                    <div className="relative border-b border-slate-100 p-2">
                        <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-slate-400" />
                        <input
                            ref={search}
                            aria-label={`Search ${ariaLabel}`}
                            placeholder={searchPlaceholder}
                            value={query}
                            maxLength={80}
                            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-8 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                            onChange={(event) => {
                                setQuery(event.target.value);
                                setActive(0);
                            }}
                            onKeyDown={(event) => {
                                if (event.key === 'ArrowDown') {
                                    event.preventDefault();
                                    setActive((current) =>
                                        Math.min(shown.length - 1, current + 1),
                                    );
                                } else if (event.key === 'ArrowUp') {
                                    event.preventDefault();
                                    setActive((current) =>
                                        Math.max(0, current - 1),
                                    );
                                } else if (event.key === 'Enter') {
                                    event.preventDefault();

                                    if (shown[active]) {
                                        choose(shown[active]);
                                    }
                                } else if (event.key === 'Escape') {
                                    event.preventDefault();
                                    close();
                                }
                            }}
                        />
                    </div>
                    <ul
                        role="listbox"
                        aria-label={ariaLabel}
                        className="max-h-64 overflow-y-auto py-1"
                    >
                        {shown.length === 0 ? (
                            <li className="px-3 py-3 text-sm text-slate-500">
                                {emptyText}
                            </li>
                        ) : (
                            shown.map((option, index) => (
                                <li
                                    key={option.value}
                                    ref={(node) => {
                                        if (node) {
                                            rows.current.set(index, node);
                                        } else {
                                            rows.current.delete(index);
                                        }
                                    }}
                                    role="option"
                                    aria-selected={option.value === value}
                                    className={cn(
                                        'flex cursor-pointer items-center gap-3 px-3 py-2 text-sm',
                                        index === active && 'bg-blue-50',
                                    )}
                                    onMouseEnter={() => setActive(index)}
                                    onMouseDown={(event) =>
                                        event.preventDefault()
                                    }
                                    onClick={() => choose(option)}
                                >
                                    {option.image ? (
                                        <img
                                            src={option.image}
                                            alt=""
                                            className="size-9 shrink-0 rounded border border-slate-200 bg-white object-contain"
                                        />
                                    ) : null}
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-slate-900">
                                            {option.label}
                                        </span>
                                        {option.hint ? (
                                            <span className="block truncate text-xs text-slate-500">
                                                {option.hint}
                                            </span>
                                        ) : null}
                                    </span>
                                    {option.value === value ? (
                                        <Check className="size-4 shrink-0 text-blue-600" />
                                    ) : null}
                                </li>
                            ))
                        )}
                    </ul>
                </div>
            ) : null}
        </div>
    );
}
