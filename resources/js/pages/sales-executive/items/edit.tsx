import { Head, Link, router } from '@inertiajs/react';
import {
    ClipboardPaste,
    Copy,
    FileUp,
    ImagePlus,
    LayoutList,
    Plus,
    Save,
    Search,
    Trash2,
    X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ItemSubTabs } from '@/components/sales-executive/item-tabs';
import {
    ItemPicker,
    type ItemSearchHit as SearchHit,
} from '@/components/sales-executive/item-picker';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { readDesignFile } from '@/lib/quotation-design';
import {
    uploadCanvas,
    uploadQuotationPicture,
} from '@/lib/quotation-image-upload';
import { gstHint } from '@/lib/gst';
import { cn } from '@/lib/utils';
import { BrandList } from '@/components/sales-executive/brand-list';

type SpecRow = {
    section: string;
    name: string;
    value: string;
    unit: string;
    /** The choices, as typed: "6 | 8 | 10". */
    options: string;
    /** What each choice adds to the price, as typed: "4200 | 4800 | 6200". */
    option_prices: string;
    /** The lowest and highest of each of those prices. */
    option_min_prices: string;
    option_max_prices: string;
    /** The spec whose choice this one goes along with. */
    follows: string;
    note: string;
    is_key: boolean;
    is_printed: boolean;
};

type SubProduct = {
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
    unit: string;
    note: string;
};

type ItemPayload = {
    id: number;
    name: string;
    code: string | null;
    category: string | null;
    brand: string | null;
    item_type: string;
    unit: string | null;
    hsn: string | null;
    description: string | null;
    keywords: string | null;
    fixed_price: boolean;
    image_id: number | null;
    image_url: string | null;
    version: number;
    price: number;
    min_price: number | null;
    max_price: number | null;
    tax_rate: number;
    max_discount_percent: number | null;
    datasheet: { id: number; url: string }[];
    archived: boolean;
    updated_by: string | null;
    updated_at: string | null;
    spec_rows: {
        section: string | null;
        name: string;
        value: string | null;
        unit: string | null;
        options?: string[] | null;
        option_prices?: number[] | null;
        option_min_prices?: number[] | null;
        option_max_prices?: number[] | null;
        follows?: string | null;
        note: string | null;
        is_key: boolean;
        is_printed: boolean;
    }[];
    sub_products: (Omit<SubProduct, 'unit' | 'note'> & {
        unit: string | null;
        note: string | null;
    })[];
};

type TemplateRow = {
    section: string | null;
    name: string;
    unit: string | null;
    is_key: boolean;
};

type Kind = {
    key: string;
    name: string;
    category: string;
    item_type: string;
    unit: string;
    rows: TemplateRow[];
};

type Field = {
    name: string;
    unit: string | null;
    keywords: string | null;
    values: string[];
};

type Form = {
    name: string;
    code: string;
    category: string;
    brand: string;
    item_type: string;
    unit: string;
    price: string;
    min_price: string;
    max_price: string;
    tax_rate: string;
    hsn: string;
    description: string;
    keywords: string;
    fixed_price: boolean;
    max_discount_percent: string;
    image_id: number | null;
    image_url: string | null;
    datasheet: { id: number; url: string }[];
    spec_rows: SpecRow[];
    sub_products: SubProduct[];
};

type TextKey = {
    [K in keyof Form]: Form[K] extends string ? K : never;
}[keyof Form];

const MAX_ROWS = 150;
const MAX_KEYS = 4;
const MAX_SUBS = 50;
const MAX_DATASHEET = 4;

