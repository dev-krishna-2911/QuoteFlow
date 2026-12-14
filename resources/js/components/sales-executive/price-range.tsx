import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

/** What the server allows for an item (Item::priceBounds()). */
export type PriceBounds = {
    min: number;
    price: number;
    max: number;
    factors: {
        name: string;
        options: string[];
        min: number[];
        price: number[];
        max: number[];
    }[];
};

export type PriceRange = { min: number; usual: number | null; max: number };

const same = (a: string, b: string) =>
    a.trim().toLowerCase() === b.trim().toLowerCase();

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * The allowed unit price for the choices on a line; the same sum as
 * Item::priceRange() on the server. A priced spec without a picked choice
 * allows the whole span of its choices.
 */
export function priceRange(
    bounds: PriceBounds | null | undefined,
    rows: { name: string; value: string }[] = [],
): PriceRange | null {
    if (!bounds) {
        return null;
    }

    let { min, max } = bounds;
    let usual: number | null = bounds.price;

    for (const factor of bounds.factors) {
        const value = rows.find((row) => same(row.name, factor.name))?.value;
        const at =
            value === undefined
                ? -1
                : factor.options.findIndex((option) => same(option, value));

        if (at >= 0) {
            min += factor.min[at] ?? 0;
            max += factor.max[at] ?? 0;
            usual = usual === null ? null : usual + (factor.price[at] ?? 0);
        } else {
            min += factor.min.length ? Math.min(...factor.min) : 0;
            max += factor.max.length ? Math.max(...factor.max) : 0;
            usual = null;
        }
    }

    return {
        min: round(min),
        usual: usual === null ? null : round(usual),
        max: round(max),
    };
}

export const outsideRange = (range: PriceRange | null, price: number) =>
    range !== null && (price < range.min - 0.005 || price > range.max + 0.005);

/** Keeps a price inside the range. */
export const intoRange = (range: PriceRange | null, price: number) =>
    range === null
        ? price
        : round(Math.min(range.max, Math.max(range.min, price)));

/**
 * The allowed range under a price box, with one click for the lowest, usual
 * or highest price. Turns red when the price is outside it.
 */
export function PriceRangeHint({
    range,
    value,
    currency,
    onPick,
}: {
    range: PriceRange | null;
    /** The price in the box; empty when none is typed. */
    value: string | number;
    currency: string;
    onPick: (price: number) => void;
}) {
    if (!range) {
        return null;
    }

    const typed = String(value).trim() !== '';
    const wrong = typed && outsideRange(range, Number(value));
    const picks = [
        { label: 'Lowest', price: range.min },
        { label: 'Usual', price: range.usual },
        { label: 'Highest', price: range.max },
    ];

    return (
        <div
            className={cn(
                'mt-2 rounded-lg border px-3 py-2 text-xs',
                wrong
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : 'border-blue-100 bg-blue-50 text-slate-700',
            )}
        >
            <p role={wrong ? 'alert' : undefined}>
                {wrong ? 'Outside the allowed range. Use ' : 'Allowed price: '}
                <span className="font-semibold">
                    {formatMoney(range.min, currency)} to{' '}
                    {formatMoney(range.max, currency)}
                </span>
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
                {picks.map((pick) =>
                    pick.price === null ? null : (
                        <button
                            key={pick.label}
                            type="button"
                            onClick={() => onPick(pick.price as number)}
                            className={cn(
                                'rounded-md border bg-white px-2 py-1 font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:outline-none',
                                typed && Number(value) === pick.price
                                    ? 'border-blue-500 text-blue-700'
                                    : 'border-slate-200',
                            )}
                        >
                            {pick.label} {formatMoney(pick.price, currency)}
                        </button>
                    ),
                )}
            </div>
        </div>
    );
}
