import { Plus, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    fetchLibraryItem,
    lineFromItem,
    pricedChoices,
    setsPrice,
    type LibraryItem,
} from '@/components/sales-executive/item-line';
import { brandRow } from '@/components/sales-executive/brand-choice';
import {
    outsideRange,
    priceRange,
    PriceRangeHint,
} from '@/components/sales-executive/price-range';
import {
    SearchSelect,
    type SelectOption,
} from '@/components/sales-executive/search-select';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

type Group = { name: string; count: number; types: string[] };

/** One item of /sales-executive/items/search. */
type Machine = {
    id: number;
    name: string;
    code: string | null;
    category: string | null;
    key_specs?: string;
    price_from?: number | null;
    image_url?: string | null;
};

type SearchResult = {
    items: Machine[];
    groups: Group[];
    types: string[];
    brands: string[];
};

/** The values with one choice picked, and the specs that follow it moved too. */
function withChoice(
    item: LibraryItem,
    values: string[],
    index: number,
    next: string,
): string[] {
    const changed = item.spec_rows[index];
    const copy = [...values];
    copy[index] = next;

    // The specs that go along with this one move to the same position.
    const position = (changed.options ?? []).indexOf(next);

    if (position >= 0) {
        item.spec_rows.forEach((row, other) => {
            const mine = row.options ?? [];

            if (
                other !== index &&
                row.follows &&
                row.follows.toLowerCase() === changed.name.toLowerCase() &&
                mine.length === (changed.options ?? []).length
            ) {
                copy[other] = mine[position];
            }
        });
    }

    return copy;
}

/** The quotation line the picker hands back, ready for the form. */
export type PickedLine = ReturnType<typeof lineFromItem>;

const MAX_QTY = 100000;

/** The item types of the library (Item::TYPES). */
const ITEM_TYPES: SelectOption[] = [
    { value: 'product', label: 'Product' },
    { value: 'accessory', label: 'Accessory' },
    { value: 'spare_part', label: 'Spare part' },
    { value: 'consumable', label: 'Consumable' },
    { value: 'service', label: 'Service' },
];

async function searchItems(
    params: Record<string, string>,
): Promise<SearchResult> {
    const response = await fetch(
        `/sales-executive/items/search?${new URLSearchParams(params)}`,
        {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
        },
    );

    if (!response.ok) {
        throw new Error(String(response.status));
    }

    const json = (await response.json()) as Partial<SearchResult>;

    return {
        items: json.items ?? [],
        groups: json.groups ?? [],
        types: json.types ?? [],
        brands: json.brands ?? [],
    };
}

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

const optionLabel = (option: string, unit: string | null) =>
    unit ? `${option} ${unit}` : option;

/**
 * Pick an item for the quotation: choose a group, then an item in it (or
 * find one by a specification), set the choices it offers, tick which specs
 * print on the quotation, and add it. Every spec of the item is shown;
 * one with choices is a dropdown you can type in, and a spec that goes along
 * with another (cutting thickness with laser power) follows it. Pick another
 * group at any time to add something from a different group.
 */
