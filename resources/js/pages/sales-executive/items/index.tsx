import { Head, Link, router } from '@inertiajs/react';
import {
    Archive,
    ArchiveRestore,
    Boxes,
    Copy,
    FilePlus2,
    FileSpreadsheet,
    Pencil,
    Plus,
    Search,
    Trash2,
    Undo2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { ItemImportDialog } from '@/components/sales-executive/item-import-dialog';
import { ItemSubTabs } from '@/components/sales-executive/item-tabs';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { gstSplitText } from '@/lib/gst';
import { cn } from '@/lib/utils';

type ItemRow = {
    id: number;
    name: string;
    code: string | null;
    category: string | null;
    brand: string | null;
    item_type: string;
    type_label: string;
    unit: string | null;
    price: number;
    tax_rate: number;
    fixed_price: boolean;
    variant: boolean;
    image_url: string | null;
    key_specs: string;
    specs_filled: number;
    specs_total: number;
    included: number;
    optional: number;
    version: number;
    archived: boolean;
    incomplete: boolean;
    in_items: number;
};

type Filters = {
    search: string;
    category: string;
    brand: string;
    type: string;
    archived: boolean;
    incomplete: boolean;
};

const BASE = '/sales-executive/items';

const money = (value: number) =>
    value.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

export default function ItemsIndex({
    items,
    total,
    templatesCount,
    categories,
    categoryCounts,
    brands,
    types,
    filters,
    specFilters,
    abilities,
}: {
    items: ItemRow[];
    total: number;
    templatesCount: number;
    categories: string[];
    /** Items per category (archived ones too), for the delete-category check. */
    categoryCounts: Record<string, number>;
    brands: string[];
    types: Record<string, string>;
    filters: Filters;
    specFilters: string[];
    abilities: { manage: boolean; import: boolean; quote: boolean };
}) {
    const [search, setSearch] = useState(filters.search);
    const [confirm, setConfirm] = useState<ItemRow[] | null>(null);
    const [deleted, setDeleted] = useState<number[]>([]);
    const [busy, setBusy] = useState(false);
    // Delete a whole category: asks for the user's password.
    const [categoryDelete, setCategoryDelete] = useState<string | null>(null);
    const [password, setPassword] = useState('');
    const [passwordError, setPasswordError] = useState<string | null>(null);
    const [importing, setImporting] = useState(false);

    useEffect(() => {
        const stop = router.on('flash', (event) => {
            const flash = (
                event as CustomEvent<{ flash?: { items_deleted?: number[] } }>
            ).detail?.flash;

            if (Array.isArray(flash?.items_deleted)) {
                setDeleted(flash.items_deleted);
            }
        });

        return () => {
            stop();
        };
    }, []);

    // A new item starts in the category (and type) being looked at.
    const preset = new URLSearchParams({
        ...(filters.category ? { category: filters.category } : {}),
        ...(filters.type ? { type: filters.type } : {}),
    }).toString();
    const createUrl = `${BASE}/create${preset ? `?${preset}` : ''}`;

    const apply = (overrides: Partial<Filters> = {}) => {
        const next = { ...filters, search, ...overrides };
        router.get(
            BASE,
            {
                search: next.search || undefined,
                category: next.category || undefined,
                brand: next.brand || undefined,
                type: next.type || undefined,
                archived: next.archived ? 1 : undefined,
                incomplete: next.incomplete ? 1 : undefined,
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const filtered =
        filters.search !== '' ||
        filters.category !== '' ||
        filters.brand !== '' ||
        filters.type !== '' ||
        filters.incomplete;

    const remove = (rows: ItemRow[]) => {
        setBusy(true);
        router.post(
            `${BASE}/delete`,
            { ids: rows.map((row) => row.id) },
            {
                preserveScroll: true,
                onFinish: () => {
                    setBusy(false);
                    setConfirm(null);
                },
            },
        );
    };

    const closeCategoryDelete = () => {
        setCategoryDelete(null);
        setPassword('');
        setPasswordError(null);
    };

    const removeCategory = () => {
        if (categoryDelete === null || password === '') {
            return;
        }

        setBusy(true);
        setPasswordError(null);
        router.post(
            `${BASE}/delete-category`,
            { category: categoryDelete, password },
            {
                preserveScroll: true,
                onSuccess: closeCategoryDelete,
                onError: (errors) =>
                    setPasswordError(
                        errors.password ??
                            errors.category ??
                            'The category could not be deleted.',
                    ),
                onFinish: () => setBusy(false),
            },
        );
    };

    const undo = () => {
        router.post(
            `${BASE}/undo-delete`,
            { ids: deleted },
            { preserveScroll: true, onSuccess: () => setDeleted([]) },
        );
    };

    const usedElsewhere = (confirm ?? []).filter((row) => row.in_items > 0);

    return (
        <>
            <Head title="Items" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Items"
                    description="Machines, accessories and services with their technical specs and what comes with them."
                    actions={
                        abilities.manage && (
                            <>
                                {items.length > 0 && (
                                    <Button
                                        variant="outline"
                                        className="border-slate-300 text-red-700 hover:bg-red-50"
                                        onClick={() => setConfirm(items)}
                                    >
                                        <Trash2 className="size-4" />
                                        {filtered
                                            ? `Delete ${items.length} shown`
                                            : 'Delete all'}
                                    </Button>
                                )}
                                {abilities.import && (
                                    <Button
                                        variant="outline"
                                        className="border-slate-300"
                                        onClick={() => setImporting(true)}
                                    >
                                        <FileSpreadsheet className="size-4" />
                                        Import from Excel
                                    </Button>
                                )}
                                <Button
                                    asChild
                                    className="bg-blue-600 hover:bg-blue-700"
                                >
                                    <Link href={createUrl}>
                                        <Plus className="size-4" />
                                        Add item
                                    </Link>
                                </Button>
                            </>
                        )
                    }
                />

                {abilities.import && (
                    <ItemImportDialog
                        open={importing}
                        onOpenChange={setImporting}
                    />
                )}

                <SalesManageTabs />
                <ItemSubTabs itemCount={total} templateCount={templatesCount} />

                {deleted.length > 0 && (
                    <div
                        role="status"
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                    >
                        <span>
                            {deleted.length === 1
                                ? 'Item deleted.'
                                : `${deleted.length} items deleted.`}{' '}
                            Quotations already made keep their copy.
                        </span>
                        <Button
                            size="sm"
                            variant="outline"
                            className="border-amber-300 bg-white"
                            onClick={undo}
                        >
                            <Undo2 className="size-4" />
                            Undo
                        </Button>
                    </div>
                )}

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardHeader className="gap-3">
                        <form
                            className="flex flex-wrap gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                apply();
                            }}
                        >
                            <div className="relative min-w-[260px] flex-1">
                                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    value={search}
                                    maxLength={200}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    placeholder='Name, model or a spec, e.g. "fiber 3 kw" or "power >= 2 kw"'
                                    className="h-10 border-slate-300 pl-9"
                                    aria-label="Search items"
                                />
                            </div>
                            <Select
                                value={filters.category || 'all'}
                                onValueChange={(value) =>
                                    apply({
                                        category: value === 'all' ? '' : value,
                                    })
                                }
                            >
                                <SelectTrigger
                                    className="h-10 w-[180px] border-slate-300"
                                    aria-label="Category"
                                >
                                    <SelectValue placeholder="All categories" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All categories
                                    </SelectItem>
                                    {categories.map((category) => (
                                        <SelectItem
                                            key={category}
                                            value={category}
                                        >
                                            {category}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {abilities.manage && filters.category !== '' ? (
                                <Button
                                    asChild
                                    variant="outline"
                                    className="h-10 shrink-0 border-blue-200 text-blue-700 hover:bg-blue-50 hover:text-blue-800"
                                >
                                    <Link href={createUrl}>
                                        <Plus className="size-4" />
                                        Add to this category
                                    </Link>
                                </Button>
                            ) : null}
                            {abilities.manage &&
                            filters.category !== '' &&
                            (categoryCounts[filters.category] ?? 0) > 0 ? (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-10 w-10 shrink-0 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                                    aria-label={`Delete the category ${filters.category}`}
                                    title={`Delete the category “${filters.category}” and all its items`}
                                    onClick={() =>
                                        setCategoryDelete(filters.category)
                                    }
                                >
                                    <Trash2 className="size-4" />
                                </Button>
                            ) : null}
                            {brands.length > 0 ? (
                                <Select
                                    value={filters.brand || 'all'}
                                    onValueChange={(value) =>
                                        apply({
                                            brand: value === 'all' ? '' : value,
                                        })
                                    }
                                >
                                    <SelectTrigger
                                        className="h-10 w-[160px] border-slate-300"
                                        aria-label="Brand"
                                    >
                                        <SelectValue placeholder="All brands" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All brands
                                        </SelectItem>
                                        {brands.map((brand) => (
                                            <SelectItem
                                                key={brand}
                                                value={brand}
                                            >
                                                {brand}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            ) : null}
                            <Select
                                value={filters.type || 'all'}
                                onValueChange={(value) =>
                                    apply({
                                        type: value === 'all' ? '' : value,
                                    })
                                }
                            >
                                <SelectTrigger
                                    className="h-10 w-[150px] border-slate-300"
                                    aria-label="Type"
                                >
                                    <SelectValue placeholder="All types" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All types
                                    </SelectItem>
                                    {Object.entries(types).map(
                                        ([key, label]) => (
                                            <SelectItem key={key} value={key}>
                                                {label}
                                            </SelectItem>
                                        ),
                                    )}
                                </SelectContent>
                            </Select>
                            <Button
                                type="submit"
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                            >
                                Search
                            </Button>
                        </form>
                        <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600">
                            <label className="flex items-center gap-2">
                                <Checkbox
                                    checked={filters.incomplete}
                                    onCheckedChange={(checked) =>
                                        apply({ incomplete: checked === true })
                                    }
                                />
                                Incomplete only
                            </label>
                            <label className="flex items-center gap-2">
                                <Checkbox
                                    checked={filters.archived}
                                    onCheckedChange={(checked) =>
                                        apply({ archived: checked === true })
                                    }
                                />
                                Show archived
                            </label>
                            {specFilters.map((label) => (
                                <span
                                    key={label}
                                    className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700"
                                >
                                    {label}
                                </span>
                            ))}
                            {(filtered || filters.archived) && (
                                <button
                                    type="button"
                                    className="text-sm font-medium text-blue-700 hover:underline"
                                    onClick={() => {
                                        setSearch('');
                                        router.get(
                                            BASE,
                                            {},
                                            { preserveScroll: true },
                                        );
                                    }}
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>
                    </CardHeader>
                    <CardContent>
                        {items.length === 0 ? (
                            <SalesEmptyState
                                icon={Boxes}
                                title={
                                    filtered || filters.archived
                                        ? 'No item matches'
                                        : 'No items yet'
                                }
                                description={
                                    filtered || filters.archived
                                        ? 'Try another word or clear the filters.'
                                        : 'Add a machine or accessory once with its specs and what comes with it, then reuse it on every quotation.'
                                }
                                action={
                                    abilities.manage &&
                                    !filtered &&
                                    !filters.archived ? (
                                        <Button
                                            asChild
                                            className="bg-blue-600 hover:bg-blue-700"
                                        >
                                            <Link href={`${BASE}/create`}>
                                                <Plus className="size-4" />
                                                Add your first item
                                            </Link>
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[900px] text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-3 pr-3">Item</th>
                                            <th className="py-3 pr-3">
                                                Key specs
                                            </th>
                                            <th className="py-3 pr-3">Specs</th>
                                            <th className="py-3 pr-3">
                                                Comes with
                                            </th>
                                            <th className="py-3 pr-3 text-right">
                                                Price
                                            </th>
                                            {(abilities.manage ||
                                                abilities.quote) && (
                                                <th className="py-3 text-right">
                                                    <span className="sr-only">
                                                        Actions
                                                    </span>
                                                </th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {items.map((item) => (
                                            <ItemTableRow
                                                key={item.id}
                                                item={item}
                                                manage={abilities.manage}
                                                quote={abilities.quote}
                                                onDelete={() =>
                                                    setConfirm([item])
                                                }
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <p className="mt-4 text-sm text-slate-500">
                            {items.length} of {total} item
                            {total === 1 ? '' : 's'}
                            {filters.archived ? ' (archived shown)' : ''}
                        </p>
                    </CardContent>
                </Card>
            </div>

            <Dialog
                open={confirm !== null}
                onOpenChange={(open) => !open && setConfirm(null)}
            >
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>
                            {confirm?.length === 1
                                ? `Delete "${confirm[0].name}"?`
                                : `Delete ${confirm?.length ?? 0} items?`}
                        </DialogTitle>
                        <DialogDescription className="text-slate-600">
                            Quotations already made keep their copy. You can
                            undo this straight after.
                        </DialogDescription>
                    </DialogHeader>
                    {usedElsewhere.length > 0 && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                            {usedElsewhere
                                .slice(0, 3)
                                .map((row) => `"${row.name}"`)
                                .join(', ')}
                            {usedElsewhere.length > 3
                                ? ` and ${usedElsewhere.length - 3} more are`
                                : usedElsewhere.length === 1
                                  ? ' is'
                                  : ' are'}{' '}
                            a sub-product of other items. Those rows keep the
                            name and price as a typed line.
                        </p>
                    )}
                    <DialogFooter>
                        <Button
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setConfirm(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            className="bg-red-600 hover:bg-red-700"
                            disabled={busy}
                            onClick={() => confirm && remove(confirm)}
                        >
                            {busy ? 'Deleting…' : 'Delete'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={categoryDelete !== null}
                onOpenChange={(open) => !open && closeCategoryDelete()}
            >
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            removeCategory();
                        }}
                    >
                        <DialogHeader>
                            <DialogTitle>
                                Delete the category “{categoryDelete}”?
                            </DialogTitle>
                            <DialogDescription className="text-slate-600">
                                This deletes all{' '}
                                {categoryDelete
                                    ? (categoryCounts[categoryDelete] ?? 0)
                                    : 0}{' '}
                                items in it, including archived ones. Quotations
                                already made keep their copy. You can undo this
                                straight after.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="category-delete-password"
                                className="text-sm font-medium text-slate-800"
                            >
                                Enter your password to confirm
                            </label>
                            <Input
                                id="category-delete-password"
                                type="password"
                                autoComplete="current-password"
                                autoFocus
                                value={password}
                                aria-invalid={passwordError !== null}
                                className="h-10 border-slate-300"
                                onChange={(event) => {
                                    setPassword(event.target.value);
                                    setPasswordError(null);
                                }}
                            />
                            {passwordError ? (
                                <p
                                    role="alert"
                                    className="text-sm text-red-600"
                                >
                                    {passwordError}
                                </p>
                            ) : null}
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                className="border-slate-300"
                                onClick={closeCategoryDelete}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                className="bg-red-600 hover:bg-red-700"
                                disabled={busy || password === ''}
                            >
                                {busy ? 'Deleting…' : 'Delete category'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

function ItemTableRow({
    item,
    manage,
    quote,
    onDelete,
}: {
    item: ItemRow;
    manage: boolean;
    quote: boolean;
    onDelete: () => void;
}) {
    const specTone =
        item.specs_total === 0
            ? 'text-slate-400'
            : item.specs_filled === item.specs_total
              ? 'text-emerald-700'
              : 'text-amber-700';

    return (
        <tr className="border-b border-slate-100 align-top last:border-0 hover:bg-slate-50/70">
            <td className="py-3 pr-3">
                <div className="flex items-start gap-3">
                    {item.image_url ? (
                        <img
                            src={item.image_url}
                            alt=""
                            className="size-12 shrink-0 rounded-lg border border-slate-200 bg-white object-contain"
                        />
                    ) : (
                        <span className="grid size-12 shrink-0 place-items-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-300">
                            <Boxes className="size-5" aria-hidden />
                        </span>
                    )}
                    <div className="min-w-0">
                        <span className="block font-medium text-slate-900">
                            {item.name}
                        </span>
                        <span className="block text-xs text-slate-500">
                            {[
                                item.code,
                                item.brand,
                                item.category,
                                item.type_label,
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                            {item.variant && <Chip>Variant</Chip>}
                            {item.fixed_price && <Chip>Fixed price</Chip>}
                            {item.archived && <Chip>Archived</Chip>}
                            {item.incomplete && (
                                <Chip tone="amber">Incomplete</Chip>
                            )}
                        </span>
                    </div>
                </div>
            </td>
            <td className="py-3 pr-3 text-slate-700">
                {item.key_specs === '' ? (
                    <span className="text-slate-400">—</span>
                ) : (
                    item.key_specs
                )}
            </td>
            <td className={cn('py-3 pr-3 font-medium', specTone)}>
                {item.specs_total === 0
                    ? 'None'
                    : `${item.specs_filled}/${item.specs_total}`}
            </td>
            <td className="py-3 pr-3 text-slate-600">
                {item.included + item.optional === 0
                    ? '—'
                    : `${item.included} included · ${item.optional} optional`}
            </td>
            <td className="py-3 pr-3 text-right font-medium whitespace-nowrap text-slate-900">
                {item.price > 0 ? (
                    money(item.price)
                ) : (
                    <span className="font-normal text-slate-400">
                        On quotation
                    </span>
                )}
                {item.unit && item.price > 0 && (
                    <span className="block text-xs font-normal text-slate-500">
                        per {item.unit}
                    </span>
                )}
                <span
                    className="block text-xs font-normal text-slate-500"
                    title="Same state: CGST + SGST. Another state: IGST. Chosen on the quotation."
                >
                    {gstSplitText(item.tax_rate)}
                </span>
            </td>
            {(manage || quote) && (
                <td className="py-3 text-right">
                    <div className="flex justify-end gap-1">
                        {quote && !item.archived && (
                            <Link
                                href={`/sales-executive/quotations/create?item=${item.id}`}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                                title={`Start a quotation with ${item.name}`}
                            >
                                <FilePlus2 className="size-3.5" />
                                Use
                            </Link>
                        )}
                        {manage && (
                            <>
                                <IconButton
                                    label={`Edit ${item.name}`}
                                    href={`${BASE}/${item.id}/edit`}
                                >
                                    <Pencil className="size-4" />
                                </IconButton>
                                {!item.archived && (
                                    <IconButton
                                        label={`Duplicate ${item.name} as a variant`}
                                        href={`${BASE}/create?variant_of=${item.id}`}
                                    >
                                        <Copy className="size-4" />
                                    </IconButton>
                                )}
                                <IconButton
                                    label={
                                        item.archived
                                            ? `Restore ${item.name}`
                                            : `Archive ${item.name}`
                                    }
                                    onClick={() =>
                                        router.post(
                                            `${BASE}/${item.id}/${item.archived ? 'restore' : 'archive'}`,
                                            {},
                                            { preserveScroll: true },
                                        )
                                    }
                                >
                                    {item.archived ? (
                                        <ArchiveRestore className="size-4" />
                                    ) : (
                                        <Archive className="size-4" />
                                    )}
                                </IconButton>
                                <IconButton
                                    label={`Delete ${item.name}`}
                                    onClick={onDelete}
                                    danger
                                >
                                    <Trash2 className="size-4" />
                                </IconButton>
                            </>
                        )}
                    </div>
                </td>
            )}
        </tr>
    );
}

function Chip({
    children,
    tone = 'slate',
}: {
    children: React.ReactNode;
    tone?: 'slate' | 'amber';
}) {
    return (
        <span
            className={cn(
                'rounded-full border px-2 py-0.5 text-[11px] font-medium',
                tone === 'amber'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-slate-50 text-slate-600',
            )}
        >
            {children}
        </span>
    );
}

function IconButton({
    label,
    href,
    onClick,
    danger = false,
    children,
}: {
    label: string;
    href?: string;
    onClick?: () => void;
    danger?: boolean;
    children: React.ReactNode;
}) {
    const className = cn(
        'grid size-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900',
        danger && 'hover:bg-red-50 hover:text-red-700',
    );

    return href ? (
        <Link
            href={href}
            className={className}
            aria-label={label}
            title={label}
        >
            {children}
        </Link>
    ) : (
        <button
            type="button"
            className={className}
            aria-label={label}
            title={label}
            onClick={onClick}
        >
            {children}
        </button>
    );
}
