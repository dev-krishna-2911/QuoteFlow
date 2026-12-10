/**
 * Quotation layouts: how a quotation prints. The server's
 * App\Models\QuotationLayout::normalize() is the source of truth; this
 * mirrors it so the editor and the live preview look right before saving.
 */

export const LAYOUT_SECTIONS = [
    'header',
    'customer',
    'items',
    'totals',
    'terms',
    'signature',
] as const;

export type LayoutSectionKey = (typeof LAYOUT_SECTIONS)[number];

export const LAYOUT_COLUMNS = [
    'item',
    'description',
    'qty',
    'unit_price',
    'discount',
    'tax',
    'amount',
] as const;

export type LayoutColumnKey = (typeof LAYOUT_COLUMNS)[number];

export type SpecPlacement = 'section' | 'under_item' | 'none';

export const PAGE_USES = {
    all: 'Background, all pages',
    first: 'Background, page 1',
    rest: 'Background, page 2 on',
    append: 'Add after quotation',
    unused: "Don't use",
} as const;

export type PageUse = keyof typeof PAGE_USES;

/** Your own format (E2): letterhead pages and the writing area in mm. */
export type LayoutOwnDesign = {
    pages: { image_id: number; use: PageUse; url?: string }[];
    margins: { top: number; right: number; bottom: number; left: number };
    print_company: boolean;
};

export type QuotationLayoutDesign = {
    id: number | null;
    title: string;
    version: number;
    heading: string;
    accent_color: string;
    sections: { key: LayoutSectionKey; enabled: boolean }[];
    columns: LayoutColumnKey[];
    options: {
        spec_placement: SpecPlacement;
        key_specs: boolean;
        included: boolean;
        unchosen_extras: boolean;
    };
    design?: LayoutOwnDesign | null;
};

export const DEFAULT_LAYOUT: QuotationLayoutDesign = {
    id: null,
    title: 'Standard (built in)',
    version: 1,
    heading: 'QUOTATION',
    accent_color: '#1e3a8a',
    sections: LAYOUT_SECTIONS.map((key) => ({ key, enabled: true })),
    columns: ['item', 'unit_price', 'qty', 'discount', 'tax', 'amount'],
    options: {
        spec_placement: 'section',
        key_specs: true,
        included: true,
        unchosen_extras: false,
    },
    design: null,
};

export function sectionShown(
    layout: QuotationLayoutDesign,
    key: LayoutSectionKey,
): boolean {
    return (
        layout.sections.find((section) => section.key === key)?.enabled ?? false
    );
}

/** Turn-off-able columns, in the order they sit between Item and Amount. */
export function middleColumns(
    layout: QuotationLayoutDesign,
): LayoutColumnKey[] {
    return layout.columns.filter(
        (column) => column !== 'item' && column !== 'amount',
    );
}

export function withMiddleColumns(
    middle: LayoutColumnKey[],
): LayoutColumnKey[] {
    return ['item', ...middle, 'amount'];
}

/** Page pictures of an own design by use, as the PDF reads them. */
export function designPages(design: LayoutOwnDesign | null | undefined): {
    first: string | null;
    rest: string | null;
    append: string[];
} {
    const result = {
        first: null as string | null,
        rest: null as string | null,
        append: [] as string[],
    };

    for (const page of design?.pages ?? []) {
        if (!page.url) {
            continue;
        }

        if (page.use === 'all') {
            result.first ??= page.url;
            result.rest ??= page.url;
        } else if (page.use === 'first') {
            result.first = page.url;
        } else if (page.use === 'rest') {
            result.rest = page.url;
        } else if (page.use === 'append') {
            result.append.push(page.url);
        }
    }

    return result;
}