export function LibraryItemPicker({
    currency,
    lineRoom,
    onAdd,
}: {
    currency: string;
    /** How many more lines the quotation can take. */
    lineRoom: number;
    onAdd: (line: PickedLine) => void;
}) {
    const [groups, setGroups] = useState<Group[]>([]);
    const [types, setTypes] = useState<string[]>([]);
    const [brands, setBrands] = useState<string[]>([]);
    const [brand, setBrand] = useState<string | null>(null);
    const [group, setGroup] = useState<string | null>(null);
    const [type, setType] = useState<string | null>(null);
    const [machines, setMachines] = useState<Machine[]>([]);
    const [machinesState, setMachinesState] = useState<
        'loading' | 'ready' | 'error'
    >('loading');
    const [machineId, setMachineId] = useState<string | null>(null);

    const [item, setItem] = useState<LibraryItem | null>(null);
    const [itemState, setItemState] = useState<'idle' | 'loading' | 'error'>(
        'idle',
    );
    const [values, setValues] = useState<string[]>([]);
    const [shown, setShown] = useState<boolean[]>([]);
    const [extrasChosen, setExtrasChosen] = useState<boolean[]>([]);
    const [quantity, setQuantity] = useState('1');
    const [price, setPrice] = useState('');
    // Once the price is typed by hand, the choices stop changing it.
    const [priceTouched, setPriceTouched] = useState(false);
    const [specFilter, setSpecFilter] = useState('');
    const [onlyPriced, setOnlyPriced] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    const [find, setFind] = useState('');
    const [found, setFound] = useState<Machine[] | null>(null);
    const [finding, setFinding] = useState(false);

    const machineRequest = useRef(0);
    const itemRequest = useRef(0);
    const findRequest = useRef(0);
    const panel = useRef<HTMLElement>(null);

    // The groups, once.
    useEffect(() => {
        void searchItems({ groups: '1', limit: '1' })
            .then((result) => {
                setGroups(result.groups);
                setTypes(result.types);
                setBrands(result.brands);

                if (result.groups.length === 1) {
                    setGroup(result.groups[0].name);
                }
            })
            .catch(() => undefined);
    }, []);

    // The machines of the chosen group (all of them when no group is chosen).
    useEffect(() => {
        const id = ++machineRequest.current;
        setMachinesState('loading');

        void searchItems({
            limit: '100',
            ...(group ? { category: group } : {}),
            ...(type ? { type } : {}),
            ...(brand ? { brand } : {}),
        })
            .then((result) => {
                if (id === machineRequest.current) {
                    setMachines(result.items);
                    setMachinesState('ready');
                }
            })
            .catch(() => {
                if (id === machineRequest.current) {
                    setMachinesState('error');
                }
            });
    }, [group, type, brand]);

    // Find by a specification: "fiber 3 kw", "power >= 6 kw".
    useEffect(() => {
        const text = find.trim();

        if (text.length < 2) {
            setFound(null);
            setFinding(false);

            return;
        }

        const id = ++findRequest.current;
        setFinding(true);

        const timer = window.setTimeout(() => {
            void searchItems({ q: text, limit: '8' })
                .then((result) => {
                    if (id === findRequest.current) {
                        setFound(result.items);
                        setFinding(false);
                    }
                })
                .catch(() => {
                    if (id === findRequest.current) {
                        setFound([]);
                        setFinding(false);
                    }
                });
        }, 250);

        return () => window.clearTimeout(timer);
    }, [find]);

    // The chosen item, with every spec at its default.
    useEffect(() => {
        const id = ++itemRequest.current;

        if (machineId === null) {
            setItem(null);
            setItemState('idle');

            return;
        }

        setItemState('loading');

        void fetchLibraryItem(Number(machineId))
            .then((library) => {
                if (id !== itemRequest.current) {
                    return;
                }

                setItem(library);
                let start = library.spec_rows.map((row) => row.value ?? '');
                // Filtering by a brand starts the item on that brand.
                const row = brandRow(library.spec_rows);
                const wanted = row?.options?.find(
                    (option) => option.toLowerCase() === brand?.toLowerCase(),
                );

                if (row && wanted) {
                    start = withChoice(
                        library,
                        start,
                        library.spec_rows.indexOf(row),
                        wanted,
                    );
                }

                setValues(start);
                setShown(library.spec_rows.map((row) => row.is_printed));
                setExtrasChosen(
                    library.sub_products
                        .filter((sub) => sub.role === 'optional')
                        .map((sub) => sub.default_on),
                );
                setQuantity('1');
                setPrice(library.price > 0 ? String(library.price) : '');
                setPriceTouched(false);
                setSpecFilter('');
                setOnlyPriced(false);
                setItemState('idle');
            })
            .catch(() => {
                if (id === itemRequest.current) {
                    setItemState('error');
                }
            });
    }, [machineId]);

    // Only the types that were added to the library are offered.
    const typeOptions = ITEM_TYPES.filter((entry) =>
        types.includes(entry.value),
    );
    const shownGroups = type
        ? groups.filter((entry) => entry.types.includes(type))
        : groups;
    const groupOptions: SelectOption[] = shownGroups.map((entry) => ({
        value: entry.name,
        label: entry.name,
        hint: type
            ? undefined
            : `${entry.count} item${entry.count === 1 ? '' : 's'}`,
    }));

    const machineOptions: SelectOption[] = machines.map((machine) => ({
        value: String(machine.id),
        label: machine.name,
        hint: [
            machine.code,
            group ? null : machine.category,
            machine.key_specs,
            machine.price_from
                ? `from ${formatMoney(machine.price_from, currency)}`
                : null,
        ]
            .filter(Boolean)
            .join(' · '),
        image: machine.image_url,
    }));

    // Specs with their section carried down (a blank section continues the one above).
    const rows = useMemo(() => {
        let section = '';

        return (item?.spec_rows ?? []).map((row, index) => {
            section = (row.section ?? '').trim() || section;

            return { row, index, section };
        });
    }, [item]);

    const visible = useMemo(() => {
        const wanted = words(specFilter);

        return rows.filter(({ row, section, index }) => {
            if (onlyPriced && !setsPrice(row.option_prices)) {
                return false;
            }

            if (wanted.length === 0) {
                return true;
            }

            const text =
                `${section} ${row.name} ${values[index] ?? ''}`.toLowerCase();

            return wanted.every((word) => text.includes(word));
        });
    }, [rows, specFilter, values, onlyPriced]);

    const sections = useMemo(() => {
        const out: { name: string; rows: typeof rows }[] = [];

        for (const entry of visible) {
            const last = out[out.length - 1];

            if (last && last.name === entry.section) {
                last.rows.push(entry);
            } else {
                out.push({ name: entry.section, rows: [entry] });
            }
        }

        return out;
    }, [visible]);

    // Priced choices: the item's own price plus what each choice picked adds.
    const choices = useMemo(
        () => (item ? pricedChoices(item, values) : []),
        [item, values],
    );
    const priced = (item?.spec_rows ?? []).some((row) =>
        setsPrice(row.option_prices),
    );
    const optionTotal = choices.reduce((sum, entry) => sum + entry.amount, 0);
    const autoPrice =
        Math.round(((item?.price ?? 0) + optionTotal) * 100) / 100;

    useEffect(() => {
        if (priced && !priceTouched) {
            setPrice(autoPrice > 0 ? String(autoPrice) : '');
        }
    }, [priced, priceTouched, autoPrice]);

    // The specs whose choices carry a price, and where each one sits in the list.
    const factors = rows.filter(({ row }) => setsPrice(row.option_prices));

    const goToSpec = (index: number) => {
        setOnlyPriced(false);
        setSpecFilter('');
        window.setTimeout(() => {
            const row = document.getElementById(`pick-spec-${index}`);

            row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            row?.classList.add('ring-2', 'ring-blue-400');
            window.setTimeout(
                () => row?.classList.remove('ring-2', 'ring-blue-400'),
                1600,
            );
        }, 60);
    };

    const optional = (item?.sub_products ?? []).filter(
        (sub) => sub.role === 'optional',
    );
    const included = (item?.sub_products ?? []).filter(
        (sub) => sub.role === 'included',
    );

    const setValue = (index: number, next: string) => {
        if (item) {
            setValues(withChoice(item, values, index, next));
        }
    };

    const reset = () => {
        if (!item) {
            return;
        }

        setValues(item.spec_rows.map((row) => row.value ?? ''));
        setShown(item.spec_rows.map((row) => row.is_printed));
        setPriceTouched(false);
    };

    const pickFound = (machine: Machine) => {
        if (machine.category) {
            setGroup(machine.category);
        }

        setMachineId(String(machine.id));
        setFind('');
        setFound(null);
        setNotice(null);
    };

    const quantityNumber = Number(quantity);
    const quantityOk =
        Number.isInteger(quantityNumber) &&
        quantityNumber >= 1 &&
        quantityNumber <= MAX_QTY;
    const priceNumber = price.trim() === '' ? null : Number(price);
    const priceOk =
        priceNumber === null || (priceNumber >= 0 && !isNaN(priceNumber));
    const shownCount = shown.filter(Boolean).length;

    const range = item
        ? priceRange(
              item.price_bounds,
              item.spec_rows.map((row, index) => ({
                  name: row.name,
                  value: values[index] ?? '',
              })),
          )
        : null;
    const inRange = priceNumber === null || !outsideRange(range, priceNumber);

    const add = () => {
        if (!item || !quantityOk || !priceOk || !inRange || lineRoom <= 0) {
            return;
        }

        const base = lineFromItem(item);
        let extra = -1;

        onAdd({
            ...base,
            quantity: quantityNumber,
            unit_price: priceNumber === null ? '' : priceNumber,
            spec_rows: item.spec_rows.map((row, index) => ({
                section: row.section ?? '',
                name: row.name,
                value: values[index] ?? '',
                unit: row.unit ?? '',
                is_key: row.is_key,
                is_printed: shown[index] ?? true,
            })),
            extras: base.extras.map((sub) => {
                extra += 1;

                return { ...sub, chosen: extrasChosen[extra] ?? false };
            }),
        });

        setNotice(`Added “${item.name}”. Pick another item, or another group.`);
        setMachineId(null);

        // The new line appears above this panel; bring the panel back into view
        // so the next item can be added straight away.
        window.setTimeout(
            () =>
                panel.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                }),
            150,
        );
    };

    return (
        <section
            ref={panel}
            aria-label="Pick an item"
            className="flex flex-col gap-4 rounded-xl border border-blue-100 bg-blue-50/40 p-4"
        >
            <div>
                <h3 className="text-sm font-semibold text-slate-900">
                    Pick an item from your library
                </h3>
                <p className="text-sm text-slate-600">
                    Choose a group (a category such as Machines, Accessories or
                    Services), then an item in it. Set its options, tick the
                    specifications to show on the quotation, and add it. Change
                    the group to add something from a different group.
                </p>
            </div>

            <div
                className={cn(
                    'grid gap-3',
                    typeOptions.length > 1
                        ? 'sm:grid-cols-3'
                        : 'sm:grid-cols-2',
                )}
            >
                {typeOptions.length > 1 ? (
                    <div className="flex flex-col gap-1.5">
                        <label
                            htmlFor="machine-type"
                            className="text-xs font-medium text-slate-700"
                        >
                            Type
                        </label>
                        <SearchSelect
                            id="machine-type"
                            ariaLabel="Type"
                            options={typeOptions}
                            value={type}
                            placeholder="All types"
                            searchPlaceholder="Type to search…"
                            emptyText="No type matches."
                            clearable
                            onChange={(next) => {
                                setType(next);

                                // A group without this type would show nothing.
                                const current = groups.find(
                                    (entry) => entry.name === group,
                                );

                                if (next && !current?.types.includes(next)) {
                                    setGroup(null);
                                }

                                setMachineId(null);
                                setNotice(null);
                            }}
                        />
                    </div>
                ) : null}
                <div className="flex flex-col gap-1.5">
                    <label
                        htmlFor="machine-group"
                        className="text-xs font-medium text-slate-700"
                    >
                        Group
                    </label>
                    <SearchSelect
                        id="machine-group"
                        ariaLabel="Group"
                        options={groupOptions}
                        value={group}
                        placeholder="All groups"
                        searchPlaceholder="Type a group, e.g. laser…"
                        emptyText="No group matches."
                        clearable
                        disabled={groups.length === 0}
                        onChange={(next) => {
                            setGroup(next);
                            setMachineId(null);
                            setNotice(null);
                        }}
                    />
                </div>
                <div className="flex flex-col gap-1.5">
                    <label
                        htmlFor="machine-choice"
                        className="text-xs font-medium text-slate-700"
                    >
                        Item
                    </label>
                    <SearchSelect
                        id="machine-choice"
                        ariaLabel="Item"
                        options={machineOptions}
                        value={machineId}
                        placeholder={
                            machinesState === 'loading'
                                ? 'Loading items…'
                                : machines.length === 0
                                  ? 'No items match these filters'
                                  : `Choose an item (${machines.length})`
                        }
                        searchPlaceholder="Type a name, model or spec…"
                        emptyText="No item matches."
                        disabled={machines.length === 0}
                        onChange={(next) => {
                            setMachineId(next);
                            setNotice(null);
                        }}
                    />
                </div>
            </div>

            {brands.length > 0 ? (
                <div className="flex flex-col gap-1.5 sm:max-w-xs">
                    <label
                        htmlFor="machine-brand"
                        className="text-xs font-medium text-slate-700"
                    >
                        Brand{' '}
                        <span className="font-normal text-slate-500">
                            (optional)
                        </span>
                    </label>
                    <SearchSelect
                        id="machine-brand"
                        ariaLabel="Brand"
                        options={brands.map((name) => ({
                            value: name,
                            label: name,
                        }))}
                        value={brand}
                        placeholder="All brands"
                        searchPlaceholder="Type a brand…"
                        emptyText="No brand matches."
                        clearable
                        onChange={(next) => {
                            setBrand(next);
                            setGroup(null);
                            setMachineId(null);
                            setNotice(null);
                        }}
                    />
                </div>
            ) : null}

            {machinesState === 'error' ? (
                <p role="alert" className="text-sm text-red-600">
                    The items could not be loaded. Reload the page and try
                    again.
                </p>
            ) : null}
            {machinesState === 'ready' &&
            machines.length === 0 &&
            groups.length === 0 ? (
                <p className="text-sm text-slate-600">
                    You have no items yet. Add them under{' '}
                    <a
                        href="/sales-executive/items"
                        className="font-medium text-blue-700 hover:underline"
                    >
                        Manage Quotations → Items
                    </a>
                    , or import an Excel or CSV file there.
                </p>
            ) : null}

            <div className="flex flex-col gap-1.5">
                <label
                    htmlFor="machine-find"
                    className="text-xs font-medium text-slate-700"
                >
                    Or find an item by a specification
                </label>
                <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                    <Input
                        id="machine-find"
                        className="bg-white pl-9"
                        maxLength={200}
                        placeholder="e.g. fiber 3 kw, power >= 6 kw, 500 ml, steel"
                        value={find}
                        onChange={(event) => setFind(event.target.value)}
                    />
                </div>
                {found !== null || finding ? (
                    <ul className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                        {found === null || found.length === 0 ? (
                            <li className="px-3 py-3 text-sm text-slate-500">
                                {finding
                                    ? 'Searching…'
                                    : 'No item has that specification.'}
                            </li>
                        ) : (
                            found.map((machine) => (
                                <li key={machine.id}>
                                    <button
                                        type="button"
                                        className="flex w-full items-center gap-3 border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 hover:bg-blue-50"
                                        onClick={() => pickFound(machine)}
                                    >
                                        {machine.image_url ? (
                                            <img
                                                src={machine.image_url}
                                                alt=""
                                                className="size-10 shrink-0 rounded border border-slate-200 bg-white object-contain"
                                            />
                                        ) : null}
                                        <span className="min-w-0">
                                            <span className="block truncate font-medium text-slate-900">
                                                {machine.name}
                                            </span>
                                            <span className="block truncate text-xs text-slate-500">
                                                {[
                                                    machine.category,
                                                    machine.code,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </span>
                                            {machine.key_specs ? (
                                                <span className="block truncate text-xs text-slate-600">
                                                    {machine.key_specs}
                                                </span>
                                            ) : null}
                                        </span>
                                    </button>
                                </li>
                            ))
                        )}
                    </ul>
                ) : null}
            </div>

            {notice ? (
                <p
                    role="status"
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
                >
                    {notice}
                </p>
            ) : null}

            {itemState === 'loading' ? (
                <p className="text-sm text-slate-600">Opening the item…</p>
            ) : null}
            {itemState === 'error' ? (
                <p role="alert" className="text-sm text-red-600">
                    This item could not be opened. Try again.
                </p>
            ) : null}

            {item && itemState === 'idle' ? (
                <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start gap-4">
                        {item.image_url ? (
                            <img
                                src={item.image_url}
                                alt=""
                                className="h-20 w-28 shrink-0 rounded-lg border border-slate-200 bg-white object-contain"
                            />
                        ) : null}
                        {/* min-w keeps the title readable: when the row is
                            too narrow the inputs wrap below instead of
                            squeezing the name into one word per line. */}
                        <div className="min-w-56 flex-1">
                            <p className="text-base font-semibold break-words text-slate-900">
                                {item.name}
                            </p>
                            <p className="text-xs text-slate-500">
                                {[item.category, item.code]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </p>
                            {item.description ? (
                                <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                                    {item.description}
                                </p>
                            ) : null}
                            {included.length > 0 ? (
                                <p className="mt-1 text-xs text-slate-500">
                                    Comes with:{' '}
                                    {included.map((sub) => sub.name).join(', ')}
                                </p>
                            ) : null}
                        </div>
                        <div className="flex flex-wrap gap-3">
                            <div className="flex w-24 flex-col gap-1">
                                <label
                                    htmlFor="machine-qty"
                                    className="text-xs font-medium text-slate-700"
                                >
                                    Qty
                                </label>
                                <Input
                                    id="machine-qty"
                                    inputMode="numeric"
                                    value={quantity}
                                    aria-invalid={!quantityOk}
                                    onChange={(event) =>
                                        setQuantity(
                                            event.target.value.replace(
                                                /[^\d]/g,
                                                '',
                                            ),
                                        )
                                    }
                                />
                            </div>
                            {(() => {
                                const row = brandRow(item.spec_rows);

                                if (!row) {
                                    return null;
                                }

                                const index = item.spec_rows.indexOf(row);

                                return (
                                    <div className="flex w-40 flex-col gap-1">
                                        <label
                                            htmlFor="machine-item-brand"
                                            className="text-xs font-medium text-slate-700"
                                        >
                                            Brand
                                        </label>
                                        <select
                                            id="machine-item-brand"
                                            className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/20 focus-visible:outline-none"
                                            value={values[index] ?? ''}
                                            onChange={(event) =>
                                                setValue(
                                                    index,
                                                    event.target.value,
                                                )
                                            }
                                        >
                                            {row.options?.map((option) => (
                                                <option
                                                    key={option}
                                                    value={option}
                                                >
                                                    {option}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                );
                            })()}
                            <div className="flex w-36 flex-col gap-1">
                                <label
                                    htmlFor="machine-price"
                                    className="text-xs font-medium text-slate-700"
                                >
                                    Unit price ({currency})
                                </label>
                                <Input
                                    id="machine-price"
                                    inputMode="decimal"
                                    value={price}
                                    placeholder="Enter price"
                                    aria-invalid={!priceOk}
                                    onChange={(event) => {
                                        setPriceTouched(true);
                                        setPrice(
                                            event.target.value.replace(
                                                /[^\d.]/g,
                                                '',
                                            ),
                                        );
                                    }}
                                />
                                {priced &&
                                priceTouched &&
                                priceNumber !== autoPrice ? (
                                    <button
                                        type="button"
                                        className="text-left text-xs font-medium text-blue-700 hover:underline"
                                        onClick={() => setPriceTouched(false)}
                                    >
                                        Use the option price (
                                        {formatMoney(autoPrice, currency)})
                                    </button>
                                ) : null}
                            </div>
                        </div>
                    </div>

                    <PriceRangeHint
                        range={range}
                        value={price}
                        currency={currency}
                        onPick={(next) => {
                            setPriceTouched(next !== range?.usual);
                            setPrice(String(next));
                        }}
                    />

                    {factors.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-sm text-slate-800">
                            <span className="font-semibold text-blue-800">
                                The price depends on:
                            </span>
                            {factors.map(({ row, index }) => (
                                <button
                                    key={index}
                                    type="button"
                                    title="Go to this specification"
                                    className="rounded-full border border-blue-300 bg-white px-2.5 py-0.5 text-xs font-medium text-blue-800 hover:bg-blue-100"
                                    onClick={() => goToSpec(index)}
                                >
                                    {row.name}
                                </button>
                            ))}
                            <span className="text-xs text-slate-500">
                                Change these to change the price.
                            </span>
                        </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative min-w-52 flex-1">
                            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                            <Input
                                aria-label="Filter the specifications"
                                className="pl-9"
                                placeholder="Filter the specifications…"
                                value={specFilter}
                                onChange={(event) =>
                                    setSpecFilter(event.target.value)
                                }
                            />
                        </div>
                        {factors.length > 0 ? (
                            <Button
                                type="button"
                                variant={onlyPriced ? 'default' : 'outline'}
                                size="sm"
                                className={
                                    onlyPriced
                                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                                        : 'border-blue-300 text-blue-800'
                                }
                                aria-pressed={onlyPriced}
                                onClick={() => setOnlyPriced(!onlyPriced)}
                            >
                                {onlyPriced
                                    ? 'Showing price factors'
                                    : 'Price factors only'}
                            </Button>
                        ) : null}
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setShown(shown.map(() => true))}
                        >
                            Show all
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setShown(shown.map(() => false))}
                        >
                            Hide all
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                                setShown(
                                    item.spec_rows.map((row) => row.is_key),
                                )
                            }
                        >
                            Key specs only
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={reset}
                        >
                            <RotateCcw className="size-3.5" />
                            Reset
                        </Button>
                    </div>

                    {priced ? (
                        <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-sm text-slate-800">
                            <p className="text-xs font-semibold tracking-wide text-blue-800 uppercase">
                                How the price is made
                            </p>
                            <ul className="mt-1 flex flex-col gap-0.5">
                                {item.price > 0 ? (
                                    <li className="flex justify-between gap-3">
                                        <span>Base price</span>
                                        <span>
                                            {formatMoney(item.price, currency)}
                                        </span>
                                    </li>
                                ) : null}
                                {choices.map((entry) => (
                                    <li
                                        key={entry.name}
                                        className="flex justify-between gap-3"
                                    >
                                        <span>
                                            {entry.name}: {entry.choice}
                                        </span>
                                        <span>
                                            {formatMoney(
                                                entry.amount,
                                                currency,
                                            )}
                                        </span>
                                    </li>
                                ))}
                                <li className="flex justify-between gap-3 border-t border-blue-200 pt-1 font-semibold">
                                    <span>Unit price</span>
                                    <span>
                                        {formatMoney(autoPrice, currency)}
                                    </span>
                                </li>
                                {quantityOk && quantityNumber > 1 ? (
                                    <li className="flex justify-between gap-3 text-slate-600">
                                        <span>× {quantityNumber}</span>
                                        <span>
                                            {formatMoney(
                                                (priceNumber ?? autoPrice) *
                                                    quantityNumber,
                                                currency,
                                            )}
                                        </span>
                                    </li>
                                ) : null}
                            </ul>
                            <p className="mt-1 text-xs text-slate-500">
                                Pick another option and the unit price changes
                                with it. Type a price yourself to override it.
                            </p>
                        </div>
                    ) : null}

                    <p className="text-xs text-slate-500">
                        {shownCount} of {item.spec_rows.length} specifications
                        will show on the quotation. A specification with a
                        dropdown has options you can type to search; others go
                        along with the option you pick.
                    </p>

                    {item.spec_rows.length === 0 ? (
                        <p className="text-sm text-slate-600">
                            This item has no specifications.
                        </p>
                    ) : visible.length === 0 ? (
                        <p className="text-sm text-slate-600">
                            No specification matches “{specFilter}”.
                        </p>
                    ) : (
                        <div className="overflow-hidden rounded-lg border border-slate-200">
                            {sections.map((section, sectionIndex) => (
                                <div key={`${section.name}${sectionIndex}`}>
                                    {section.name ? (
                                        <div className="flex items-center justify-between bg-slate-50 px-3 py-1.5 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                                            <span>{section.name}</span>
                                            <button
                                                type="button"
                                                className="font-medium text-blue-700 normal-case hover:underline"
                                                onClick={() => {
                                                    const copy = [...shown];
                                                    const all =
                                                        section.rows.every(
                                                            (entry) =>
                                                                copy[
                                                                    entry.index
                                                                ],
                                                        );

                                                    section.rows.forEach(
                                                        (entry) => {
                                                            copy[entry.index] =
                                                                !all;
                                                        },
                                                    );
                                                    setShown(copy);
                                                }}
                                            >
                                                {section.rows.every(
                                                    (entry) =>
                                                        shown[entry.index],
                                                )
                                                    ? 'Hide section'
                                                    : 'Show section'}
                                            </button>
                                        </div>
                                    ) : null}
                                    {section.rows.map(({ row, index }) => {
                                        const options = row.options ?? [];
                                        const linked = Boolean(row.follows);

                                        return (
                                            <div
                                                key={index}
                                                id={`pick-spec-${index}`}
                                                className={cn(
                                                    'grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 border-t border-slate-100 px-3 py-2 transition-shadow sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.2fr)]',
                                                    !shown[index] &&
                                                        'bg-slate-50/60',
                                                    setsPrice(
                                                        row.option_prices,
                                                    ) &&
                                                        'border-l-4 border-l-blue-400 bg-blue-50/40',
                                                )}
                                            >
                                                <Checkbox
                                                    aria-label={`Show ${row.name} on the quotation`}
                                                    checked={shown[index]}
                                                    onCheckedChange={(
                                                        checked,
                                                    ) => {
                                                        const copy = [...shown];
                                                        copy[index] =
                                                            checked === true;
                                                        setShown(copy);
                                                    }}
                                                />
                                                <div
                                                    className={cn(
                                                        'min-w-0 text-sm',
                                                        shown[index]
                                                            ? 'text-slate-900'
                                                            : 'text-slate-500',
                                                    )}
                                                >
                                                    <span className="break-words">
                                                        {row.name}
                                                    </span>
                                                    {setsPrice(
                                                        row.option_prices,
                                                    ) ? (
                                                        <span className="ml-2 inline-block rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                                                            Sets price
                                                        </span>
                                                    ) : null}
                                                    {linked ? (
                                                        <span className="block text-xs text-slate-500">
                                                            goes with{' '}
                                                            {row.follows}
                                                        </span>
                                                    ) : null}
                                                </div>
                                                <div className="col-span-2 sm:col-span-1">
                                                    {options.length > 1 ? (
                                                        <SearchSelect
                                                            ariaLabel={row.name}
                                                            searchPlaceholder={`Search ${row.name}…`}
                                                            value={
                                                                options.includes(
                                                                    values[
                                                                        index
                                                                    ],
                                                                )
                                                                    ? values[
                                                                          index
                                                                      ]
                                                                    : null
                                                            }
                                                            options={options.map(
                                                                (
                                                                    option,
                                                                    position,
                                                                ) => ({
                                                                    value: option,
                                                                    label: optionLabel(
                                                                        option,
                                                                        row.unit,
                                                                    ),
                                                                    hint:
                                                                        (row
                                                                            .option_prices?.[
                                                                            position
                                                                        ] ??
                                                                            0) >
                                                                        0
                                                                            ? `+${formatMoney(row.option_prices?.[position] ?? 0, currency)}`
                                                                            : `Option ${position + 1} of ${options.length}`,
                                                                }),
                                                            )}
                                                            onChange={(next) =>
                                                                next !== null &&
                                                                setValue(
                                                                    index,
                                                                    next,
                                                                )
                                                            }
                                                        />
                                                    ) : (
                                                        <div className="flex items-center gap-2">
                                                            <Input
                                                                aria-label={`Value of ${row.name}`}
                                                                maxLength={255}
                                                                value={
                                                                    values[
                                                                        index
                                                                    ] ?? ''
                                                                }
                                                                onChange={(
                                                                    event,
                                                                ) =>
                                                                    setValue(
                                                                        index,
                                                                        event
                                                                            .target
                                                                            .value,
                                                                    )
                                                                }
                                                            />
                                                            {row.unit ? (
                                                                <span className="shrink-0 text-sm text-slate-500">
                                                                    {row.unit}
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    )}

                    {optional.length > 0 ? (
                        <fieldset className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3">
                            <legend className="px-1 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                                Optional extras
                            </legend>
                            {optional.map((sub, position) => (
                                <label
                                    key={`${sub.name}${position}`}
                                    className="flex items-center gap-2 text-sm text-slate-800"
                                >
                                    <Checkbox
                                        checked={
                                            extrasChosen[position] ?? false
                                        }
                                        onCheckedChange={(checked) => {
                                            const copy = [...extrasChosen];
                                            copy[position] = checked === true;
                                            setExtrasChosen(copy);
                                        }}
                                    />
                                    <span className="flex-1">{sub.name}</span>
                                    {sub.price > 0 ? (
                                        <span className="text-slate-500">
                                            {sub.price.toFixed(2)} {currency}
                                        </span>
                                    ) : null}
                                </label>
                            ))}
                        </fieldset>
                    ) : null}

                    {priceNumber === null ? (
                        <p className="text-xs text-amber-700">
                            This item has no price saved. Enter the unit price
                            above, or on the line after adding it.
                        </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-end gap-3">
                        {lineRoom <= 0 ? (
                            <span className="text-sm text-red-600">
                                This quotation is full. Remove a line first.
                            </span>
                        ) : null}
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setMachineId(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            className="bg-blue-600 text-white hover:bg-blue-700"
                            disabled={
                                !quantityOk ||
                                !priceOk ||
                                !inRange ||
                                lineRoom <= 0
                            }
                            onClick={add}
                        >
                            <Plus className="size-4" />
                            Add to quotation
                        </Button>
                    </div>
                </div>
            ) : null}
        </section>
    );
}
