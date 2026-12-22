import {
    Boxes,
    Eye,
    EyeOff,
    ListChecks,
    Plus,
    RefreshCw,
    RotateCcw,
    X,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import {
    consumablePrice,
    LineConsumablePicker,
} from '@/components/sales-executive/line-consumables';
import {
    brandRow,
    type BrandChoice,
} from '@/components/sales-executive/brand-choice';
import {
    intoRange,
    outsideRange,
    priceRange,
    PriceRangeHint,
    type PriceBounds,
} from '@/components/sales-executive/price-range';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { keySpecsText } from '@/lib/quotation-item-lines';
import { gstHint } from '@/lib/gst';
import { cn } from '@/lib/utils';

/**
 * An Items-library line on the quotation form (add item.md section 7). The
 * server re-checks everything: the item belongs to the department, fixed
 * prices and discount caps, included supply is never priced, and the spec
 * "standard" used for the changed markers is its own copy.
 */

export type FormSpecRow = {
    section: string;
    name: string;
    value: string;
    unit: string;
    is_key: boolean;
    is_printed: boolean;
};

export type StandardSpecRow = {
    section: string | null;
    name: string;
    value: string | null;
    unit: string | null;
    /** The choices the item offers: picking one of them is not a change. */
    options?: string[] | null;
    /** What each choice adds to the unit price, in the order of `options`. */
    option_prices?: number[] | null;
    /** The spec whose choice this one goes along with. */
    follows?: string | null;
};

export type FormSubLine = {
    child_item_id: number | null;
    product_id: number | null;
    name: string;
    per_main: number;
    follows_main: boolean;
    label: string;
    unit: string;
    note: string;
    unit_price: number;
    tax_rate: number;
    chosen: boolean;
    price_bounds?: PriceBounds | null;
    image_url?: string | null;
    /** Keep this extra's picture off the quotation. */
    hide_image?: boolean;
    /** The brand picked, when the item comes in several. */
    brand?: string;
    brand_choice?: BrandChoice | null;
};

/** The fields an item line adds to a quotation form line. */
export type ItemLineFields = {
    item_id?: number | null;
    item_version?: number | null;
    item_current_version?: number | null;
    fixed_price?: boolean;
    max_discount_percent?: number | null;
    /** The lowest, usual and highest price allowed, when the item has a range. */
    price_bounds?: PriceBounds | null;
    sku?: string | null;
    spec_rows?: FormSpecRow[];
    spec_standard?: StandardSpecRow[] | null;
    included?: FormSubLine[];
    extras?: FormSubLine[];
    /** The item's category: lines sharing one can be compared (A12). */
    item_category?: string | null;
    /** Print the item's datasheet pages after the quotation (A14). */
    attach_datasheet?: boolean;
    /** Preview only; the server prints the item's own pages. */
    datasheet_urls?: string[];
};

type LineLike = ItemLineFields & {
    name?: string;
    description?: string;
    unit?: string;
    quantity: number | string;
    unit_price?: number | string;
    tax_rate?: number | string;
    discount_percent: number | string;
};

/** What /sales-executive/items/{id}/json returns. */
export type LibraryItem = {
    id: number;
    name: string;
    code: string | null;
    category: string | null;
    unit: string | null;
    description: string | null;
    datasheet: { id: number; url: string }[];
    fixed_price: boolean;
    max_discount_percent: number | null;
    price: number;
    price_bounds?: PriceBounds | null;
    tax_rate: number;
    image_id: number | null;
    image_url: string | null;
    version: number;
    spec_rows: {
        section: string | null;
        name: string;
        value: string | null;
        unit: string | null;
        options?: string[] | null;
        option_prices?: number[] | null;
        follows?: string | null;
        is_key: boolean;
        is_printed: boolean;
    }[];
    sub_products: {
        child_item_id: number | null;
        product_id: number | null;
        name: string;
        role: 'included' | 'optional';
        label: string;
        quantity: number;
        follows_main: boolean;
        default_on: boolean;
        price: number;
        tax_rate: number;
        unit: string | null;
        note: string | null;
        price_bounds?: PriceBounds | null;
        brand_choice?: BrandChoice | null;
        image_url?: string | null;
    }[];
};

/** Fixed-price items allow at most this discount (the server's cap too). */
const MAX_FIXED_DISCOUNT = 25;

export async function fetchLibraryItem(id: number): Promise<LibraryItem> {
    const response = await fetch(`/sales-executive/items/${id}/json`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
        throw new Error('This item could not be opened.');
    }

    return (await response.json()) as LibraryItem;
}

const specRowsOf = (item: LibraryItem): FormSpecRow[] =>
    item.spec_rows.map((row) => ({
        section: row.section ?? '',
        name: row.name,
        value: row.value ?? '',
        unit: row.unit ?? '',
        is_key: row.is_key,
        is_printed: row.is_printed,
    }));

const standardOf = (item: LibraryItem): StandardSpecRow[] =>
    item.spec_rows.map((row) => ({
        section: row.section,
        name: row.name,
        value: row.value,
        unit: row.unit,
        ...(row.options ? { options: row.options } : {}),
        ...(row.option_prices ? { option_prices: row.option_prices } : {}),
        ...(row.options && row.follows ? { follows: row.follows } : {}),
    }));

/** A spec sets the price only when the imported data gives its choices a price above 0. */
export const setsPrice = (prices?: number[] | null) =>
    (prices ?? []).some((price) => price > 0);

const sameText = (a: string | null | undefined, b: string | null | undefined) =>
    (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/** Where a value sits among a spec's choices, or -1. */
const choiceAt = (row: StandardSpecRow | undefined, value: string) =>
    (row?.options ?? []).findIndex((option) => sameText(option, value));

/** What a value adds to the price: null when it is not one of the priced choices. */
const choicePrice = (
    row: StandardSpecRow | undefined,
    value: string,
): number | null => {
    const at = choiceAt(row, value);

    return at >= 0 && row?.option_prices ? (row.option_prices[at] ?? 0) : null;
};

const subLinesOf = (
    item: LibraryItem,
    role: 'included' | 'optional',
): FormSubLine[] =>
    item.sub_products
        .filter((sub) => sub.role === role)
        .map((sub) => ({
            child_item_id: sub.child_item_id,
            product_id: sub.product_id,
            name: sub.name,
            per_main: sub.quantity,
            follows_main: sub.follows_main,
            label: sub.label,
            unit: sub.unit ?? '',
            note: sub.note ?? '',
            unit_price: sub.price,
            tax_rate: sub.tax_rate,
            chosen: role === 'optional' && sub.default_on,
            price_bounds: sub.price_bounds ?? null,
            image_url: sub.image_url ?? null,
            brand: sub.brand_choice?.value,
            brand_choice: sub.brand_choice ?? null,
        }));

/**
 * What each priced choice picked adds to the item's own price. `values` are
 * the spec values in the order of `item.spec_rows`.
 */
export function pricedChoices(
    item: LibraryItem,
    values: string[],
): { name: string; choice: string; amount: number }[] {
    const out: { name: string; choice: string; amount: number }[] = [];

    item.spec_rows.forEach((row, index) => {
        const prices = row.option_prices ?? [];
        const position = (row.options ?? []).findIndex(
            (option) =>
                option.trim().toLowerCase() ===
                (values[index] ?? '').trim().toLowerCase(),
        );

        if (setsPrice(prices) && position >= 0) {
            out.push({
                name: row.name,
                choice: [row.options?.[position], row.unit]
                    .filter(Boolean)
                    .join(' '),
                amount: prices[position] ?? 0,
            });
        }
    });

    return out;
}

/** A new quotation line filled from a library item (section 7.1). */
export function lineFromItem(item: LibraryItem) {
    return {
        line_type: 'item' as const,
        product_id: '' as const,
        item_id: item.id,
        item_version: item.version,
        item_current_version: item.version,
        fixed_price: item.fixed_price,
        max_discount_percent: item.max_discount_percent,
        price_bounds: item.price_bounds ?? null,
        sku: item.code,
        name: item.name,
        description: item.description ?? '',
        unit: item.unit ?? 'nos',
        quantity: 1,
        unit_price: item.price > 0 ? item.price : '',
        tax_rate: item.tax_rate,
        discount_percent: 0,
        image_id: item.image_id,
        image_url: item.image_url,
        spec_rows: specRowsOf(item),
        spec_standard: standardOf(item),
        included: subLinesOf(item, 'included'),
        extras: subLinesOf(item, 'optional'),
        item_category: item.category,
        attach_datasheet: false,
        datasheet_urls: item.datasheet.map((page) => page.url),
    };
}

export function subQuantity(sub: FormSubLine, mainQuantity: number): number {
    return sub.follows_main
        ? sub.per_main * Math.max(0, mainQuantity)
        : sub.per_main;
}

/** Subtotal and tax of the chosen optional extras (they have no discount). */
export function extrasAmounts(line: LineLike): {
    subtotal: number;
    tax: number;
} {
    const quantity = Number(line.quantity) || 0;
    let subtotal = 0;
    let tax = 0;

    for (const extra of line.extras ?? []) {
        if (!extra.chosen) {
            continue;
        }

        const amount =
            Math.max(0, Number(extra.unit_price) || 0) *
            subQuantity(extra, quantity);
        subtotal += amount;
        tax += amount * ((Number(extra.tax_rate) || 0) / 100);
    }

    return { subtotal, tax };
}

/** Discount cap of an item line: the item's own cap when its price is fixed. */
export function itemDiscountCap(line: LineLike): number {
    if (line.fixed_price) {
        return Math.min(
            MAX_FIXED_DISCOUNT,
            Math.max(0, Number(line.max_discount_percent) || 0),
        );
    }

    // With a price range, a discount may not go below the lowest price.
    const range = priceRange(line.price_bounds, line.spec_rows);
    const price = Number(line.unit_price) || 0;

    return range === null || price <= 0
        ? 100
        : Math.max(0, Math.floor(((price - range.min) / price) * 10000) / 100);
}

const specKey = (section: string, name: string) =>
    `${section}|${name}`.trim().toLowerCase();

/** Spec values keyed by section|name, with blank sections carried down. */
function specIndex(
    rows: {
        section: string | null;
        name: string;
        value: string | null;
        unit: string | null;
    }[],
): Map<string, string> {
    const out = new Map<string, string>();
    let section = '';

    for (const row of rows) {
        section = (row.section ?? '').trim() || section;
        out.set(
            specKey(section, row.name),
            `${row.value ?? ''} ${row.unit ?? ''}`.trim().toLowerCase(),
        );
    }

    return out;
}

/** Same count as the server's QuotationCalculator::countSpecChanges(). */
export function countSpecChanges(
    rows: FormSpecRow[],
    standard: StandardSpecRow[] | null | undefined,
): number {
    if (!standard) {
        return 0;
    }

    const mine = specIndex(rows.filter((row) => row.name.trim() !== ''));
    const base = specIndex(standard);
    // What the item offers as a choice, per row.
    const offered = new Map<string, Set<string>>();
    let section = '';

    for (const row of standard) {
        section = (row.section ?? '').trim() || section;
        const key = specKey(section, row.name);

        for (const option of row.options ?? []) {
            offered.set(
                key,
                (offered.get(key) ?? new Set<string>()).add(
                    `${option} ${row.unit ?? ''}`.trim().toLowerCase(),
                ),
            );
        }
    }

    let changes = 0;

    mine.forEach((value, key) => {
        changes +=
            base.get(key) === value || offered.get(key)?.has(value) ? 0 : 1;
    });
    base.forEach((_, key) => {
        changes += mine.has(key) ? 0 : 1;
    });

    return changes;
}

export function ItemLineCard({
    index,
    item,
    currency,
    errors,
    canRemove,
    onChange,
    onRemove,
    footerExtra,
    money,
}: {
    index: number;
    item: LineLike;
    currency: string;
    errors: Record<string, string | undefined>;
    canRemove: boolean;
    onChange: (patch: Partial<LineLike>) => void;
    onRemove: () => void;
    footerExtra?: ReactNode;
    money: (value: number, currency: string) => string;
}) {
    const [specsOpen, setSpecsOpen] = useState(false);
    const [update, setUpdate] = useState<{
        item: LibraryItem;
        changes: string[];
    } | null>(null);
    const [updateError, setUpdateError] = useState<string | null>(null);
    const [resetError, setResetError] = useState<string | null>(null);
    const field = (key: string) => errors[`items.${index}.${key}`];
    const error = (key: string) =>
        field(key) ? (
            <p className="mt-1 text-sm text-red-600">{field(key)}</p>
        ) : null;
    const inputClass = (key: string) =>
        field(key)
            ? 'mt-1 h-11 border-red-400 focus-visible:ring-red-500/30'
            : 'mt-1 h-11 border-slate-300';

    const quantity = Number(item.quantity) || 0;
    const specRows = item.spec_rows ?? [];
    const included = item.included ?? [];
    const extras = item.extras ?? [];
    const changes = countSpecChanges(specRows, item.spec_standard);
    const keySpecs = keySpecsText(specRows);
    const cap = itemDiscountCap(item);
    const range = item.fixed_price
        ? null
        : priceRange(item.price_bounds, specRows);
    const price = Math.max(0, Number(item.unit_price) || 0);
    const discount = Math.min(
        cap,
        Math.max(0, Number(item.discount_percent) || 0),
    );
    const mainSubtotal = price * quantity;
    const mainTaxable = mainSubtotal - mainSubtotal * (discount / 100);
    const mainTotal =
        mainTaxable + mainTaxable * ((Number(item.tax_rate) || 0) / 100);
    const extra = extrasAmounts(item);
    const newer =
        item.item_id != null &&
        item.item_current_version != null &&
        item.item_version != null &&
        item.item_current_version > item.item_version;
    const subErrors = Object.entries(errors).filter(
        ([key]) =>
            key.startsWith(`items.${index}.included`) ||
            key.startsWith(`items.${index}.extras`) ||
            key === `items.${index}` ||
            key === `items.${index}.item_id`,
    );

    const prepareUpdate = async () => {
        setUpdateError(null);

        try {
            const latest = await fetchLibraryItem(Number(item.item_id));
            const list: string[] = [];
            const specChanges = countSpecChanges(
                specRowsOf(latest),
                item.spec_standard,
            );

            if (specChanges > 0) {
                list.push(
                    `${specChanges} spec row${specChanges === 1 ? '' : 's'} changed on the item. Values you changed on this quotation are kept.`,
                );
            }

            if (latest.fixed_price) {
                if (latest.price !== price) {
                    list.push(
                        `Price ${money(price, currency)} → ${money(latest.price, currency)} (fixed price).`,
                    );
                }
            } else if (latest.price > 0 && latest.price !== price) {
                list.push(
                    `The item's price is now ${money(latest.price, currency)}. This line keeps ${money(price, currency)}; change it if you want.`,
                );
            }

            const names = (subs: FormSubLine[]) =>
                subs.map((sub) => sub.name).join(', ');
            const newIncluded = subLinesOf(latest, 'included');
            const newExtras = subLinesOf(latest, 'optional');

            if (names(newIncluded) !== names(included)) {
                list.push(`Included: ${names(newIncluded) || 'none'}.`);
            }

            if (names(newExtras) !== names(extras)) {
                list.push(`Optional extras: ${names(newExtras) || 'none'}.`);
            }

            setUpdate({
                item: latest,
                changes:
                    list.length > 0
                        ? list
                        : ['Nothing that prints has changed.'],
            });
        } catch (problem) {
            setUpdateError(
                problem instanceof Error ? problem.message : 'Update failed.',
            );
        }
    };

    // Puts the item's own specs, and the price of its usual choices, back.
    const resetToStandard = async () => {
        setResetError(null);

        try {
            const latest = await fetchLibraryItem(Number(item.item_id));
            const rows = specRowsOf(latest);
            const usual =
                latest.price +
                pricedChoices(
                    latest,
                    rows.map((row) => row.value),
                ).reduce((sum, choice) => sum + choice.amount, 0);

            onChange({
                item_version: latest.version,
                item_current_version: latest.version,
                price_bounds: latest.price_bounds ?? null,
                spec_rows: rows,
                spec_standard: standardOf(latest),
                ...(usual > 0
                    ? { unit_price: Math.round(usual * 100) / 100 }
                    : {}),
            });
        } catch (problem) {
            setResetError(
                problem instanceof Error ? problem.message : 'Reset failed.',
            );
        }
    };

    const applyUpdate = (latest: LibraryItem) => {
        // Keep the salesman's own changes: rows whose value differed from the
        // old standard keep that value.
        const oldStandard = specIndex(item.spec_standard ?? []);
        const mine = new Map<string, FormSpecRow>();
        let section = '';

        for (const row of specRows) {
            section = row.section.trim() || section;
            const key = specKey(section, row.name);

            if (
                oldStandard.get(key) !==
                `${row.value} ${row.unit}`.trim().toLowerCase()
            ) {
                mine.set(key, row);
            }
        }

        section = '';
        const merged = specRowsOf(latest).map((row) => {
            section = row.section.trim() || section;
            const kept = mine.get(specKey(section, row.name));

            return kept ? { ...row, value: kept.value, unit: kept.unit } : row;
        });
        const chosen = new Set(
            extras.filter((sub) => sub.chosen).map((sub) => sub.name),
        );

        onChange({
            item_version: latest.version,
            item_current_version: latest.version,
            fixed_price: latest.fixed_price,
            max_discount_percent: latest.max_discount_percent,
            price_bounds: latest.price_bounds ?? null,
            sku: latest.code,
            item_category: latest.category,
            datasheet_urls: latest.datasheet.map((page) => page.url),
            attach_datasheet:
                latest.datasheet.length > 0 && (item.attach_datasheet ?? false),
            spec_rows: merged,
            spec_standard: standardOf(latest),
            included: subLinesOf(latest, 'included'),
            extras: subLinesOf(latest, 'optional').map((sub) => ({
                ...sub,
                chosen: chosen.has(sub.name) || sub.chosen,
                brand:
                    extras.find((old) => old.name === sub.name)?.brand ??
                    sub.brand,
            })),
            ...(latest.fixed_price
                ? { unit_price: latest.price, tax_rate: latest.tax_rate }
                : {}),
        });
        setUpdate(null);
    };

    // Brands offered by the item, each with what it adds to the price.
    const brands = brandRow(item.spec_standard ?? []);
    const brandAt = specRows.findIndex((row) => sameText(row.name, 'brand'));

    const pickBrand = (next: string) => {
        const before = choicePrice(brands, specRows[brandAt]?.value ?? '') ?? 0;
        const moved =
            Math.round(
                Math.max(
                    0,
                    (Number(item.unit_price) || 0) +
                        (choicePrice(brands, next) ?? 0) -
                        before,
                ) * 100,
            ) / 100;
        const rows = specRows.map((row, i) =>
            i === brandAt ? { ...row, value: next } : row,
        );

        onChange({
            spec_rows: rows,
            ...(moved > 0
                ? {
                      unit_price: item.fixed_price
                          ? moved
                          : intoRange(
                                priceRange(item.price_bounds, rows),
                                moved,
                            ),
                  }
                : {}),
        });
    };

    const setExtra = (extraIndex: number, patch: Partial<FormSubLine>) =>
        onChange({
            extras: extras.map((sub, i) =>
                i === extraIndex ? { ...sub, ...patch } : sub,
            ),
        });

    // A consumable's price moves by the difference between the two brands.
    const pickSubBrand = (extraIndex: number, next: string) => {
        const sub = extras[extraIndex];
        const choice = sub.brand_choice;

        if (!choice) {
            return;
        }

        const adds = (name: string) =>
            choice.prices[choice.options.indexOf(name)] ?? 0;
        const moved =
            Math.round(
                Math.max(
                    0,
                    sub.unit_price +
                        adds(next) -
                        adds(sub.brand ?? choice.value),
                ) * 100,
            ) / 100;

        setExtra(extraIndex, {
            brand: next,
            unit_price: intoRange(
                priceRange(sub.price_bounds, [
                    { name: choice.name, value: next },
                ]),
                moved,
            ),
        });
    };

    return (
        <div className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                    <Boxes className="size-3" aria-hidden />
                    Item
                </span>
                {item.fixed_price && (
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
                        Fixed price · max discount {cap}%
                    </span>
                )}
                {item.item_id == null && (
                    <span className="text-xs text-slate-500">
                        No longer in the Items library; this line keeps its
                        copy.
                    </span>
                )}
                {keySpecs && (
                    <span className="text-xs text-slate-600">{keySpecs}</span>
                )}
            </div>

            {newer && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span>
                        This item was updated (version{' '}
                        {item.item_current_version}
                        ). The line still has version {item.item_version}.
                    </span>
                    <span className="flex gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 border-amber-300 bg-white"
                            onClick={() => void prepareUpdate()}
                        >
                            <RefreshCw className="size-4" />
                            Update this line
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8"
                            onClick={() =>
                                onChange({
                                    item_current_version: item.item_version,
                                })
                            }
                        >
                            Keep as is
                        </Button>
                    </span>
                    {updateError && (
                        <span className="w-full text-red-700">
                            {updateError}
                        </span>
                    )}
                </div>
            )}

            <div className="grid gap-3 sm:grid-cols-[2.2fr_0.8fr]">
                <div>
                    <Label htmlFor={`item-name-${index}`}>Item name</Label>
                    <Input
                        id={`item-name-${index}`}
                        value={item.name ?? ''}
                        maxLength={160}
                        onChange={(event) =>
                            onChange({ name: event.target.value })
                        }
                        aria-invalid={Boolean(field('name'))}
                        className={inputClass('name')}
                    />
                    {item.sku && (
                        <p className="mt-1 text-xs text-slate-500">
                            Model {item.sku}
                        </p>
                    )}
                    {error('name')}
                </div>
                <div>
                    <Label htmlFor={`item-unit-${index}`}>Unit</Label>
                    <Input
                        id={`item-unit-${index}`}
                        value={item.unit ?? ''}
                        maxLength={40}
                        onChange={(event) =>
                            onChange({ unit: event.target.value })
                        }
                        className={inputClass('unit')}
                    />
                </div>
            </div>
            {brands && brandAt >= 0 && (
                <div className="mt-3 sm:max-w-xs">
                    <Label htmlFor={`item-brand-${index}`}>Brand</Label>
                    <select
                        id={`item-brand-${index}`}
                        className="mt-1 h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/20 focus-visible:outline-none"
                        value={specRows[brandAt].value}
                        onChange={(event) => pickBrand(event.target.value)}
                    >
                        {brands.options?.map((option) => {
                            const extra = choicePrice(brands, option) ?? 0;

                            return (
                                <option key={option} value={option}>
                                    {option}
                                    {extra > 0
                                        ? ` (+ ${money(extra, currency)})`
                                        : ''}
                                </option>
                            );
                        })}
                    </select>
                </div>
            )}
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <div>
                    <Label htmlFor={`item-qty-${index}`}>Quantity</Label>
                    <Input
                        id={`item-qty-${index}`}
                        type="number"
                        min={1}
                        max={100000}
                        value={item.quantity}
                        onChange={(event) =>
                            onChange({ quantity: event.target.value })
                        }
                        aria-invalid={Boolean(field('quantity'))}
                        className={inputClass('quantity')}
                    />
                    {error('quantity')}
                </div>
                <div>
                    <Label htmlFor={`item-price-${index}`}>Unit price</Label>
                    <Input
                        id={`item-price-${index}`}
                        type="number"
                        min={0}
                        step="0.01"
                        value={item.unit_price ?? ''}
                        readOnly={item.fixed_price}
                        title={
                            item.fixed_price
                                ? 'Fixed price: set on the item by an approver.'
                                : undefined
                        }
                        onChange={(event) =>
                            onChange({ unit_price: event.target.value })
                        }
                        aria-invalid={Boolean(field('unit_price'))}
                        className={cn(
                            inputClass('unit_price'),
                            item.fixed_price && 'bg-slate-50 text-slate-500',
                        )}
                    />
                    {error('unit_price')}
                </div>
                <div>
                    <Label htmlFor={`item-tax-${index}`}>GST %</Label>
                    <Input
                        id={`item-tax-${index}`}
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={item.tax_rate ?? 0}
                        readOnly={item.fixed_price}
                        onChange={(event) =>
                            onChange({ tax_rate: event.target.value })
                        }
                        className={cn(
                            inputClass('tax_rate'),
                            item.fixed_price && 'bg-slate-50 text-slate-500',
                        )}
                    />
                    {gstHint(Number(item.tax_rate ?? 0)) && (
                        <p className="mt-1 text-xs text-slate-500">
                            {gstHint(Number(item.tax_rate ?? 0))}
                        </p>
                    )}
                    {error('tax_rate')}
                </div>
                <div>
                    <Label htmlFor={`item-discount-${index}`}>Discount %</Label>
                    <Input
                        id={`item-discount-${index}`}
                        type="number"
                        min={0}
                        max={cap}
                        step="0.01"
                        value={item.discount_percent}
                        onChange={(event) =>
                            onChange({ discount_percent: event.target.value })
                        }
                        aria-invalid={Boolean(field('discount_percent'))}
                        className={inputClass('discount_percent')}
                    />
                    {range && price > 0 && (
                        <p
                            className={cn(
                                'mt-1 text-xs',
                                Number(item.discount_percent) > cap
                                    ? 'text-red-600'
                                    : 'text-slate-500',
                            )}
                        >
                            Up to {cap}% keeps it at{' '}
                            {money(range.min, currency)} or more
                        </p>
                    )}
                    {error('discount_percent')}
                </div>
            </div>
            <PriceRangeHint
                range={range}
                value={item.unit_price ?? ''}
                currency={currency}
                onPick={(next) => onChange({ unit_price: next })}
            />

            {included.length > 0 && (
                <div className="mt-3 rounded-lg bg-slate-50 p-2 text-sm text-slate-700">
                    <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                        Included (part of the price)
                    </p>
                    <ul className="mt-1 flex flex-wrap gap-1.5">
                        {included.map((sub, subIndex) => (
                            <li
                                key={`${sub.name}-${subIndex}`}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs"
                            >
                                {sub.name} ({subQuantity(sub, quantity)}
                                {sub.unit ? ` ${sub.unit}` : ''})
                                <button
                                    type="button"
                                    aria-label={`Leave ${sub.name} out of this quotation`}
                                    className="text-slate-400 hover:text-red-600"
                                    onClick={() =>
                                        onChange({
                                            included: included.filter(
                                                (_, i) => i !== subIndex,
                                            ),
                                        })
                                    }
                                >
                                    <X className="size-3" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {(extras.length > 0 || item.item_id) && (
                <div className="mt-3 rounded-lg border border-slate-200 p-2">
                    <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                        Consumables and optional extras for this item · ticked
                        ones are added and counted
                    </p>
                    <ul className="mt-1 divide-y divide-slate-100">
                        {extras.map((sub, extraIndex) => {
                            const qty = subQuantity(sub, quantity);
                            const subError =
                                errors[`items.${index}.extras.${extraIndex}`];
                            const subBrand =
                                sub.brand ?? sub.brand_choice?.value;
                            const subRange = priceRange(
                                sub.price_bounds,
                                sub.brand_choice && subBrand
                                    ? [
                                          {
                                              name: sub.brand_choice.name,
                                              value: subBrand,
                                          },
                                      ]
                                    : [],
                            );

                            return (
                                <li
                                    key={`${sub.name}-${extraIndex}`}
                                    className="flex flex-wrap items-center gap-2 py-1.5 text-sm"
                                >
                                    <Checkbox
                                        id={`extra-${index}-${extraIndex}`}
                                        checked={sub.chosen}
                                        onCheckedChange={(checked) =>
                                            setExtra(extraIndex, {
                                                chosen: checked === true,
                                            })
                                        }
                                    />
                                    {sub.image_url ? (
                                        <img
                                            src={sub.image_url}
                                            alt=""
                                            className={cn(
                                                'size-11 shrink-0 rounded-md border border-slate-200 bg-white object-contain',
                                                sub.hide_image && 'opacity-30',
                                            )}
                                        />
                                    ) : (
                                        <span className="flex size-11 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-400">
                                            <Boxes
                                                className="size-4"
                                                aria-hidden
                                            />
                                        </span>
                                    )}
                                    <div className="min-w-40 flex-1">
                                        <label
                                            htmlFor={`extra-${index}-${extraIndex}`}
                                            className="block text-slate-800"
                                        >
                                            {sub.name}{' '}
                                            <span className="text-xs text-slate-500">
                                                × {qty}
                                                {sub.unit ? ` ${sub.unit}` : ''}
                                                {sub.note
                                                    ? ` · ${sub.note}`
                                                    : ''}
                                            </span>
                                            {subRange && (
                                                <span
                                                    className={cn(
                                                        'block text-xs',
                                                        sub.chosen &&
                                                            outsideRange(
                                                                subRange,
                                                                sub.unit_price,
                                                            )
                                                            ? 'text-red-600'
                                                            : 'text-slate-500',
                                                    )}
                                                >
                                                    Allowed{' '}
                                                    {money(
                                                        subRange.min,
                                                        currency,
                                                    )}{' '}
                                                    to{' '}
                                                    {money(
                                                        subRange.max,
                                                        currency,
                                                    )}
                                                </span>
                                            )}
                                        </label>
                                        {sub.brand_choice && (
                                            <select
                                                aria-label={`Brand of ${sub.name}`}
                                                className="mt-1 h-8 w-36 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/20 focus-visible:outline-none"
                                                value={subBrand}
                                                onChange={(event) =>
                                                    pickSubBrand(
                                                        extraIndex,
                                                        event.target.value,
                                                    )
                                                }
                                            >
                                                {sub.brand_choice.options.map(
                                                    (option) => (
                                                        <option
                                                            key={option}
                                                            value={option}
                                                        >
                                                            {option}
                                                        </option>
                                                    ),
                                                )}
                                            </select>
                                        )}
                                    </div>
                                    {sub.label === 'consumable' && (
                                        <Input
                                            type="number"
                                            min={1}
                                            step="1"
                                            aria-label={`Quantity of ${sub.name}`}
                                            value={sub.per_main}
                                            onChange={(event) =>
                                                setExtra(extraIndex, {
                                                    per_main: Math.max(
                                                        1,
                                                        Math.floor(
                                                            Number(
                                                                event.target
                                                                    .value,
                                                            ) || 1,
                                                        ),
                                                    ),
                                                })
                                            }
                                            className="h-8 w-16 border-slate-300"
                                        />
                                    )}
                                    <Input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        aria-label={`Unit price of ${sub.name}`}
                                        value={sub.unit_price}
                                        onChange={(event) =>
                                            setExtra(extraIndex, {
                                                unit_price:
                                                    Number(
                                                        event.target.value,
                                                    ) || 0,
                                            })
                                        }
                                        className="h-8 w-28 border-slate-300"
                                    />
                                    <span className="w-28 text-right text-xs text-slate-600">
                                        {sub.chosen
                                            ? money(
                                                  sub.unit_price * qty,
                                                  currency,
                                              )
                                            : 'not added'}
                                    </span>
                                    {sub.image_url && (
                                        <button
                                            type="button"
                                            aria-pressed={
                                                sub.hide_image ?? false
                                            }
                                            aria-label={`${sub.hide_image ? 'Show' : 'Hide'} the picture of ${sub.name}`}
                                            title={
                                                sub.hide_image
                                                    ? 'Picture hidden on the quotation'
                                                    : 'Hide picture on the quotation'
                                            }
                                            className={cn(
                                                'rounded-md p-1.5 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:outline-none',
                                                sub.hide_image
                                                    ? 'text-amber-600'
                                                    : 'text-slate-400 hover:text-blue-700',
                                            )}
                                            onClick={() =>
                                                setExtra(extraIndex, {
                                                    hide_image: !sub.hide_image,
                                                })
                                            }
                                        >
                                            {sub.hide_image ? (
                                                <EyeOff className="size-4" />
                                            ) : (
                                                <Eye className="size-4" />
                                            )}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        aria-label={`Remove ${sub.name}`}
                                        title="Remove from this item"
                                        className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-red-500/30 focus-visible:outline-none"
                                        onClick={() =>
                                            onChange({
                                                extras: extras.filter(
                                                    (_, i) => i !== extraIndex,
                                                ),
                                            })
                                        }
                                    >
                                        <X className="size-4" />
                                    </button>
                                    {subError && (
                                        <span className="w-full text-xs text-red-600">
                                            {subError}
                                        </span>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                    {item.item_id ? (
                        <div className="mt-2">
                            <LineConsumablePicker
                                label={item.name || 'this line'}
                                currency={currency}
                                skip={[
                                    item.item_id,
                                    ...extras.map((sub) => sub.child_item_id),
                                ]}
                                onPick={(entry) =>
                                    onChange({
                                        extras: [
                                            ...extras,
                                            {
                                                child_item_id: entry.id,
                                                product_id: null,
                                                name: entry.name,
                                                per_main: 1,
                                                follows_main: false,
                                                label: 'consumable',
                                                unit: entry.unit ?? '',
                                                note: '',
                                                unit_price:
                                                    consumablePrice(entry),
                                                tax_rate: entry.tax_rate,
                                                chosen: true,
                                                price_bounds:
                                                    entry.price_bounds ?? null,
                                                image_url:
                                                    entry.image_url ?? null,
                                                brand: entry.brand_choice
                                                    ?.value,
                                                brand_choice:
                                                    entry.brand_choice ?? null,
                                            },
                                        ],
                                    })
                                }
                            />
                        </div>
                    ) : null}
                </div>
            )}

            {(item.datasheet_urls ?? []).length > 0 && (
                <div className="mt-3 flex items-center gap-2 text-sm">
                    <Checkbox
                        id={`datasheet-${index}`}
                        checked={item.attach_datasheet ?? false}
                        onCheckedChange={(checked) =>
                            onChange({ attach_datasheet: checked === true })
                        }
                    />
                    <label
                        htmlFor={`datasheet-${index}`}
                        className="text-slate-800"
                    >
                        Add datasheet after the quotation (
                        {(item.datasheet_urls ?? []).length}{' '}
                        {(item.datasheet_urls ?? []).length === 1
                            ? 'page'
                            : 'pages'}
                        )
                    </label>
                </div>
            )}

            {subErrors
                .filter(([key]) => !/\.extras\.\d+$/.test(key))
                .map(([key, message]) => (
                    <p key={key} className="mt-2 text-sm text-red-600">
                        {message}
                    </p>
                ))}

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 border-slate-300"
                        onClick={() => setSpecsOpen(true)}
                    >
                        <ListChecks className="size-4" />
                        Specs (
                        {
                            specRows.filter((row) => row.name.trim() !== '')
                                .length
                        }
                        )
                    </Button>
                    {(item.spec_standard ?? []).some((row) =>
                        setsPrice(row.option_prices),
                    ) && (
                        <button
                            type="button"
                            title="Open the specs to change what sets the price"
                            className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-medium text-blue-800 hover:bg-blue-100"
                            onClick={() => setSpecsOpen(true)}
                        >
                            Price set by:{' '}
                            {(item.spec_standard ?? [])
                                .filter((row) => setsPrice(row.option_prices))
                                .map((row) => row.name)
                                .join(', ')}
                        </button>
                    )}
                    {changes > 0 && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                            {changes} changed from standard
                        </span>
                    )}
                    {changes > 0 && item.item_id != null && (
                        <button
                            type="button"
                            title="Put this item's own specs and usual price back"
                            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 font-medium text-blue-700 hover:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:outline-none"
                            onClick={() => void resetToStandard()}
                        >
                            <RotateCcw className="size-3" aria-hidden />
                            Reset to standard
                        </button>
                    )}
                    {resetError && (
                        <span className="text-red-600">{resetError}</span>
                    )}
                    <span>
                        Line total:{' '}
                        {money(
                            mainTotal + extra.subtotal + extra.tax,
                            currency,
                        )}
                        {extra.subtotal > 0 && ' (with extras)'}
                    </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                    {footerExtra}
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 text-red-600 hover:text-red-700"
                        disabled={!canRemove}
                        onClick={onRemove}
                    >
                        Remove
                    </Button>
                </span>
            </div>

            {/* Mounted only while open, so it always starts from this line's own
                specs: cards are reused when a line above is removed. */}
            {specsOpen && (
                <SpecsDialog
                    open={specsOpen}
                    onOpenChange={setSpecsOpen}
                    name={item.name ?? ''}
                    rows={specRows}
                    standard={item.spec_standard ?? null}
                    currency={currency}
                    money={money}
                    unitPrice={Number(item.unit_price) || 0}
                    onSave={(rows, delta) => {
                        const moved =
                            Math.round(
                                Math.max(
                                    0,
                                    (Number(item.unit_price) || 0) + delta,
                                ) * 100,
                            ) / 100;

                        onChange({
                            spec_rows: rows,
                            // The new choices have their own allowed range.
                            ...(delta !== 0
                                ? {
                                      unit_price: item.fixed_price
                                          ? moved
                                          : intoRange(
                                                priceRange(
                                                    item.price_bounds,
                                                    rows,
                                                ),
                                                moved,
                                            ),
                                  }
                                : {}),
                        });
                        setSpecsOpen(false);
                    }}
                />
            )}

            <Dialog
                open={update !== null}
                onOpenChange={(value) => !value && setUpdate(null)}
            >
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>Update this line?</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            {update?.item.name}, version {update?.item.version}.
                            This changes:
                        </DialogDescription>
                    </DialogHeader>
                    <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                        {update?.changes.map((text) => (
                            <li key={text}>{text}</li>
                        ))}
                    </ul>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setUpdate(null)}
                        >
                            Keep as is
                        </Button>
                        <Button
                            type="button"
                            className="bg-blue-600 hover:bg-blue-700"
                            onClick={() => update && applyUpdate(update.item)}
                        >
                            Update this line
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

/**
 * The line's own spec table (section 7.2): any value changed, rows hidden or
 * added, for this quotation only. Changed rows show the standard value.
 */
function SpecsDialog({
    open,
    onOpenChange,
    name,
    rows,
    standard,
    currency,
    money,
    unitPrice,
    onSave,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    name: string;
    rows: FormSpecRow[];
    standard: StandardSpecRow[] | null;
    currency: string;
    money: (value: number, currency: string) => string;
    unitPrice: number;
    onSave: (rows: FormSpecRow[], priceChange: number) => void;
}) {
    const [draft, setDraft] = useState<FormSpecRow[]>(rows);
    const base = specIndex(standard ?? []);
    const baseRows = new Map<string, StandardSpecRow>();
    let carried = '';

    for (const row of standard ?? []) {
        carried = (row.section ?? '').trim() || carried;
        baseRows.set(specKey(carried, row.name), row);
    }

    const setRow = (index: number, patch: Partial<FormSpecRow>) =>
        setDraft(
            draft.map((row, i) => (i === index ? { ...row, ...patch } : row)),
        );

    // The standard row of a draft row (a blank section continues the one above).
    const standardFor = (list: FormSpecRow[], index: number) => {
        let carry = '';

        for (let i = 0; i <= index; i++) {
            carry = list[i].section.trim() || carry;
        }

        return baseRows.get(specKey(carry, list[index].name));
    };

    // Pick a choice: the specs that go along with it move to the same position.
    const pickChoice = (
        index: number,
        standardRow: StandardSpecRow,
        next: string,
    ) => {
        const position = choiceAt(standardRow, next);

        setDraft(
            draft.map((row, i) => {
                if (i === index) {
                    return {
                        ...row,
                        value: next,
                        unit: row.unit || standardRow.unit || '',
                    };
                }

                const mine = standardFor(draft, i);
                const choices = mine?.options ?? [];

                if (
                    position >= 0 &&
                    mine?.follows &&
                    sameText(mine.follows, standardRow.name) &&
                    choices.length === (standardRow.options ?? []).length
                ) {
                    return { ...row, value: choices[position] };
                }

                return row;
            }),
        );
    };

    // What the unit price does with these choices, against what it is now.
    const factors = draft
        .map((row, index) => ({ row, index, std: standardFor(draft, index) }))
        .filter((entry) => setsPrice(entry.std?.option_prices));
    const priceChange = factors.reduce((sum, { row, index, std }) => {
        const before = choicePrice(std, rows[index]?.value ?? '');
        const after = choicePrice(std, row.value);

        return before !== null &&
            after !== null &&
            sameText(rows[index]?.name, row.name)
            ? sum + (after - before)
            : sum;
    }, 0);
    const keyCount = draft.filter((row) => row.is_key).length;
    let section = '';

    return (
        <Dialog
            open={open}
            onOpenChange={(value) => {
                if (value) {
                    setDraft(rows);
                }

                onOpenChange(value);
            }}
        >
            <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-slate-200 bg-white text-slate-900 sm:max-w-4xl">
                <DialogHeader>
                    <DialogTitle>Specs of {name || 'this line'}</DialogTitle>
                    <DialogDescription className="text-slate-600">
                        For this quotation only; the item keeps its own. Changed
                        values are marked and shown to the approver.
                    </DialogDescription>
                </DialogHeader>
                {factors.length > 0 && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3 text-sm text-slate-800">
                        <p className="text-xs font-semibold tracking-wide text-blue-800 uppercase">
                            What sets the price
                        </p>
                        <ul className="mt-1 flex flex-col gap-0.5">
                            {factors.map(({ row, index, std }) => {
                                const price = choicePrice(std, row.value);

                                return (
                                    <li
                                        key={index}
                                        className="flex justify-between gap-3"
                                    >
                                        <span>
                                            {row.name}:{' '}
                                            {[row.value, row.unit]
                                                .filter(Boolean)
                                                .join(' ')}
                                        </span>
                                        <span>
                                            {price === null
                                                ? 'your own value: price unchanged'
                                                : money(price, currency)}
                                        </span>
                                    </li>
                                );
                            })}
                            <li className="mt-1 flex justify-between gap-3 border-t border-blue-200 pt-1 font-semibold">
                                <span>Unit price</span>
                                <span>
                                    {priceChange === 0
                                        ? money(unitPrice, currency)
                                        : `${money(unitPrice, currency)} → ${money(Math.max(0, unitPrice + priceChange), currency)}`}
                                </span>
                            </li>
                        </ul>
                        <p className="mt-1 text-xs text-slate-500">
                            Specs marked “Sets price” have choices with a price.
                            Pick another choice and the unit price changes when
                            you press Use these specs.
                        </p>
                    </div>
                )}
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[720px] text-sm">
                        <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500 uppercase">
                            <tr>
                                <th className="px-2 py-2">Section</th>
                                <th className="px-2 py-2">Parameter</th>
                                <th className="px-2 py-2">Value</th>
                                <th className="px-2 py-2">Unit</th>
                                <th className="px-2 py-2 text-center">Key</th>
                                <th className="px-2 py-2 text-center">Print</th>
                                <th className="px-2 py-2">
                                    <span className="sr-only">Actions</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {draft.map((row, index) => {
                                section = row.section.trim() || section;
                                const key = specKey(section, row.name);
                                const standardRow = baseRows.get(key);
                                const changed =
                                    standard !== null &&
                                    row.name.trim() !== '' &&
                                    base.get(key) !==
                                        `${row.value} ${row.unit}`
                                            .trim()
                                            .toLowerCase();

                                return (
                                    <tr
                                        key={index}
                                        className="border-t border-slate-100 align-top"
                                    >
                                        <td className="w-32 px-2 py-1">
                                            <Input
                                                aria-label={`Section of spec row ${index + 1}`}
                                                maxLength={80}
                                                value={row.section}
                                                onChange={(event) =>
                                                    setRow(index, {
                                                        section:
                                                            event.target.value,
                                                    })
                                                }
                                            />
                                        </td>
                                        <td className="px-2 py-1">
                                            <Input
                                                aria-label={`Parameter of spec row ${index + 1}`}
                                                maxLength={120}
                                                value={row.name}
                                                onChange={(event) =>
                                                    setRow(index, {
                                                        name: event.target
                                                            .value,
                                                    })
                                                }
                                            />
                                            {setsPrice(
                                                standardRow?.option_prices,
                                            ) && (
                                                <span className="mt-1 inline-block rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                                                    Sets price
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-2 py-1">
                                            <div className="flex items-center gap-1">
                                                {changed && (
                                                    <span
                                                        className="size-2 shrink-0 rounded-full bg-amber-500"
                                                        aria-hidden
                                                    />
                                                )}
                                                {standardRow &&
                                                (standardRow.options ?? [])
                                                    .length > 1 ? (
                                                    <div className="flex w-full flex-col gap-1">
                                                        <select
                                                            aria-label={`Choice for spec row ${index + 1}`}
                                                            className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900"
                                                            value={
                                                                choiceAt(
                                                                    standardRow,
                                                                    row.value,
                                                                ) >= 0
                                                                    ? (
                                                                          standardRow.options ??
                                                                          []
                                                                      )[
                                                                          choiceAt(
                                                                              standardRow,
                                                                              row.value,
                                                                          )
                                                                      ]
                                                                    : '__own'
                                                            }
                                                            onChange={(event) =>
                                                                event.target
                                                                    .value ===
                                                                '__own'
                                                                    ? setRow(
                                                                          index,
                                                                          {
                                                                              value: '',
                                                                          },
                                                                      )
                                                                    : pickChoice(
                                                                          index,
                                                                          standardRow,
                                                                          event
                                                                              .target
                                                                              .value,
                                                                      )
                                                            }
                                                        >
                                                            {(
                                                                standardRow.options ??
                                                                []
                                                            ).map(
                                                                (
                                                                    option,
                                                                    at,
                                                                ) => (
                                                                    <option
                                                                        key={`${option}${at}`}
                                                                        value={
                                                                            option
                                                                        }
                                                                    >
                                                                        {[
                                                                            option,
                                                                            standardRow.unit,
                                                                        ]
                                                                            .filter(
                                                                                Boolean,
                                                                            )
                                                                            .join(
                                                                                ' ',
                                                                            )}
                                                                        {standardRow
                                                                            .option_prices?.[
                                                                            at
                                                                        ] !==
                                                                        undefined
                                                                            ? ` — ${money(standardRow.option_prices[at], currency)}`
                                                                            : ''}
                                                                    </option>
                                                                ),
                                                            )}
                                                            <option value="__own">
                                                                Other value…
                                                            </option>
                                                        </select>
                                                        {choiceAt(
                                                            standardRow,
                                                            row.value,
                                                        ) < 0 && (
                                                            <Input
                                                                aria-label={`Value of spec row ${index + 1}`}
                                                                maxLength={255}
                                                                value={
                                                                    row.value
                                                                }
                                                                onChange={(
                                                                    event,
                                                                ) =>
                                                                    setRow(
                                                                        index,
                                                                        {
                                                                            value: event
                                                                                .target
                                                                                .value,
                                                                        },
                                                                    )
                                                                }
                                                            />
                                                        )}
                                                    </div>
                                                ) : (
                                                    <Input
                                                        aria-label={`Value of spec row ${index + 1}`}
                                                        maxLength={255}
                                                        value={row.value}
                                                        onChange={(event) =>
                                                            setRow(index, {
                                                                value: event
                                                                    .target
                                                                    .value,
                                                            })
                                                        }
                                                    />
                                                )}
                                            </div>
                                            {changed && (
                                                <p className="mt-0.5 text-xs text-amber-700">
                                                    {standardRow
                                                        ? `Standard: ${standardRow.value ?? '—'}${standardRow.unit ? ` ${standardRow.unit}` : ''}`
                                                        : 'Added on this quotation'}
                                                </p>
                                            )}
                                        </td>
                                        <td className="w-24 px-2 py-1">
                                            <Input
                                                aria-label={`Unit of spec row ${index + 1}`}
                                                maxLength={30}
                                                value={row.unit}
                                                onChange={(event) =>
                                                    setRow(index, {
                                                        unit: event.target
                                                            .value,
                                                    })
                                                }
                                            />
                                        </td>
                                        <td className="px-2 py-1 pt-3 text-center">
                                            <Checkbox
                                                aria-label={`Spec row ${index + 1} is a key spec`}
                                                checked={row.is_key}
                                                disabled={
                                                    !row.is_key && keyCount >= 4
                                                }
                                                onCheckedChange={(checked) =>
                                                    setRow(index, {
                                                        is_key:
                                                            checked === true,
                                                    })
                                                }
                                            />
                                        </td>
                                        <td className="px-2 py-1 pt-3 text-center">
                                            <Checkbox
                                                aria-label={`Print spec row ${index + 1}`}
                                                checked={row.is_printed}
                                                onCheckedChange={(checked) =>
                                                    setRow(index, {
                                                        is_printed:
                                                            checked === true,
                                                    })
                                                }
                                            />
                                        </td>
                                        <td className="px-2 py-1">
                                            <div className="flex gap-1">
                                                {changed && standardRow && (
                                                    <button
                                                        type="button"
                                                        title="Reset to standard"
                                                        aria-label={`Reset spec row ${index + 1} to standard`}
                                                        className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
                                                        onClick={() =>
                                                            setRow(index, {
                                                                value:
                                                                    standardRow.value ??
                                                                    '',
                                                                unit:
                                                                    standardRow.unit ??
                                                                    '',
                                                            })
                                                        }
                                                    >
                                                        <RotateCcw className="size-4" />
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    aria-label={`Remove spec row ${index + 1}`}
                                                    className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                                    onClick={() =>
                                                        setDraft(
                                                            draft.filter(
                                                                (_, i) =>
                                                                    i !== index,
                                                            ),
                                                        )
                                                    }
                                                >
                                                    <X className="size-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    className="w-fit border-slate-300"
                    disabled={draft.length >= 150}
                    onClick={() =>
                        setDraft([
                            ...draft,
                            {
                                section: '',
                                name: '',
                                value: '',
                                unit: '',
                                is_key: false,
                                is_printed: true,
                            },
                        ])
                    }
                >
                    <Plus className="size-4" />
                    Add row
                </Button>
                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        className="border-slate-300"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="bg-blue-600 hover:bg-blue-700"
                        onClick={() => onSave(draft, priceChange)}
                    >
                        Use these specs
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/** A saved quotation row, as the quotation payload sends it. */
export type SavedLine = {
    id: number;
    parent_id?: number | null;
    line_role?: 'main' | 'included' | 'optional';
    item_id?: number | null;
    item_version?: number | null;
    item_current_version?: number | null;
    item_max_discount?: number | null;
    price_bounds?: PriceBounds | null;
    fixed_price?: boolean;
    is_chosen?: boolean;
    follows_main?: boolean;
    per_main?: number | null;
    sub_label?: string | null;
    note?: string | null;
    sku?: string | null;
    product_id: number | null;
    name?: string;
    description?: string | null;
    unit?: string | null;
    unit_price?: number;
    tax_rate?: number;
    quantity: number;
    discount_percent: number;
    spec_rows?: {
        section: string | null;
        name: string;
        value: string | null;
        unit: string | null;
        is_key?: boolean;
        is_printed?: boolean;
    }[];
    spec_standard?: StandardSpecRow[] | null;
    item_category?: string | null;
    attach_datasheet?: boolean;
    datasheet_urls?: string[];
    image_url?: string | null;
    hide_image?: boolean;
    brand_choice?: BrandChoice | null;
};

/**
 * Rebuilds an item line for the form from its saved main row and the
 * sub-rows saved under it. A fixed-price line shows the item's discount cap
 * as it is now, which is also what the server applies.
 */
export function itemLineFromSaved(main: SavedLine, all: SavedLine[]) {
    const subs = all.filter((row) => row.parent_id === main.id);
    const toSub = (row: SavedLine): FormSubLine => ({
        child_item_id: row.item_id ?? null,
        product_id: row.product_id ?? null,
        name: row.name ?? '',
        per_main: row.per_main ?? 1,
        follows_main: row.follows_main ?? true,
        label: row.sub_label ?? 'accessory',
        unit: row.unit ?? '',
        note: row.note ?? '',
        unit_price: row.unit_price ?? 0,
        tax_rate: row.tax_rate ?? 0,
        chosen: row.is_chosen ?? false,
        price_bounds: row.price_bounds ?? null,
        image_url: row.image_url ?? null,
        hide_image: row.hide_image ?? false,
        brand:
            row.spec_rows?.find((spec) => sameText(spec.name, 'brand'))
                ?.value ?? row.brand_choice?.value,
        brand_choice: row.brand_choice ?? null,
    });

    return {
        line_type: 'item' as const,
        product_id: '' as const,
        item_id: main.item_id ?? null,
        item_version: main.item_version ?? null,
        item_current_version: main.item_current_version ?? null,
        fixed_price: main.fixed_price ?? false,
        max_discount_percent: main.fixed_price
            ? (main.item_max_discount ?? 0)
            : null,
        price_bounds: main.price_bounds ?? null,
        sku: main.sku ?? null,
        name: main.name ?? '',
        description: main.description ?? '',
        unit: main.unit ?? '',
        quantity: main.quantity,
        unit_price: main.unit_price ?? '',
        tax_rate: main.tax_rate ?? 0,
        discount_percent: main.discount_percent,
        spec_rows: (main.spec_rows ?? []).map((row) => ({
            section: row.section ?? '',
            name: row.name,
            value: row.value ?? '',
            unit: row.unit ?? '',
            is_key: row.is_key ?? false,
            is_printed: row.is_printed ?? true,
        })),
        spec_standard: main.spec_standard ?? null,
        item_category: main.item_category ?? null,
        attach_datasheet: main.attach_datasheet ?? false,
        datasheet_urls: main.datasheet_urls ?? [],
        included: subs.filter((row) => row.line_role === 'included').map(toSub),
        extras: subs.filter((row) => row.line_role === 'optional').map(toSub),
    };
}
