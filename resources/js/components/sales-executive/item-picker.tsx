import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

/** One result of /sales-executive/items/search: a library item or a catalog product. */
export type ItemSearchHit = {
    id: number;
    source: 'item' | 'product';
    name: string;
    code: string | null;
    price: number;
    tax_rate: number;
    unit: string | null;
    key_specs?: string;
    image_url?: string | null;
    included?: number;
    optional?: number;
    fixed_price?: boolean;
};

/**
 * Search dialog over the department's items (and, when asked, catalog
 * products). Results come from the server, which scopes them to the
 * department and leaves archived items out.
 */
export function ItemPicker({
    open,
    onOpenChange,
    title,
    description,
    excludeId,
    withProducts,
    onPick,
    footer,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: string;
    excludeId: number | null;
    withProducts: boolean;
    onPick: (hit: ItemSearchHit) => void | Promise<void>;
    /** Shown under the results, e.g. a way to make a new item. */
    footer?: ReactNode;
}) {
    const [query, setQuery] = useState('');
    const [hits, setHits] = useState<ItemSearchHit[]>([]);
    const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
    const request = useRef(0);

    const run = async (q: string) => {
        const id = ++request.current;
        setState('loading');

        try {
            const response = await fetch(
                `/sales-executive/items/search?q=${encodeURIComponent(q)}`,
                {
                    credentials: 'same-origin',
                    headers: { Accept: 'application/json' },
                },
            );

            if (!response.ok) {
                throw new Error(String(response.status));
            }

            const json = (await response.json()) as {
                items: ItemSearchHit[];
                products: ItemSearchHit[];
            };

            if (id === request.current) {
                setHits(
                    [
                        ...json.items.map((hit) => ({
                            ...hit,
                            source: 'item' as const,
                        })),
                        ...(withProducts
                            ? json.products.map((hit) => ({
                                  ...hit,
                                  source: 'product' as const,
                              }))
                            : []),
                    ].filter(
                        (hit) =>
                            !(hit.source === 'item' && hit.id === excludeId),
                    ),
                );
                setState('idle');
            }
        } catch {
            if (id === request.current) {
                setState('error');
            }
        }
    };

    // Show the first results as soon as the picker opens.
    useEffect(() => {
        if (open) {
            void run(query);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900 sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription className="text-slate-600">
                        {description}
                    </DialogDescription>
                </DialogHeader>
                <form
                    className="relative"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void run(query);
                    }}
                >
                    <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                    <Input
                        autoFocus
                        aria-label="Search items"
                        maxLength={200}
                        className="pl-9"
                        placeholder="Name, model or spec, then Enter"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                    />
                </form>
                <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
                    {state === 'error' ? (
                        <p className="p-4 text-sm text-red-600">
                            Search did not work. Try again.
                        </p>
                    ) : hits.length === 0 ? (
                        <p className="p-4 text-sm text-slate-500">
                            {state === 'loading'
                                ? 'Searching…'
                                : 'Nothing found.'}
                        </p>
                    ) : (
                        <ul>
                            {hits.map((hit) => (
                                <li key={`${hit.source}${hit.id}`}>
                                    <button
                                        type="button"
                                        className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 text-left text-sm last:border-0 hover:bg-slate-50"
                                        onClick={() => void onPick(hit)}
                                    >
                                        <span className="flex min-w-0 items-start gap-3">
                                            {hit.image_url ? (
                                                <img
                                                    src={hit.image_url}
                                                    alt=""
                                                    className="size-10 shrink-0 rounded-md border border-slate-200 bg-white object-contain"
                                                />
                                            ) : null}
                                            <span className="min-w-0">
                                                <span className="block font-medium text-slate-900">
                                                    {hit.name}
                                                </span>
                                                <span className="block text-xs text-slate-500">
                                                    {hit.source === 'product'
                                                        ? 'Catalog product'
                                                        : 'Item'}
                                                    {hit.code
                                                        ? ` · ${hit.code}`
                                                        : ''}
                                                    {hit.fixed_price
                                                        ? ' · fixed price'
                                                        : ''}
                                                </span>
                                                {hit.key_specs ? (
                                                    <span className="block text-xs text-slate-600">
                                                        {hit.key_specs}
                                                    </span>
                                                ) : null}
                                                {(hit.included ?? 0) +
                                                    (hit.optional ?? 0) >
                                                0 ? (
                                                    <span className="block text-xs text-slate-500">
                                                        {hit.included ?? 0}{' '}
                                                        included ·{' '}
                                                        {hit.optional ?? 0}{' '}
                                                        optional
                                                    </span>
                                                ) : null}
                                            </span>
                                        </span>
                                        <span className="text-xs text-slate-500">
                                            {hit.price > 0
                                                ? hit.price.toFixed(2)
                                                : ''}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                {footer}
            </DialogContent>
        </Dialog>
    );
}
