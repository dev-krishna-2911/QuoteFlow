import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** The parts of a spec row the brand list reads and writes (all text). */
type Row = {
    name: string;
    value: string;
    options: string;
    option_prices: string;
    option_min_prices: string;
    option_max_prices: string;
};

type Entry = { name: string; extra: string; low: string; high: string };

const MAX_BRANDS = 30;

const split = (text: string) =>
    text.trim() === '' ? [] : text.split('|').map((part) => part.trim());

const isBrand = (row: Row) => row.name.trim().toLowerCase() === 'brand';

function read(rows: Row[], brand: string): Entry[] {
    const row = rows.find(isBrand);
    const options = split(row?.options ?? '');
    const names =
        options.length > 0
            ? options
            : [row?.value.trim() || brand.trim()].filter(Boolean);
    const extra = split(row?.option_prices ?? '');
    const low = split(row?.option_min_prices ?? '');
    const high = split(row?.option_max_prices ?? '');

    return names.map((name, i) => ({
        name,
        extra: extra[i] ?? '',
        low: low[i] ?? '',
        high: high[i] ?? '',
    }));
}

/**
 * The brands an item is sold in (Basic details). They are kept in the item's
 * "Brand" specification: two or more become its choices, each with what it
 * adds to the price, so a quotation can pick one.
 */
export function BrandList<T extends Row>({
    rows,
    brand,
    price,
    makeRow,
    onChange,
}: {
    rows: T[];
    brand: string;
    /** The item's own price, to show what each brand costs. */
    price: string;
    /** A new, printed "Brand" spec row. */
    makeRow: () => T;
    onChange: (patch: { spec_rows: T[]; brand: string }) => void;
}) {
    // Kept here so a brand being typed does not vanish while still empty.
    const [list, setList] = useState<Entry[]>(() => read(rows, brand));

    const save = (next: Entry[]) => {
        setList(next);

        const seen = new Set<string>();
        const used = next
            .map((entry) => ({
                ...entry,
                name: entry.name.replaceAll('|', ' ').trim(),
            }))
            .filter((entry) => {
                const key = entry.name.toLowerCase();

                if (key === '' || seen.has(key)) {
                    return false;
                }

                seen.add(key);

                return true;
            });
        const found = rows.find(isBrand);

        if (used.length === 0) {
            onChange({
                brand: '',
                spec_rows: rows.filter((row) => !isBrand(row)),
            });

            return;
        }

        const several = used.length > 1;
        const priced =
            several && used.some((entry) => Number(entry.extra || 0) > 0);
        const join = (values: string[]) => values.join(' | ');
        const bounds = (key: 'low' | 'high') =>
            priced && used.some((entry) => entry[key] !== '')
                ? join(used.map((entry) => entry[key] || entry.extra || '0'))
                : '';
        const base = found ?? makeRow();
        const current = used.find((entry) => entry.name === base.value.trim());
        const row: T = {
            ...base,
            value: (current ?? used[0]).name,
            options: several ? join(used.map((entry) => entry.name)) : '',
            option_prices: priced
                ? join(used.map((entry) => entry.extra || '0'))
                : '',
            option_min_prices: bounds('low'),
            option_max_prices: bounds('high'),
        };

        onChange({
            // The spec row is the brand from now on.
            brand: '',
            spec_rows: found
                ? rows.map((old) => (old === found ? row : old))
                : [row, ...rows],
        });
    };

    const patch = (index: number, change: Partial<Entry>) =>
        save(
            list.map((entry, i) =>
                i === index ? { ...entry, ...change } : entry,
            ),
        );

    return (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-medium text-slate-800">
                Brands (optional)
            </p>
            <p className="mb-3 text-sm text-slate-500">
                With two or more, sales staff choose the brand on the quotation.
                “Extra price” is added to the item price: 0 for the cheapest.
            </p>
            <ul className="space-y-2">
                {list.map((entry, index) => (
                    <li key={index} className="flex flex-wrap items-end gap-2">
                        <div className="min-w-48 flex-1">
                            <Label htmlFor={`brand-name-${index}`}>
                                Brand {index + 1}
                            </Label>
                            <Input
                                id={`brand-name-${index}`}
                                className="mt-1 bg-white"
                                maxLength={120}
                                value={entry.name}
                                placeholder="Brand name"
                                onChange={(event) =>
                                    patch(index, { name: event.target.value })
                                }
                            />
                        </div>
                        <div className="w-32">
                            <Label htmlFor={`brand-extra-${index}`}>
                                Extra price
                            </Label>
                            <Input
                                id={`brand-extra-${index}`}
                                className="mt-1 bg-white"
                                type="number"
                                min={0}
                                step="0.01"
                                inputMode="decimal"
                                value={entry.extra}
                                placeholder="0"
                                onChange={(event) =>
                                    // A new price starts without an old range.
                                    patch(index, {
                                        extra: event.target.value,
                                        low: '',
                                        high: '',
                                    })
                                }
                            />
                        </div>
                        <p className="w-32 pb-2 text-xs text-slate-500">
                            {Number(price) > 0
                                ? `Price ${(Number(price) + Number(entry.extra || 0)).toFixed(2)}`
                                : ''}
                        </p>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="text-slate-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Remove brand ${entry.name || index + 1}`}
                            onClick={() =>
                                save(list.filter((_, i) => i !== index))
                            }
                        >
                            <X className="size-4" />
                        </Button>
                    </li>
                ))}
            </ul>
            <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 border-blue-200 bg-white text-blue-700 hover:bg-blue-50"
                disabled={list.length >= MAX_BRANDS}
                onClick={() =>
                    setList([
                        ...list,
                        { name: '', extra: '', low: '', high: '' },
                    ])
                }
            >
                <Plus className="size-4" />
                Add brand
            </Button>
        </div>
    );
}