const TABS = [
    { key: 'basic', title: 'Basic details' },
    { key: 'specs', title: 'Technical specs' },
    { key: 'subs', title: 'Sub-products' },
    { key: 'media', title: 'Photo and datasheet' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

const blankRow = (section = ''): SpecRow => ({
    section,
    name: '',
    value: '',
    unit: '',
    options: '',
    option_prices: '',
    option_min_prices: '',
    option_max_prices: '',
    follows: '',
    note: '',
    is_key: false,
    is_printed: true,
});

const fromTemplate = (rows: TemplateRow[]): SpecRow[] =>
    rows.map((row) => ({
        ...blankRow(row.section ?? ''),
        name: row.name,
        unit: row.unit ?? '',
        is_key: row.is_key,
    }));

const toRows = (rows: ItemPayload['spec_rows']): SpecRow[] =>
    rows.map((row) => ({
        section: row.section ?? '',
        name: row.name,
        value: row.value ?? '',
        unit: row.unit ?? '',
        options: (row.options ?? []).join(' | '),
        option_prices: (row.option_prices ?? []).join(' | '),
        option_min_prices: (row.option_min_prices ?? []).join(' | '),
        option_max_prices: (row.option_max_prices ?? []).join(' | '),
        follows: row.follows ?? '',
        note: row.note ?? '',
        is_key: row.is_key,
        is_printed: row.is_printed,
    }));

function formFrom(
    item: ItemPayload | null,
    defaults: { category: string; type: string },
): Form {
    return {
        name: item?.name ?? '',
        code: item?.code ?? '',
        category: item?.category ?? defaults.category,
        brand: item?.brand ?? '',
        item_type: item?.item_type ?? (defaults.type || 'product'),
        unit: item?.unit ?? 'nos',
        price: item ? String(item.price) : '',
        min_price: item?.min_price == null ? '' : String(item.min_price),
        max_price: item?.max_price == null ? '' : String(item.max_price),
        tax_rate: item ? String(item.tax_rate) : '18',
        hsn: item?.hsn ?? '',
        description: item?.description ?? '',
        keywords: item?.keywords ?? '',
        fixed_price: item?.fixed_price ?? false,
        max_discount_percent:
            item?.max_discount_percent == null
                ? ''
                : String(item.max_discount_percent),
        image_id: item?.image_id ?? null,
        image_url: item?.image_url ?? null,
        datasheet: item?.datasheet ?? [],
        spec_rows: item ? toRows(item.spec_rows) : [],
        sub_products: (item?.sub_products ?? []).map((sub) => ({
            ...sub,
            unit: sub.unit ?? '',
            note: sub.note ?? '',
        })),
    };
}

/** Rows of a pasted table: tabs, or "Parameter: value" lines. */
function parsePasted(text: string): SpecRow[] {
    const rows: SpecRow[] = [];

    for (const line of text.split(String.fromCharCode(10))) {
        const clean = line.replace(String.fromCharCode(13), '').trim();

        if (clean === '') {
            continue;
        }

        let cells = clean.split(String.fromCharCode(9)).map((c) => c.trim());

        if (cells.length === 1 && clean.includes(':')) {
            const at = clean.indexOf(':');
            cells = [clean.slice(0, at).trim(), clean.slice(at + 1).trim()];
        }

        if (
            rows.length === 0 &&
            /^(section|parameter|name|specification)$/i.test(cells[0])
        ) {
            continue;
        }

        const [section, name, value, unit] =
            cells.length >= 4
                ? cells
                : cells.length === 3
                  ? ['', ...cells]
                  : ['', cells[0], cells[1] ?? '', ''];

        if (name) {
            rows.push({
                ...blankRow(section ?? ''),
                name: name.slice(0, 120),
                value: (value ?? '').slice(0, 255),
                unit: (unit ?? '').slice(0, 30),
            });
        }
    }

    return rows;
}

/** Keeps typed values when a template brings rows with the same names. */
function mergeRows(current: SpecRow[], incoming: SpecRow[]): SpecRow[] {
    const filled = current.filter((row) => row.name.trim() !== '');
    const byName = new Map(
        filled.map((row) => [row.name.trim().toLowerCase(), row]),
    );
    const merged = incoming.map((row) => {
        const existing = byName.get(row.name.trim().toLowerCase());
        byName.delete(row.name.trim().toLowerCase());

        return existing
            ? { ...row, value: existing.value, note: existing.note }
            : row;
    });

    return [...merged, ...byName.values()].slice(0, MAX_ROWS);
}

/** Pasted rows go after the current ones; a parameter already there gets the pasted value. */ function appendRows(
    current: SpecRow[],
    incoming: SpecRow[],
): SpecRow[] {
    const rows = current.filter(
        (row) => row.name.trim() !== '' || row.value.trim() !== '',
    );
    const at = new Map(
        rows.map((row, i) => [row.name.trim().toLowerCase(), i]),
    );
    for (const row of incoming) {
        const index = at.get(row.name.trim().toLowerCase());
        if (index === undefined) {
            at.set(row.name.trim().toLowerCase(), rows.length);
            rows.push(row);
        } else {
            rows[index] = {
                ...rows[index],
                value: row.value,
                unit: row.unit || rows[index].unit,
            };
        }
    }
    return rows.slice(0, MAX_ROWS);
}
export default function ItemEdit({
    item,
    variantOf,
    usedIn,
    kinds,
    templates,
    fields,
    categories,
    types,
    labels,
    defaults,
    categoryFormat,
    abilities,
}: {
    item: ItemPayload | null;
    variantOf: ItemPayload | null;
    usedIn: number;
    kinds: Kind[];
    templates: {
        id: number;
        name: string;
        category: string | null;
        rows: TemplateRow[];
    }[];
    fields: Field[];
    categories: string[];
    types: Record<string, string>;
    labels: Record<string, string>;
    defaults: { category: string; type: string };
    /** The fields used by the items already in the chosen category. */
    categoryFormat: {
        count: number;
        item_type: string | null;
        unit: string | null;
        brand: string | null;
        rows: {
            section: string;
            name: string;
            unit: string;
            is_key: boolean;
            is_printed: boolean;
        }[];
    } | null;
    abilities: { fixPrice: boolean };
}) {
    const isNew = item === null;
    const [form, setForm] = useState<Form>(() => {
        if (variantOf) {
            const copy = formFrom(variantOf, defaults);

            return {
                ...copy,
                name: `${variantOf.name} (variant)`.slice(0, 150),
                code: '',
            };
        }

        const start = formFrom(item, defaults);

        if (!categoryFormat) {
            return start;
        }

        return {
            ...start,
            item_type: categoryFormat.item_type ?? start.item_type,
            unit: categoryFormat.unit ?? start.unit,
            brand: categoryFormat.brand ?? start.brand,
            spec_rows: categoryFormat.rows.map((row) => ({
                ...blankRow(row.section),
                name: row.name,
                unit: row.unit,
                is_key: row.is_key,
                is_printed: row.is_printed,
            })),
        };
    });
    const [chosenKind, setChosenKind] = useState(
        !isNew || variantOf !== null || categoryFormat !== null,
    );
    // "Add category" on the start screen: saved as a department spec template.
    const [categoryOpen, setCategoryOpen] = useState(false);
    const [categoryName, setCategoryName] = useState('');
    const [categoryRows, setCategoryRows] = useState('');
    const [categoryBusy, setCategoryBusy] = useState(false);
    const [categoryErrors, setCategoryErrors] = useState<
        Record<string, string>
    >({});
    const saveCategory = () => {
        const name = categoryName.trim();
        const rows = categoryRows
            .split(/[\n,]/)
            .map((row) => row.trim())
            .filter((row) => row !== '')
            .slice(0, MAX_ROWS)
            .map((row) => ({
                section: null,
                name: row.slice(0, 120),
                unit: null,
                is_key: false,
            }));

        router.post(
            '/sales-executive/spec-templates',
            { name, category: name, rows },
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setCategoryBusy(true),
                onFinish: () => setCategoryBusy(false),
                onError: (errors) =>
                    setCategoryErrors({
                        name: (errors.name ?? errors.category ?? '').replace(
                            'Another template already has this name.',
                            'You already have a category with this name. Pick it on this page.',
                        ),
                        rows:
                            Object.entries(errors).find(([key]) =>
                                key.startsWith('rows'),
                            )?.[1] ?? '',
                    }),
                onSuccess: (page) => {
                    const saved = (
                        page.props.templates as typeof templates | undefined
                    )?.find(
                        (template) =>
                            template.name.toLowerCase() === name.toLowerCase(),
                    );
                    setCategoryOpen(false);
                    setCategoryName('');
                    setCategoryRows('');

                    if (saved) {
                        startWith(saved);
                    }
                },
            },
        );
    };
    const [tab, setTab] = useState<TabKey>('basic');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    const update = (patch: Partial<Form>) => {
        setDirty(true);
        setForm((current) => ({ ...current, ...patch }));
    };

    const setRows = (rows: SpecRow[]) => update({ spec_rows: rows });
    const setSubs = (subs: SubProduct[]) => update({ sub_products: subs });

    const filledRows = form.spec_rows.filter(
        (row) => row.name.trim() !== '' && row.value.trim() !== '',
    ).length;
    const namedRows = form.spec_rows.filter(
        (row) => row.name.trim() !== '',
    ).length;

    const tabErrors = (key: TabKey) =>
        Object.keys(errors).filter((name) =>
            key === 'specs'
                ? name.startsWith('spec_rows')
                : key === 'subs'
                  ? name.startsWith('sub_products')
                  : key === 'media'
                    ? name === 'image_id' || name === 'datasheet'
                    : !name.startsWith('spec_rows') &&
                      !name.startsWith('sub_products') &&
                      name !== 'image_id' &&
                      name !== 'datasheet',
        ).length;

    const payload = (extra: Record<string, unknown> = {}) => ({
        name: form.name,
        code: form.code || null,
        category: form.category || null,
        brand: form.brand || null,
        item_type: form.item_type,
        unit: form.unit || null,
        price: form.price === '' ? 0 : form.price,
        min_price: form.min_price === '' ? null : form.min_price,
        max_price: form.max_price === '' ? null : form.max_price,
        tax_rate: form.tax_rate === '' ? 0 : form.tax_rate,
        hsn: form.hsn || null,
        description: form.description || null,
        keywords: form.keywords || null,
        fixed_price: form.fixed_price,
        max_discount_percent: form.fixed_price
            ? form.max_discount_percent || 0
            : null,
        image_id: form.image_id,
        datasheet: form.datasheet.map((page) => page.id),
        spec_rows: form.spec_rows
            .filter(
                (row) =>
                    row.name.trim() !== '' ||
                    row.value.trim() !== '' ||
                    row.section.trim() !== '',
            )
            .map((row) => ({
                section: row.section || null,
                name: row.name || null,
                value: row.value || null,
                unit: row.unit || null,
                options: row.options.trim() || null,
                option_prices: row.options.trim()
                    ? row.option_prices.trim() || null
                    : null,
                option_min_prices: row.options.trim()
                    ? row.option_min_prices.trim() || null
                    : null,
                option_max_prices: row.options.trim()
                    ? row.option_max_prices.trim() || null
                    : null,
                follows: row.options.trim() ? row.follows || null : null,
                note: row.note || null,
                is_key: row.is_key,
                is_printed: row.is_printed,
            })),
        sub_products: form.sub_products.map((sub) => ({
            ...sub,
            unit: sub.unit || null,
            note: sub.note || null,
        })),
        ...extra,
    });

    const save = (addAnother = false) => {
        const options = {
            preserveScroll: true,
            onStart: () => setSaving(true),
            onFinish: () => setSaving(false),
            onError: (bag: Record<string, string>) => {
                setErrors(bag);
                const first = TABS.find((t) =>
                    Object.keys(bag).some((name) =>
                        t.key === 'specs'
                            ? name.startsWith('spec_rows')
                            : t.key === 'subs'
                              ? name.startsWith('sub_products')
                              : t.key === 'media'
                                ? name === 'image_id' || name === 'datasheet'
                                : true,
                    ),
                );

                if (first) {
                    setTab(first.key);
                }
            },
            onSuccess: () => {
                setErrors({});
                setDirty(false);
            },
        };

        if (isNew) {
            router.post(
                '/sales-executive/items',
                payload({
                    add_another: addAnother,
                    variant_of: variantOf?.id ?? null,
                }),
                options,
            );
        } else {
            router.put(`/sales-executive/items/${item.id}`, payload(), options);
        }
    };

    const fieldValues = useMemo(() => {
        const map = new Map<string, number>();
        fields.forEach((field, index) =>
            map.set(field.name.trim().toLowerCase(), index),
        );

        return map;
    }, [fields]);

    const startWith = (template: (typeof templates)[number]) => {
        setForm((current) => ({
            ...current,
            category: current.category || (template.category ?? template.name),
            spec_rows:
                template.rows.length > 0
                    ? fromTemplate(template.rows)
                    : [blankRow()],
        }));
        setChosenKind(true);
    };

    if (!chosenKind) {
        return (
            <>
                <Head title="New item" />
                <div className="flex flex-col gap-6">
                    <SalesPageHeading
                        title="New item"
                        description={
                            form.category
                                ? `This item goes into “${form.category}”. Start blank, or pick spec rows to begin with. You can change everything after.`
                                : 'Start blank, or pick one of your categories to fill the spec rows it usually needs. You can change everything after.'
                        }
                    />
                    <SalesManageTabs />
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <button
                            type="button"
                            onClick={() => {
                                setForm((current) => ({
                                    ...current,
                                    spec_rows: [blankRow()],
                                }));
                                setChosenKind(true);
                            }}
                            className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                        >
                            <span className="block font-medium text-slate-900">
                                Start blank
                            </span>
                            <span className="mt-1 block text-sm text-slate-500">
                                Type your own rows or paste a table.
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setCategoryOpen(true)}
                            className="flex items-start gap-3 rounded-2xl border border-dashed border-blue-300 bg-blue-50/40 p-4 text-left transition-colors hover:border-blue-400 hover:bg-blue-50"
                        >
                            <Plus className="mt-0.5 size-5 shrink-0 text-blue-700" />
                            <span>
                                <span className="block font-medium text-blue-800">
                                    Add category
                                </span>
                                <span className="mt-1 block text-sm text-slate-600">
                                    Name the kind of item, e.g. Laptop or Glass
                                    bottle, and the spec rows it needs. It is
                                    kept for next time.
                                </span>
                            </span>
                        </button>
                        {templates.map((template) => (
                            <button
                                key={`t${template.id}`}
                                type="button"
                                onClick={() => startWith(template)}
                                className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                            >
                                <span className="block font-medium text-slate-900">
                                    {template.name}
                                </span>
                                <span className="mt-1 block text-sm text-slate-500">
                                    {template.rows.length > 0
                                        ? `${template.rows
                                              .slice(0, 4)
                                              .map((row) => row.name)
                                              .join(
                                                  ', ',
                                              )}${template.rows.length > 4 ? '…' : ''}`
                                        : 'No spec rows yet'}
                                </span>
                            </button>
                        ))}
                    </div>
                    {templates.length === 0 && (
                        <p className="text-sm text-slate-500">
                            No categories yet. Add one, or start blank.
                        </p>
                    )}
                </div>
                <Dialog
                    open={categoryOpen}
                    onOpenChange={(open) => {
                        setCategoryOpen(open);
                        setCategoryErrors({});
                    }}
                >
                    <DialogContent className="sm:max-w-lg">
                        <DialogHeader>
                            <DialogTitle>Add category</DialogTitle>
                            <DialogDescription>
                                The kind of item you want to add. Its spec rows
                                are filled in on every new item of this
                                category; values are typed per item.
                            </DialogDescription>
                        </DialogHeader>
                        <form
                            className="space-y-4"
                            onSubmit={(event) => {
                                event.preventDefault();
                                saveCategory();
                            }}
                        >
                            <div>
                                <Label
                                    htmlFor="new-category-name"
                                    className="text-slate-800"
                                >
                                    Category name
                                </Label>
                                <Input
                                    id="new-category-name"
                                    value={categoryName}
                                    maxLength={80}
                                    autoFocus
                                    placeholder="e.g. Laptop, Glass bottle, Laser cutting machine"
                                    aria-invalid={Boolean(categoryErrors.name)}
                                    onChange={(event) =>
                                        setCategoryName(event.target.value)
                                    }
                                    className="mt-1 border-slate-300 bg-white text-slate-900"
                                />
                                {categoryErrors.name && (
                                    <p className="mt-1 text-sm text-red-600">
                                        {categoryErrors.name}
                                    </p>
                                )}
                            </div>
                            <div>
                                <Label
                                    htmlFor="new-category-rows"
                                    className="text-slate-800"
                                >
                                    Spec rows{' '}
                                    <span className="font-normal text-slate-500">
                                        optional, one per line or comma
                                        separated
                                    </span>
                                </Label>
                                <textarea
                                    id="new-category-rows"
                                    value={categoryRows}
                                    rows={4}
                                    maxLength={3000}
                                    placeholder={
                                        'Processor\nRAM\nStorage\nDisplay'
                                    }
                                    onChange={(event) =>
                                        setCategoryRows(event.target.value)
                                    }
                                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:ring-2 focus-visible:ring-blue-500/30 focus-visible:outline-none"
                                />
                                {categoryErrors.rows && (
                                    <p className="mt-1 text-sm text-red-600">
                                        {categoryErrors.rows}
                                    </p>
                                )}
                            </div>
                            <DialogFooter>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setCategoryOpen(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={
                                        categoryBusy ||
                                        categoryName.trim() === ''
                                    }
                                    className="bg-blue-600 text-white hover:bg-blue-700"
                                >
                                    <Save className="size-4" />
                                    Save and start the item
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            </>
        );
    }

    const title = isNew
        ? variantOf
            ? `Variant of ${variantOf.name}`
            : 'New item'
        : item.name;

    return (
        <>
            <Head title={title} />
            <datalist id="item-categories">
                {categories.map((category) => (
                    <option key={category} value={category} />
                ))}
            </datalist>
            <datalist id="spec-field-names">
                {fields.map((field) => (
                    <option key={field.name} value={field.name} />
                ))}
            </datalist>
            {fields.map((field, index) => (
                <datalist key={field.name} id={`spec-values-${index}`}>
                    {field.values.map((value) => (
                        <option key={value} value={value} />
                    ))}
                </datalist>
            ))}

            <div className="flex flex-col gap-6 pb-24">
                <SalesPageHeading
                    title={title}
                    description={
                        isNew
                            ? 'Fill the basics, then the specs and what comes with it.'
                            : `Version ${item.version}${item.updated_by ? ` · last saved by ${item.updated_by}` : ''}${item.archived ? ' · archived' : ''}`
                    }
                    actions={
                        !isNew && (
                            <Button
                                asChild={!dirty}
                                variant="outline"
                                className="border-slate-300"
                                disabled={dirty}
                                title={
                                    dirty
                                        ? 'Save your changes first'
                                        : undefined
                                }
                            >
                                {dirty ? (
                                    <>
                                        <Copy className="size-4" />
                                        Duplicate as variant
                                    </>
                                ) : (
                                    <Link
                                        href={`/sales-executive/items/create?variant_of=${item.id}`}
                                    >
                                        <Copy className="size-4" />
                                        Duplicate as variant
                                    </Link>
                                )}
                            </Button>
                        )
                    }
                />
                <SalesManageTabs />
                <ItemSubTabs />

                {variantOf && (
                    <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
                        Copied from “{variantOf.name}”. Change the name and what
                        differs; both stay in one family.
                    </p>
                )}
                {!isNew && usedIn > 0 && (
                    <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
                        Used on {usedIn} quotation{usedIn === 1 ? '' : 's'}.
                        Quotations already made keep their copy.
                    </p>
                )}
                {errors.item && (
                    <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                        {errors.item}
                    </p>
                )}
                {categoryFormat && (
                    <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-slate-700">
                        Set up like the {categoryFormat.count} item
                        {categoryFormat.count === 1 ? '' : 's'} in “
                        {defaults.category}”: {categoryFormat.rows.length} spec
                        {categoryFormat.rows.length === 1
                            ? ' field is'
                            : ' fields are'}{' '}
                        ready on the Technical specs tab. Type the name, price
                        and values.
                    </p>
                )}
                {notice && (
                    <p
                        role="status"
                        className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                    >
                        {notice}
                    </p>
                )}

                <div
                    role="tablist"
                    aria-label="Item sections"
                    className="flex flex-wrap gap-1 border-b border-slate-200"
                >
                    {TABS.map((t) => {
                        const count = tabErrors(t.key);

                        return (
                            <button
                                key={t.key}
                                type="button"
                                role="tab"
                                aria-selected={tab === t.key}
                                onClick={() => setTab(t.key)}
                                className={cn(
                                    '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
                                    tab === t.key
                                        ? 'border-blue-600 text-blue-700'
                                        : 'border-transparent text-slate-500 hover:text-slate-800',
                                )}
                            >
                                {t.title}
                                {t.key === 'specs' && (
                                    <span className="ml-1 text-xs text-slate-400">
                                        {filledRows}/{namedRows}
                                    </span>
                                )}
                                {t.key === 'subs' &&
                                    form.sub_products.length > 0 && (
                                        <span className="ml-1 text-xs text-slate-400">
                                            {form.sub_products.length}
                                        </span>
                                    )}
                                {count > 0 && (
                                    <span className="ml-1.5 rounded-full bg-red-100 px-1.5 text-xs text-red-700">
                                        {count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardContent className="pt-6">
                        {tab === 'basic' && (
                            <BasicTab
                                form={form}
                                update={update}
                                errors={errors}
                                types={types}
                                canFixPrice={abilities.fixPrice}
                            />
                        )}
                        {tab === 'specs' && (
                            <SpecsTab
                                rows={form.spec_rows}
                                setRows={setRows}
                                errors={errors}
                                fields={fields}
                                fieldValues={fieldValues}
                                templates={templates}
                                kinds={kinds}
                                category={form.category}
                                excludeId={item?.id ?? null}
                                setNotice={setNotice}
                            />
                        )}
                        {tab === 'subs' && (
                            <SubProductsTab
                                subs={form.sub_products}
                                setSubs={setSubs}
                                errors={errors}
                                labels={labels}
                                excludeId={item?.id ?? null}
                            />
                        )}
                        {tab === 'media' && (
                            <MediaTab
                                form={form}
                                update={update}
                                errors={errors}
                            />
                        )}
                    </CardContent>
                </Card>
            </div>

            <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <p className="text-sm text-slate-500">
                        Specs {filledRows}/{namedRows} ·{' '}
                        {form.image_id ? 'photo added' : 'no photo'} ·{' '}
                        {Number(form.price) > 0
                            ? 'price set'
                            : 'price on quotation'}
                        {dirty && (
                            <span className="ml-2 font-medium text-amber-700">
                                Unsaved changes
                            </span>
                        )}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            asChild
                            variant="outline"
                            className="border-slate-300"
                        >
                            <Link href="/sales-executive/items">Cancel</Link>
                        </Button>
                        {isNew && !variantOf && (
                            <Button
                                variant="outline"
                                className="border-slate-300"
                                disabled={saving}
                                onClick={() => save(true)}
                            >
                                Save and add another
                            </Button>
                        )}
                        <Button
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={saving}
                            onClick={() => save()}
                            title={
                                isNew
                                    ? undefined
                                    : 'Quotations already made keep their copy of this item.'
                            }
                        >
                            <Save className="size-4" />
                            {saving
                                ? 'Saving…'
                                : isNew
                                  ? variantOf
                                      ? 'Save variant'
                                      : 'Save item'
                                  : 'Save changes'}
                        </Button>
                    </div>
                </div>
            </div>
        </>
    );
}

function FieldError({ message }: { message?: string }) {
    return message ? <p className="text-sm text-red-600">{message}</p> : null;
}

function BasicTab({
    form,
    update,
    errors,
    types,
    canFixPrice,
}: {
    form: Form;
    update: (patch: Partial<Form>) => void;
    errors: Record<string, string>;
    types: Record<string, string>;
    canFixPrice: boolean;
}) {
    const text = (
        key: TextKey,
        label: string,
        max: number,
        extra: Record<string, unknown> = {},
        hint: string | null = null,
    ) => (
        <div className="grid gap-1.5">
            <Label htmlFor={`item-${key}`}>{label}</Label>
            <Input
                id={`item-${key}`}
                maxLength={max}
                value={form[key]}
                onChange={(event) => update({ [key]: event.target.value })}
                aria-invalid={errors[key] ? true : undefined}
                {...extra}
            />
            {hint && <p className="text-xs text-slate-500">{hint}</p>}
            <FieldError message={errors[key]} />
        </div>
    );

    return (
        <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
                {text('name', 'Name', 150, { required: true })}
                {text('code', 'Model / code (optional)', 60)}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
                {text('category', 'Category', 80, { list: 'item-categories' })}
                <div className="grid gap-1.5">
                    <Label>Type</Label>
                    <Select
                        value={form.item_type}
                        onValueChange={(value) => update({ item_type: value })}
                    >
                        <SelectTrigger aria-label="Type">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {Object.entries(types).map(([key, label]) => (
                                <SelectItem key={key} value={key}>
                                    {label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                {text('unit', 'Unit', 20, { placeholder: 'nos' })}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
                {text('price', 'Price (0 = set on quotation)', 14, {
                    type: 'number',
                    min: 0,
                    step: '0.01',
                    inputMode: 'decimal',
                })}
                {text(
                    'tax_rate',
                    'GST %',
                    6,
                    {
                        type: 'number',
                        min: 0,
                        max: 100,
                        step: '0.01',
                    },
                    gstHint(Number(form.tax_rate)),
                )}
                {text('hsn', 'HSN / SAC (optional)', 20)}
            </div>
            <BrandList
                rows={form.spec_rows}
                brand={form.brand}
                price={form.price}
                makeRow={() => ({ ...blankRow('General'), name: 'Brand' })}
                onChange={update}
            />
            {!form.fixed_price && (
                <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4">
                    <p className="text-sm font-medium text-slate-800">
                        Price range for sales staff (optional)
                    </p>
                    <p className="mb-3 text-sm text-slate-500">
                        On a quotation the unit price must stay between these
                        two. Leave both empty to allow any price. Prices of
                        choices have their own range on the Specifications tab.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                        {text('min_price', 'Lowest price', 14, {
                            type: 'number',
                            min: 0,
                            step: '0.01',
                            inputMode: 'decimal',
                        })}
                        {text('max_price', 'Highest price', 14, {
                            type: 'number',
                            min: 0,
                            step: '0.01',
                            inputMode: 'decimal',
                        })}
                    </div>
                </div>
            )}
            <div className="grid gap-1.5">
                <Label htmlFor="item-description">Description (optional)</Label>
                <textarea
                    id="item-description"
                    maxLength={2000}
                    rows={3}
                    value={form.description}
                    onChange={(event) =>
                        update({ description: event.target.value })
                    }
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/20"
                />
                <FieldError message={errors.description} />
            </div>
            {text('keywords', 'Search words (optional)', 255, {
                placeholder: 'Other names customers use, comma separated',
            })}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
                    <Checkbox
                        checked={form.fixed_price}
                        disabled={!canFixPrice}
                        onCheckedChange={(checked) =>
                            update({ fixed_price: checked === true })
                        }
                    />
                    Fixed price
                </label>
                <p className="mt-1 text-sm text-slate-500">
                    {canFixPrice
                        ? 'Sales staff cannot change the price on a quotation; they can give at most the discount below (up to 25%).'
                        : 'Only someone who approves quotations can fix a price.'}
                </p>
                {form.fixed_price && (
                    <div className="mt-3 max-w-[200px]">
                        {text('max_discount_percent', 'Max discount %', 5, {
                            type: 'number',
                            min: 0,
                            max: 25,
                            step: '0.01',
                            disabled: !canFixPrice,
                        })}
                    </div>
                )}
                <FieldError message={errors.fixed_price} />
            </div>
        </div>
    );
}

function SpecsTab({
    rows,
    setRows,
    errors,
    fields,
    fieldValues,
    templates,
    kinds,
    category,
    excludeId,
    setNotice,
}: {
    rows: SpecRow[];
    setRows: (rows: SpecRow[]) => void;
    errors: Record<string, string>;
    fields: Field[];
    fieldValues: Map<string, number>;
    templates: {
        id: number;
        name: string;
        category: string | null;
        rows: TemplateRow[];
    }[];
    kinds: Kind[];
    category: string;
    excludeId: number | null;
    setNotice: (text: string | null) => void;
}) {
    const [pasteOpen, setPasteOpen] = useState(false);
    const [pasteText, setPasteText] = useState('');
    const [copyOpen, setCopyOpen] = useState(false);
    const [saveOpen, setSaveOpen] = useState(false);
    const [templateName, setTemplateName] = useState('');
    const [templateErrors, setTemplateErrors] = useState<
        Record<string, string>
    >({});
    const tableRef = useRef<HTMLTableSectionElement>(null);

    const keyCount = rows.filter((row) => row.is_key).length;
    // Rows with choices that do not themselves follow another row: a row can go along with these.
    const drivers = rows
        .filter(
            (row) =>
                row.name.trim() !== '' &&
                row.options.includes('|') &&
                row.follows === '',
        )
        .map((row) => row.name.trim());
    const setRow = (index: number, patch: Partial<SpecRow>) =>
        setRows(
            rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
        );

    const focusRow = (index: number) =>
        window.setTimeout(() => {
            tableRef.current
                ?.querySelector<HTMLInputElement>(
                    `[data-row="${index}"][data-col="name"]`,
                )
                ?.focus();
        }, 0);

    const nextRow = (index: number) => {
        if (index === rows.length - 1) {
            if (rows.length >= MAX_ROWS) {
                return;
            }

            setRows([...rows, blankRow()]);
        }

        focusRow(index + 1);
    };

    const templateOptions = [
        ...templates.map((t) => ({
            key: `t${t.id}`,
            name: t.name,
            rows: t.rows,
            suggested: t.category !== null && t.category === category,
        })),
        ...kinds.map((k) => ({
            key: `k${k.key}`,
            name: `${k.name} (built in)`,
            rows: k.rows,
            suggested: false,
        })),
    ];

    const pasted = parsePasted(pasteText);

    return (
        <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2">
                <Select
                    value=""
                    onValueChange={(key) => {
                        const option = templateOptions.find(
                            (o) => o.key === key,
                        );

                        if (option) {
                            setRows(mergeRows(rows, fromTemplate(option.rows)));
                            setNotice(
                                `Loaded “${option.name}”. Values you had typed for the same parameters were kept.`,
                            );
                        }
                    }}
                >
                    <SelectTrigger
                        className="w-[220px] border-slate-300"
                        aria-label="Load a template"
                    >
                        <LayoutList className="size-4" />
                        <SelectValue placeholder="Load template" />
                    </SelectTrigger>
                    <SelectContent>
                        {templateOptions.map((option) => (
                            <SelectItem key={option.key} value={option.key}>
                                {option.name}
                                {option.suggested ? ' · same category' : ''}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Button
                    variant="outline"
                    className="border-slate-300"
                    onClick={() => setPasteOpen(true)}
                >
                    <ClipboardPaste className="size-4" />
                    Paste a table
                </Button>
                <Button
                    variant="outline"
                    className="border-slate-300"
                    onClick={() => setCopyOpen(true)}
                >
                    <Copy className="size-4" />
                    Copy from another item
                </Button>
                <Button
                    variant="outline"
                    className="border-slate-300"
                    disabled={rows.every((row) => row.name.trim() === '')}
                    onClick={() => {
                        setTemplateErrors({});
                        setTemplateName('');
                        setSaveOpen(true);
                    }}
                >
                    <Save className="size-4" />
                    Save rows as a template
                </Button>
            </div>
            <p className="text-sm text-slate-500">
                A blank section continues the one above. Press Enter in a value
                to go to the next row. Key specs (at most {MAX_KEYS}) show in
                search results and under the item on a quotation.
            </p>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[1100px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500 uppercase">
                        <tr>
                            <th className="px-2 py-2">Section</th>
                            <th className="px-2 py-2">Parameter</th>
                            <th className="px-2 py-2">Value</th>
                            <th className="px-2 py-2">Unit</th>
                            <th className="px-2 py-2">Choices</th>
                            <th className="px-2 py-2">Note</th>
                            <th className="px-2 py-2 text-center">Key</th>
                            <th className="px-2 py-2 text-center">Print</th>
                            <th className="px-2 py-2">
                                <span className="sr-only">Remove</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody ref={tableRef}>
                        {rows.map((row, index) => {
                            const fieldIndex = fieldValues.get(
                                row.name.trim().toLowerCase(),
                            );
                            const error = errors[`spec_rows.${index}`];

                            return (
                                <tr
                                    key={index}
                                    className={cn(
                                        'border-t border-slate-100',
                                        error && 'bg-red-50/60',
                                    )}
                                >
                                    <td className="w-36 px-2 py-1">
                                        <Input
                                            aria-label={`Section of row ${index + 1}`}
                                            maxLength={80}
                                            value={row.section}
                                            placeholder={
                                                index > 0 ? '″' : 'General'
                                            }
                                            onChange={(event) =>
                                                setRow(index, {
                                                    section: event.target.value,
                                                })
                                            }
                                        />
                                    </td>
                                    <td className="px-2 py-1">
                                        <Input
                                            data-row={index}
                                            data-col="name"
                                            aria-label={`Parameter of row ${index + 1}`}
                                            maxLength={120}
                                            list="spec-field-names"
                                            value={row.name}
                                            onChange={(event) => {
                                                const name = event.target.value;
                                                const field =
                                                    fields[
                                                        fieldValues.get(
                                                            name
                                                                .trim()
                                                                .toLowerCase(),
                                                        ) ?? -1
                                                    ];
                                                setRow(index, {
                                                    name,
                                                    unit:
                                                        row.unit === '' &&
                                                        field?.unit
                                                            ? field.unit
                                                            : row.unit,
                                                });
                                            }}
                                        />
                                        {error && (
                                            <p className="mt-1 text-xs text-red-600">
                                                {error}
                                            </p>
                                        )}
                                    </td>
                                    <td className="px-2 py-1">
                                        <Input
                                            aria-label={`Value of row ${index + 1}`}
                                            maxLength={255}
                                            list={
                                                fieldIndex === undefined
                                                    ? undefined
                                                    : `spec-values-${fieldIndex}`
                                            }
                                            value={row.value}
                                            onChange={(event) =>
                                                setRow(index, {
                                                    value: event.target.value,
                                                })
                                            }
                                            onKeyDown={(event) => {
                                                if (event.key === 'Enter') {
                                                    event.preventDefault();
                                                    nextRow(index);
                                                }
                                            }}
                                        />
                                    </td>
                                    <td className="w-24 px-2 py-1">
                                        <Input
                                            aria-label={`Unit of row ${index + 1}`}
                                            maxLength={30}
                                            value={row.unit}
                                            onChange={(event) =>
                                                setRow(index, {
                                                    unit: event.target.value,
                                                })
                                            }
                                        />
                                    </td>
                                    <td className="w-48 px-2 py-1">
                                        <Input
                                            aria-label={`Choices of row ${index + 1}`}
                                            placeholder="6 | 8 | 10"
                                            value={row.options}
                                            onChange={(event) =>
                                                setRow(index, {
                                                    options: event.target.value,
                                                })
                                            }
                                        />
                                        {row.options.includes('|') && (
                                            <p className="mt-1 text-[11px] text-slate-500">
                                                Prices are added to the item
                                                price: 0 for the cheapest.
                                            </p>
                                        )}
                                        {row.options.includes('|') && (
                                            <Input
                                                aria-label={`Price of each choice of row ${index + 1}`}
                                                className="mt-1"
                                                placeholder="Price each: 4200 | 4800"
                                                title="What each choice adds to the unit price, in the same order as the choices. Leave empty if the choices do not change the price."
                                                value={row.option_prices}
                                                onChange={(event) =>
                                                    setRow(index, {
                                                        option_prices:
                                                            event.target.value,
                                                    })
                                                }
                                            />
                                        )}
                                        {row.options.includes('|') &&
                                            row.option_prices.trim() !== '' &&
                                            (
                                                [
                                                    [
                                                        'option_min_prices',
                                                        'Lowest',
                                                    ],
                                                    [
                                                        'option_max_prices',
                                                        'Highest',
                                                    ],
                                                ] as const
                                            ).map(([key, label]) => (
                                                <Input
                                                    key={key}
                                                    aria-label={`${label} price of each choice of row ${index + 1}`}
                                                    className="mt-1"
                                                    placeholder={`${label} each: 4000 | 4600`}
                                                    value={row[key]}
                                                    onChange={(event) =>
                                                        setRow(index, {
                                                            [key]: event.target
                                                                .value,
                                                        })
                                                    }
                                                />
                                            ))}
                                        {row.options.includes('|') &&
                                            drivers.some(
                                                (driver) =>
                                                    driver !== row.name.trim(),
                                            ) && (
                                                <select
                                                    aria-label={`Row ${index + 1} goes along with`}
                                                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-1 py-1 text-xs text-slate-700"
                                                    value={row.follows}
                                                    onChange={(event) =>
                                                        setRow(index, {
                                                            follows:
                                                                event.target
                                                                    .value,
                                                        })
                                                    }
                                                >
                                                    <option value="">
                                                        Chosen on its own
                                                    </option>
                                                    {drivers
                                                        .filter(
                                                            (driver) =>
                                                                driver !==
                                                                row.name.trim(),
                                                        )
                                                        .map((driver) => (
                                                            <option
                                                                key={driver}
                                                                value={driver}
                                                            >
                                                                Goes with{' '}
                                                                {driver}
                                                            </option>
                                                        ))}
                                                </select>
                                            )}
                                    </td>
                                    <td className="w-40 px-2 py-1">
                                        <Input
                                            aria-label={`Note of row ${index + 1}`}
                                            maxLength={255}
                                            value={row.note}
                                            onChange={(event) =>
                                                setRow(index, {
                                                    note: event.target.value,
                                                })
                                            }
                                        />
                                    </td>
                                    <td className="px-2 py-1 text-center">
                                        <Checkbox
                                            aria-label={`Row ${index + 1} is a key spec`}
                                            checked={row.is_key}
                                            disabled={
                                                !row.is_key &&
                                                keyCount >= MAX_KEYS
                                            }
                                            onCheckedChange={(checked) =>
                                                setRow(index, {
                                                    is_key: checked === true,
                                                })
                                            }
                                        />
                                    </td>
                                    <td className="px-2 py-1 text-center">
                                        <Checkbox
                                            aria-label={`Print row ${index + 1} on quotations`}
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
                                        <button
                                            type="button"
                                            aria-label={`Remove row ${index + 1}`}
                                            className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                            onClick={() =>
                                                setRows(
                                                    rows.filter(
                                                        (_, i) => i !== index,
                                                    ),
                                                )
                                            }
                                        >
                                            <X className="size-4" />
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            <FieldError message={errors.spec_rows} />
            <div className="flex flex-wrap items-center gap-3">
                <Button
                    variant="outline"
                    className="border-slate-300"
                    disabled={rows.length >= MAX_ROWS}
                    onClick={() => {
                        setRows([...rows, blankRow()]);
                        focusRow(rows.length);
                    }}
                >
                    <Plus className="size-4" />
                    Add row
                </Button>
                <span className="text-sm text-slate-500">
                    {rows.length}/{MAX_ROWS} rows · {keyCount}/{MAX_KEYS} key
                </span>
            </div>

            <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900 sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>Paste a table</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            Copy rows from Excel, Word or a datasheet. Columns:
                            parameter and value, optionally unit, optionally a
                            section first. “Parameter: value” lines work too.
                        </DialogDescription>
                    </DialogHeader>
                    <textarea
                        aria-label="Pasted table"
                        rows={8}
                        maxLength={50000}
                        value={pasteText}
                        onChange={(event) => setPasteText(event.target.value)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                    />
                    <p className="text-sm text-slate-500">
                        {pasted.length} row{pasted.length === 1 ? '' : 's'}{' '}
                        found
                        {pasted.length > 0 &&
                            `: ${pasted
                                .slice(0, 3)
                                .map((row) => row.name)
                                .join(', ')}${pasted.length > 3 ? '…' : ''}`}
                    </p>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setPasteOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={pasted.length === 0}
                            onClick={() => {
                                setRows(appendRows(rows, pasted));
                                setPasteText('');
                                setPasteOpen(false);
                                setNotice(
                                    `Added ${pasted.length} pasted rows.`,
                                );
                            }}
                        >
                            Add rows
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ItemPicker
                open={copyOpen}
                onOpenChange={setCopyOpen}
                title="Copy specs from another item"
                description="Its rows replace the empty ones here. Values you typed for the same parameters are kept."
                excludeId={excludeId}
                withProducts={false}
                onPick={async (hit) => {
                    const response = await fetch(
                        `/sales-executive/items/${hit.id}/json`,
                        {
                            credentials: 'same-origin',
                            headers: { Accept: 'application/json' },
                        },
                    );

                    if (!response.ok) {
                        setNotice('That item could not be opened.');

                        return;
                    }

                    const source = (await response.json()) as ItemPayload;
                    const incoming = toRows(source.spec_rows);
                    const typed = new Map(
                        rows
                            .filter((row) => row.value.trim() !== '')
                            .map((row) => [row.name.trim().toLowerCase(), row]),
                    );
                    setRows(
                        incoming.map((row) => {
                            const kept = typed.get(
                                row.name.trim().toLowerCase(),
                            );

                            return kept ? { ...row, value: kept.value } : row;
                        }),
                    );
                    setCopyOpen(false);
                    setNotice(
                        `Copied ${incoming.length} rows from “${source.name}”.`,
                    );
                }}
            />

            <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>Save rows as a template</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            Saves the sections, parameters, units and key marks,
                            not the values.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-1.5">
                        <Label htmlFor="new-template-name">Template name</Label>
                        <Input
                            id="new-template-name"
                            maxLength={80}
                            value={templateName}
                            onChange={(event) =>
                                setTemplateName(event.target.value)
                            }
                        />
                        {Object.values(templateErrors).map((message) => (
                            <p key={message} className="text-sm text-red-600">
                                {message}
                            </p>
                        ))}
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setSaveOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            className="bg-blue-600 hover:bg-blue-700"
                            onClick={() => {
                                let section = '';
                                router.post(
                                    '/sales-executive/spec-templates',
                                    {
                                        name: templateName,
                                        category: category || null,
                                        rows: rows
                                            .filter(
                                                (row) => row.name.trim() !== '',
                                            )
                                            .map((row) => {
                                                section =
                                                    row.section || section;

                                                return {
                                                    section: section || null,
                                                    name: row.name,
                                                    unit: row.unit || null,
                                                    is_key: row.is_key,
                                                };
                                            }),
                                    },
                                    {
                                        preserveState: true,
                                        preserveScroll: true,
                                        onError: (bag) =>
                                            setTemplateErrors(bag),
                                        onSuccess: () => setSaveOpen(false),
                                    },
                                );
                            }}
                        >
                            Save template
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

function SubProductsTab({
    subs,
    setSubs,
    errors,
    labels,
    excludeId,
}: {
    subs: SubProduct[];
    setSubs: (subs: SubProduct[]) => void;
    errors: Record<string, string>;
    labels: Record<string, string>;
    excludeId: number | null;
}) {
    const [picking, setPicking] = useState<SubProduct['role'] | null>(null);

    const add = (role: SubProduct['role'], hit: SearchHit | null) => {
        if (subs.length >= MAX_SUBS) {
            return;
        }

        setSubs([
            ...subs,
            {
                child_item_id: hit?.source === 'item' ? hit.id : null,
                product_id: hit?.source === 'product' ? hit.id : null,
                name: hit?.name ?? '',
                role,
                label: 'accessory',
                quantity: 1,
                follows_main: true,
                default_on: false,
                price: role === 'optional' ? (hit?.price ?? 0) : 0,
                tax_rate: role === 'optional' ? (hit?.tax_rate ?? 18) : 0,
                unit: hit?.unit ?? '',
                note: '',
            },
        ]);
    };

    const setSub = (index: number, patch: Partial<SubProduct>) =>
        setSubs(
            subs.map((sub, i) => (i === index ? { ...sub, ...patch } : sub)),
        );

    const section = (role: SubProduct['role']) => {
        const list = subs
            .map((sub, index) => ({ sub, index }))
            .filter(({ sub }) => sub.role === role);

        return (
            <section className="grid gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h3 className="font-medium text-slate-900">
                            {role === 'included'
                                ? 'Included'
                                : 'Optional extras'}
                        </h3>
                        <p className="text-sm text-slate-500">
                            {role === 'included'
                                ? 'Comes with the item at no extra price. Listed under it on the quotation.'
                                : 'Offered with a price. The customer chooses; only chosen extras count in the total.'}
                        </p>
                    </div>
                    <div className="flex gap-2">
                        <Button
                            size="sm"
                            variant="outline"
                            className="border-slate-300"
                            disabled={subs.length >= MAX_SUBS}
                            onClick={() => setPicking(role)}
                        >
                            <Search className="size-4" />
                            Add from items
                        </Button>
                        <Button
                            size="sm"
                            variant="outline"
                            className="border-slate-300"
                            disabled={subs.length >= MAX_SUBS}
                            onClick={() => add(role, null)}
                        >
                            <Plus className="size-4" />
                            Type a line
                        </Button>
                    </div>
                </div>
                {list.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-4 text-center text-sm text-slate-500">
                        None yet.
                    </p>
                ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full min-w-[820px] text-sm">
                            <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500 uppercase">
                                <tr>
                                    <th className="px-2 py-2">Name</th>
                                    <th className="px-2 py-2">Kind</th>
                                    <th className="px-2 py-2">Qty</th>
                                    {role === 'optional' && (
                                        <>
                                            <th className="px-2 py-2">Price</th>
                                            <th className="px-2 py-2">GST %</th>
                                            <th className="px-2 py-2 text-center">
                                                Ticked
                                            </th>
                                        </>
                                    )}
                                    <th className="px-2 py-2 text-center">
                                        Qty follows item
                                    </th>
                                    <th className="px-2 py-2">
                                        <span className="sr-only">Remove</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {list.map(({ sub, index }) => {
                                    const error =
                                        errors[`sub_products.${index}`];

                                    return (
                                        <tr
                                            key={index}
                                            className={cn(
                                                'border-t border-slate-100 align-top',
                                                error && 'bg-red-50/60',
                                            )}
                                        >
                                            <td className="px-2 py-1">
                                                <Input
                                                    aria-label={`Name of sub-product ${index + 1}`}
                                                    maxLength={150}
                                                    value={sub.name}
                                                    onChange={(event) =>
                                                        setSub(index, {
                                                            name: event.target
                                                                .value,
                                                        })
                                                    }
                                                />
                                                <span className="mt-0.5 block text-xs text-slate-400">
                                                    {sub.child_item_id
                                                        ? 'Linked item'
                                                        : sub.product_id
                                                          ? 'Catalog product'
                                                          : 'Typed line'}
                                                </span>
                                                {error && (
                                                    <p className="text-xs text-red-600">
                                                        {error}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="w-36 px-2 py-1">
                                                <Select
                                                    value={sub.label}
                                                    onValueChange={(value) =>
                                                        setSub(index, {
                                                            label: value,
                                                        })
                                                    }
                                                >
                                                    <SelectTrigger aria-label="Kind">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {Object.entries(
                                                            labels,
                                                        ).map(
                                                            ([key, label]) => (
                                                                <SelectItem
                                                                    key={key}
                                                                    value={key}
                                                                >
                                                                    {label}
                                                                </SelectItem>
                                                            ),
                                                        )}
                                                    </SelectContent>
                                                </Select>
                                            </td>
                                            <td className="w-24 px-2 py-1">
                                                <Input
                                                    aria-label={`Quantity of sub-product ${index + 1}`}
                                                    type="number"
                                                    min={1}
                                                    max={100000}
                                                    value={sub.quantity}
                                                    onChange={(event) =>
                                                        setSub(index, {
                                                            quantity: Math.max(
                                                                1,
                                                                Math.floor(
                                                                    Number(
                                                                        event
                                                                            .target
                                                                            .value,
                                                                    ) || 1,
                                                                ),
                                                            ),
                                                        })
                                                    }
                                                />
                                            </td>
                                            {role === 'optional' && (
                                                <>
                                                    <td className="w-32 px-2 py-1">
                                                        <Input
                                                            aria-label={`Price of sub-product ${index + 1}`}
                                                            type="number"
                                                            min={0}
                                                            step="0.01"
                                                            value={sub.price}
                                                            onChange={(event) =>
                                                                setSub(index, {
                                                                    price:
                                                                        Number(
                                                                            event
                                                                                .target
                                                                                .value,
                                                                        ) || 0,
                                                                })
                                                            }
                                                        />
                                                    </td>
                                                    <td className="w-24 px-2 py-1">
                                                        <Input
                                                            aria-label={`GST of sub-product ${index + 1}`}
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            step="0.01"
                                                            value={sub.tax_rate}
                                                            onChange={(event) =>
                                                                setSub(index, {
                                                                    tax_rate:
                                                                        Number(
                                                                            event
                                                                                .target
                                                                                .value,
                                                                        ) || 0,
                                                                })
                                                            }
                                                        />
                                                    </td>
                                                    <td className="px-2 py-1 pt-3 text-center">
                                                        <Checkbox
                                                            aria-label={`Sub-product ${index + 1} is ticked by default`}
                                                            checked={
                                                                sub.default_on
                                                            }
                                                            onCheckedChange={(
                                                                checked,
                                                            ) =>
                                                                setSub(index, {
                                                                    default_on:
                                                                        checked ===
                                                                        true,
                                                                })
                                                            }
                                                        />
                                                    </td>
                                                </>
                                            )}
                                            <td className="px-2 py-1 pt-3 text-center">
                                                <Checkbox
                                                    aria-label={`Quantity of sub-product ${index + 1} follows the item`}
                                                    checked={sub.follows_main}
                                                    onCheckedChange={(
                                                        checked,
                                                    ) =>
                                                        setSub(index, {
                                                            follows_main:
                                                                checked ===
                                                                true,
                                                        })
                                                    }
                                                />
                                            </td>
                                            <td className="px-2 py-1">
                                                <button
                                                    type="button"
                                                    aria-label={`Remove ${sub.name || 'sub-product'}`}
                                                    className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                                    onClick={() =>
                                                        setSubs(
                                                            subs.filter(
                                                                (_, i) =>
                                                                    i !== index,
                                                            ),
                                                        )
                                                    }
                                                >
                                                    <Trash2 className="size-4" />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        );
    };

    return (
        <div className="grid gap-6">
            {section('included')}
            {section('optional')}
            <FieldError message={errors.sub_products} />
            <p className="text-sm text-slate-500">
                {subs.length}/{MAX_SUBS} sub-products. A linked item that is
                deleted later stays here as a typed line with its name and
                price.
            </p>
            <ItemPicker
                open={picking !== null}
                onOpenChange={(open) => !open && setPicking(null)}
                title={
                    picking === 'optional'
                        ? 'Add an optional extra'
                        : 'Add included supply'
                }
                description="Choose an item or a catalog product from your department."
                excludeId={excludeId}
                withProducts
                onPick={(hit) => {
                    if (picking) {
                        add(picking, hit);
                    }

                    setPicking(null);
                }}
            />
        </div>
    );
}

function MediaTab({
    form,
    update,
    errors,
}: {
    form: Form;
    update: (patch: Partial<Form>) => void;
    errors: Record<string, string>;
}) {
    const [busy, setBusy] = useState<'photo' | 'datasheet' | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const photoInput = useRef<HTMLInputElement>(null);
    const sheetInput = useRef<HTMLInputElement>(null);

    const uploadPhoto = async (file: File) => {
        setBusy('photo');
        setProblem(null);

        try {
            const picture = await uploadQuotationPicture(file);
            update({ image_id: picture.id, image_url: picture.url });
        } catch (error) {
            setProblem(
                error instanceof Error ? error.message : 'Upload failed.',
            );
        } finally {
            setBusy(null);
        }
    };

    const uploadSheet = async (file: File) => {
        setBusy('datasheet');
        setProblem(null);

        try {
            const room = MAX_DATASHEET - form.datasheet.length;
            const pages = (await readDesignFile(file)).slice(0, room);
            const uploaded = [];

            for (const page of pages) {
                uploaded.push(await uploadCanvas(page, 'design_page'));
            }

            update({ datasheet: [...form.datasheet, ...uploaded] });
        } catch (error) {
            setProblem(
                error instanceof Error ? error.message : 'Upload failed.',
            );
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="grid gap-8 lg:grid-cols-2">
            <section className="grid content-start gap-3">
                <h3 className="font-medium text-slate-900">Photo</h3>
                <p className="text-sm text-slate-500">
                    Shown in search and beside the item on a quotation. The
                    browser shrinks it to 800 px before sending.
                </p>
                <div className="grid aspect-[4/3] max-w-sm place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    {form.image_url ? (
                        <img
                            src={form.image_url}
                            alt="Item photo"
                            className="size-full object-contain"
                        />
                    ) : (
                        <ImagePlus
                            className="size-8 text-slate-300"
                            aria-hidden
                        />
                    )}
                </div>
                <input
                    ref={photoInput}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';

                        if (file) {
                            void uploadPhoto(file);
                        }
                    }}
                />
                <div className="flex gap-2">
                    <Button
                        variant="outline"
                        className="border-slate-300"
                        disabled={busy !== null}
                        onClick={() => photoInput.current?.click()}
                    >
                        <ImagePlus className="size-4" />
                        {busy === 'photo'
                            ? 'Uploading…'
                            : form.image_id
                              ? 'Change photo'
                              : 'Add photo'}
                    </Button>
                    {form.image_id && (
                        <Button
                            variant="outline"
                            className="border-slate-300"
                            onClick={() =>
                                update({ image_id: null, image_url: null })
                            }
                        >
                            Remove
                        </Button>
                    )}
                </div>
                <FieldError message={errors.image_id} />
            </section>

            <section className="grid content-start gap-3">
                <h3 className="font-medium text-slate-900">Datasheet</h3>
                <p className="text-sm text-slate-500">
                    Up to {MAX_DATASHEET} pages from a PDF or pictures. They can
                    be added after the quotation.
                </p>
                {form.datasheet.length > 0 && (
                    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {form.datasheet.map((page, index) => (
                            <li key={page.id} className="relative">
                                <img
                                    src={page.url}
                                    alt={`Datasheet page ${index + 1}`}
                                    className="aspect-[1/1.414] w-full rounded-lg border border-slate-200 bg-white object-contain"
                                />
                                <button
                                    type="button"
                                    aria-label={`Remove datasheet page ${index + 1}`}
                                    className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-white/90 text-slate-600 shadow hover:text-red-700"
                                    onClick={() =>
                                        update({
                                            datasheet: form.datasheet.filter(
                                                (_, i) => i !== index,
                                            ),
                                        })
                                    }
                                >
                                    <X className="size-4" />
                                </button>
                            </li>
                        ))}
                    </ol>
                )}
                <input
                    ref={sheetInput}
                    type="file"
                    accept="application/pdf,image/*"
                    className="hidden"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';

                        if (file) {
                            void uploadSheet(file);
                        }
                    }}
                />
                <Button
                    variant="outline"
                    className="w-fit border-slate-300"
                    disabled={
                        busy !== null || form.datasheet.length >= MAX_DATASHEET
                    }
                    onClick={() => sheetInput.current?.click()}
                >
                    <FileUp className="size-4" />
                    {busy === 'datasheet'
                        ? 'Reading pages…'
                        : 'Add datasheet pages'}
                </Button>
                <FieldError message={errors.datasheet} />
            </section>

            {problem && (
                <p role="alert" className="text-sm text-red-600 lg:col-span-2">
                    {problem}
                </p>
            )}
        </div>
    );
}
