import { Head, Link, useForm } from '@inertiajs/react';
import {
    ArrowDown,
    ArrowLeft,
    ArrowUp,
    FileUp,
    Loader2,
    Save,
    ScanSearch,
    Sparkles,
    Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import {
    QuotationDocument,
    type QuotationDocumentData,
} from '@/components/sales-executive/quotation-document';
import { ScaledPage } from '@/components/sales-executive/quotation-preview';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    LAYOUT_COLUMNS,
    type LayoutColumnKey,
    type LayoutSectionKey,
    type QuotationLayoutDesign,
    type LayoutOwnDesign,
    PAGE_USES,
    type PageUse,
    middleColumns,
    withMiddleColumns,
} from '@/lib/quotation-layout';
import {
    detectWritingArea,
    dominantColour,
    readDesignFile,
    sampleDesign,
} from '@/lib/quotation-design';
import { uploadCanvas } from '@/lib/quotation-image-upload';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

type LayoutForm = {
    title: string;
    heading: string;
    accent_color: string;
    sections: { key: LayoutSectionKey; enabled: boolean }[];
    /** Columns between Item and Amount, in order, with on/off. */
    middle: { key: LayoutColumnKey; enabled: boolean }[];
    is_default: boolean;
    design: LayoutOwnDesign | null;
};

const HEADINGS = [
    'QUOTATION',
    'OFFER',
    'TECHNO-COMMERCIAL OFFER',
    'PROFORMA INVOICE',
    'ESTIMATE',
];

const COLOURS = ['#1e3a8a', '#0f766e', '#7c2d12', '#334155', '#6d28d9'];

