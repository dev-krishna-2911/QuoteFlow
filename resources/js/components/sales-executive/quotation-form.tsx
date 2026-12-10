import { Link, router, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowDown,
    ArrowUp,
    Boxes,
    Copy,
    ExternalLink,
    MoreHorizontal,
    Percent,
    History,
    Building2,
    Check,
    FileUp,
    ImagePlus,
    FolderPlus,
    Link2,
    Loader2,
    Mail,
    PenLine,
    Phone,
    Plus,
    Save,
    Search,
    Send,
    Trash2,
    UserPlus,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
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
import type {
    QuotationDocumentCompany,
    QuotationDocumentData,
    QuotationDocumentFrom,
} from '@/components/sales-executive/quotation-document';
import {
    type ImportedLine,
    QuotationImportDialog,
} from '@/components/sales-executive/quotation-import-dialog';
import { QuotationPreviewCard } from '@/components/sales-executive/quotation-preview';
import {
    PasteMessageDialog,
    RequirementPanel,
} from '@/components/sales-executive/requirement-panel';
import type {
    MessageFill,
    RequirementLead,
} from '@/components/sales-executive/requirement-panel';
import { QuotationChecks } from '@/components/sales-executive/quotation-checks';
import {
    FromDetailsDialog,
    emptyFromFields,
} from '@/components/sales-executive/from-details-dialog';
import type { FromFields } from '@/components/sales-executive/from-details-dialog';
import type { QuotationCheck } from '@/components/sales-executive/quotation-checks';
import {
    checkRequirement,
    readCustomerMessage,
} from '@/lib/quotation-requirement';
import type {
    QuotationRequirement,
    RequirementLine,
    RequirementPoint,
    RequirementSource,
} from '@/lib/quotation-requirement';
import {
    extrasAmounts,
    fetchLibraryItem,
    ItemLineCard,
    type ItemLineFields,
    itemDiscountCap,
    itemLineFromSaved,
    type LibraryItem,
    type SavedLine,
    lineFromItem,
    subQuantity,
} from '@/components/sales-executive/item-line';
import { ItemPicker } from '@/components/sales-executive/item-picker';
import {
    DEFAULT_LAYOUT,
    type QuotationLayoutDesign,
    sectionShown,
} from '@/lib/quotation-layout';
import { Checkbox } from '@/components/ui/checkbox';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import {
    DELIVERY_PRESETS,
    PAYMENT_PRESETS,
    suggestTitle,
    WARRANTY_PRESETS,
} from '@/lib/quotation-terms';
import { formatDate } from '@/lib/format';
import {
    type UploadedPicture,
    uploadQuotationPicture,
} from '@/lib/quotation-image-upload';
import {
    addDays,
    daysBetween,
    formatValidityDays,
    MAX_VALIDITY_DAYS,
    VALIDITY_PRESETS,
} from '@/lib/quotation-validity';

export type QuotationProduct = {
    id: number;
    name: string;
    sku: string | null;
    description: string | null;
    category: string | null;
    specifications: string | null;
    unit_price: string | number;
    currency: string | null;
    unit: string | null;
    tax_rate: string | number;
    max_discount_percent: string | number;
};

export type QuotationCustomer = {
    id: number;
    name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    contact_person: string | null;
    billing_address: string | null;
    tax_number: string | null;
    country: string | null;
    state: string | null;
    city: string | null;
    postal_code: string | null;
};

export type QuotationExecutive = {
    id: number;
    name: string;
};

export type QuotationFormItem = ItemLineFields & {
    /**
     * catalog: price, tax and cap come from the catalog. custom: typed by the
     * executive. item: from the Items library, priced like custom unless the
     * item has a fixed price.
     */
    line_type: 'catalog' | 'custom' | 'item';
    product_id: number | '';
    quantity: number | string;
    discount_percent: number | string;
    // Custom lines only; the server ignores these on catalog lines.
    name?: string;
    description?: string;
    unit?: string;
    unit_price?: number | string;
    tax_rate?: number | string;
    /** Key of the group this line is printed under; '' or missing = no group. */
    group_key?: string;
    /** Picture of the line (uploaded already); the URL is only for display. */
    image_id?: number | null;
    image_url?: string | null;
};

/** A printed heading over several lines. The key only links lines in the form. */
export type QuotationFormGroup = {
    key: string;
    name: string;
    image_id?: number | null;
    image_url?: string | null;
};

export type QuotationFormCharge = {
    name: string;
    description: string;
    amount: number | string;
    tax_treatment: 'non_taxable' | 'taxable';
    tax_rate: number | string;
};

export type QuotationFormValues = {
    title: string;
    customer_id: number | '';
    assigned_to: number | '';
    currency: string;
    issue_date: string;
    valid_until: string;
    notes: string;
    terms: string;
    payment_terms: string;
    delivery_terms: string;
    warranty_terms: string;
    items: QuotationFormItem[];
    additional_charges: QuotationFormCharge[];
    groups?: QuotationFormGroup[];
    /** Hide every picture on the quotation without deleting any. */
    hide_images?: boolean;
    /** Compare item lines of one category side by side (A12). */
    show_comparison?: boolean;
    /** Print the profile's signature picture (P3.11). */
    signature_on?: boolean;
    /** "Edit for this quotation": From details for this quotation only. */
    from_details?: FromFields | null;
    /** "Use my profile again": copy the quotation profile back. */
    from_reset?: boolean;
    /** Chosen layout; '' is the built-in Standard design. */
    layout_id?: number | '';
    /** Take the layout's latest version instead of the saved snapshot. */
    refresh_layout?: boolean;
    /** What the customer asked for (P3.12); never printed. */
    requirement_text?: string;
    requirement_source?: RequirementSource | '';
    /** The lead this quotation is made for (P9); set once, on the first save. */
    lead_id?: number | '';
    /** "Also save it as a lead" from a pasted message. */
    save_as_lead?: boolean;
    lead_source?: string;
};

/** Create quotation from a lead (P9). */
export type QuotationStartLead = RequirementLead & {
    customer_id: number;
    requirement: string;
    points: RequirementPoint[];
};

export type QuotationFormFrom = Omit<QuotationDocumentFrom, 'signature_url'> & {
    /** The profile copy's signature, shown whatever "Print signature" says. */
    profile_signature_url: string | null;
    /** "Edit for this quotation": the fields as saved on this quotation. */
    editable?: FromFields;
    /** The current quotation profile, for "Use my profile again". */
    profile?: FromFields;
    /** The From details were changed for this quotation only. */
    edited_here?: boolean;
    /** What prints when a field is left blank. */
    fallback?: { name: string; company_name: string; company_address: string };
};

export type QuotationLayoutChoices = {
    options: {
        id: number;
        title: string;
        version: number;
        is_default: boolean;
        design: QuotationLayoutDesign;
    }[];
    default_id: number | null;
};

const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'SAR', 'INR', 'PKR'];

const emptyItem = (productId: number | '' = ''): QuotationFormItem => ({
    line_type: 'catalog',
    product_id: productId,
    quantity: 1,
    discount_percent: 0,
});

/** A saved quotation line, as the quotation payload sends it. */
export type SavedQuotationLine = Omit<SavedLine, 'line_type'> & {
    group_id?: number | null;
    product_id: number | null;
    line_type?: 'catalog' | 'custom' | 'item';
    name?: string;
    description?: string | null;
    unit?: string | null;
    unit_price?: number;
    tax_rate?: number;
    quantity: number;
    discount_percent: number;
    image_id?: number | null;
    image_url?: string | null;
};

/**
 * Saved lines back into form lines: an Items line gathers its sub-lines; a
 * typed line keeps what was typed; a catalog line keeps only its product,
 * quantity and discount (the catalog decides the rest).
 */
export function formLinesFromSaved(
    items: SavedQuotationLine[],
    groupKey: (groupId: number | null | undefined) => string,
): QuotationFormItem[] {
    return items
        .filter((item) => item.parent_id == null)
        .map((item): QuotationFormItem => {
            const common = {
                quantity: item.quantity,
                group_key: groupKey(item.group_id),
                discount_percent: item.discount_percent,
                image_id: item.image_id ?? null,
                image_url: item.image_url ?? null,
            };

            if (item.line_type === 'item') {
                return {
                    ...itemLineFromSaved(item, items),
                    ...common,
                };
            }

            if (item.line_type === 'custom') {
                return {
                    line_type: 'custom',
                    product_id: '',
                    ...common,
                    name: item.name ?? '',
                    description: item.description ?? '',
                    unit: item.unit ?? '',
                    unit_price: item.unit_price ?? '',
                    tax_rate: item.tax_rate ?? 0,
                };
            }

            return {
                line_type: 'catalog',
                product_id: item.product_id ?? '',
                ...common,
            };
        });
}

export const emptyCustomItem = (): QuotationFormItem => ({
    line_type: 'custom',
    product_id: '',
    quantity: 1,
    discount_percent: 0,
    name: '',
    description: '',
    unit: 'nos',
    unit_price: '',
    tax_rate: 0,
});

/** Discount limit for a custom line (the server enforces the same). */
const CUSTOM_DISCOUNT_CAP = 100;

/**
 * Price, tax and discount cap used for the live preview of one line.
 * The server recomputes every amount on save.
 */
function linePricing(
    item: QuotationFormItem,
    product: QuotationProduct | undefined,
    maxDiscountPercent: number,
): { price: number; taxRate: number; cap: number } | null {
    if (item.line_type === 'custom') {
        return {
            price: Math.max(0, Number(item.unit_price) || 0),
            taxRate: Math.max(0, Number(item.tax_rate) || 0),
            cap: CUSTOM_DISCOUNT_CAP,
        };
    }

    if (item.line_type === 'item') {
        return {
            price: Math.max(0, Number(item.unit_price) || 0),
            taxRate: Math.max(0, Number(item.tax_rate) || 0),
            cap: itemDiscountCap(item),
        };
    }

    if (!product) {
        return null;
    }

    return {
        price: Number(product.unit_price),
        taxRate: Number(product.tax_rate),
        cap: Math.min(
            maxDiscountPercent,
            Number(product.max_discount_percent) || maxDiscountPercent,
        ),
    };
}

const emptyCharge = (): QuotationFormCharge => ({
    name: '',
    description: '',
    amount: 0,
    tax_treatment: 'non_taxable',
    tax_rate: 0,
});

