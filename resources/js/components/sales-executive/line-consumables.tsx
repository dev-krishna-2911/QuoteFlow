import { useEffect, useState } from 'react';
import {
    SearchSelect,
    type SelectOption,
} from '@/components/sales-executive/search-select';
import type { PriceBounds } from '@/components/sales-executive/price-range';
import type { BrandChoice } from '@/components/sales-executive/brand-choice';
import { formatMoney } from '@/lib/format';

export type ConsumableChoice = {
    id: number;
    name: string;
    code: string | null;
    unit: string | null;
    price: number;
    price_from?: number | null;
    price_bounds?: PriceBounds | null;
    brand_choice?: BrandChoice | null;
    tax_rate: number;
    image_url?: string | null;
};

// One request for the whole page, however many item lines there are.
let request: Promise<ConsumableChoice[]> | null = null;

const loadConsumables = (): Promise<ConsumableChoice[]> => {
    request ??= fetch(
        '/sales-executive/items/search?type=consumable&limit=100',
        {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
        },
    )
        .then(async (response) => {
            if (!response.ok) {
                throw new Error(String(response.status));
            }

            return (
                ((await response.json()) as { items?: ConsumableChoice[] })
                    .items ?? []
            );
        })
        .catch(() => {
            request = null;

            return [];
        });

    return request;
};

/** What one unit of a consumable costs before any choice is changed. */
export const consumablePrice = (entry: ConsumableChoice) =>
    entry.price > 0 ? entry.price : (entry.price_from ?? 0);

/**
 * "Add a consumable to this item": a searchable list under an item line.
 * Consumables already on the line, and the line's own item, are left out.
 */
export function LineConsumablePicker({
    label,
    currency,
    skip,
    onPick,
}: {
    label: string;
    currency: string;
    skip: (number | null | undefined)[];
    onPick: (entry: ConsumableChoice) => void;
}) {
    const [items, setItems] = useState<ConsumableChoice[]>([]);

    useEffect(() => {
        let alive = true;

        void loadConsumables().then((list) => {
            if (alive) {
                setItems(list);
            }
        });

        return () => {
            alive = false;
        };
    }, []);

    const open = items.filter((entry) => !skip.includes(entry.id));

    if (open.length === 0) {
        return null;
    }

    const options: SelectOption[] = open.map((entry) => ({
        value: String(entry.id),
        label: entry.name,
        hint: [entry.code, formatMoney(consumablePrice(entry), currency)]
            .filter(Boolean)
            .join(' · '),
        image: entry.image_url,
    }));

    return (
        <SearchSelect
            ariaLabel={`Add a consumable to ${label}`}
            options={options}
            value={null}
            placeholder="Add a consumable to this item…"
            searchPlaceholder="Type a name or code…"
            emptyText="No consumable matches."
            onChange={(next) => {
                const entry = open.find((item) => String(item.id) === next);

                if (entry) {
                    onPick(entry);
                }
            }}
        />
    );
}