export default function LayoutEditor({
    layout,
    starter,
    labels,
    company,
    department,
}: {
    layout:
        | (QuotationLayoutDesign & { id: number; is_default: boolean })
        | null;
    starter: QuotationLayoutDesign;
    labels: {
        sections: Record<LayoutSectionKey, string>;
        columns: Record<LayoutColumnKey, string>;
    };
    company: {
        name: string;
        email: string | null;
        phone: string | null;
        address: string | null;
        logo_url: string | null;
    };
    department: { id: number; name: string; code: string | null };
}) {
    const source = layout ?? starter;
    const chosen = middleColumns(source);
    const form = useForm<LayoutForm>({
        title: layout?.title ?? '',
        heading: source.heading,
        accent_color: source.accent_color,
        sections: source.sections,
        middle: [
            ...chosen.map((key) => ({ key, enabled: true })),
            ...LAYOUT_COLUMNS.filter(
                (key) =>
                    key !== 'item' && key !== 'amount' && !chosen.includes(key),
            ).map((key) => ({ key, enabled: false })),
        ],
        is_default: layout?.is_default ?? false,
        design: source.design ?? null,
    });
    const [showArea, setShowArea] = useState(true);
    const errors = form.errors as Record<string, string | undefined>;

    const design: QuotationLayoutDesign = {
        ...source,
        title: form.data.title || 'New layout',
        heading: form.data.heading.trim() || 'QUOTATION',
        accent_color: /^#[0-9a-fA-F]{6}$/.test(form.data.accent_color)
            ? form.data.accent_color.toLowerCase()
            : source.accent_color,
        sections: form.data.sections,
        columns: withMiddleColumns(
            form.data.middle
                .filter((column) => column.enabled)
                .map((column) => column.key),
        ),
        design: form.data.design,
    };

    const sample = useMemo(() => sampleQuotation(), []);

    const move = <T,>(list: T[], index: number, by: -1 | 1): T[] => {
        const next = [...list];
        const target = index + by;

        if (target < 0 || target >= next.length) {
            return list;
        }

        [next[index], next[target]] = [next[target], next[index]];

        return next;
    };

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            title: data.title,
            heading: data.heading,
            accent_color: data.accent_color,
            sections: data.sections,
            columns: design.columns,
            options: source.options,
            is_default: data.is_default,
            design: data.design
                ? {
                      pages: data.design.pages.map((page) => ({
                          image_id: page.image_id,
                          use: page.use,
                      })),
                      margins: data.design.margins,
                      print_company: data.design.print_company,
                  }
                : null,
        }));

        if (layout) {
            form.put(`/sales-executive/layouts/${layout.id}`);
        } else {
            form.post('/sales-executive/layouts');
        }
    };

    return (
        <>
            <Head title={layout ? `Edit ${layout.title}` : 'New layout'} />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title={
                        layout ? `Edit layout: ${layout.title}` : 'New layout'
                    }
                    description="Changes apply to new quotations and to drafts that choose the latest version. Saved quotations keep their copy."
                    actions={
                        <Button
                            asChild
                            variant="outline"
                            className="h-10 border-slate-300"
                        >
                            <Link href="/sales-executive/layouts">
                                <ArrowLeft className="size-4" />
                                Back to layouts
                            </Link>
                        </Button>
                    }
                />

                <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
                    <form onSubmit={submit} className="space-y-4" noValidate>
                        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                            <div>
                                <Label htmlFor="title">Title</Label>
                                <Input
                                    id="title"
                                    value={form.data.title}
                                    onChange={(event) =>
                                        form.setData(
                                            'title',
                                            event.target.value,
                                        )
                                    }
                                    maxLength={80}
                                    required
                                    className="mt-1 h-11 border-slate-300"
                                    placeholder="e.g. Detailed with GST"
                                    aria-invalid={Boolean(errors.title)}
                                />
                                <FieldError message={errors.title} />
                            </div>

                            <div className="mt-4">
                                <Label htmlFor="heading">
                                    Heading printed on the quotation
                                </Label>
                                <Input
                                    id="heading"
                                    value={form.data.heading}
                                    onChange={(event) =>
                                        form.setData(
                                            'heading',
                                            event.target.value,
                                        )
                                    }
                                    maxLength={40}
                                    className="mt-1 h-11 border-slate-300"
                                    aria-invalid={Boolean(errors.heading)}
                                />
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {HEADINGS.map((heading) => (
                                        <button
                                            key={heading}
                                            type="button"
                                            onClick={() =>
                                                form.setData('heading', heading)
                                            }
                                            className={`rounded-full border px-2.5 py-0.5 text-xs ${form.data.heading === heading ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}
                                        >
                                            {heading}
                                        </button>
                                    ))}
                                </div>
                                <FieldError message={errors.heading} />
                            </div>

                            <div className="mt-4">
                                <Label htmlFor="accent_color">
                                    Colour for headings and table lines
                                </Label>
                                <div className="mt-1 flex items-center gap-2">
                                    <input
                                        type="color"
                                        aria-label="Pick a colour"
                                        value={design.accent_color}
                                        onChange={(event) =>
                                            form.setData(
                                                'accent_color',
                                                event.target.value,
                                            )
                                        }
                                        className="h-11 w-14 cursor-pointer rounded-md border border-slate-300 bg-white p-1"
                                    />
                                    <Input
                                        id="accent_color"
                                        value={form.data.accent_color}
                                        onChange={(event) =>
                                            form.setData(
                                                'accent_color',
                                                event.target.value,
                                            )
                                        }
                                        maxLength={7}
                                        className="h-11 w-28 border-slate-300 font-mono"
                                        aria-invalid={Boolean(
                                            errors.accent_color,
                                        )}
                                    />
                                    <div className="flex gap-1">
                                        {COLOURS.map((colour) => (
                                            <button
                                                key={colour}
                                                type="button"
                                                aria-label={`Use ${colour}`}
                                                onClick={() =>
                                                    form.setData(
                                                        'accent_color',
                                                        colour,
                                                    )
                                                }
                                                className="size-6 rounded-full border border-white shadow ring-1 ring-slate-200"
                                                style={{ background: colour }}
                                            />
                                        ))}
                                    </div>
                                </div>
                                <FieldError message={errors.accent_color} />
                            </div>

                            <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
                                <Checkbox
                                    checked={form.data.is_default}
                                    onCheckedChange={(value) =>
                                        form.setData(
                                            'is_default',
                                            value === true,
                                        )
                                    }
                                />
                                Use as the default for new quotations
                            </label>
                        </section>

                        <PageDesignCard
                            design={form.data.design}
                            companyName={company.name}
                            error={
                                errors.design ??
                                errors['design.pages'] ??
                                Object.entries(errors).find(([key]) =>
                                    key.startsWith('design.'),
                                )?.[1]
                            }
                            showArea={showArea}
                            onShowArea={setShowArea}
                            onChange={(next) => form.setData('design', next)}
                            onColour={(colour) =>
                                form.setData('accent_color', colour)
                            }
                        />

                        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                            <h2 className="text-base font-semibold text-slate-900">
                                Sections and order
                            </h2>
                            <p className="text-sm text-slate-500">
                                Untick to leave a section out. The item table
                                always prints; the number and dates always print
                                with the customer details.
                            </p>
                            <ol className="mt-3 space-y-1.5">
                                {form.data.sections.map((section, index) => (
                                    <ReorderRow
                                        key={section.key}
                                        label={labels.sections[section.key]}
                                        checked={section.enabled}
                                        locked={section.key === 'items'}
                                        first={index === 0}
                                        last={
                                            index ===
                                            form.data.sections.length - 1
                                        }
                                        onToggle={(enabled) =>
                                            form.setData(
                                                'sections',
                                                form.data.sections.map(
                                                    (entry, at) =>
                                                        at === index
                                                            ? {
                                                                  ...entry,
                                                                  enabled,
                                                              }
                                                            : entry,
                                                ),
                                            )
                                        }
                                        onMove={(by) =>
                                            form.setData(
                                                'sections',
                                                move(
                                                    form.data.sections,
                                                    index,
                                                    by,
                                                ),
                                            )
                                        }
                                    />
                                ))}
                            </ol>
                            <FieldError message={errors.sections} />
                        </section>

                        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                            <h2 className="text-base font-semibold text-slate-900">
                                Item table columns
                            </h2>
                            <p className="text-sm text-slate-500">
                                Item is always first and Amount always last.
                                Without a Description column, descriptions print
                                under the item name.
                            </p>
                            <ol className="mt-3 space-y-1.5">
                                <FixedRow label={labels.columns.item} />
                                {form.data.middle.map((column, index) => (
                                    <ReorderRow
                                        key={column.key}
                                        label={labels.columns[column.key]}
                                        checked={column.enabled}
                                        first={index === 0}
                                        last={
                                            index ===
                                            form.data.middle.length - 1
                                        }
                                        onToggle={(enabled) =>
                                            form.setData(
                                                'middle',
                                                form.data.middle.map(
                                                    (entry, at) =>
                                                        at === index
                                                            ? {
                                                                  ...entry,
                                                                  enabled,
                                                              }
                                                            : entry,
                                                ),
                                            )
                                        }
                                        onMove={(by) =>
                                            form.setData(
                                                'middle',
                                                move(
                                                    form.data.middle,
                                                    index,
                                                    by,
                                                ),
                                            )
                                        }
                                    />
                                ))}
                                <FixedRow label={labels.columns.amount} />
                            </ol>
                            <FieldError message={errors.columns} />
                        </section>

                        <div className="flex justify-end gap-2">
                            <Button
                                asChild
                                variant="outline"
                                className="h-11 border-slate-300"
                            >
                                <Link href="/sales-executive/layouts">
                                    Cancel
                                </Link>
                            </Button>
                            <Button
                                type="submit"
                                disabled={form.processing}
                                className="h-11 bg-blue-600 hover:bg-blue-700"
                            >
                                <Save className="size-4" />
                                {layout ? 'Save changes' : 'Save layout'}
                            </Button>
                        </div>
                    </form>

                    <section className="self-start rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:sticky xl:top-6">
                        <h2 className="text-base font-semibold text-slate-900">
                            Preview with sample data
                        </h2>
                        <p className="mb-3 text-sm text-slate-500">
                            Made-up customer and lines, to show the design.
                        </p>
                        <div className="rounded-lg bg-slate-100 p-3">
                            <ScaledPage>
                                <div className="relative">
                                    {form.data.design && showArea && (
                                        <div
                                            aria-hidden
                                            className="pointer-events-none absolute z-10 border-2 border-dashed border-fuchsia-500"
                                            style={{
                                                top: `${form.data.design.margins.top}mm`,
                                                left: `${form.data.design.margins.left}mm`,
                                                width: `${210 - form.data.design.margins.left - form.data.design.margins.right}mm`,
                                                height: `${297 - form.data.design.margins.top - form.data.design.margins.bottom}mm`,
                                            }}
                                        />
                                    )}
                                    <QuotationDocument
                                        variant="page"
                                        quotation={{
                                            ...sample,
                                            layout: design,
                                        }}
                                        company={{
                                            ...company,
                                            department: department.code
                                                ? `${department.name} (${department.code})`
                                                : department.name,
                                        }}
                                    />
                                </div>
                            </ScaledPage>
                        </div>
                    </section>
                </div>
            </div>
        </>
    );
}

function ReorderRow({
    label,
    checked,
    locked = false,
    first,
    last,
    onToggle,
    onMove,
}: {
    label: string;
    checked: boolean;
    locked?: boolean;
    first: boolean;
    last: boolean;
    onToggle: (checked: boolean) => void;
    onMove: (by: -1 | 1) => void;
}) {
    return (
        <li className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5">
            <label className="flex flex-1 items-center gap-2 text-sm text-slate-800">
                <Checkbox
                    checked={checked}
                    disabled={locked}
                    onCheckedChange={(value) => onToggle(value === true)}
                />
                {label}
                {locked && (
                    <span className="text-xs text-slate-500">(always)</span>
                )}
            </label>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 text-slate-600"
                disabled={first}
                aria-label={`Move ${label} up`}
                onClick={() => onMove(-1)}
            >
                <ArrowUp className="size-4" />
            </Button>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 text-slate-600"
                disabled={last}
                aria-label={`Move ${label} down`}
                onClick={() => onMove(1)}
            >
                <ArrowDown className="size-4" />
            </Button>
        </li>
    );
}

function FixedRow({ label }: { label: string }) {
    return (
        <li className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {label}
            <span className="text-xs text-slate-500">(always)</span>
        </li>
    );
}

function FieldError({ message }: { message?: string }) {
    return message ? (
        <p className="mt-1 text-sm text-red-600" role="alert">
            {message}
        </p>
    ) : null;
}

/** Made-up quotation for the layout preview; nothing here is saved. */
function sampleQuotation(): QuotationDocumentData {
    const today = new Date();
    const valid = new Date(today.getTime() + 15 * 86400000);

    return {
        number: 'QTN-SAMPLE-0001',
        title: 'Sample quotation',
        status_label: 'Draft',
        currency: 'INR',
        issue_date: today.toISOString().slice(0, 10),
        valid_until: valid.toISOString().slice(0, 10),
        validity_days: 15,
        subtotal: 485000,
        discount_total: 5000,
        additional_charges_total: 12000,
        additional_tax_total: 2160,
        tax_total: 86400,
        total: 580560,
        notes: 'Prices are for the listed quantities.',
        terms: null,
        payment_terms: '50% advance, balance before dispatch.',
        delivery_terms: '4–6 weeks from order.',
        warranty_terms: '12 months from installation.',
        sales_executive: 'Sample Salesperson',
        customer: {
            name: 'Sample Engineering Works',
            company: 'Sample Engineering Pvt Ltd',
            contact_person: 'A. Customer',
            email: 'buyer@example.com',
            phone: '+91 90000 00000',
            billing_address: 'Plot 1, Industrial Area',
            tax_number: null,
            country: 'India',
            state: 'Gujarat',
            city: 'Ahmedabad',
            postal_code: null,
        },
        groups: [{ id: 'g1', name: 'Accessories', subtotal: 35000 }],
        items: [
            {
                name: 'Laser cutting machine',
                sku: 'LC-3015',
                description: '3 kW, 1500 x 3000 mm bed',
                specifications: null,
                unit: 'nos',
                unit_price: 450000,
                quantity: 1,
                discount_percent: 1.11,
                tax_rate: 18,
                line_total: 525000,
            },
            {
                group_id: 'g1',
                name: 'Chiller',
                sku: null,
                description: 'Water cooling unit',
                specifications: null,
                unit: 'nos',
                unit_price: 25000,
                quantity: 1,
                discount_percent: 0,
                tax_rate: 18,
                line_total: 29500,
            },
            {
                group_id: 'g1',
                name: 'Nozzle kit',
                sku: null,
                description: null,
                specifications: null,
                unit: 'set',
                unit_price: 5000,
                quantity: 2,
                discount_percent: 0,
                tax_rate: 18,
                line_total: 11800,
            },
        ],
        additional_charges: [
            {
                name: 'Freight',
                description: null,
                amount: 12000,
                tax_rate: 18,
                line_total: 14160,
            },
        ],
    };
}

/**
 * Your own format (E2): a letterhead the quotation prints on. The browser
 * turns the file into A4 page pictures; each is uploaded, checked and
 * re-saved by the server.
 */
function PageDesignCard({
    design,
    companyName,
    error,
    showArea,
    onShowArea,
    onChange,
    onColour,
}: {
    design: LayoutOwnDesign | null;
    companyName: string;
    error?: string;
    showArea: boolean;
    onShowArea: (show: boolean) => void;
    onChange: (design: LayoutOwnDesign | null) => void;
    onColour: (colour: string) => void;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [dragging, setDragging] = useState(false);

    const applyCanvases = async (pages: HTMLCanvasElement[], from: string) => {
        setProblem(null);
        setNote(null);

        try {
            const uploaded = [];

            for (const [index, page] of pages.entries()) {
                setBusy(`Uploading page ${index + 1} of ${pages.length}…`);
                uploaded.push(await uploadCanvas(page, 'design_page'));
            }

            const uses: PageUse[] =
                pages.length === 1
                    ? ['all']
                    : pages.map((_, index) =>
                          index === 0
                              ? 'first'
                              : index === 1
                                ? 'rest'
                                : 'append',
                      );
            const margins = detectWritingArea(pages[0]);
            const colour = dominantColour(pages[0]);

            onChange({
                pages: uploaded.map((picture, index) => ({
                    image_id: picture.id,
                    url: picture.url,
                    use: uses[index],
                })),
                margins,
                print_company: false,
            });

            if (colour) {
                onColour(colour);
            }

            setNote(
                `${from}: ${pages.length} page${pages.length === 1 ? '' : 's'}. Writing area found automatically${colour ? ', colour taken from the design' : ''}. Check the dashed box in the preview.`,
            );
        } catch (failure) {
            setProblem(
                failure instanceof Error
                    ? failure.message
                    : 'The design could not be used.',
            );
        } finally {
            setBusy(null);
        }
    };

    const readFile = async (file: File) => {
        setBusy('Reading the file…');

        try {
            const pages = await readDesignFile(file);
            await applyCanvases(pages, file.name);
        } catch (failure) {
            setBusy(null);
            setProblem(
                failure instanceof Error
                    ? failure.message
                    : 'The file could not be read.',
            );
        }
    };

    const detectAgain = async () => {
        const first = design?.pages.find((page) => page.use !== 'unused');

        if (!design || !first?.url) {
            return;
        }

        setBusy('Finding the writing area…');

        try {
            const response = await fetch(first.url, {
                credentials: 'same-origin',
            });
            const bitmap = await createImageBitmap(await response.blob());
            const canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
            bitmap.close();
            onChange({ ...design, margins: detectWritingArea(canvas) });
        } catch {
            setProblem('The page could not be read again.');
        } finally {
            setBusy(null);
        }
    };

    const setMargin = (
        side: keyof LayoutOwnDesign['margins'],
        value: string,
    ) => {
        if (!design) {
            return;
        }

        const number = Math.max(0, Math.min(120, Number(value) || 0));
        onChange({ ...design, margins: { ...design.margins, [side]: number } });
    };

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">
                Page design (your own format)
            </h2>
            <p className="text-sm text-slate-500">
                Print quotations on your letterhead. Upload a PDF, PNG or JPG
                (up to 15 MB; the first 6 pages of a PDF are used).
            </p>

            <div
                onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    const file = event.dataTransfer.files[0];

                    if (file && !busy) {
                        void readFile(file);
                    }
                }}
                className={`mt-3 rounded-xl border-2 border-dashed p-4 text-center text-sm ${dragging ? 'border-blue-400 bg-blue-50' : 'border-slate-200 bg-slate-50'}`}
            >
                {busy ? (
                    <p className="flex items-center justify-center gap-2 text-slate-600">
                        <Loader2 className="size-4 animate-spin" />
                        {busy}
                    </p>
                ) : (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-slate-300 bg-white"
                            onClick={() => inputRef.current?.click()}
                        >
                            <FileUp className="size-4" />
                            {design ? 'Replace the design' : 'Upload my format'}
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-slate-600"
                            onClick={() =>
                                void applyCanvases(
                                    [sampleDesign(companyName)],
                                    'Sample design',
                                )
                            }
                        >
                            <Sparkles className="size-4" />
                            Try a sample design
                        </Button>
                        <span className="w-full text-xs text-slate-500">
                            or drop the file here
                        </span>
                    </div>
                )}
                <input
                    ref={inputRef}
                    type="file"
                    accept="application/pdf,.pdf,image/png,image/jpeg,image/webp"
                    className="hidden"
                    aria-label="Choose a design file"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';

                        if (file) {
                            void readFile(file);
                        }
                    }}
                />
            </div>

            {note && <p className="mt-2 text-xs text-emerald-700">{note}</p>}
            {(problem || error) && (
                <p className="mt-2 text-sm text-red-600" role="alert">
                    {problem ?? error}
                </p>
            )}

            {design && (
                <>
                    <h3 className="mt-4 text-sm font-semibold text-slate-800">
                        Pages
                    </h3>
                    <ul className="mt-2 space-y-2">
                        {design.pages.map((page, index) => (
                            <li
                                key={page.image_id}
                                className="flex items-center gap-3 rounded-lg border border-slate-200 p-2"
                            >
                                {page.url && (
                                    <img
                                        src={page.url}
                                        alt={`Page ${index + 1} of the design`}
                                        className="h-16 w-12 rounded border border-slate-200 object-cover"
                                    />
                                )}
                                <span className="text-sm text-slate-700">
                                    Page {index + 1}
                                </span>
                                <Select
                                    value={page.use}
                                    onValueChange={(value) =>
                                        onChange({
                                            ...design,
                                            pages: design.pages.map(
                                                (entry, at) =>
                                                    at === index
                                                        ? {
                                                              ...entry,
                                                              use: value as PageUse,
                                                          }
                                                        : entry,
                                            ),
                                        })
                                    }
                                >
                                    <SelectTrigger
                                        className="ml-auto h-9 w-52 border-slate-300"
                                        aria-label={`Use of page ${index + 1}`}
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(PAGE_USES).map(
                                            ([value, label]) => (
                                                <SelectItem
                                                    key={value}
                                                    value={value}
                                                >
                                                    {label}
                                                </SelectItem>
                                            ),
                                        )}
                                    </SelectContent>
                                </Select>
                            </li>
                        ))}
                    </ul>

                    <h3 className="mt-4 text-sm font-semibold text-slate-800">
                        Writing area (mm from the page edge)
                    </h3>
                    <div className="mt-2 grid grid-cols-4 gap-2">
                        {(['top', 'bottom', 'left', 'right'] as const).map(
                            (side) => (
                                <div key={side}>
                                    <Label
                                        htmlFor={`margin-${side}`}
                                        className="text-xs capitalize"
                                    >
                                        {side}
                                    </Label>
                                    <Input
                                        id={`margin-${side}`}
                                        type="number"
                                        min={0}
                                        max={120}
                                        step={0.5}
                                        value={design.margins[side]}
                                        onChange={(event) =>
                                            setMargin(side, event.target.value)
                                        }
                                        className="mt-1 h-10 border-slate-300"
                                    />
                                </div>
                            ),
                        )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-slate-300"
                            disabled={busy !== null}
                            onClick={() => void detectAgain()}
                        >
                            <ScanSearch className="size-4" />
                            Detect again
                        </Button>
                        <label className="flex items-center gap-2 text-sm text-slate-700">
                            <Checkbox
                                checked={showArea}
                                onCheckedChange={(value) =>
                                    onShowArea(value === true)
                                }
                            />
                            Show the writing area in the preview
                        </label>
                    </div>

                    <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
                        <Checkbox
                            checked={design.print_company}
                            onCheckedChange={(value) =>
                                onChange({
                                    ...design,
                                    print_company: value === true,
                                })
                            }
                        />
                        Also print our company name and address
                    </label>
                    <p className="mt-1 text-xs text-slate-500">
                        Leave it off when your design already shows them. The
                        heading, number and dates always print.
                    </p>

                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mt-3 text-red-600 hover:bg-red-50 hover:text-red-700"
                        onClick={() => {
                            onChange(null);
                            setNote(null);
                        }}
                    >
                        <Trash2 className="size-4" />
                        Remove the design
                    </Button>
                </>
            )}
        </section>
    );
}