export function QuotationForm({
    quotationId,
    customers,
    products,
    executives,
    defaults,
    maxDiscountPercent,
    canCreateCustomer,
    canGenerateLink,
    apiIntegrationEnabled = false,
    initial,
    company,
    quotationNumber,
    canImportLines = false,
    layouts,
    builtInLayout,
    currentLayout,
    canSaveDefaultTerms = false,
    from,
    canSaveToItems = false,
    requirement = null,
    openPaste = false,
    startLead = null,
    leadInfo = null,
    canSaveLead = false,
}: {
    /** Kept for the pages; saving goes to the draft once one exists (see savedIdRef). */
    mode: 'create' | 'edit';
    quotationId?: number;
    customers: QuotationCustomer[];
    products: QuotationProduct[];
    executives: QuotationExecutive[];
    defaults?: {
        issue_date: string;
        valid_until: string;
        assigned_to: number;
        currency: string;
        payment_terms?: string;
        delivery_terms?: string;
        warranty_terms?: string;
    };
    maxDiscountPercent: number;
    canCreateCustomer: boolean;
    canGenerateLink: boolean;
    apiIntegrationEnabled?: boolean;
    initial?: QuotationFormValues;
    /** Company and department shown in the live preview; no preview without it. */
    company?: QuotationDocumentCompany;
    /** Number of a saved draft, for the preview. */
    quotationNumber?: string;
    /** Import lines from a file or pasted rows (CSV import feature). */
    canImportLines?: boolean;
    /** The department's active layouts. */
    layouts?: QuotationLayoutChoices;
    builtInLayout?: QuotationLayoutDesign;
    /** Edit only: the layout snapshot the draft was saved with. */
    currentLayout?: QuotationLayoutDesign | null;
    /** "Save as my default" writes the terms to the quotation profile (P5). */
    canSaveDefaultTerms?: boolean;
    /** The "From" part this quotation prints (P5). */
    from?: QuotationFormFrom | null;
    /** "Save to Items for reuse" on a typed line. */
    canSaveToItems?: boolean;
    /** Edit only: the saved customer requirement and its points (P3.12). */
    requirement?: QuotationRequirement | null;
    /** Open Paste customer message at once (the dashboard's ?paste=1). */
    openPaste?: boolean;
    /** Create quotation from a lead: filled from it on arrival. */
    startLead?: QuotationStartLead | null;
    /** The lead a saved quotation belongs to, for the chip. */
    leadInfo?: RequirementLead | null;
    /** "Also save it as a lead" (leads.manage). */
    canSaveLead?: boolean;
}) {
    const [customerDialog, setCustomerDialog] = useState(false);
    const [selectedCustomerId, setSelectedCustomerId] = useState<number | ''>(
        initial?.customer_id ?? '',
    );
    const [currency, setCurrency] = useState(
        initial?.currency ?? defaults?.currency ?? 'USD',
    );

    const form = useForm<QuotationFormValues>(
        initial
            ? // A new quotation without a chosen layout starts on the default.
              { layout_id: layouts?.default_id ?? '', ...initial }
            : {
                  title: '',
                  customer_id: '',
                  assigned_to: defaults?.assigned_to ?? '',
                  currency: defaults?.currency ?? 'USD',
                  issue_date:
                      defaults?.issue_date ??
                      new Date().toISOString().slice(0, 10),
                  valid_until:
                      defaults?.valid_until ??
                      new Date(Date.now() + 14 * 86400000)
                          .toISOString()
                          .slice(0, 10),
                  notes: '',
                  terms: '',
                  payment_terms: defaults?.payment_terms ?? '',
                  delivery_terms: defaults?.delivery_terms ?? '',
                  warranty_terms: defaults?.warranty_terms ?? '',
                  items: [emptyItem()],
                  additional_charges: [],
                  groups: [],
                  layout_id: layouts?.default_id ?? '',
              },
    );

    // "Edit for this quotation" (P3): what the From details print as, with
    // this quotation's own changes laid over what the server sent.
    const [fromDialogOpen, setFromDialogOpen] = useState(false);
    const fromEditedHere = form.data.from_reset
        ? false
        : form.data.from_details
          ? true
          : (from?.edited_here ?? false);
    const fromFields: FromFields =
        (form.data.from_reset ? from?.profile : form.data.from_details) ??
        from?.editable ??
        emptyFromFields();
    const shownFrom = useMemo((): QuotationFormFrom | null => {
        const typed = form.data.from_reset
            ? from?.profile
            : form.data.from_details;

        if (!from || !typed || !from.fallback) {
            return from ?? null;
        }

        const text = (value: string) => value.trim();

        return {
            ...from,
            name: text(typed.display_name) || from.fallback.name,
            designation: text(typed.designation),
            email: text(typed.contact_email),
            phone: text(typed.phone),
            company_name:
                text(typed.company_name) || from.fallback.company_name,
            company_address:
                text(typed.company_address) || from.fallback.company_address,
            company_gst: text(typed.company_gst),
        };
    }, [from, form.data.from_details, form.data.from_reset]);

    const layoutOption = (layouts?.options ?? []).find(
        (option) => option.id === form.data.layout_id,
    );
    const keepsSavedLayout =
        currentLayout != null &&
        currentLayout.id === form.data.layout_id &&
        !form.data.refresh_layout;
    const activeLayout: QuotationLayoutDesign =
        form.data.layout_id === '' || form.data.layout_id === undefined
            ? (builtInLayout ?? DEFAULT_LAYOUT)
            : keepsSavedLayout
              ? currentLayout
              : (layoutOption?.design ?? currentLayout ?? DEFAULT_LAYOUT);
    const newerLayout =
        keepsSavedLayout &&
        layoutOption !== undefined &&
        layoutOption.version > currentLayout.version;

    const [customerOptions, setCustomerOptions] = useState(customers);
    const [productOptions, setProductOptions] = useState(products);

    // A new quotation starts on the first customer; that is not a choice
    // the salesman made, so a pasted message may replace it.
    const [customerPicked, setCustomerPicked] = useState(
        quotationId !== undefined,
    );
    const selectCustomer = (customer: QuotationCustomer) => {
        setSelectedCustomerId(customer.id);
        setCustomerPicked(true);
        form.setData('customer_id', customer.id);
    };

    useEffect(() => {
        const stop = router.on('flash', (event) => {
            const flash = (
                event as CustomEvent<{
                    flash?: { customer_created?: QuotationCustomer };
                }>
            ).detail?.flash;

            const created = flash?.customer_created;

            if (!created) {
                return;
            }

            setCustomerOptions((current) =>
                current.some((item) => item.id === created.id)
                    ? current
                    : [...current, created],
            );
            selectCustomer(created);
        });

        return () => {
            stop();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const productMap = useMemo(
        () => new Map(productOptions.map((product) => [product.id, product])),
        [productOptions],
    );
    // P3.4: "Quotation for {first line} and n more items", once a line is filled.
    const titleSuggestion = suggestTitle(
        form.data.items.map((item) =>
            item.line_type === 'catalog'
                ? item.product_id === ''
                    ? ''
                    : (productMap.get(Number(item.product_id))?.name ?? '')
                : (item.name ?? ''),
        ),
    );
    const [termsDialog, setTermsDialog] = useState(false);
    const [savingTerms, setSavingTerms] = useState(false);
    const saveDefaultTerms = async () => {
        setSavingTerms(true);

        try {
            const response = await fetch(
                '/sales-executive/quotation-profile/terms',
                {
                    method: 'PUT',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'Content-Type': 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                        'X-XSRF-TOKEN': xsrfToken(),
                    },
                    body: JSON.stringify({
                        default_payment_terms: form.data.payment_terms,
                        default_delivery_terms: form.data.delivery_terms,
                        default_warranty_terms: form.data.warranty_terms,
                        default_validity_days: (() => {
                            const days = daysBetween(
                                form.data.issue_date,
                                form.data.valid_until,
                            );

                            return days !== null &&
                                days >= 1 &&
                                days <= MAX_VALIDITY_DAYS
                                ? days
                                : null;
                        })(),
                    }),
                },
            );
            const body = (await response.json().catch(() => ({}))) as {
                message?: string;
            };

            if (!response.ok) {
                throw new Error(
                    body.message ?? 'Your default terms could not be saved.',
                );
            }

            toast.success(body.message ?? 'Saved as your default terms.');
            setTermsDialog(false);
        } catch (problem) {
            toast.error(
                problem instanceof Error
                    ? problem.message
                    : 'Your default terms could not be saved.',
            );
        } finally {
            setSavingTerms(false);
        }
    };
    const customerMap = useMemo(
        () =>
            new Map(customerOptions.map((customer) => [customer.id, customer])),
        [customerOptions],
    );

    const selectedCustomer =
        selectedCustomerId === ''
            ? undefined
            : customerMap.get(Number(selectedCustomerId));

    const totals = useMemo(() => {
        let subtotal = 0;
        let itemDiscount = 0;
        let itemTax = 0;
        let chargesTotal = 0;
        let chargesTax = 0;

        for (const item of form.data.items) {
            const product =
                item.product_id === ''
                    ? undefined
                    : productMap.get(Number(item.product_id));
            const pricing = linePricing(item, product, maxDiscountPercent);

            if (!pricing) {
                continue;
            }

            const { price, taxRate, cap } = pricing;
            const quantity = Math.max(0, Number(item.quantity) || 0);
            const discountPercent = Math.min(
                cap,
                Math.max(0, Number(item.discount_percent) || 0),
            );

            const lineSubtotal = price * quantity;
            const lineDiscount = lineSubtotal * (discountPercent / 100);
            const lineTax = (lineSubtotal - lineDiscount) * (taxRate / 100);

            subtotal += lineSubtotal;
            itemDiscount += lineDiscount;
            itemTax += lineTax;

            // Chosen optional extras count; included supply never does.
            if (item.line_type === 'item') {
                const extras = extrasAmounts(item);
                subtotal += extras.subtotal;
                itemTax += extras.tax;
            }
        }

        for (const charge of form.data.additional_charges) {
            const amount = Math.max(0, Number(charge.amount) || 0);
            chargesTotal += amount;

            if (charge.tax_treatment === 'taxable') {
                chargesTax += amount * ((Number(charge.tax_rate) || 0) / 100);
            }
        }

        return {
            subtotal,
            itemDiscount,
            itemTax,
            chargesTotal,
            chargesTax,
            tax: itemTax + chargesTax,
            total:
                subtotal - itemDiscount + itemTax + chargesTotal + chargesTax,
        };
    }, [
        form.data.items,
        form.data.additional_charges,
        productMap,
        maxDiscountPercent,
    ]);

    const setItem = (index: number, patch: Partial<QuotationFormItem>) => {
        form.setData(
            'items',
            form.data.items.map((item, itemIndex) =>
                itemIndex === index ? { ...item, ...patch } : item,
            ),
        );
    };

    const addItem = () => {
        form.setData('items', [
            ...form.data.items,
            emptyItem(productOptions[0]?.id ?? ''),
        ]);
    };

    const addCustomItem = () => {
        form.setData('items', [...form.data.items, emptyCustomItem()]);
    };

    // Items library (add item.md 7.1): the picked item fills a line with its
    // specs, included supply and optional extras.
    const [itemPickerOpen, setItemPickerOpen] = useState(false);
    const [itemPickError, setItemPickError] = useState<string | null>(null);
    const addLibraryItem = async (id: number) => {
        setItemPickError(null);

        try {
            const library = await fetchLibraryItem(id);
            // An empty starting line is replaced rather than left behind.
            form.setData('items', [
                ...form.data.items.filter((item) => !isBlankLine(item)),
                lineFromItem(library),
            ]);
            setItemPickerOpen(false);
        } catch (problem) {
            setItemPickError(
                problem instanceof Error
                    ? problem.message
                    : 'This item could not be added.',
            );
        }
    };

    // Import: the dialog returns the ticked rows, shown as "Add in one
    // click" chips. A chip becomes a normal line, fully editable.
    const [importOpen, setImportOpen] = useState(false);
    const [importChips, setImportChips] = useState<{
        source: string;
        total: number;
        lines: ImportedLine[];
    } | null>(null);
    const linesKept = form.data.items.filter((item) => !isBlankLine(item));
    const lineRoom = MAX_LINES - linesKept.length;

    const addImported = (lines: ImportedLine[]) => {
        const adding = lines.slice(0, Math.max(0, lineRoom));

        if (adding.length === 0) {
            return;
        }

        // An empty starting line is replaced rather than left behind.
        form.setData('items', [...linesKept, ...adding.map(importedToLine)]);
        setImportChips((current) =>
            current
                ? {
                      ...current,
                      lines: current.lines.filter(
                          (line) => !adding.includes(line),
                      ),
                  }
                : current,
        );
    };

    const removeItem = (index: number) => {
        form.setData(
            'items',
            form.data.items.filter((_, itemIndex) => itemIndex !== index),
        );
    };

    // Customer requirement (P3.12) and Paste customer message (P3.16): the
    // server reads the text into points; the checklist follows the lines.
    const [pasteOpen, setPasteOpen] = useState(openPaste);
    const [requirementPoints, setRequirementPoints] = useState<
        RequirementPoint[]
    >(requirement?.points ?? []);
    const [requirementBusy, setRequirementBusy] = useState(false);
    const startLine = useRef(JSON.stringify(initial?.items?.[0] ?? null));
    const requirementLines = useMemo(
        (): RequirementLine[] =>
            form.data.items.map((item) => ({
                name:
                    item.line_type === 'catalog'
                        ? item.product_id === ''
                            ? ''
                            : (productMap.get(Number(item.product_id))?.name ??
                              '')
                        : (item.name ?? ''),
                quantity: item.quantity,
                product_id:
                    item.line_type === 'catalog' ? item.product_id : null,
                item_id:
                    item.line_type === 'item' ? (item.item_id ?? null) : null,
                item_category: item.item_category ?? null,
                spec_rows: item.spec_rows,
            })),
        [form.data.items, productMap],
    );
    const requirementCheck = useMemo(
        () => checkRequirement(requirementPoints, requirementLines),
        [requirementPoints, requirementLines],
    );
    const lineLabel = (index: number) => `Line ${index + 1}`;
    const jumpToLine = (index: number) => {
        const line =
            document.getElementById('quotation-lines')?.children[index];

        if (line instanceof HTMLElement) {
            line.scrollIntoView({ behavior: 'smooth', block: 'center' });
            line.querySelector<HTMLElement>(
                'input, select, textarea, button',
            )?.focus({ preventScroll: true });
        }
    };
    const jumpTo = (target: NonNullable<QuotationCheck['target']>) => {
        if (typeof target !== 'string') {
            jumpToLine(target.line);

            return;
        }

        const element = document.getElementById(target);
        element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        (element?.matches('input, select, textarea, button')
            ? element
            : element?.querySelector<HTMLElement>(
                  'input, select, textarea, button',
              )
        )?.focus({ preventScroll: true });
    };

    // The untouched starting line of a new quotation is replaced, not kept.
    const isStartLine = (item: QuotationFormItem, all: QuotationFormItem[]) =>
        quotationId === undefined &&
        all.length === 1 &&
        item.line_type === 'catalog' &&
        JSON.stringify(item) === startLine.current;

    const rememberedPrice = async (name: string): Promise<number | null> => {
        if (name.trim().length < 3) {
            return null;
        }

        const params = new URLSearchParams({ name: name.trim().slice(0, 150) });

        if (form.data.customer_id !== '') {
            params.set('customer_id', String(form.data.customer_id));
        }

        try {
            const response = await fetch(
                `/sales-executive/quotations/price-memory?${params}`,
                {
                    credentials: 'same-origin',
                    headers: { Accept: 'application/json' },
                },
            );

            if (!response.ok) {
                return null;
            }

            const body = (await response.json()) as {
                memory: { unit_price: number; currency: string | null } | null;
            };

            return body.memory &&
                (body.memory.currency ?? currency) === currency
                ? body.memory.unit_price
                : null;
        } catch {
            return null;
        }
    };

    // One line per point: the item it names, the catalog product, or a
    // typed line priced from memory when the name was quoted before.
    const lineForPoint = async (
        point: RequirementPoint,
        quantity: number,
    ): Promise<QuotationFormItem> => {
        if (point.item) {
            try {
                return {
                    ...lineFromItem(await fetchLibraryItem(point.item.id)),
                    quantity,
                };
            } catch {
                // The item was archived since: a typed line instead.
            }
        }

        if (point.product && productMap.has(point.product.id)) {
            return { ...emptyItem(point.product.id), quantity };
        }

        const price = await rememberedPrice(point.label);

        return {
            ...emptyCustomItem(),
            name: point.label.slice(0, 160),
            quantity,
            ...(price !== null ? { unit_price: price } : {}),
        };
    };

    const fetchCustomer = async (
        id: number,
    ): Promise<QuotationCustomer | undefined> => {
        try {
            const response = await fetch(
                `/sales-executive/customers/${id}/json`,
                {
                    credentials: 'same-origin',
                    headers: { Accept: 'application/json' },
                },
            );

            return response.ok
                ? ((await response.json()) as { data: QuotationCustomer }).data
                : undefined;
        } catch {
            return undefined;
        }
    };

    const fillFromMessage = async (fill: MessageFill & { leadId?: number }) => {
        const kept = form.data.items.filter(
            (item) => !isBlankLine(item) && !isStartLine(item, form.data.items),
        );
        const room = Math.max(0, MAX_LINES - kept.length);
        const chosen = fill.points.slice(0, room);
        const lines = await Promise.all(
            chosen.map(({ point, quantity }) => lineForPoint(point, quantity)),
        );
        const customer =
            fill.useCustomer && fill.reading.customer
                ? (customerMap.get(fill.reading.customer.id) ??
                  (await fetchCustomer(fill.reading.customer.id)))
                : undefined;

        form.setData((data) => {
            const keep = data.items.filter(
                (item) => !isBlankLine(item) && !isStartLine(item, data.items),
            );
            const items = [...keep, ...lines].slice(0, MAX_LINES);

            return {
                ...data,
                items: items.length > 0 ? items : data.items,
                requirement_text: fill.text,
                requirement_source: fill.leadId ? 'lead' : 'pasted',
                ...(fill.leadId ? { lead_id: fill.leadId } : {}),
                ...(fill.saveAsLead && !fill.leadId
                    ? { save_as_lead: true, lead_source: fill.leadSource }
                    : {}),
                ...(customer ? { customer_id: customer.id } : {}),
            };
        });

        if (customer) {
            setCustomerOptions((current) =>
                current.some((existing) => existing.id === customer.id)
                    ? current
                    : [...current, customer],
            );
            setSelectedCustomerId(customer.id);
            setCustomerPicked(true);
        }

        setRequirementPoints(fill.reading.points);
        toast.success(
            [
                lines.length > 0
                    ? `Added ${lines.length} line${lines.length === 1 ? '' : 's'} from the ${fill.leadId ? 'lead' : 'message'}.`
                    : 'The message is kept as the customer requirement.',
                fill.points.length > chosen.length
                    ? `${fill.points.length - chosen.length} did not fit: a quotation holds at most 50 lines.`
                    : '',
                customer ? `Customer set to ${customer.name}.` : '',
                lines.some(
                    (line) =>
                        line.line_type === 'custom' &&
                        (line.unit_price === '' ||
                            line.unit_price === undefined),
                )
                    ? 'Typed lines need a price.'
                    : '',
            ]
                .filter(Boolean)
                .join(' '),
        );
    };

    const addPointLine = async (point: RequirementPoint) => {
        if (lineRoom <= 0) {
            toast.error('A quotation holds at most 50 lines.');

            return;
        }

        const line = await lineForPoint(point, point.quantity);
        form.setData((data) => ({
            ...data,
            items: [...data.items.filter((item) => !isBlankLine(item)), line],
        }));
        toast.success(
            `Added ${line.name || point.product?.name || point.label}.`,
        );
    };

    // Create quotation from a lead: customer, requirement and lines, once.
    const leadFilled = useRef(false);
    useEffect(() => {
        if (!startLead || leadFilled.current) {
            return;
        }

        leadFilled.current = true;
        void fillFromMessage({
            text: startLead.requirement,
            reading: {
                phone: null,
                email: null,
                customer: {
                    id: startLead.customer_id,
                    name: '',
                    company: null,
                    phone: null,
                    email: null,
                },
                points: startLead.points,
            },
            points: startLead.points.map((point) => ({
                point,
                quantity: point.quantity,
            })),
            useCustomer: true,
            saveAsLead: false,
            leadSource: startLead.source_label,
            leadId: startLead.id,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const saveTypedRequirement = async (text: string) => {
        form.setData((data) => ({
            ...data,
            requirement_text: text,
            requirement_source:
                text === ''
                    ? ''
                    : data.requirement_source
                      ? data.requirement_source
                      : 'typed',
        }));

        if (text === '') {
            setRequirementPoints([]);

            return;
        }

        setRequirementBusy(true);

        try {
            setRequirementPoints((await readCustomerMessage(text)).points);
        } catch (problem) {
            toast.error(
                problem instanceof Error
                    ? problem.message
                    : 'The requirement could not be read.',
            );
        } finally {
            setRequirementBusy(false);
        }
    };

    // Checks (P3.11): what the server will refuse, what sending needs, and
    // warnings that never block. Each links to its field.
    const checks = useMemo((): QuotationCheck[] => {
        const list: QuotationCheck[] = [];

        if (form.data.customer_id === '') {
            list.push({
                level: 'block',
                text: 'Choose the customer.',
                target: 'quotation-customer',
            });
        }

        const used = form.data.items
            .map((item, index) => ({ item, index }))
            .filter(({ item }) => !isBlankLine(item));

        if (used.length === 0) {
            list.push({
                level: 'block',
                text: 'Add at least one item line.',
                target: 'quotation-lines',
            });
        }

        const seen = new Map<string, number>();

        for (const { item, index } of used) {
            const product =
                item.product_id === ''
                    ? undefined
                    : productMap.get(Number(item.product_id));
            const label = `Line ${index + 1}`;
            const target = { line: index };
            const pricing = linePricing(item, product, maxDiscountPercent);
            const quantity = Number(item.quantity);
            const discount = Number(item.discount_percent) || 0;

            if (item.line_type === 'catalog' && !product) {
                list.push({
                    level: 'block',
                    text: `${label}: choose a product.`,
                    target,
                });
            }

            if (
                item.line_type !== 'catalog' &&
                (item.name ?? '').trim() === ''
            ) {
                list.push({
                    level: 'block',
                    text: `${label} needs a name.`,
                    target,
                });
            }

            if (!Number.isInteger(quantity) || quantity < 1) {
                list.push({
                    level: 'block',
                    text: `${label} needs a whole quantity of 1 or more.`,
                    target,
                });
            }

            if (
                item.line_type === 'catalog' &&
                product &&
                (product.currency || currency) !== currency
            ) {
                list.push({
                    level: 'block',
                    text: `${label} is priced in ${product.currency}, but this quotation is in ${currency}.`,
                    target,
                });
            }

            if (pricing && discount > pricing.cap) {
                list.push({
                    level: 'block',
                    text: `${label}: the discount is above its limit of ${pricing.cap}%.`,
                    target,
                });
            } else if (discount >= 100) {
                list.push({
                    level: 'warn',
                    text: `${label} has a 100% discount.`,
                    target,
                });
            }

            if (pricing && pricing.price <= 0) {
                list.push({
                    level: 'warn',
                    text: `${label} has no price yet.`,
                    target,
                });
            }

            const emptySpecs = (item.spec_rows ?? []).filter(
                (row) =>
                    row.name.trim() !== '' &&
                    row.is_printed &&
                    String(row.value ?? '').trim() === '',
            ).length;

            if (emptySpecs > 0) {
                list.push({
                    level: 'warn',
                    text: `${label}: ${emptySpecs} printed spec value${emptySpecs === 1 ? ' is' : 's are'} empty.`,
                    target,
                });
            }

            const key = JSON.stringify([
                item.line_type,
                item.product_id,
                item.item_id ?? null,
                (item.name ?? '').trim().toLowerCase(),
                Number(item.unit_price) || 0,
                item.spec_rows ?? [],
            ]);
            const twin = seen.get(key);

            if (twin === undefined) {
                seen.set(key, index);
            } else {
                list.push({
                    level: 'warn',
                    text: `Lines ${twin + 1} and ${index + 1} look identical.`,
                    target,
                });
            }
        }

        if (selectedCustomer) {
            const email = (selectedCustomer.email ?? '').trim();
            const phoneDigits = (selectedCustomer.phone ?? '').replace(
                /\D/g,
                '',
            ).length;

            if (email === '') {
                list.push({
                    level: 'send',
                    text: `${selectedCustomer.name} has no email: add one to send the quotation by email.`,
                    target: 'quotation-customer',
                });
            } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                list.push({
                    level: 'send',
                    text: `${selectedCustomer.name}'s email does not look valid.`,
                    target: 'quotation-customer',
                });
            }

            if (phoneDigits < 7 || phoneDigits > 15) {
                list.push({
                    level: 'warn',
                    text: `${selectedCustomer.name} has no phone of 7 to 15 digits.`,
                    target: 'quotation-customer',
                });
            }
        }

        if (shownFrom) {
            const missing = [
                shownFrom.company_name.trim() === '' ? 'company name' : '',
                shownFrom.name.trim() === '' ? 'your name' : '',
                shownFrom.email.trim() === '' ? 'email' : '',
            ].filter(Boolean);

            if (missing.length > 0) {
                list.push({
                    level: 'warn',
                    text: `Your quotation profile has no ${missing.join(', ')}, so the header may print blank.`,
                    target: 'quotation-from',
                });
            }
        }

        const missingPoints = requirementCheck.results.filter(
            (result) => result.status === 'missing',
        ).length;
        const differentPoints = requirementCheck.results.filter(
            (result) => result.status === 'check',
        ).length;

        if (missingPoints > 0) {
            list.push({
                level: 'warn',
                text: `${missingPoints} requirement point${missingPoints === 1 ? ' is' : 's are'} not on the quotation yet.`,
                target: 'customer-requirement',
            });
        }

        if (differentPoints > 0) {
            list.push({
                level: 'warn',
                text: `${differentPoints} requirement point${differentPoints === 1 ? ' differs' : 's differ'} from what the customer asked.`,
                target: 'customer-requirement',
            });
        }

        return list;
    }, [
        form.data.customer_id,
        form.data.items,
        productMap,
        maxDiscountPercent,
        currency,
        selectedCustomer,
        shownFrom,
        requirementCheck,
    ]);

    // Price memory (P3.7): the last price quoted for a typed line of this
    // name, this customer's quotations first. Looked up once per name.
    type PriceMemory = {
        unit_price: number;
        currency: string | null;
        number: string;
        issue_date: string;
        same_customer: boolean;
    };
    const [priceMemory, setPriceMemory] = useState<
        Record<string, PriceMemory | null>
    >({});
    const memoryKey = (name: string) =>
        `${form.data.customer_id}|${name.trim().toLowerCase()}`;
    const typedNames = form.data.items
        .filter((item) => item.line_type === 'custom')
        .map((item) => (item.name ?? '').trim())
        .filter((name) => name.length >= 3);
    const missingMemory = [...new Set(typedNames)].filter(
        (name) => !(memoryKey(name) in priceMemory),
    );
    const missingMemoryKey = missingMemory.join('\u0000');

    useEffect(() => {
        if (missingMemory.length === 0) {
            return;
        }

        const timer = window.setTimeout(() => {
            for (const name of missingMemory.slice(0, 10)) {
                const key = memoryKey(name);
                const params = new URLSearchParams({ name });
                if (form.data.customer_id !== '') {
                    params.set('customer_id', String(form.data.customer_id));
                }
                if (savedIdRef.current) {
                    params.set('except', String(savedIdRef.current));
                }

                void fetch(
                    `/sales-executive/quotations/price-memory?${params}`,
                    {
                        credentials: 'same-origin',
                        headers: { Accept: 'application/json' },
                    },
                )
                    .then((response) => (response.ok ? response.json() : null))
                    .then((body: { memory?: PriceMemory | null } | null) =>
                        setPriceMemory((current) => ({
                            ...current,
                            [key]: body?.memory ?? null,
                        })),
                    )
                    .catch(() => undefined);
            }
        }, 700);

        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [missingMemoryKey, form.data.customer_id]);

    const priceHint = (index: number, item: QuotationFormItem) => {
        if (item.line_type !== 'custom') {
            return null;
        }

        const name = (item.name ?? '').trim();
        const memory = name.length >= 3 ? priceMemory[memoryKey(name)] : null;

        if (!memory || Number(item.unit_price) === memory.unit_price) {
            return null;
        }

        return (
            <span className="flex flex-wrap items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs text-blue-800">
                Last quoted{' '}
                {money(memory.unit_price, memory.currency ?? currency)}{' '}
                {memory.same_customer ? 'to this customer' : ''} on{' '}
                {memory.number}
                <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() =>
                        setItem(index, { unit_price: memory.unit_price })
                    }
                >
                    Use this price
                </button>
            </span>
        );
    };

    // Repeat past items (P3.6): add the lines of an earlier quotation of the
    // department, at the prices quoted then. Catalog lines take today's
    // catalog price on save; the server recalculates everything.
    type RepeatSource = {
        id: number;
        number: string;
        title: string | null;
        customer: string | null;
        customer_id: number | null;
        same_customer: boolean;
        issue_date: string;
        status_label: string;
        line_count: number;
        total: number;
        currency: string;
    };
    const [repeatOpen, setRepeatOpen] = useState(false);
    const [repeatSearch, setRepeatSearch] = useState('');
    const [repeatSources, setRepeatSources] = useState<RepeatSource[] | null>(
        null,
    );
    const [repeatBusy, setRepeatBusy] = useState(false);

    useEffect(() => {
        if (!repeatOpen) {
            return;
        }

        const timer = window.setTimeout(() => {
            const params = new URLSearchParams();
            if (repeatSearch.trim()) {
                params.set('search', repeatSearch.trim());
            }
            if (form.data.customer_id !== '') {
                params.set('customer_id', String(form.data.customer_id));
            }
            if (savedIdRef.current) {
                params.set('except', String(savedIdRef.current));
            }

            void fetch(`/sales-executive/quotations/repeat-sources?${params}`, {
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
            })
                .then((response) => (response.ok ? response.json() : null))
                .then((body: { quotations?: RepeatSource[] } | null) =>
                    setRepeatSources(body?.quotations ?? []),
                )
                .catch(() => setRepeatSources([]));
        }, 250);

        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [repeatOpen, repeatSearch]);

    const repeatFrom = async (source: RepeatSource) => {
        setRepeatBusy(true);

        try {
            const response = await fetch(
                `/sales-executive/quotations/${source.id}/repeat-lines`,
                {
                    credentials: 'same-origin',
                    headers: { Accept: 'application/json' },
                },
            );

            if (!response.ok) {
                throw new Error('The lines could not be loaded.');
            }

            const body = (await response.json()) as {
                number: string;
                customer_id: number | null;
                items: SavedQuotationLine[];
                dropped: number;
            };
            const lines = formLinesFromSaved(body.items, () => '');
            const room = Math.max(0, lineRoom);
            const adding = lines.slice(0, room);
            const customer =
                form.data.customer_id === '' && body.customer_id
                    ? customerMap.get(body.customer_id)
                    : undefined;

            form.setData((data) => ({
                ...data,
                items: [
                    ...data.items.filter((item) => !isBlankLine(item)),
                    ...adding,
                ],
                ...(customer ? { customer_id: customer.id } : {}),
            }));
            if (customer) {
                setSelectedCustomerId(customer.id);
            }
            setRepeatOpen(false);
            toast.success(
                [
                    `Added ${adding.length} line${adding.length === 1 ? '' : 's'} from ${body.number}. Check the prices are still right.`,
                    lines.length > adding.length
                        ? `${lines.length - adding.length} did not fit: a quotation holds at most 50 lines.`
                        : '',
                    body.dropped > 0
                        ? `${body.dropped} catalog line${body.dropped === 1 ? ' was' : 's were'} left out: no longer in the catalog.`
                        : '',
                    customer ? `Customer set to ${customer.name}.` : '',
                ]
                    .filter(Boolean)
                    .join(' '),
            );
        } catch (problem) {
            toast.error(
                problem instanceof Error
                    ? problem.message
                    : 'The lines could not be loaded.',
            );
        } finally {
            setRepeatBusy(false);
        }
    };

    // Line tools (P3.7): move, duplicate, and Save to Items / Open in Items.
    const moveItem = (index: number, step: -1 | 1) => {
        const target = index + step;

        if (target < 0 || target >= form.data.items.length) {
            return;
        }

        const items = [...form.data.items];
        [items[index], items[target]] = [items[target], items[index]];
        form.setData('items', items);
    };

    const duplicateItem = (index: number) => {
        if (form.data.items.length >= MAX_LINES) {
            toast.error('A quotation holds at most 50 lines.');

            return;
        }

        const items = [...form.data.items];
        items.splice(index + 1, 0, structuredClone(form.data.items[index]));
        form.setData('items', items);
    };

    const [savingToItems, setSavingToItems] = useState<number | null>(null);
    const saveLineToItems = async (index: number) => {
        const line = form.data.items[index];
        setSavingToItems(index);

        try {
            const response = await fetch('/sales-executive/items/from-line', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    'X-XSRF-TOKEN': xsrfToken(),
                },
                body: JSON.stringify({
                    name: line.name ?? '',
                    unit: line.unit ?? '',
                    price: Number(line.unit_price) || 0,
                    tax_rate: Number(line.tax_rate) || 0,
                    description: line.description ?? '',
                }),
            });
            const body = (await response.json().catch(() => ({}))) as {
                message?: string;
                errors?: Record<string, string[]>;
                item?: LibraryItem;
            };

            if (!response.ok || !body.item) {
                throw new Error(
                    Object.values(body.errors ?? {})[0]?.[0] ??
                        body.message ??
                        'The line could not be saved to Items.',
                );
            }

            // The line becomes an Items line; what was typed on it stays.
            setItem(index, {
                ...lineFromItem(body.item),
                quantity: line.quantity,
                discount_percent: line.discount_percent,
                group_key: line.group_key,
                image_id: line.image_id ?? null,
                image_url: line.image_url ?? null,
            });
            toast.success(body.message ?? 'Saved to Items.');
        } catch (problem) {
            toast.error(
                problem instanceof Error
                    ? problem.message
                    : 'The line could not be saved to Items.',
            );
        } finally {
            setSavingToItems(null);
        }
    };

    const lineTools = (index: number, item: QuotationFormItem) => (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-slate-600 hover:text-slate-900"
                    aria-label={`Tools for line ${index + 1}`}
                    disabled={savingToItems === index}
                >
                    <MoreHorizontal className="size-4" />
                    {savingToItems === index ? 'Saving…' : 'Line tools'}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                className="border-slate-200 bg-white text-slate-800"
            >
                <DropdownMenuItem
                    disabled={index === 0}
                    onSelect={() => moveItem(index, -1)}
                >
                    <ArrowUp className="size-4" />
                    Move up
                </DropdownMenuItem>
                <DropdownMenuItem
                    disabled={index === form.data.items.length - 1}
                    onSelect={() => moveItem(index, 1)}
                >
                    <ArrowDown className="size-4" />
                    Move down
                </DropdownMenuItem>
                <DropdownMenuItem
                    disabled={form.data.items.length >= MAX_LINES}
                    onSelect={() => duplicateItem(index)}
                >
                    <Copy className="size-4" />
                    Duplicate
                </DropdownMenuItem>
                {item.line_type === 'item' && item.item_id ? (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem asChild>
                            <a
                                href={`/sales-executive/items/${item.item_id}/edit`}
                                target="_blank"
                                rel="noopener"
                            >
                                <ExternalLink className="size-4" />
                                Open in Items
                            </a>
                        </DropdownMenuItem>
                    </>
                ) : null}
                {item.line_type === 'custom' && canSaveToItems ? (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            disabled={!(item.name ?? '').trim()}
                            onSelect={() => void saveLineToItems(index)}
                        >
                            <Boxes className="size-4" />
                            Save to Items for reuse
                        </DropdownMenuItem>
                    </>
                ) : null}
            </DropdownMenuContent>
        </DropdownMenu>
    );

    // All lines (P3.6): one discount and/or GST on every line, each line
    // capped at its own limit. Catalog and fixed-price lines keep their GST.
    const [allLinesOpen, setAllLinesOpen] = useState(false);
    const [allDiscount, setAllDiscount] = useState('');
    const [allTax, setAllTax] = useState('');
    const applyAllLines = () => {
        const discount = allDiscount.trim() === '' ? null : Number(allDiscount);
        const tax = allTax.trim() === '' ? null : Number(allTax);

        if (
            (discount !== null &&
                (!Number.isFinite(discount) ||
                    discount < 0 ||
                    discount > 100)) ||
            (tax !== null && (!Number.isFinite(tax) || tax < 0 || tax > 100))
        ) {
            toast.error('Use numbers from 0 to 100.');

            return;
        }

        let capped = 0;
        let taxKept = 0;
        const items = form.data.items.map((item) => {
            if (isBlankLine(item)) {
                return item;
            }

            const product =
                item.product_id === ''
                    ? undefined
                    : productMap.get(Number(item.product_id));
            const pricing = linePricing(item, product, maxDiscountPercent);
            const next = { ...item };

            if (discount !== null) {
                const cap = pricing?.cap ?? 0;
                if (discount > cap) {
                    capped += 1;
                }
                next.discount_percent = Math.min(discount, cap);
            }

            if (tax !== null) {
                const fixedTax =
                    item.line_type === 'catalog' ||
                    (item.line_type === 'item' && item.fixed_price);
                if (fixedTax) {
                    taxKept += 1;
                } else {
                    next.tax_rate = tax;
                }
            }

            return next;
        });

        form.setData('items', items);
        setAllLinesOpen(false);
        toast.success(
            [
                'Set on all lines.',
                capped > 0
                    ? `${capped} line${capped === 1 ? ' was' : 's were'} capped at ${capped === 1 ? 'its' : 'their'} discount limit.`
                    : '',
                taxKept > 0
                    ? `${taxKept} catalog or fixed-price line${taxKept === 1 ? '' : 's'} kept ${taxKept === 1 ? 'its' : 'their'} own GST.`
                    : '',
            ]
                .filter(Boolean)
                .join(' '),
        );
    };

    const updateCharge = (
        index: number,
        patch: Partial<QuotationFormCharge>,
    ) => {
        form.setData(
            'additional_charges',
            form.data.additional_charges.map((charge, chargeIndex) =>
                chargeIndex === index ? { ...charge, ...patch } : charge,
            ),
        );
    };

    const addCharge = () => {
        form.setData('additional_charges', [
            ...form.data.additional_charges,
            emptyCharge(),
        ]);
    };

    const removeCharge = (index: number) => {
        form.setData(
            'additional_charges',
            form.data.additional_charges.filter(
                (_, chargeIndex) => chargeIndex !== index,
            ),
        );
    };

    // Auto-save: once the user has changed something and the quotation has
    // a customer and complete lines, save a draft 3 s after the last change.
    // The first auto-save creates the draft; later ones (and the buttons)
    // update that same draft, so a quotation is never created twice.
    const [savedId, setSavedId] = useState<number | undefined>(quotationId);
    const [autosaveNumber, setAutosaveNumber] = useState<string | undefined>();
    const savedIdRef = useRef<number | undefined>(quotationId);
    const [autosave, setAutosave] = useState<AutosaveStatus>({
        state: 'idle',
    });
    const inFlightRef = useRef<Promise<void> | null>(null);
    const lastSavedRef = useRef<string | null>(null);
    const [lastSavedPayload, setLastSavedPayload] = useState<string | null>(
        null,
    );
    const stoppedRef = useRef(false);
    const autosavePayload = JSON.stringify({ ...form.data, currency });
    const autosaveReady = isReadyToAutosave(form.data);

    const runAutosave = async (): Promise<void> => {
        if (inFlightRef.current) {
            await inFlightRef.current;
        }

        const payload = JSON.stringify({ ...form.data, currency });

        if (
            stoppedRef.current ||
            payload === lastSavedRef.current ||
            !isReadyToAutosave(form.data)
        ) {
            return;
        }

        const id = savedIdRef.current;
        setAutosave({ state: 'saving' });

        const request = (async () => {
            try {
                const response = await fetch(
                    id
                        ? `/sales-executive/quotations/${id}/autosave`
                        : '/sales-executive/quotations/autosave',
                    {
                        method: id ? 'PUT' : 'POST',
                        credentials: 'same-origin',
                        headers: {
                            Accept: 'application/json',
                            'Content-Type': 'application/json',
                            'X-Requested-With': 'XMLHttpRequest',
                            'X-XSRF-TOKEN': xsrfToken(),
                        },
                        body: payload,
                    },
                );
                const body = (await response.json().catch(() => ({}))) as {
                    id?: number;
                    number?: string;
                    saved_at?: string;
                    message?: string;
                    errors?: Record<string, string[]>;
                };

                if (response.ok && body.id) {
                    savedIdRef.current = body.id;
                    setSavedId(body.id);
                    lastSavedRef.current = payload;
                    setLastSavedPayload(payload);
                    setAutosaveNumber(body.number);
                    setAutosave({
                        state: 'saved',
                        number: body.number,
                        at: body.saved_at,
                    });

                    return;
                }

                if (response.status === 409) {
                    stoppedRef.current = true;
                    setAutosave({
                        state: 'stopped',
                        message:
                            body.message ??
                            'This quotation is no longer a draft, so it was not auto-saved.',
                    });

                    return;
                }

                const firstError = body.errors
                    ? Object.values(body.errors)[0]?.[0]
                    : undefined;
                setAutosave({
                    state: 'error',
                    message:
                        response.status === 422
                            ? (firstError ?? body.message)
                            : 'The server did not save it. It will try again after your next change.',
                });
            } catch {
                setAutosave({
                    state: 'error',
                    message:
                        'No connection. It will try again after your next change.',
                });
            }
        })();

        inFlightRef.current = request;
        await request;
        inFlightRef.current = null;
    };

    useEffect(() => {
        if (
            !form.isDirty ||
            form.processing ||
            stoppedRef.current ||
            !autosaveReady ||
            autosavePayload === lastSavedRef.current
        ) {
            return;
        }

        const timer = window.setTimeout(() => {
            void runAutosave();
        }, AUTOSAVE_DELAY_MS);

        return () => window.clearTimeout(timer);
        // runAutosave reads the latest form data itself.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autosavePayload, autosaveReady, form.isDirty, form.processing]);

    // Leave guard (P1): leaving with unsaved changes first auto-saves; when
    // the quotation cannot be saved yet, it asks before leaving. The browser
    // asks on reload or close.
    const leaveRef = useRef({
        pending: false,
        ready: false,
        save: runAutosave,
        saved: (): boolean => false,
        bypass: false,
    });
    useEffect(() => {
        leaveRef.current.pending =
            form.isDirty &&
            !stoppedRef.current &&
            autosavePayload !== lastSavedRef.current;
        leaveRef.current.ready = autosaveReady;
        leaveRef.current.save = runAutosave;
        leaveRef.current.saved = () => lastSavedRef.current === autosavePayload;
    });
    useEffect(() => {
        const stop = router.on('before', (event) => {
            const visit = event.detail.visit;
            const guard = leaveRef.current;

            if (
                guard.bypass ||
                visit.method !== 'get' ||
                visit.prefetch ||
                visit.async ||
                visit.only.length > 0 ||
                visit.url.pathname === window.location.pathname ||
                !guard.pending ||
                stoppedRef.current
            ) {
                return;
            }

            event.preventDefault();

            if (guard.ready) {
                void guard.save().finally(() => {
                    // Leave only once it is saved; otherwise ask.
                    if (
                        leaveRef.current.saved() ||
                        window.confirm(
                            'Your changes could not be saved. Leave and lose them?',
                        )
                    ) {
                        guard.bypass = true;
                        router.visit(visit.url.href);
                    }
                });

                return;
            }

            if (
                window.confirm(
                    'This quotation cannot be saved yet: it needs a customer and at least one complete item. Leave and lose these changes?',
                )
            ) {
                guard.bypass = true;
                router.visit(visit.url.href);
            }
        });
        const onUnload = (event: BeforeUnloadEvent) => {
            if (leaveRef.current.pending && !stoppedRef.current) {
                event.preventDefault();
            }
        };
        window.addEventListener('beforeunload', onUnload);

        return () => {
            stop();
            window.removeEventListener('beforeunload', onUnload);
        };
    }, []);

    const submit = async (options: {
        submit?: boolean;
        generateLink?: boolean;
    }) => {
        // Stop auto-saving and let a running auto-save finish first, so the
        // buttons update the auto-saved draft instead of creating another.
        stoppedRef.current = true;

        if (inFlightRef.current) {
            await inFlightRef.current;
        }

        form.transform((data) => ({
            ...data,
            currency: currency,
            submit: options.submit ?? false,
            generate_link: options.generateLink ?? false,
        }));

        const id = savedIdRef.current;
        const visitOptions = {
            onError: () => {
                // Validation failed: the user stays on the form, so resume.
                stoppedRef.current = false;
            },
        };

        if (!id) {
            form.post('/sales-executive/quotations', visitOptions);

            return;
        }

        form.put(`/sales-executive/quotations/${id}`, visitOptions);
    };

    // The live preview: the form as the shared document will print it. Lines
    // are ordered as the server stores them (each group's lines together, at
    // its first line), and amounts are the same browser estimate as above.
    const previewData = useMemo((): QuotationDocumentData => {
        const groupNames = new Map(
            (form.data.groups ?? []).map((group) => [group.key, group.name]),
        );
        const lines = form.data.items.flatMap((item, index) => {
            const product =
                item.product_id === ''
                    ? undefined
                    : productMap.get(Number(item.product_id));
            const pricing = linePricing(item, product, maxDiscountPercent);

            if (!pricing) {
                return [];
            }

            const custom = item.line_type === 'custom';
            const groupKey =
                item.group_key && groupNames.has(item.group_key)
                    ? item.group_key
                    : null;

            if (item.line_type === 'item') {
                const key = `line-${index}`;
                const quantity = Math.max(0, Number(item.quantity) || 0);
                const sub = (
                    entry: NonNullable<typeof item.extras>[number],
                    role: 'included' | 'optional',
                ) => {
                    const subQty = subQuantity(entry, quantity);
                    const price =
                        role === 'optional'
                            ? Math.max(0, Number(entry.unit_price) || 0)
                            : 0;
                    const tax =
                        role === 'optional' ? Number(entry.tax_rate) || 0 : 0;

                    return {
                        id: `${key}-${role}-${entry.name}`,
                        parent_id: key,
                        line_role: role,
                        is_chosen: role === 'included' || entry.chosen,
                        group_id: groupKey,
                        name: entry.name,
                        sku: null,
                        description: null,
                        specifications: null,
                        unit: entry.unit || null,
                        unit_price: price,
                        quantity: subQty,
                        discount_percent: 0,
                        tax_rate: tax,
                        line_total:
                            role === 'optional' && entry.chosen
                                ? price * subQty * (1 + tax / 100)
                                : 0,
                        image_url: null,
                    };
                };
                const mainTotal =
                    lineTotal(item, product, maxDiscountPercent) -
                    extrasAmounts(item).subtotal -
                    extrasAmounts(item).tax;

                return [
                    {
                        id: key,
                        parent_id: null,
                        line_role: 'main' as const,
                        spec_rows: item.spec_rows ?? [],
                        item_category:
                            item.line_type === 'item'
                                ? (item.item_category ?? null)
                                : null,
                        attach_datasheet:
                            item.line_type === 'item' &&
                            (item.attach_datasheet ?? false),
                        datasheet_urls: item.datasheet_urls ?? [],
                        group_id: groupKey,
                        name: (item.name ?? '').trim() || 'Untitled item',
                        sku: item.sku ?? null,
                        description: (item.description ?? '').trim() || null,
                        specifications: null,
                        unit: (item.unit ?? '').trim() || null,
                        unit_price: pricing.price,
                        quantity,
                        discount_percent: Math.min(
                            pricing.cap,
                            Math.max(0, Number(item.discount_percent) || 0),
                        ),
                        tax_rate: pricing.taxRate,
                        line_total: mainTotal,
                        image_url: item.image_url ?? null,
                    },
                    ...(item.included ?? []).map((entry) =>
                        sub(entry, 'included'),
                    ),
                    ...(item.extras ?? []).map((entry) =>
                        sub(entry, 'optional'),
                    ),
                ];
            }

            return [
                {
                    group_id: groupKey,
                    name: custom
                        ? (item.name ?? '').trim() || 'Untitled line'
                        : (product?.name ?? ''),
                    sku: custom ? null : (product?.sku ?? null),
                    description: custom
                        ? (item.description ?? '').trim() || null
                        : (product?.description ?? null),
                    specifications: custom
                        ? null
                        : (product?.specifications ?? null),
                    unit: custom
                        ? (item.unit ?? '').trim() || null
                        : (product?.unit ?? null),
                    unit_price: pricing.price,
                    quantity: Math.max(0, Number(item.quantity) || 0),
                    discount_percent: Math.min(
                        pricing.cap,
                        Math.max(0, Number(item.discount_percent) || 0),
                    ),
                    tax_rate: pricing.taxRate,
                    line_total: lineTotal(item, product, maxDiscountPercent),
                    image_url: item.image_url ?? null,
                },
            ];
        });

        const ordered: typeof lines = [];
        const placed = new Set<string>();

        for (const line of lines) {
            if (line.group_id === null) {
                ordered.push(line);
            } else if (!placed.has(line.group_id)) {
                placed.add(line.group_id);
                ordered.push(
                    ...lines.filter(
                        (other) => other.group_id === line.group_id,
                    ),
                );
            }
        }

        const customer = selectedCustomer;
        const executive = executives.find(
            (person) => person.id === Number(form.data.assigned_to),
        );

        return {
            number: quotationNumber ?? autosaveNumber ?? null,
            title: form.data.title.trim() || null,
            status_label: savedId ? 'Draft' : 'Draft (not saved yet)',
            currency,
            issue_date: form.data.issue_date,
            valid_until: form.data.valid_until || null,
            validity_days: form.data.valid_until
                ? daysBetween(form.data.issue_date, form.data.valid_until)
                : null,
            subtotal: totals.subtotal,
            discount_total: totals.itemDiscount,
            additional_charges_total: totals.chargesTotal,
            additional_tax_total: totals.chargesTax,
            tax_total: totals.tax,
            total: totals.total,
            notes: form.data.notes.trim() || null,
            terms: form.data.terms.trim() || null,
            payment_terms: form.data.payment_terms.trim() || null,
            delivery_terms: form.data.delivery_terms.trim() || null,
            warranty_terms: form.data.warranty_terms.trim() || null,
            sales_executive: executive?.name ?? null,
            customer: {
                name: customer?.name ?? null,
                company: customer?.company ?? null,
                contact_person: customer?.contact_person ?? null,
                email: customer?.email ?? null,
                phone: customer?.phone ?? null,
                billing_address: customer?.billing_address ?? null,
                tax_number: customer?.tax_number ?? null,
                country: customer?.country ?? null,
                state: customer?.state ?? null,
                city: customer?.city ?? null,
                postal_code: customer?.postal_code ?? null,
            },
            items: ordered,
            hide_images: form.data.hide_images ?? false,
            from: shownFrom
                ? {
                      ...shownFrom,
                      signature_url:
                          (form.data.signature_on ?? true) &&
                          sectionShown(activeLayout, 'signature')
                              ? shownFrom.profile_signature_url
                              : null,
                  }
                : null,
            show_comparison: form.data.show_comparison ?? false,
            layout: activeLayout,
            groups: [...placed].map((key) => ({
                id: key,
                name: groupNames.get(key) ?? '',
                image_url:
                    (form.data.groups ?? []).find((group) => group.key === key)
                        ?.image_url ?? null,
                subtotal: lines
                    .filter((line) => line.group_id === key)
                    .reduce((sum, line) => sum + line.line_total, 0),
            })),
            additional_charges: form.data.additional_charges
                .filter((charge) => charge.name.trim() !== '')
                .map((charge) => {
                    const amount = Math.max(0, Number(charge.amount) || 0);
                    const taxRate =
                        charge.tax_treatment === 'taxable'
                            ? Number(charge.tax_rate) || 0
                            : 0;

                    return {
                        name: charge.name.trim(),
                        description: charge.description.trim() || null,
                        amount,
                        tax_rate: taxRate,
                        line_total: amount + amount * (taxRate / 100),
                    };
                }),
        };
    }, [
        form.data,
        productMap,
        maxDiscountPercent,
        selectedCustomer,
        executives,
        quotationNumber,
        autosaveNumber,
        savedId,
        currency,
        totals,
        activeLayout,
        shownFrom,
    ]);

    const errors = form.errors as Record<string, string | undefined>;

    const groups = form.data.groups ?? [];

    const addGroup = () => {
        if (groups.length >= 20) {
            return;
        }

        const key = `new-${Date.now().toString(36)}`;
        form.setData('groups', [
            ...groups,
            { key, name: `Group ${groups.length + 1}` },
        ]);
    };

    const setGroupPicture = (key: string, picture: UploadedPicture | null) => {
        form.setData(
            'groups',
            groups.map((group) =>
                group.key === key
                    ? {
                          ...group,
                          image_id: picture?.id ?? null,
                          image_url: picture?.url ?? null,
                      }
                    : group,
            ),
        );
    };

    const linePicture = (index: number, item: QuotationFormItem) => (
        <PictureControl
            label={`line ${index + 1}`}
            imageUrl={item.image_url ?? null}
            error={errors[`items.${index}.image_id`]}
            onChange={(picture) =>
                setItem(index, {
                    image_id: picture?.id ?? null,
                    image_url: picture?.url ?? null,
                })
            }
        />
    );

    const renameGroup = (key: string, name: string) => {
        form.setData(
            'groups',
            groups.map((group) =>
                group.key === key ? { ...group, name } : group,
            ),
        );
    };

    /** Ungroup: the heading goes, its lines stay as ordinary lines. */
    const ungroup = (key: string) => {
        form.setData((data) => ({
            ...data,
            groups: (data.groups ?? []).filter((group) => group.key !== key),
            items: data.items.map((item) =>
                item.group_key === key ? { ...item, group_key: '' } : item,
            ),
        }));
    };

    const removeGroupWithLines = (key: string, name: string) => {
        const count = form.data.items.filter(
            (item) => item.group_key === key,
        ).length;

        if (
            count > 0 &&
            !window.confirm(
                `Remove the group "${name}" and its ${count} line${count === 1 ? '' : 's'}?`,
            )
        ) {
            return;
        }

        form.setData((data) => {
            const kept = data.items.filter((item) => item.group_key !== key);

            return {
                ...data,
                groups: (data.groups ?? []).filter(
                    (group) => group.key !== key,
                ),
                // A quotation needs at least one line.
                items: kept.length > 0 ? kept : [emptyCustomItem()],
            };
        });
    };

    const groupSubtotal = (key: string) =>
        form.data.items.reduce((sum, item) => {
            if (item.group_key !== key) {
                return sum;
            }

            const product =
                item.product_id === ''
                    ? undefined
                    : productMap.get(Number(item.product_id));

            return sum + lineTotal(item, product, maxDiscountPercent);
        }, 0);

    const hasPictures =
        form.data.items.some((item) => item.image_id) ||
        groups.some((group) => group.image_id);
    // A12: offered once two item lines share a category.
    const canCompare = (() => {
        const seen = new Set<string>();

        return form.data.items.some((item) => {
            const category =
                item.line_type === 'item' ? item.item_category : null;

            if (!category) {
                return false;
            }

            if (seen.has(category)) {
                return true;
            }

            seen.add(category);

            return false;
        });
    })();

    const groupPicker = (index: number, item: QuotationFormItem) =>
        groups.length > 0 ? (
            <LineGroupPicker
                index={index}
                value={item.group_key ?? ''}
                groups={groups}
                error={errors[`items.${index}.group_key`]}
                onChange={(groupKey) => setItem(index, { group_key: groupKey })}
            />
        ) : null;

    return (
        <div className="grid gap-4 xl:grid-cols-[1.65fr_1fr] xl:items-start">
            <div className="space-y-4">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Quotation details
                            </h2>
                            <p className="text-sm text-slate-500">
                                Title, customer, dates and assigned Sales
                                Executive.
                            </p>
                        </div>
                        {canCreateCustomer && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-slate-300"
                                onClick={() => setCustomerDialog(true)}
                            >
                                <UserPlus className="size-4" />
                                New customer
                            </Button>
                        )}
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                            <Label htmlFor="title">Quotation title</Label>
                            <Input
                                id="title"
                                value={form.data.title}
                                onChange={(event) =>
                                    form.setData('title', event.target.value)
                                }
                                className="mt-1 h-11 border-slate-300"
                                placeholder="e.g. Laser cutting system upgrade"
                                maxLength={120}
                                aria-invalid={Boolean(errors.title)}
                            />
                            {titleSuggestion &&
                                titleSuggestion !== form.data.title && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            form.setData(
                                                'title',
                                                titleSuggestion,
                                            )
                                        }
                                        className="mt-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-left text-xs font-medium text-blue-700 hover:bg-blue-100"
                                    >
                                        Use “{titleSuggestion}”
                                    </button>
                                )}
                            {errors.title && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.title}
                                </p>
                            )}
                        </div>

                        <div
                            id="quotation-customer"
                            className="scroll-mt-24 sm:col-span-2"
                        >
                            <CustomerSearchFields
                                selected={selectedCustomer}
                                canCreateCustomer={canCreateCustomer}
                                integrationEnabled={apiIntegrationEnabled}
                                onSelect={(customer) => {
                                    setCustomerOptions((current) =>
                                        current.some(
                                            (existing) =>
                                                existing.id === customer.id,
                                        )
                                            ? current
                                            : [...current, customer],
                                    );
                                    selectCustomer(customer);
                                }}
                                onClear={() => {
                                    setSelectedCustomerId('');
                                    form.setData('customer_id', '');
                                }}
                                onRequestCreate={() => setCustomerDialog(true)}
                                invalid={Boolean(errors.customer_id)}
                                error={errors.customer_id}
                            />
                        </div>

                        <div>
                            <Label htmlFor="issue_date">Issue date</Label>
                            <Input
                                id="issue_date"
                                type="date"
                                value={form.data.issue_date}
                                onChange={(event) => {
                                    const nextIssue = event.target.value;
                                    // Keep the same validity period when the issue date moves.
                                    const days = daysBetween(
                                        form.data.issue_date,
                                        form.data.valid_until,
                                    );
                                    form.setData((data) => ({
                                        ...data,
                                        issue_date: nextIssue,
                                        valid_until:
                                            days !== null &&
                                            days >= 1 &&
                                            nextIssue
                                                ? addDays(nextIssue, days)
                                                : data.valid_until,
                                    }));
                                }}
                                className="mt-1 h-11 border-slate-300"
                                aria-invalid={Boolean(errors.issue_date)}
                            />
                            {errors.issue_date && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.issue_date}
                                </p>
                            )}
                        </div>
                        <div>
                            <Label htmlFor="valid_until">
                                Valid until (optional)
                            </Label>
                            <Input
                                id="valid_until"
                                type="date"
                                value={form.data.valid_until}
                                onChange={(event) =>
                                    form.setData(
                                        'valid_until',
                                        event.target.value,
                                    )
                                }
                                className="mt-1 h-11 border-slate-300"
                                aria-invalid={Boolean(errors.valid_until)}
                            />
                            {errors.valid_until && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.valid_until}
                                </p>
                            )}
                        </div>
                        <ValidityField
                            issueDate={form.data.issue_date}
                            validUntil={form.data.valid_until}
                            onChange={(value) =>
                                form.setData('valid_until', value)
                            }
                        />
                        <div>
                            <Label htmlFor="assigned_to">
                                Assigned Sales Executive
                            </Label>
                            <Select
                                value={
                                    form.data.assigned_to === ''
                                        ? undefined
                                        : String(form.data.assigned_to)
                                }
                                onValueChange={(value) =>
                                    form.setData('assigned_to', Number(value))
                                }
                            >
                                <SelectTrigger
                                    id="assigned_to"
                                    className="mt-1 h-11 border-slate-300"
                                >
                                    <SelectValue placeholder="Select an executive" />
                                </SelectTrigger>
                                <SelectContent>
                                    {executives.map((executive) => (
                                        <SelectItem
                                            key={executive.id}
                                            value={String(executive.id)}
                                        >
                                            {executive.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {errors.assigned_to && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.assigned_to}
                                </p>
                            )}
                        </div>
                        <div>
                            <Label htmlFor="currency">Currency</Label>
                            <Select
                                value={currency}
                                onValueChange={(value) => {
                                    setCurrency(value);
                                    form.setData('currency', value);
                                }}
                            >
                                <SelectTrigger
                                    id="currency"
                                    className="mt-1 h-11 border-slate-300"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {CURRENCIES.map((code) => (
                                        <SelectItem key={code} value={code}>
                                            {code}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {errors.currency && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.currency}
                                </p>
                            )}
                        </div>
                        {layouts && (
                            <LayoutField
                                layouts={layouts}
                                value={form.data.layout_id ?? ''}
                                currentLayout={currentLayout ?? null}
                                newerVersion={newerLayout}
                                refreshing={form.data.refresh_layout ?? false}
                                error={errors.layout_id}
                                onChange={(value) =>
                                    form.setData((data) => ({
                                        ...data,
                                        layout_id: value,
                                        refresh_layout: false,
                                    }))
                                }
                                onRefresh={(refresh) =>
                                    form.setData('refresh_layout', refresh)
                                }
                            />
                        )}
                    </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Products &amp; services
                            </h2>
                            <p className="text-sm text-slate-500">
                                Catalog items keep their catalog price, tax and
                                discount limit. A custom line can be anything
                                you type: a bottle, a laptop, a service.
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-slate-300"
                                onClick={addItem}
                                disabled={
                                    form.data.items.length >= 50 ||
                                    productOptions.length === 0
                                }
                            >
                                <Plus className="size-4" />
                                Add catalog item
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-slate-300"
                                onClick={() => setItemPickerOpen(true)}
                                disabled={lineRoom <= 0}
                            >
                                <Boxes className="size-4" />
                                Add item
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-slate-300"
                                onClick={addCustomItem}
                                disabled={form.data.items.length >= 50}
                            >
                                <PenLine className="size-4" />
                                Add custom line
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-slate-300"
                                onClick={addGroup}
                                disabled={groups.length >= 20}
                            >
                                <FolderPlus className="size-4" />
                                Add group
                            </Button>
                            {canImportLines && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="border-slate-300"
                                    onClick={() => setImportOpen(true)}
                                >
                                    <FileUp className="size-4" />
                                    Import
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-slate-300"
                                onClick={() => {
                                    setRepeatSearch('');
                                    setRepeatSources(null);
                                    setRepeatOpen(true);
                                }}
                                disabled={lineRoom <= 0}
                            >
                                <History className="size-4" />
                                Repeat past items
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-slate-300"
                                onClick={() => {
                                    setAllDiscount('');
                                    setAllTax('');
                                    setAllLinesOpen(true);
                                }}
                                disabled={linesKept.length === 0}
                            >
                                <Percent className="size-4" />
                                All lines
                            </Button>
                        </div>
                    </div>
                    <Dialog open={repeatOpen} onOpenChange={setRepeatOpen}>
                        <DialogContent className="max-w-2xl border-slate-200 bg-white text-slate-900">
                            <DialogHeader>
                                <DialogTitle>
                                    Repeat items from a past quotation
                                </DialogTitle>
                                <DialogDescription className="text-slate-600">
                                    Adds its lines at the prices quoted then;
                                    catalog lines take today&apos;s catalog
                                    price. This customer&apos;s quotations come
                                    first.
                                </DialogDescription>
                            </DialogHeader>
                            <Input
                                aria-label="Search past quotations"
                                placeholder="Number, title or customer"
                                value={repeatSearch}
                                onChange={(event) =>
                                    setRepeatSearch(event.target.value)
                                }
                                className="h-10 border-slate-300 bg-white text-slate-900"
                            />
                            <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200">
                                {repeatSources === null ? (
                                    <p className="p-4 text-sm text-slate-500">
                                        Loading…
                                    </p>
                                ) : repeatSources.length === 0 ? (
                                    <p className="p-4 text-sm text-slate-500">
                                        No past quotations found.
                                    </p>
                                ) : (
                                    <ul className="divide-y divide-slate-100">
                                        {repeatSources.map((source) => (
                                            <li key={source.id}>
                                                <button
                                                    type="button"
                                                    disabled={repeatBusy}
                                                    onClick={() =>
                                                        void repeatFrom(source)
                                                    }
                                                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-slate-50 disabled:opacity-60"
                                                >
                                                    <span className="min-w-0">
                                                        <span className="font-medium text-slate-900">
                                                            {source.number}
                                                        </span>
                                                        {source.same_customer && (
                                                            <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                                                                This customer
                                                            </span>
                                                        )}
                                                        <span className="block truncate text-xs text-slate-500">
                                                            {[
                                                                source.title,
                                                                source.customer,
                                                                formatDate(
                                                                    source.issue_date,
                                                                ),
                                                                source.status_label,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(' · ')}
                                                        </span>
                                                    </span>
                                                    <span className="shrink-0 text-right text-xs text-slate-600">
                                                        {source.line_count}{' '}
                                                        {source.line_count === 1
                                                            ? 'line'
                                                            : 'lines'}
                                                        <span className="block font-medium text-slate-900">
                                                            {money(
                                                                source.total,
                                                                source.currency,
                                                            )}
                                                        </span>
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </DialogContent>
                    </Dialog>
                    <Dialog open={allLinesOpen} onOpenChange={setAllLinesOpen}>
                        <DialogContent className="border-slate-200 bg-white text-slate-900">
                            <DialogHeader>
                                <DialogTitle>Set for all lines</DialogTitle>
                                <DialogDescription className="text-slate-600">
                                    Leave a box empty to keep each line as it
                                    is. Catalog and fixed-price lines stay
                                    within their discount limit and keep their
                                    own GST.
                                </DialogDescription>
                            </DialogHeader>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <Label
                                        htmlFor="all-discount"
                                        className="text-slate-700"
                                    >
                                        Discount %
                                    </Label>
                                    <Input
                                        id="all-discount"
                                        type="number"
                                        min={0}
                                        max={100}
                                        step="0.01"
                                        value={allDiscount}
                                        onChange={(event) =>
                                            setAllDiscount(event.target.value)
                                        }
                                        className="mt-1 h-11 border-slate-300 bg-white text-slate-900"
                                    />
                                </div>
                                <div>
                                    <Label
                                        htmlFor="all-tax"
                                        className="text-slate-700"
                                    >
                                        GST %
                                    </Label>
                                    <Input
                                        id="all-tax"
                                        type="number"
                                        min={0}
                                        max={100}
                                        step="0.01"
                                        value={allTax}
                                        onChange={(event) =>
                                            setAllTax(event.target.value)
                                        }
                                        className="mt-1 h-11 border-slate-300 bg-white text-slate-900"
                                    />
                                </div>
                            </div>
                            <DialogFooter>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setAllLinesOpen(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="button"
                                    className="bg-blue-600 hover:bg-blue-700"
                                    disabled={
                                        allDiscount.trim() === '' &&
                                        allTax.trim() === ''
                                    }
                                    onClick={applyAllLines}
                                >
                                    Apply to all lines
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>

                    {importChips && (
                        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-medium text-slate-600">
                                    Add in one click · {importChips.source}
                                </p>
                                <div className="flex gap-1">
                                    {importChips.lines.length > 1 && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-8 border-slate-300"
                                            disabled={lineRoom <= 0}
                                            onClick={() =>
                                                addImported(importChips.lines)
                                            }
                                        >
                                            Add all {importChips.lines.length}
                                        </Button>
                                    )}
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-slate-600"
                                        onClick={() => setImportChips(null)}
                                    >
                                        Clear list
                                    </Button>
                                </div>
                            </div>
                            {importChips.lines.length === 0 ? (
                                <p className="mt-2 text-sm text-slate-600">
                                    All {importChips.total} items from{' '}
                                    {importChips.source} are on the quotation.
                                </p>
                            ) : (
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {importChips.lines.map((line, index) => (
                                        <button
                                            key={`${line.name}-${index}`}
                                            type="button"
                                            disabled={lineRoom <= 0}
                                            className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 hover:border-blue-500 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                                            title={
                                                line.line_type === 'catalog'
                                                    ? 'Catalog item: the catalog price is used'
                                                    : 'Custom line with the price from the file'
                                            }
                                            onClick={() => addImported([line])}
                                        >
                                            {line.quantity} × {line.name} ·{' '}
                                            {money(
                                                line.unit_price,
                                                line.line_type === 'catalog'
                                                    ? line.currency
                                                    : currency,
                                            )}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {lineRoom <= 0 && importChips.lines.length > 0 && (
                                <p className="mt-2 text-xs text-amber-700">
                                    The quotation already has {MAX_LINES} lines,
                                    the most it can hold.
                                </p>
                            )}
                        </div>
                    )}

                    <ItemPicker
                        open={itemPickerOpen}
                        onOpenChange={setItemPickerOpen}
                        title="Add an item"
                        description="Its specs, included supply and optional extras come with it. Search by name, model or spec, e.g. power >= 3 kw."
                        excludeId={null}
                        withProducts={false}
                        onPick={(hit) => addLibraryItem(hit.id)}
                    />
                    {itemPickError && (
                        <p className="mt-3 text-sm text-red-600">
                            {itemPickError}
                        </p>
                    )}

                    {canImportLines && (
                        <QuotationImportDialog
                            open={importOpen}
                            onOpenChange={setImportOpen}
                            room={lineRoom}
                            onReady={(lines, source) =>
                                setImportChips({
                                    source,
                                    total: lines.length,
                                    lines,
                                })
                            }
                        />
                    )}

                    {groups.length > 0 && (
                        <div className="mt-4 space-y-2 rounded-xl border border-blue-100 bg-blue-50/40 p-3">
                            <p className="text-xs text-slate-600">
                                A group prints as a heading with its lines under
                                it and a subtotal. Choose each line&apos;s group
                                on the line. Groups never change the total.
                            </p>
                            {groups.map((group, groupIndex) => {
                                const count = form.data.items.filter(
                                    (item) => item.group_key === group.key,
                                ).length;
                                const nameError =
                                    errors[`groups.${groupIndex}.name`];

                                return (
                                    <div
                                        key={group.key}
                                        className="flex flex-wrap items-center gap-2"
                                    >
                                        <Input
                                            value={group.name}
                                            maxLength={120}
                                            aria-label={`Group ${groupIndex + 1} name`}
                                            aria-invalid={Boolean(nameError)}
                                            onChange={(event) =>
                                                renameGroup(
                                                    group.key,
                                                    event.target.value,
                                                )
                                            }
                                            className="h-9 max-w-xs border-slate-300 bg-white"
                                        />
                                        <span className="text-xs text-slate-500">
                                            {count} line{count === 1 ? '' : 's'}{' '}
                                            · subtotal{' '}
                                            {money(
                                                groupSubtotal(group.key),
                                                currency,
                                            )}
                                            {count === 0 &&
                                                ' · empty groups are not saved'}
                                        </span>
                                        <PictureControl
                                            label={`group ${group.name || groupIndex + 1}`}
                                            imageUrl={group.image_url ?? null}
                                            error={
                                                errors[
                                                    `groups.${groupIndex}.image_id`
                                                ]
                                            }
                                            onChange={(picture) =>
                                                setGroupPicture(
                                                    group.key,
                                                    picture,
                                                )
                                            }
                                        />
                                        <div className="ml-auto flex gap-1">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-8 text-slate-600"
                                                onClick={() =>
                                                    ungroup(group.key)
                                                }
                                            >
                                                Ungroup
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-8 text-red-600 hover:text-red-700"
                                                onClick={() =>
                                                    removeGroupWithLines(
                                                        group.key,
                                                        group.name,
                                                    )
                                                }
                                            >
                                                Remove group and its lines
                                            </Button>
                                        </div>
                                        {nameError && (
                                            <p className="w-full text-sm text-red-600">
                                                {nameError}
                                            </p>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {from && shownFrom && (
                        <div
                            id="quotation-from"
                            className="mt-3 scroll-mt-24 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        >
                            <p className="font-medium text-slate-800">
                                From: {shownFrom.name || 'No name set'}
                                {shownFrom.designation
                                    ? ` · ${shownFrom.designation}`
                                    : ''}
                                {fromEditedHere && (
                                    <span className="ml-2 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-normal text-amber-800">
                                        Edited for this quotation
                                    </span>
                                )}
                            </p>
                            <p className="text-xs text-slate-500">
                                {[
                                    shownFrom.company_name,
                                    shownFrom.email,
                                    shownFrom.phone,
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}{' '}
                                ·{' '}
                                <Link
                                    href="/sales-executive/quotation-profile"
                                    className="text-blue-700 underline"
                                >
                                    Quotation profile
                                </Link>
                                {from.editable && (
                                    <>
                                        {' '}
                                        ·{' '}
                                        <button
                                            type="button"
                                            className="text-blue-700 underline"
                                            onClick={() =>
                                                setFromDialogOpen(true)
                                            }
                                        >
                                            Edit for this quotation
                                        </button>
                                    </>
                                )}
                            </p>
                            {fromDialogOpen && (
                                <FromDetailsDialog
                                    open
                                    onOpenChange={setFromDialogOpen}
                                    initial={fromFields}
                                    editedHere={fromEditedHere}
                                    onSave={(values) => {
                                        form.setData((data) => ({
                                            ...data,
                                            from_details: values,
                                            from_reset: false,
                                        }));
                                        setFromDialogOpen(false);
                                    }}
                                    onReset={() => {
                                        form.setData((data) => ({
                                            ...data,
                                            from_details: null,
                                            from_reset: true,
                                        }));
                                        setFromDialogOpen(false);
                                    }}
                                />
                            )}
                            {sectionShown(activeLayout, 'signature') &&
                                (from.profile_signature_url ? (
                                    <label className="mt-2 flex items-center gap-2 text-slate-700">
                                        <Checkbox
                                            checked={
                                                form.data.signature_on ?? true
                                            }
                                            onCheckedChange={(value) =>
                                                form.setData(
                                                    'signature_on',
                                                    value === true,
                                                )
                                            }
                                        />
                                        Print signature
                                    </label>
                                ) : (
                                    <p className="mt-2 inline-block rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-600">
                                        No signature image: name prints instead
                                    </p>
                                ))}
                        </div>
                    )}

                    {hasPictures && (
                        <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
                            <Checkbox
                                checked={form.data.hide_images ?? false}
                                onCheckedChange={(value) =>
                                    form.setData('hide_images', value === true)
                                }
                            />
                            Hide all pictures
                            <span className="text-xs text-slate-500">
                                Keeps them, but leaves them out of the preview,
                                print, PDF and link.
                            </span>
                        </label>
                    )}

                    {canCompare && (
                        <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
                            <Checkbox
                                checked={form.data.show_comparison ?? false}
                                onCheckedChange={(value) =>
                                    form.setData(
                                        'show_comparison',
                                        value === true,
                                    )
                                }
                            />
                            Add comparison table
                            <span className="text-xs text-slate-500">
                                Items of one category side by side, after the
                                specifications; differences are marked.
                            </span>
                        </label>
                    )}

                    {productOptions.length === 0 ? (
                        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
                            This department has no active catalog items. Use Add
                            custom line to type what you are quoting.
                        </p>
                    ) : null}

                    {form.data.items.length >= 50 && (
                        <p className="mt-3 text-sm text-slate-500">
                            A quotation holds at most 50 lines.
                        </p>
                    )}

                    <div id="quotation-lines" className="mt-4 space-y-3">
                        {form.data.items.map((item, index) => {
                            const product =
                                item.product_id === ''
                                    ? undefined
                                    : productMap.get(Number(item.product_id));
                            const cap = Math.min(
                                maxDiscountPercent,
                                Number(product?.max_discount_percent) ||
                                    maxDiscountPercent,
                            );

                            if (item.line_type === 'item') {
                                return (
                                    <ItemLineCard
                                        key={index}
                                        index={index}
                                        item={item}
                                        currency={currency}
                                        errors={errors}
                                        canRemove={form.data.items.length > 1}
                                        money={money}
                                        onChange={(patch) =>
                                            setItem(index, patch)
                                        }
                                        onRemove={() => removeItem(index)}
                                        footerExtra={
                                            <>
                                                {groupPicker(index, item)}
                                                {linePicture(index, item)}
                                                {lineTools(index, item)}
                                            </>
                                        }
                                    />
                                );
                            }

                            if (item.line_type === 'custom') {
                                return (
                                    <CustomLineFields
                                        key={index}
                                        index={index}
                                        item={item}
                                        currency={currency}
                                        errors={errors}
                                        canRemove={form.data.items.length > 1}
                                        onChange={(patch) =>
                                            setItem(index, patch)
                                        }
                                        onRemove={() => removeItem(index)}
                                        footerExtra={
                                            <>
                                                {priceHint(index, item)}
                                                {groupPicker(index, item)}
                                                {linePicture(index, item)}
                                                {lineTools(index, item)}
                                            </>
                                        }
                                    />
                                );
                            }

                            return (
                                <div
                                    key={index}
                                    className="rounded-xl border border-slate-200 p-3"
                                >
                                    <div className="grid gap-3 sm:grid-cols-[2.2fr_0.8fr_0.8fr]">
                                        <div>
                                            <Label htmlFor={`product-${index}`}>
                                                Product / service
                                            </Label>
                                            <SearchPicker
                                                id={`product-${index}`}
                                                placeholder="Search by name, code, category or description"
                                                selectedLabel={
                                                    product
                                                        ? `${product.name}${product.sku ? ` (${product.sku})` : ''}`
                                                        : ''
                                                }
                                                endpoint="/sales-executive/products/search"
                                                initialItem={product}
                                                mapItem={(row) => {
                                                    const option =
                                                        row as QuotationProduct;

                                                    return {
                                                        id: option.id,
                                                        label: `${option.name}${option.sku ? ` (${option.sku})` : ''}`,
                                                        description: `${money(Number(option.unit_price), option.currency || 'USD')} | tax ${Number(option.tax_rate)}%${option.category ? ` | ${option.category}` : ''}`,
                                                    };
                                                }}
                                                onSelect={(row) => {
                                                    const option =
                                                        row as QuotationProduct;
                                                    const max = Math.min(
                                                        maxDiscountPercent,
                                                        Number(
                                                            option.max_discount_percent,
                                                        ) || maxDiscountPercent,
                                                    );

                                                    setProductOptions(
                                                        (current) =>
                                                            current.some(
                                                                (existing) =>
                                                                    existing.id ===
                                                                    option.id,
                                                            )
                                                                ? current
                                                                : [
                                                                      ...current,
                                                                      option,
                                                                  ],
                                                    );

                                                    setItem(index, {
                                                        product_id: option.id,
                                                        discount_percent:
                                                            Math.min(
                                                                Number(
                                                                    item.discount_percent,
                                                                ) || 0,
                                                                max,
                                                            ),
                                                    });
                                                }}
                                                onClear={() =>
                                                    setItem(index, {
                                                        product_id: '',
                                                    })
                                                }
                                                invalid={Boolean(
                                                    errors[
                                                        `items.${index}.product_id`
                                                    ],
                                                )}
                                            />
                                            {errors[
                                                `items.${index}.product_id`
                                            ] && (
                                                <p className="mt-1 text-sm text-red-600">
                                                    {
                                                        errors[
                                                            `items.${index}.product_id`
                                                        ]
                                                    }
                                                </p>
                                            )}
                                        </div>
                                        <div>
                                            <Label
                                                htmlFor={`quantity-${index}`}
                                            >
                                                Quantity
                                            </Label>
                                            <Input
                                                id={`quantity-${index}`}
                                                type="number"
                                                min={1}
                                                max={100000}
                                                value={item.quantity}
                                                onChange={(event) =>
                                                    setItem(index, {
                                                        quantity:
                                                            event.target.value,
                                                    })
                                                }
                                                className="mt-1 h-11 border-slate-300"
                                            />
                                            {errors[
                                                `items.${index}.quantity`
                                            ] && (
                                                <p className="mt-1 text-sm text-red-600">
                                                    {
                                                        errors[
                                                            `items.${index}.quantity`
                                                        ]
                                                    }
                                                </p>
                                            )}
                                        </div>
                                        <div>
                                            <Label
                                                htmlFor={`discount-${index}`}
                                            >
                                                Discount %
                                            </Label>
                                            <Input
                                                id={`discount-${index}`}
                                                type="number"
                                                min={0}
                                                max={cap}
                                                step="0.01"
                                                value={item.discount_percent}
                                                onChange={(event) =>
                                                    setItem(index, {
                                                        discount_percent:
                                                            event.target.value,
                                                    })
                                                }
                                                className="mt-1 h-11 border-slate-300"
                                            />
                                            {errors[
                                                `items.${index}.discount_percent`
                                            ] && (
                                                <p className="mt-1 text-sm text-red-600">
                                                    {
                                                        errors[
                                                            `items.${index}.discount_percent`
                                                        ]
                                                    }
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {product && (
                                        <div className="mt-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-500">
                                            {product.description && (
                                                <p>{product.description}</p>
                                            )}
                                            {product.specifications && (
                                                <p className="mt-1">
                                                    Specs:{' '}
                                                    {product.specifications}
                                                </p>
                                            )}
                                            <p className="mt-1">
                                                {money(
                                                    Number(product.unit_price),
                                                    product.currency || 'USD',
                                                )}{' '}
                                                per {product.unit ?? 'unit'} |
                                                tax {Number(product.tax_rate)}%
                                                | max discount {cap}%
                                            </p>
                                            {(
                                                product.currency || 'USD'
                                            ).toUpperCase() !==
                                                currency.toUpperCase() && (
                                                <p className="mt-1 font-medium text-red-700">
                                                    Priced in{' '}
                                                    {(
                                                        product.currency ||
                                                        'USD'
                                                    ).toUpperCase()}
                                                    , but this quotation is in{' '}
                                                    {currency.toUpperCase()}.
                                                    Change the quotation
                                                    currency or pick another
                                                    product: one currency per
                                                    quotation.
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                        <span>
                                            Line total:{' '}
                                            {money(
                                                lineTotal(
                                                    item,
                                                    product,
                                                    maxDiscountPercent,
                                                ),
                                                currency,
                                            )}
                                        </span>
                                        {groupPicker(index, item)}
                                        {linePicture(index, item)}
                                        {lineTools(index, item)}
                                        {form.data.items.length > 1 && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 text-red-600 hover:text-red-700"
                                                onClick={() =>
                                                    removeItem(index)
                                                }
                                            >
                                                <Trash2 className="size-3.5" />
                                                Remove
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    <datalist id="quotation-units">
                        {[
                            'nos',
                            'pcs',
                            'set',
                            'kg',
                            'm',
                            'sq m',
                            'hours',
                            'days',
                            'visit',
                            'lot',
                            'job',
                        ].map((unit) => (
                            <option key={unit} value={unit} />
                        ))}
                    </datalist>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Additional charges
                            </h2>
                            <p className="text-sm text-slate-500">
                                Add freight, installation, service or other
                                charges.
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-slate-300"
                            onClick={addCharge}
                            disabled={form.data.additional_charges.length >= 20}
                        >
                            <Plus className="size-4" />
                            Add charge
                        </Button>
                    </div>

                    {form.data.additional_charges.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-500">
                            No additional charges added.
                        </p>
                    ) : (
                        <div className="mt-4 space-y-3">
                            {form.data.additional_charges.map(
                                (charge, index) => (
                                    <div
                                        key={index}
                                        className="rounded-xl border border-slate-200 p-3"
                                    >
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <div>
                                                <Label
                                                    htmlFor={`charge-name-${index}`}
                                                >
                                                    Charge name
                                                </Label>
                                                <Input
                                                    id={`charge-name-${index}`}
                                                    value={charge.name}
                                                    onChange={(event) =>
                                                        updateCharge(index, {
                                                            name: event.target
                                                                .value,
                                                        })
                                                    }
                                                    className="mt-1 h-11 border-slate-300"
                                                    placeholder="e.g. Installation"
                                                />
                                                {errors[
                                                    `additional_charges.${index}.name`
                                                ] && (
                                                    <p className="mt-1 text-sm text-red-600">
                                                        {
                                                            errors[
                                                                `additional_charges.${index}.name`
                                                            ]
                                                        }
                                                    </p>
                                                )}
                                            </div>
                                            <div>
                                                <Label
                                                    htmlFor={`charge-amount-${index}`}
                                                >
                                                    Amount
                                                </Label>
                                                <Input
                                                    id={`charge-amount-${index}`}
                                                    type="number"
                                                    min={0}
                                                    step="0.01"
                                                    value={charge.amount}
                                                    onChange={(event) =>
                                                        updateCharge(index, {
                                                            amount: event.target
                                                                .value,
                                                        })
                                                    }
                                                    className="mt-1 h-11 border-slate-300"
                                                />
                                                {errors[
                                                    `additional_charges.${index}.amount`
                                                ] && (
                                                    <p className="mt-1 text-sm text-red-600">
                                                        {
                                                            errors[
                                                                `additional_charges.${index}.amount`
                                                            ]
                                                        }
                                                    </p>
                                                )}
                                            </div>
                                            <div className="sm:col-span-2">
                                                <Label
                                                    htmlFor={`charge-description-${index}`}
                                                >
                                                    Description (optional)
                                                </Label>
                                                <Input
                                                    id={`charge-description-${index}`}
                                                    value={charge.description}
                                                    onChange={(event) =>
                                                        updateCharge(index, {
                                                            description:
                                                                event.target
                                                                    .value,
                                                        })
                                                    }
                                                    className="mt-1 h-11 border-slate-300"
                                                />
                                            </div>
                                            <div>
                                                <Label
                                                    htmlFor={`charge-tax-${index}`}
                                                >
                                                    Tax treatment
                                                </Label>
                                                <Select
                                                    value={charge.tax_treatment}
                                                    onValueChange={(
                                                        value:
                                                            | 'non_taxable'
                                                            | 'taxable',
                                                    ) =>
                                                        updateCharge(index, {
                                                            tax_treatment:
                                                                value,
                                                        })
                                                    }
                                                >
                                                    <SelectTrigger
                                                        id={`charge-tax-${index}`}
                                                        className="mt-1 h-11 border-slate-300"
                                                    >
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="non_taxable">
                                                            Non-taxable
                                                        </SelectItem>
                                                        <SelectItem value="taxable">
                                                            Taxable
                                                        </SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div>
                                                <Label
                                                    htmlFor={`charge-rate-${index}`}
                                                >
                                                    Tax rate %
                                                </Label>
                                                <Input
                                                    id={`charge-rate-${index}`}
                                                    type="number"
                                                    min={0}
                                                    max={100}
                                                    step="0.01"
                                                    disabled={
                                                        charge.tax_treatment ===
                                                        'non_taxable'
                                                    }
                                                    value={charge.tax_rate}
                                                    onChange={(event) =>
                                                        updateCharge(index, {
                                                            tax_rate:
                                                                event.target
                                                                    .value,
                                                        })
                                                    }
                                                    className="mt-1 h-11 border-slate-300"
                                                />
                                            </div>
                                        </div>
                                        <div className="mt-2 flex justify-end">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 text-red-600 hover:text-red-700"
                                                onClick={() =>
                                                    removeCharge(index)
                                                }
                                            >
                                                <Trash2 className="size-3.5" />
                                                Remove
                                            </Button>
                                        </div>
                                    </div>
                                ),
                            )}
                        </div>
                    )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Notes &amp; terms
                            </h2>
                            <p className="text-sm text-slate-500">
                                Click a ready answer, or type your own.
                            </p>
                        </div>
                        {canSaveDefaultTerms && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-slate-300"
                                onClick={() => setTermsDialog(true)}
                            >
                                Save as my default
                            </Button>
                        )}
                    </div>
                    <Dialog open={termsDialog} onOpenChange={setTermsDialog}>
                        <DialogContent className="border-slate-200 bg-white text-slate-900">
                            <DialogHeader>
                                <DialogTitle>
                                    Save these terms as your default?
                                </DialogTitle>
                                <DialogDescription className="text-slate-600">
                                    Every new quotation will start with these
                                    payment, delivery and warranty terms and
                                    this validity. It changes your quotation
                                    profile; quotations you already made keep
                                    their own terms.
                                </DialogDescription>
                            </DialogHeader>
                            <DialogFooter>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setTermsDialog(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="button"
                                    disabled={savingTerms}
                                    className="bg-blue-600 hover:bg-blue-700"
                                    onClick={() => void saveDefaultTerms()}
                                >
                                    {savingTerms
                                        ? 'Saving…'
                                        : 'Save as default'}
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                    <div className="mt-4 grid gap-4">
                        <TextArea
                            id="payment_terms"
                            label="Payment terms"
                            value={form.data.payment_terms}
                            onChange={(value) =>
                                form.setData('payment_terms', value)
                            }
                            error={errors.payment_terms}
                            presets={PAYMENT_PRESETS}
                            placeholder="e.g. 50% advance, balance before dispatch"
                        />
                        <TextArea
                            id="delivery_terms"
                            label="Delivery terms"
                            value={form.data.delivery_terms}
                            onChange={(value) =>
                                form.setData('delivery_terms', value)
                            }
                            error={errors.delivery_terms}
                            presets={DELIVERY_PRESETS}
                            placeholder="e.g. 4-6 weeks from purchase order"
                        />
                        <TextArea
                            id="warranty_terms"
                            label="Warranty terms"
                            value={form.data.warranty_terms}
                            onChange={(value) =>
                                form.setData('warranty_terms', value)
                            }
                            error={errors.warranty_terms}
                            presets={WARRANTY_PRESETS}
                            placeholder="e.g. 12 months against manufacturing defects"
                        />
                        <TextArea
                            id="notes"
                            label="Notes"
                            value={form.data.notes}
                            onChange={(value) => form.setData('notes', value)}
                            error={errors.notes}
                            placeholder="Internal notes or a short message for the customer"
                        />
                        <TextArea
                            id="terms"
                            label="Other terms & conditions"
                            value={form.data.terms}
                            onChange={(value) => form.setData('terms', value)}
                            error={errors.terms}
                            placeholder="Additional conditions"
                        />
                    </div>
                </section>

                <QuotationChecks checks={checks} onJump={jumpTo} />
            </div>

            <aside className="space-y-4 xl:sticky xl:top-6 xl:max-h-[calc(100svh-3rem)] xl:overflow-y-auto">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="text-base font-semibold text-slate-900">
                        Summary
                    </h2>
                    <p className="text-sm text-slate-500">
                        Server recalculates every price, discount and tax on
                        save.
                    </p>
                    <dl className="mt-4 space-y-2 text-sm">
                        <div className="flex justify-between">
                            <dt className="text-slate-500">Subtotal</dt>
                            <dd className="font-medium text-slate-900">
                                {money(totals.subtotal, currency)}
                            </dd>
                        </div>
                        <div className="flex justify-between">
                            <dt className="text-slate-500">Item discounts</dt>
                            <dd className="font-medium text-red-600">
                                -{money(totals.itemDiscount, currency)}
                            </dd>
                        </div>
                        <div className="flex justify-between">
                            <dt className="text-slate-500">
                                Additional charges
                            </dt>
                            <dd className="font-medium text-slate-900">
                                {money(totals.chargesTotal, currency)}
                            </dd>
                        </div>
                        {totals.chargesTax > 0 && (
                            <div className="flex justify-between">
                                <dt className="text-slate-500">
                                    Additional tax
                                </dt>
                                <dd className="font-medium text-slate-900">
                                    {money(totals.chargesTax, currency)}
                                </dd>
                            </div>
                        )}
                        <div className="flex justify-between">
                            <dt className="text-slate-500">Tax</dt>
                            <dd className="font-medium text-slate-900">
                                {money(totals.tax, currency)}
                            </dd>
                        </div>
                        <div className="flex justify-between border-t border-slate-200 pt-2 text-base">
                            <dt className="font-semibold text-slate-900">
                                Grand total
                            </dt>
                            <dd className="font-semibold text-blue-600">
                                {money(totals.total, currency)}
                            </dd>
                        </div>
                    </dl>

                    {errors.items && (
                        <p className="mt-3 text-sm text-red-600">
                            {errors.items}
                        </p>
                    )}
                    {errors.additional_charges && (
                        <p className="mt-3 text-sm text-red-600">
                            {errors.additional_charges}
                        </p>
                    )}

                    <AutosaveNote
                        status={autosave}
                        ready={autosaveReady}
                        hasDraft={savedId !== undefined}
                        pending={
                            form.isDirty && autosavePayload !== lastSavedPayload
                        }
                    />

                    <div className="mt-3 flex flex-col gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-11 border-slate-300"
                            disabled={form.processing}
                            onClick={() => submit({})}
                        >
                            {form.processing ? (
                                <Loader2 className="size-4 animate-spin" />
                            ) : (
                                <Save className="size-4" />
                            )}
                            Save draft
                        </Button>
                        {canGenerateLink && (
                            <Button
                                type="button"
                                className="h-11 bg-blue-600 hover:bg-blue-700"
                                disabled={form.processing}
                                onClick={() => submit({ generateLink: true })}
                            >
                                <Link2 className="size-4" />
                                Generate quotation link
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="outline"
                            className="h-11 border-slate-300"
                            disabled={form.processing}
                            onClick={() => submit({ submit: true })}
                        >
                            <Send className="size-4" />
                            Submit for approval
                        </Button>
                        <Button
                            asChild
                            type="button"
                            variant="ghost"
                            className="h-10 text-slate-600"
                        >
                            <Link href="/sales-executive">Cancel</Link>
                        </Button>
                    </div>
                    {canGenerateLink && (
                        <p className="mt-3 text-xs text-slate-500">
                            Secure links expire exactly 15 days after they are
                            created.
                        </p>
                    )}
                </section>

                <RequirementPanel
                    text={form.data.requirement_text ?? ''}
                    source={form.data.requirement_source || null}
                    lead={leadInfo ?? startLead}
                    points={requirementPoints}
                    lines={requirementLines}
                    lineLabel={lineLabel}
                    busy={requirementBusy}
                    onPaste={() => setPasteOpen(true)}
                    onSaveText={(text) => void saveTypedRequirement(text)}
                    onAddPoint={(point) => void addPointLine(point)}
                    onJumpToLine={jumpToLine}
                />

                {company && (
                    <QuotationPreviewCard
                        quotation={previewData}
                        company={company}
                        onHandEdit={
                            quotationId !== undefined && savedId !== undefined
                                ? () => {
                                      // E4 types on the saved quotation, so unsaved changes come first.
                                      if (
                                          form.isDirty &&
                                          autosavePayload !== lastSavedPayload
                                      ) {
                                          window.alert(
                                              'Save your changes first. Edit manually types on the saved quotation.',
                                          );

                                          return;
                                      }

                                      router.visit(
                                          `/sales-executive/quotations/${savedId}?hand=1`,
                                      );
                                  }
                                : undefined
                        }
                    />
                )}
            </aside>

            <CustomerDialog
                open={customerDialog}
                onOpenChange={setCustomerDialog}
            />

            <PasteMessageDialog
                open={pasteOpen}
                onOpenChange={setPasteOpen}
                hasCustomer={customerPicked && form.data.customer_id !== ''}
                lineRoom={
                    MAX_LINES -
                    form.data.items.filter(
                        (item) =>
                            !isBlankLine(item) &&
                            !isStartLine(item, form.data.items),
                    ).length
                }
                onFill={fillFromMessage}
                canSaveLead={
                    canSaveLead && !form.data.lead_id && leadInfo === null
                }
            />
        </div>
    );
}

function money(value: number, currency: string): string {
    try {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency,
            maximumFractionDigits: 2,
        }).format(Number.isFinite(value) ? value : 0);
    } catch {
        return `${currency} ${value.toFixed(2)}`;
    }
}

function lineTotal(
    item: QuotationFormItem,
    product: QuotationProduct | undefined,
    maxDiscountPercent: number,
): number {
    const pricing = linePricing(item, product, maxDiscountPercent);

    if (!pricing) {
        return 0;
    }

    const quantity = Math.max(0, Number(item.quantity) || 0);
    const discount = Math.min(
        pricing.cap,
        Math.max(0, Number(item.discount_percent) || 0),
    );
    const subtotal = pricing.price * quantity;
    const taxable = subtotal - subtotal * (discount / 100);
    const extras =
        item.line_type === 'item'
            ? extrasAmounts(item)
            : { subtotal: 0, tax: 0 };

    return (
        taxable +
        taxable * (pricing.taxRate / 100) +
        extras.subtotal +
        extras.tax
    );
}

/** Chooses which group a line prints under. */
function LineGroupPicker({
    index,
    value,
    groups,
    error,
    onChange,
}: {
    index: number;
    value: string;
    groups: QuotationFormGroup[];
    error?: string;
    onChange: (groupKey: string) => void;
}) {
    return (
        <div className="flex items-center gap-2">
            <Label
                htmlFor={`line-group-${index}`}
                className="text-xs font-normal text-slate-500"
            >
                Group
            </Label>
            <Select
                value={value === '' ? 'none' : value}
                onValueChange={(next) => onChange(next === 'none' ? '' : next)}
            >
                <SelectTrigger
                    id={`line-group-${index}`}
                    aria-invalid={Boolean(error)}
                    className="h-8 w-[170px] border-slate-300 text-xs"
                >
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="none">No group</SelectItem>
                    {groups.map((group, groupIndex) => (
                        <SelectItem key={group.key} value={group.key}>
                            {group.name.trim() || `Group ${groupIndex + 1}`}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            {error && <span className="text-xs text-red-600">{error}</span>}
        </div>
    );
}

/** One typed line: any product or service, priced by the sales executive. */
function CustomLineFields({
    index,
    item,
    currency,
    errors,
    canRemove,
    onChange,
    onRemove,
    footerExtra,
}: {
    index: number;
    item: QuotationFormItem;
    currency: string;
    errors: Record<string, string | undefined>;
    canRemove: boolean;
    onChange: (patch: Partial<QuotationFormItem>) => void;
    onRemove: () => void;
    footerExtra?: ReactNode;
}) {
    const field = (key: string) => errors[`items.${index}.${key}`];
    const error = (key: string) =>
        field(key) ? (
            <p className="mt-1 text-sm text-red-600">{field(key)}</p>
        ) : null;
    const inputClass = (key: string) =>
        field(key)
            ? 'mt-1 h-11 border-red-400 focus-visible:ring-red-500/30'
            : 'mt-1 h-11 border-slate-300';

    return (
        <div className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center gap-2">
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                    Custom line
                </span>
                <span className="text-xs text-slate-500">
                    Your own name and price. The server recalculates the amounts
                    when you save.
                </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-[2.2fr_0.8fr]">
                <div>
                    <Label htmlFor={`custom-name-${index}`}>Item name</Label>
                    <Input
                        id={`custom-name-${index}`}
                        value={item.name ?? ''}
                        maxLength={160}
                        placeholder="e.g. Steel water bottle 1 L, Laptop 14 inch, Installation"
                        onChange={(event) =>
                            onChange({ name: event.target.value })
                        }
                        aria-invalid={Boolean(field('name'))}
                        className={inputClass('name')}
                    />
                    {error('name')}
                </div>
                <div>
                    <Label htmlFor={`custom-unit-${index}`}>Unit</Label>
                    <Input
                        id={`custom-unit-${index}`}
                        value={item.unit ?? ''}
                        maxLength={40}
                        list="quotation-units"
                        placeholder="nos"
                        onChange={(event) =>
                            onChange({ unit: event.target.value })
                        }
                        className={inputClass('unit')}
                    />
                    {error('unit')}
                </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <div>
                    <Label htmlFor={`custom-qty-${index}`}>Quantity</Label>
                    <Input
                        id={`custom-qty-${index}`}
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
                    <Label htmlFor={`custom-price-${index}`}>
                        Unit price ({currency})
                    </Label>
                    <Input
                        id={`custom-price-${index}`}
                        type="number"
                        min={0}
                        step="0.01"
                        value={item.unit_price ?? ''}
                        onChange={(event) =>
                            onChange({ unit_price: event.target.value })
                        }
                        aria-invalid={Boolean(field('unit_price'))}
                        className={inputClass('unit_price')}
                    />
                    {error('unit_price')}
                </div>
                <div>
                    <Label htmlFor={`custom-discount-${index}`}>
                        Discount %
                    </Label>
                    <Input
                        id={`custom-discount-${index}`}
                        type="number"
                        min={0}
                        max={CUSTOM_DISCOUNT_CAP}
                        step="0.01"
                        value={item.discount_percent}
                        onChange={(event) =>
                            onChange({ discount_percent: event.target.value })
                        }
                        aria-invalid={Boolean(field('discount_percent'))}
                        className={inputClass('discount_percent')}
                    />
                    {error('discount_percent')}
                </div>
                <div>
                    <Label htmlFor={`custom-tax-${index}`}>Tax %</Label>
                    <Input
                        id={`custom-tax-${index}`}
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={item.tax_rate ?? 0}
                        onChange={(event) =>
                            onChange({ tax_rate: event.target.value })
                        }
                        aria-invalid={Boolean(field('tax_rate'))}
                        className={inputClass('tax_rate')}
                    />
                    {error('tax_rate')}
                </div>
            </div>
            <div className="mt-3">
                <Label htmlFor={`custom-description-${index}`}>
                    Description (optional)
                </Label>
                <Input
                    id={`custom-description-${index}`}
                    value={item.description ?? ''}
                    maxLength={500}
                    placeholder="Size, colour, what is included"
                    onChange={(event) =>
                        onChange({ description: event.target.value })
                    }
                    className={inputClass('description')}
                />
                {error('description')}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                    Line total: {money(lineTotal(item, undefined, 0), currency)}
                </span>
                {footerExtra}
                {canRemove && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-red-600 hover:text-red-700"
                        onClick={onRemove}
                    >
                        <Trash2 className="size-3.5" />
                        Remove
                    </Button>
                )}
            </div>
        </div>
    );
}

function TextArea({
    id,
    label,
    value,
    onChange,
    placeholder,
    error,
    presets,
}: {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    error?: string;
    /** One-click answers (P3.11); clicking one fills the box. */
    presets?: readonly string[];
}) {
    return (
        <div>
            <Label htmlFor={id}>{label}</Label>
            {presets && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                    {presets.map((preset) => (
                        <button
                            key={preset}
                            type="button"
                            aria-pressed={value.trim() === preset}
                            onClick={() => onChange(preset)}
                            className={`rounded-full border px-2.5 py-0.5 text-xs ${value.trim() === preset ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-700'}`}
                        >
                            {preset}
                        </button>
                    ))}
                </div>
            )}
            <textarea
                id={id}
                rows={3}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
            />
            {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
        </div>
    );
}

function CustomerSearchFields({
    selected,
    onSelect,
    onClear,
    onRequestCreate,
    canCreateCustomer,
    integrationEnabled,
    invalid,
    error,
}: {
    selected?: QuotationCustomer;
    onSelect: (customer: QuotationCustomer) => void;
    onClear: () => void;
    onRequestCreate: () => void;
    canCreateCustomer: boolean;
    integrationEnabled: boolean;
    invalid?: boolean;
    error?: string;
}) {
    const [companyName, setCompanyName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [results, setResults] = useState<QuotationCustomer[]>([]);
    const [loading, setLoading] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);
    const [hasSearched, setHasSearched] = useState(false);
    const requestSequence = useRef(0);

    const hasFilters =
        companyName.trim() !== '' || email.trim() !== '' || phone.trim() !== '';

    useEffect(() => {
        if (!hasFilters) {
            requestSequence.current += 1;
            setResults([]);
            setLoading(false);
            setSearchError(null);
            setHasSearched(false);

            return;
        }

        const controller = new AbortController();
        const sequence = ++requestSequence.current;
        setLoading(true);
        setSearchError(null);

        const timer = window.setTimeout(() => {
            const params = new URLSearchParams({ per_page: '12' });

            if (companyName.trim() !== '') {
                params.set('company_name', companyName.trim());
            }

            if (email.trim() !== '') {
                params.set('email', email.trim());
            }

            if (phone.trim() !== '') {
                params.set('phone', phone.trim());
            }

            fetch(`/sales-executive/customers/search?${params.toString()}`, {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
                signal: controller.signal,
            })
                .then(async (response) => {
                    let payload: {
                        data?: QuotationCustomer[];
                        message?: string;
                    } = {};

                    try {
                        payload = (await response.json()) as typeof payload;
                    } catch {
                        payload = {};
                    }

                    if (!response.ok) {
                        if (response.status === 401) {
                            throw new Error(
                                'Your session has expired. Sign in again to search customers.',
                            );
                        }

                        if (response.status === 403) {
                            throw new Error(
                                'You do not have permission to search customers in this department.',
                            );
                        }

                        if (response.status === 422) {
                            throw new Error(
                                payload.message ??
                                    'The search criteria are invalid.',
                            );
                        }

                        if (response.status >= 500) {
                            throw new Error(
                                'The customer service is unavailable right now. Please try again.',
                            );
                        }

                        throw new Error(
                            payload.message ?? 'Unable to search customers.',
                        );
                    }

                    return payload;
                })
                .then((payload) => {
                    if (sequence !== requestSequence.current) {
                        return;
                    }

                    setResults(payload.data ?? []);
                    setHasSearched(true);
                })
                .catch((cause: unknown) => {
                    if (
                        controller.signal.aborted ||
                        sequence !== requestSequence.current
                    ) {
                        return;
                    }

                    setResults([]);
                    setHasSearched(true);
                    setSearchError(
                        cause instanceof Error
                            ? cause.message
                            : 'Network error. Check your connection and try again.',
                    );
                })
                .finally(() => {
                    if (
                        sequence === requestSequence.current &&
                        !controller.signal.aborted
                    ) {
                        setLoading(false);
                    }
                });
        }, 300);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [companyName, email, phone, hasFilters]);

    const resetSearch = () => {
        requestSequence.current += 1;
        setCompanyName('');
        setEmail('');
        setPhone('');
        setResults([]);
        setSearchError(null);
        setHasSearched(false);
        setLoading(false);
    };

    const changeField =
        (setter: (value: string) => void) =>
        (value: string): void => {
            if (selected) {
                onClear();
            }

            setter(value);
        };

    const choose = (customer: QuotationCustomer): void => {
        onSelect(customer);
        resetSearch();
    };

    return (
        <div className="mt-1 space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
                <div>
                    <Label htmlFor="customer-company-name">Company Name</Label>
                    <div className="relative mt-1">
                        <Building2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                        <Input
                            id="customer-company-name"
                            value={companyName}
                            onChange={(event) =>
                                changeField(setCompanyName)(event.target.value)
                            }
                            placeholder="Search by company name"
                            className="h-11 border-slate-300 pl-9"
                            autoComplete="off"
                            aria-invalid={invalid}
                            aria-describedby={
                                invalid ? 'customer-search-error' : undefined
                            }
                        />
                    </div>
                </div>
                <div>
                    <Label htmlFor="customer-email">Email Address</Label>
                    <div className="relative mt-1">
                        <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                        <Input
                            id="customer-email"
                            type="email"
                            value={email}
                            onChange={(event) =>
                                changeField(setEmail)(event.target.value)
                            }
                            placeholder="Search by customer email"
                            className="h-11 border-slate-300 pl-9"
                            autoComplete="off"
                            aria-invalid={invalid}
                            aria-describedby={
                                invalid ? 'customer-search-error' : undefined
                            }
                        />
                    </div>
                </div>
                <div>
                    <Label htmlFor="customer-phone">Phone Number</Label>
                    <div className="relative mt-1">
                        <Phone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                        <Input
                            id="customer-phone"
                            type="tel"
                            value={phone}
                            onChange={(event) =>
                                changeField(setPhone)(event.target.value)
                            }
                            placeholder="Search by phone number"
                            className="h-11 border-slate-300 pl-9"
                            autoComplete="off"
                            aria-invalid={invalid}
                            aria-describedby={
                                invalid ? 'customer-search-error' : undefined
                            }
                        />
                    </div>
                </div>
            </div>

            <p
                className={`text-xs ${
                    integrationEnabled ? 'text-emerald-600' : 'text-amber-600'
                }`}
            >
                {integrationEnabled
                    ? 'ERP/API integration is enabled for this department. Integration actions are available from the Integrations page.'
                    : 'ERP/API integration is disabled for this department. Customer and product search continues to use internal department records; ask your Department Admin or Super Admin to enable integrations when needed.'}
            </p>

            {loading && (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-500">
                    <Loader2 className="size-4 animate-spin" />
                    Searching customers...
                </div>
            )}

            {!loading && searchError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <span>{searchError}</span>
                </div>
            )}

            {!loading &&
                !searchError &&
                hasSearched &&
                results.length === 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-600">
                        <p className="font-medium text-slate-900">
                            No matching customers found.
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                            Try a different company name, email address, or
                            phone number.
                        </p>
                        {canCreateCustomer && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="mt-3 border-slate-300"
                                onClick={onRequestCreate}
                            >
                                <UserPlus className="size-4" />
                                Create new customer
                            </Button>
                        )}
                    </div>
                )}

            {!loading && !searchError && results.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <p className="border-b border-slate-100 px-3 py-2 text-xs font-medium text-slate-500">
                        {results.length} matching customer
                        {results.length === 1 ? '' : 's'} — select one to
                        auto-fill the quotation
                    </p>
                    <div className="max-h-72 overflow-y-auto">
                        {results.map((customer) => (
                            <button
                                key={customer.id}
                                type="button"
                                className="flex w-full items-start justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left last:border-0 hover:bg-slate-50"
                                onClick={() => choose(customer)}
                            >
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-slate-900">
                                        {customer.company ?? customer.name}
                                    </span>
                                    <span className="block truncate text-xs text-slate-500">
                                        {[
                                            customer.name,
                                            customer.contact_person,
                                        ]
                                            .filter(Boolean)
                                            .join(' | ')}
                                    </span>
                                    <span className="block truncate text-xs text-slate-500">
                                        {[customer.email, customer.phone]
                                            .filter(Boolean)
                                            .join(' | ')}
                                    </span>
                                </span>
                                <Check className="mt-0.5 size-4 shrink-0 text-blue-600 opacity-0" />
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {!hasFilters && !selected && (
                <p className="text-xs text-slate-500">
                    Search by any one field: company name, email address, or
                    phone number. You do not need to fill all three.
                </p>
            )}

            {selected && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                                Selected customer
                            </p>
                            <p className="mt-1 font-medium text-slate-900">
                                {selected.company ?? selected.name}
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-slate-500 hover:text-slate-700"
                            onClick={() => {
                                onClear();
                                resetSearch();
                            }}
                        >
                            <X className="size-4" />
                            Clear
                        </Button>
                    </div>
                    <div className="mt-2 grid gap-1 sm:grid-cols-2">
                        <p>
                            <span className="font-medium text-slate-900">
                                Customer:
                            </span>{' '}
                            {selected.name}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Contact:
                            </span>{' '}
                            {selected.contact_person ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Email:
                            </span>{' '}
                            {selected.email ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Phone:
                            </span>{' '}
                            {selected.phone ?? '—'}
                        </p>
                        <p className="sm:col-span-2">
                            <span className="font-medium text-slate-900">
                                Billing address:
                            </span>{' '}
                            {selected.billing_address ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Tax/GST:
                            </span>{' '}
                            {selected.tax_number ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Country:
                            </span>{' '}
                            {selected.country ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                State:
                            </span>{' '}
                            {selected.state ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                City:
                            </span>{' '}
                            {selected.city ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Postal code:
                            </span>{' '}
                            {selected.postal_code ?? '—'}
                        </p>
                    </div>
                </div>
            )}

            {error && (
                <p id="customer-search-error" className="text-sm text-red-600">
                    {error}
                </p>
            )}
        </div>
    );
}

type SearchRow = Record<string, unknown> & { id: number };

function SearchPicker({
    id,
    placeholder,
    endpoint,
    mapItem,
    onSelect,
    onClear,
    selectedLabel,
    initialItem,
    invalid,
}: {
    id: string;
    placeholder: string;
    endpoint: string;
    mapItem: (row: SearchRow) => {
        id: number;
        label: string;
        description: string;
    };
    onSelect: (row: SearchRow) => void;
    onClear?: () => void;
    selectedLabel: string;
    initialItem?: QuotationProduct;
    invalid?: boolean;
}) {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<SearchRow[]>([]);
    const [label, setLabel] = useState(selectedLabel);
    const container = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setLabel(selectedLabel);
    }, [selectedLabel]);

    useEffect(() => {
        const handler = (event: MouseEvent) => {
            if (
                container.current &&
                !container.current.contains(event.target as Node)
            ) {
                setOpen(false);
            }
        };

        document.addEventListener('mousedown', handler);

        return () => document.removeEventListener('mousedown', handler);
    }, []);

    useEffect(() => {
        if (!open) {
            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            setLoading(true);
            const params = new URLSearchParams({ per_page: '12' });

            if (query.trim() !== '') {
                params.set('search', query.trim());
            }

            fetch(`${endpoint}?${params.toString()}`, {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
                signal: controller.signal,
            })
                .then((response) => response.json())
                .then((payload: { data?: SearchRow[] }) => {
                    setResults(payload.data ?? []);
                })
                .catch(() => {
                    if (!controller.signal.aborted) {
                        setResults([]);
                    }
                })
                .finally(() => {
                    if (!controller.signal.aborted) {
                        setLoading(false);
                    }
                });
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [open, query, endpoint]);

    return (
        <div className="relative mt-1" ref={container}>
            <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                    id={id}
                    value={open ? query : label}
                    onFocus={() => {
                        setOpen(true);
                        setQuery('');
                    }}
                    onChange={(event) => {
                        setQuery(event.target.value);
                        setOpen(true);
                    }}
                    placeholder={placeholder}
                    className="h-11 border-slate-300 pl-9"
                    aria-invalid={invalid}
                    autoComplete="off"
                />
                {label && !open && (
                    <button
                        type="button"
                        className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                        aria-label="Clear selection"
                        onClick={() => {
                            setLabel('');
                            setQuery('');
                            onClear?.();
                        }}
                    >
                        <X className="size-3.5" />
                    </button>
                )}
            </div>

            {open && (
                <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    {loading ? (
                        <div className="flex items-center gap-2 px-3 py-2 text-sm text-slate-500">
                            <Loader2 className="size-4 animate-spin" />
                            Searching...
                        </div>
                    ) : results.length === 0 ? (
                        <p className="px-3 py-2 text-sm text-slate-500">
                            No matching records.
                        </p>
                    ) : (
                        results.map((row) => {
                            const mapped = mapItem(row);

                            return (
                                <button
                                    key={mapped.id}
                                    type="button"
                                    className="flex w-full items-start justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left last:border-0 hover:bg-slate-50"
                                    onClick={() => {
                                        onSelect(row);
                                        setLabel(mapped.label);
                                        setOpen(false);
                                    }}
                                >
                                    <span className="min-w-0">
                                        <span className="block truncate text-sm font-medium text-slate-900">
                                            {mapped.label}
                                        </span>
                                        {mapped.description && (
                                            <span className="block truncate text-xs text-slate-500">
                                                {mapped.description}
                                            </span>
                                        )}
                                    </span>
                                    <Check className="mt-0.5 size-4 shrink-0 text-blue-600 opacity-0" />
                                </button>
                            );
                        })
                    )}
                </div>
            )}

            {initialItem && !open && !label && (
                <p className="mt-1 text-xs text-slate-500">
                    {initialItem.name}
                </p>
            )}
        </div>
    );
}

function CustomerDialog({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const form = useForm({
        name: '',
        company: '',
        contact_person: '',
        email: '',
        phone: '',
        billing_address: '',
        tax_number: '',
        country: '',
        state: '',
        city: '',
        postal_code: '',
    });

    const create = () => {
        form.post('/sales-executive/customers', {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onOpenChange(false);
            },
        });
    };

    const field = (
        key: keyof typeof form.data,
        label: string,
        options?: { type?: string; required?: boolean; className?: string },
    ) => (
        <div className={options?.className}>
            <Label htmlFor={`new-customer-${key}`}>
                {label}
                {options?.required ? '' : ' (optional)'}
            </Label>
            <Input
                id={`new-customer-${key}`}
                type={options?.type ?? 'text'}
                value={form.data[key]}
                onChange={(event) => form.setData(key, event.target.value)}
                className="mt-1 h-10 border-slate-300"
                aria-invalid={Boolean(form.errors[key])}
            />
            {form.errors[key] && (
                <p className="mt-1 text-sm text-red-600">{form.errors[key]}</p>
            )}
        </div>
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>New customer</DialogTitle>
                    <DialogDescription>
                        Customers are scoped to your department only. These
                        details auto-fill quotation documents.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-3 sm:grid-cols-2">
                    {field('name', 'Customer name', { required: true })}
                    {field('company', 'Company')}
                    {field('contact_person', 'Contact person')}
                    {field('email', 'Email', { type: 'email' })}
                    {field('phone', 'Phone')}
                    {field('tax_number', 'GST / tax number')}
                    {field('billing_address', 'Billing address', {
                        className: 'sm:col-span-2',
                    })}
                    {field('country', 'Country')}
                    {field('state', 'State')}
                    {field('city', 'City')}
                    {field('postal_code', 'Postal code')}
                </div>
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
                        disabled={form.processing}
                        onClick={create}
                    >
                        {form.processing && (
                            <Loader2 className="size-4 animate-spin" />
                        )}
                        Create customer
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/**
 * "Valid for n days": a typed number (1–365) or a shortcut. It sets the
 * valid-until date from the issue date; the date field stays editable and
 * this field follows it.
 */
function ValidityField({
    issueDate,
    validUntil,
    onChange,
}: {
    issueDate: string;
    validUntil: string;
    onChange: (validUntil: string) => void;
}) {
    const days = daysBetween(issueDate, validUntil);
    const [typed, setTyped] = useState<string | null>(null);
    const shown = typed ?? (days !== null && days >= 1 ? String(days) : '');
    const typedNumber = typed === null ? NaN : Number(typed);
    const typedInvalid =
        typed !== null &&
        typed !== '' &&
        (!Number.isInteger(typedNumber) ||
            typedNumber < 1 ||
            typedNumber > MAX_VALIDITY_DAYS);
    const canApply = Boolean(issueDate);

    let hint = 'Pick a period, or leave it empty for no expiry date.';

    if (typedInvalid) {
        hint = `Enter a whole number of days from 1 to ${MAX_VALIDITY_DAYS}.`;
    } else if (!canApply) {
        hint = 'Set the issue date first.';
    } else if (validUntil && days !== null && days >= 1) {
        hint = `Valid until ${formatDate(validUntil)}, ${formatValidityDays(days)} from the issue date.`;
    }

    return (
        <div className="sm:col-span-2">
            <Label htmlFor="validity_days">Valid for (days)</Label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
                <Input
                    id="validity_days"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_VALIDITY_DAYS}
                    step={1}
                    value={shown}
                    disabled={!canApply}
                    onChange={(event) => {
                        const value = event.target.value;
                        const next = Number(value);
                        setTyped(value);

                        if (value === '') {
                            onChange('');
                        } else if (
                            Number.isInteger(next) &&
                            next >= 1 &&
                            next <= MAX_VALIDITY_DAYS
                        ) {
                            onChange(addDays(issueDate, next));
                        }
                    }}
                    onBlur={() => {
                        if (!typedInvalid) {
                            setTyped(null);
                        }
                    }}
                    className="h-11 w-28 border-slate-300"
                    aria-invalid={typedInvalid}
                    aria-describedby="validity_days_hint"
                />
                {VALIDITY_PRESETS.map((preset) => {
                    const active = days === preset && typed === null;

                    return (
                        <Button
                            key={preset}
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-pressed={active}
                            disabled={!canApply}
                            className={
                                active
                                    ? 'border-blue-500 bg-blue-500/10 text-blue-600'
                                    : 'border-slate-300'
                            }
                            onClick={() => {
                                setTyped(null);
                                onChange(addDays(issueDate, preset));
                            }}
                        >
                            {formatValidityDays(preset)}
                        </Button>
                    );
                })}
            </div>
            <p
                id="validity_days_hint"
                className={`mt-1 text-sm ${typedInvalid ? 'text-red-600' : 'text-slate-500'}`}
            >
                {hint}
            </p>
        </div>
    );
}

const AUTOSAVE_DELAY_MS = 3000;

/** Most lines one quotation can hold (the server enforces the same). */
const MAX_LINES = 50;

/** A custom line nobody has typed into yet. */
function isBlankLine(item: QuotationFormItem): boolean {
    return (
        item.line_type === 'custom' &&
        (item.name ?? '').trim() === '' &&
        (item.unit_price === '' ||
            item.unit_price === undefined ||
            Number(item.unit_price) === 0)
    );
}

function importedToLine(line: ImportedLine): QuotationFormItem {
    if (line.line_type === 'catalog') {
        return {
            line_type: 'catalog',
            product_id: line.product_id,
            quantity: line.quantity,
            discount_percent: line.discount_percent,
        };
    }

    return {
        ...emptyCustomItem(),
        name: line.name,
        description: line.description ?? '',
        unit: line.unit ?? '',
        quantity: line.quantity,
        unit_price: line.unit_price,
        tax_rate: line.tax_rate,
        discount_percent: line.discount_percent,
    };
}

type AutosaveStatus =
    | { state: 'idle' }
    | { state: 'saving' }
    | { state: 'saved'; number?: string; at?: string }
    | { state: 'error'; message?: string }
    | { state: 'stopped'; message: string };

function xsrfToken(): string {
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);

    return match ? decodeURIComponent(match[1]) : '';
}

/** A customer and at least one line, with every line complete. */
function isReadyToAutosave(data: QuotationFormValues): boolean {
    if (data.customer_id === '' || data.items.length === 0) {
        return false;
    }

    return data.items.every((item) => {
        if (Number(item.quantity) < 1) {
            return false;
        }

        if (item.line_type === 'custom' || item.line_type === 'item') {
            return (
                (item.name ?? '').trim() !== '' && Number(item.unit_price) > 0
            );
        }

        return item.product_id !== '';
    });
}

function AutosaveNote({
    status,
    ready,
    hasDraft,
    pending,
}: {
    status: AutosaveStatus;
    ready: boolean;
    hasDraft: boolean;
    /** The form has changes that are not saved yet. */
    pending: boolean;
}) {
    let icon: ReactNode = <Save className="size-3.5" />;
    let text: string;
    let tone = 'text-slate-500';

    // Unsaved changes replace an old "saved" or idle message; a running
    // save, an error and a stop keep their own message.
    const view: AutosaveStatus | { state: 'pending' } =
        pending && (status.state === 'saved' || status.state === 'idle')
            ? { state: 'pending' }
            : status;

    switch (view.state) {
        case 'pending':
            icon = <PenLine className="size-3.5" />;
            text = ready
                ? 'Unsaved changes. Saving in a moment…'
                : 'Unsaved changes. Auto-save waits for a customer and complete lines.';
            break;
        case 'saving':
            icon = <Loader2 className="size-3.5 animate-spin" />;
            text = 'Saving draft…';
            break;
        case 'saved':
            icon = <Check className="size-3.5" />;
            tone = 'text-emerald-600';
            text = `Draft ${view.number ?? ''} saved${
                view.at
                    ? ` at ${new Date(view.at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                      })}`
                    : ''
            }`.replace(/\s+/g, ' ');
            break;
        case 'error':
            icon = <AlertCircle className="size-3.5" />;
            tone = 'text-red-600';
            text = `Not saved: ${view.message ?? 'please check the form.'}`;
            break;
        case 'stopped':
            icon = <AlertCircle className="size-3.5" />;
            tone = 'text-amber-600';
            text = view.message;
            break;
        default:
            text = ready
                ? hasDraft
                    ? 'Changes are saved automatically.'
                    : 'Auto-save starts after your first change.'
                : 'Auto-save waits for a customer and complete lines.';
    }

    return (
        <p
            className={`mt-4 flex items-start gap-1.5 text-xs ${tone}`}
            role="status"
            aria-live="polite"
        >
            <span className="mt-0.5 shrink-0">{icon}</span>
            <span>{text}</span>
        </p>
    );
}

/**
 * Add, show and remove one picture. The browser shrinks and converts the
 * photo, the server checks and stores it, and the line keeps its id.
 */
function PictureControl({
    label,
    imageUrl,
    error,
    onChange,
}: {
    label: string;
    imageUrl: string | null;
    error?: string;
    onChange: (picture: UploadedPicture | null) => void;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const message = problem ?? error;

    return (
        <div className="flex items-center gap-2">
            {imageUrl ? (
                <span className="relative inline-block">
                    <img
                        src={imageUrl}
                        alt={`Picture for ${label}`}
                        className="size-10 rounded-md border border-slate-200 bg-white object-contain"
                    />
                    <button
                        type="button"
                        aria-label={`Remove picture from ${label}`}
                        className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-slate-900 text-white shadow-sm hover:bg-red-600"
                        onClick={() => {
                            setProblem(null);
                            onChange(null);
                        }}
                    >
                        <X className="size-3" />
                    </button>
                </span>
            ) : (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-slate-600"
                    disabled={busy}
                    onClick={() => inputRef.current?.click()}
                >
                    {busy ? (
                        <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                        <ImagePlus className="size-3.5" />
                    )}
                    {busy ? 'Adding picture…' : 'Add picture'}
                </Button>
            )}
            <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                aria-label={`Choose a picture for ${label}`}
                onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';

                    if (!file) {
                        return;
                    }

                    setBusy(true);
                    setProblem(null);

                    try {
                        onChange(await uploadQuotationPicture(file));
                    } catch (failure) {
                        setProblem(
                            failure instanceof Error
                                ? failure.message
                                : 'The picture could not be added.',
                        );
                    } finally {
                        setBusy(false);
                    }
                }}
            />
            {message && (
                <span className="text-xs text-red-600" role="alert">
                    {message}
                </span>
            )}
        </div>
    );
}

const BUILT_IN_LAYOUT = 'built-in';

/**
 * Which layout the quotation prints with. A saved draft keeps the version it
 * was saved with until "Use the latest version" is chosen.
 */
function LayoutField({
    layouts,
    value,
    currentLayout,
    newerVersion,
    refreshing,
    error,
    onChange,
    onRefresh,
}: {
    layouts: QuotationLayoutChoices;
    value: number | '';
    currentLayout: QuotationLayoutDesign | null;
    newerVersion: boolean;
    refreshing: boolean;
    error?: string;
    onChange: (value: number | '') => void;
    onRefresh: (refresh: boolean) => void;
}) {
    // A deleted layout stays selectable for the draft that already uses it.
    const archived =
        currentLayout?.id != null &&
        !layouts.options.some((option) => option.id === currentLayout.id)
            ? currentLayout
            : null;

    return (
        <div className="sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
                <Label htmlFor="layout_id">Layout</Label>
                <Link
                    href="/sales-executive/layouts"
                    className="text-xs font-medium text-blue-700 hover:underline"
                >
                    Manage layouts
                </Link>
            </div>
            <Select
                value={value === '' ? BUILT_IN_LAYOUT : String(value)}
                onValueChange={(next) =>
                    onChange(next === BUILT_IN_LAYOUT ? '' : Number(next))
                }
            >
                <SelectTrigger
                    id="layout_id"
                    className="mt-1 h-11 border-slate-300"
                    aria-describedby="layout_id_hint"
                    aria-invalid={Boolean(error)}
                >
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={BUILT_IN_LAYOUT}>
                        Standard (built in)
                    </SelectItem>
                    {layouts.options.map((option) => (
                        <SelectItem key={option.id} value={String(option.id)}>
                            {option.title}
                            {option.is_default ? ' · default' : ''}
                        </SelectItem>
                    ))}
                    {archived && archived.id != null && (
                        <SelectItem value={String(archived.id)}>
                            {archived.title} (deleted)
                        </SelectItem>
                    )}
                </SelectContent>
            </Select>
            <p id="layout_id_hint" className="mt-1 text-xs text-slate-500">
                Heading, colour, sections and columns of the printed quotation.
                The live preview follows it.
            </p>
            {newerVersion && (
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-amber-700">
                    This layout was changed after the draft was saved.
                    <button
                        type="button"
                        className="font-semibold underline"
                        onClick={() => onRefresh(true)}
                    >
                        Use the latest version
                    </button>
                </p>
            )}
            {refreshing && (
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    The latest version is used when you save.
                    <button
                        type="button"
                        className="font-semibold underline"
                        onClick={() => onRefresh(false)}
                    >
                        Keep the saved version
                    </button>
                </p>
            )}
            {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
        </div>
    );
}
