import { Fragment } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
    HAND_COLUMN,
    HandContext,
    HandText as T,
} from '@/components/sales-executive/hand-text';
import type { HandEdits } from '@/components/sales-executive/hand-text';
import { formatDate } from '@/lib/format';
import {
    gstHeading,
    gstLines,
    gstRateText,
    gstSummary,
    lineTax,
    splitTax,
    type GstSplit,
} from '@/lib/gst';
import { groupEdges, type QuotationGroupInfo } from '@/lib/quotation-groups';
import {
    arrangeLines,
    includedText,
    type ItemLineInfo,
    comparisonTables,
    keySpecsText,
    type LineSpecRow,
    specTableRows,
} from '@/lib/quotation-item-lines';
import {
    DEFAULT_LAYOUT,
    designPages,
    type LayoutColumnKey,
    type QuotationLayoutDesign,
    sectionShown,
} from '@/lib/quotation-layout';
import { formatValidityDays } from '@/lib/quotation-validity';

/**
 * The quotation document, shared by the print page, the public link and the
 * live preview in the form, so the three cannot drift apart. The dompdf
 * template (resources/views/pdf/quotation.blade.php) follows the same
 * layout rules; keep it in step when this changes.
 *
 * The quotation's layout (a snapshot) decides the heading, the colour, the
 * order of the sections, which ones print, and the item table columns.
 *
 * - `page`: fixed A4 width (794 px), as printed. Used by print and preview.
 * - `screen`: responsive, for reading on a phone. Used by the public link.
 */

export type QuotationDocumentItem = Omit<
    ItemLineInfo,
    'name' | 'quantity' | 'unit'
> & {
    group_id?: number | string | null;
    name: string;
    sku: string | null;
    description: string | null;
    specifications: string | null;
    unit: string | null;
    unit_price: number;
    quantity: number;
    discount_percent: number;
    tax_rate: number;
    line_total: number;
    /** The line's tax as saved; worked out from the line when absent. */
    line_tax?: number;
    image_url?: string | null;
    /** This line's picture is left off the quotation. */
    hide_image?: boolean;
};

export type QuotationDocumentCharge = {
    name: string;
    description: string | null;
    amount: number;
    tax_rate: number;
    /** Amount plus its tax. */
    line_total: number;
};

export type QuotationDocumentCustomer = {
    name: string | null;
    company: string | null;
    contact_person: string | null;
    email: string | null;
    phone: string | null;
    billing_address: string | null;
    tax_number: string | null;
    country: string | null;
    state: string | null;
    city: string | null;
    postal_code: string | null;
};

export type QuotationDocumentData = {
    /** Null while the quotation has not been saved yet (live preview). */
    number: string | null;
    title: string | null;
    status_label: string;
    currency: string;
    issue_date: string;
    valid_until: string | null;
    validity_days?: number | null;
    subtotal: number;
    discount_total: number;
    additional_charges_total: number;
    additional_tax_total: number;
    tax_total: number;
    total: number;
    notes: string | null;
    terms: string | null;
    payment_terms: string | null;
    delivery_terms: string | null;
    warranty_terms: string | null;
    /** Uploaded pages printed after the quotation. */
    annexure_urls?: string[];
    sales_executive: string | null;
    customer: QuotationDocumentCustomer;
    items: QuotationDocumentItem[];
    groups?: QuotationGroupInfo[];
    additional_charges: QuotationDocumentCharge[];
    /** Leave every picture out, without deleting any. */
    hide_images?: boolean;
    /** Show the tax as CGST + SGST ('intra') or IGST ('inter'); one "Tax" line when unset. */
    gst_split?: GstSplit;
    /** Compare item lines of one category side by side (A12). */
    show_comparison?: boolean;
    /** The "From" part (P5), from the profile copy; company settings when missing. */
    from?: QuotationDocumentFrom | null;
    /** The layout snapshot; the built-in Standard design when missing. */
    layout?: QuotationLayoutDesign | null;
    /** Typed on the page by hand (E4); replaces the generated text where set. */
    manual?: HandEdits | null;
};

export type QuotationDocumentFrom = {
    company_name: string;
    company_address: string;
    company_gst: string;
    name: string;
    designation: string;
    email: string;
    phone: string;
    /** Null when there is none or "Print signature" is off. */
    signature_url: string | null;
    /** The salesman's own logo; the company logo prints without one. */
    logo_url?: string | null;
};

export type QuotationDocumentCompany = {
    name: string;
    email: string | null;
    phone: string | null;
    address: string | null;
    logo_url: string | null;
    /** Department line under the company, e.g. "Laser industry (LI)". */
    department: string | null;
};

type Variant = 'page' | 'screen';

const SIZES: Record<
    Variant,
    {
        article: string;
        cell: string;
        th: string;
        small: string;
        label: string;
        brand: string;
        heading: string;
        grand: string;
        gap: string;
    }
> = {
    page: {
        article:
            'w-[794px] px-[42px] py-[40px] text-[11px] leading-snug shadow-lg print:w-full print:shadow-none',
        cell: 'px-1.5 py-1.5',
        th: 'px-1.5 py-1.5 text-[9px]',
        small: 'text-[9px]',
        label: 'text-[9px]',
        brand: 'text-[20px] leading-tight',
        heading: 'text-[18px]',
        grand: 'text-[13px]',
        gap: 'mt-4',
    },
    screen: {
        article:
            'w-full rounded-2xl border border-slate-200 px-6 py-7 text-[12px] leading-relaxed shadow-2xl shadow-black/40 sm:px-9 sm:py-10 print:rounded-none print:border-0 print:shadow-none',
        cell: 'px-2 py-2',
        th: 'px-2 py-2 text-[10px]',
        small: 'text-[10px]',
        label: 'text-[10px]',
        brand: 'text-xl',
        heading: 'text-lg',
        grand: 'text-base',
        gap: 'mt-6',
    },
};

export function QuotationDocument({
    quotation,
    company,
    variant = 'page',
    className = '',
    editing = false,
    hand: handOverride,
}: {
    quotation: QuotationDocumentData;
    company: QuotationDocumentCompany;
    variant?: Variant;
    className?: string;
    /** Edit manually: every typed spot becomes editable in place. */
    editing?: boolean;
    /** The edits to show instead of quotation.manual (the editor's own copy). */
    hand?: HandEdits | null;
}) {
    const hand =
        handOverride !== undefined ? handOverride : (quotation.manual ?? null);
    const rowHidden = (row: string) => hand?.hide.includes(row) ?? false;
    const rowsAdded = (row: string) => hand?.add[row] ?? 0;
    const size = SIZES[variant];
    const money = (value: number) => formatMoney(value, quotation.currency);
    const showImages = !quotation.hide_images;
    const from = quotation.from ?? null;
    const companyName = from?.company_name || company.name;
    const companyAddress = from ? from.company_address : company.address;
    const salesmanName = from?.name || quotation.sales_executive || '';
    const customer = quotation.customer;
    const locality = [
        customer.city,
        customer.state,
        customer.postal_code,
        customer.country,
    ].filter(Boolean);
    const validity =
        quotation.valid_until && quotation.validity_days != null
            ? `${formatDate(quotation.valid_until)} (${formatValidityDays(quotation.validity_days)})`
            : quotation.valid_until
              ? formatDate(quotation.valid_until)
              : '—';
    const number = quotation.number ?? 'Not saved yet';

    // The print page has no other heading; the public page has its own h1.
    const Heading = variant === 'page' ? 'h1' : 'h2';
    const td = `${size.cell} align-top`;
    const num = `${size.cell} text-right align-top whitespace-nowrap`;
    const layout = quotation.layout ?? DEFAULT_LAYOUT;
    // Own letterhead: company details print only when asked; the page
    // pictures show on the A4 page, not on the phone-friendly screen view.
    const showCompany = !layout.design || layout.design.print_company;
    const own = variant === 'page' ? (layout.design ?? null) : null;
    const ownPages = designPages(own);
    const ownStyle: CSSProperties = own
        ? {
              padding: `${own.margins.top}mm ${own.margins.right}mm ${own.margins.bottom}mm ${own.margins.left}mm`,
              minHeight: '297mm',
              backgroundImage: [ownPages.first, ownPages.rest]
                  .filter(Boolean)
                  .map((url) => `url("${url}")`)
                  .join(', '),
              backgroundSize: '210mm 297mm',
              backgroundRepeat: [
                  ownPages.first ? 'no-repeat' : null,
                  ownPages.rest ? 'repeat-y' : null,
              ]
                  .filter(Boolean)
                  .join(', '),
              backgroundPosition: [
                  ownPages.first ? '0 0' : null,
                  ownPages.rest ? (ownPages.first ? '0 297mm' : '0 0') : null,
              ]
                  .filter(Boolean)
                  .join(', '),
          }
        : {};
    const columns = layout.columns;
    const descriptionColumn = columns.includes('description');
    const columnHeads: Record<LayoutColumnKey, [string, boolean]> = {
        item: ['Product / service', false],
        description: ['Description', false],
        qty: ['Qty', true],
        unit_price: ['Unit price', true],
        discount: ['Disc.', true],
        tax: [gstHeading(quotation.gst_split), true],
        amount: ['Line total', true],
    };
    // GST shown split: CGST and SGST get a column each (IGST one), rate over
    // amount, and a GST summary follows the totals. Same as the PDF.
    const gstIntra = quotation.gst_split === 'intra';
    const gstOn = Boolean(quotation.gst_split);
    const span = columns.length + (gstIntra && columns.includes('tax') ? 1 : 0);
    const summary = gstSummary(quotation.gst_split, [
        ...quotation.items.map((item) => ({
            rate: item.tax_rate,
            ...lineTax(item),
        })),
        ...quotation.additional_charges.map((charge) => ({
            rate: charge.tax_rate,
            taxable: charge.amount,
            tax: Math.round((charge.line_total - charge.amount) * 100) / 100,
        })),
    ]);
    const totalLines = gstLines(
        quotation.gst_split,
        quotation.tax_total,
        summary,
    );

    const header = (
        // Company left, QUOTATION right: a long address wraps inside its
        // own column instead of pushing the heading under it.
        <header className="flex items-start justify-between gap-6 border-b-2 border-[var(--accent)] pb-3">
            {sectionShown(layout, 'header') && showCompany ? (
                <div className="max-w-[65%] min-w-0 flex-1 break-words">
                    {(from?.logo_url ?? company.logo_url) && (
                        <img
                            src={from?.logo_url ?? company.logo_url ?? ''}
                            alt=""
                            className="mb-2 h-10 w-auto object-contain"
                        />
                    )}
                    <div
                        className={`font-bold text-[var(--accent)] ${size.brand}`}
                    >
                        <T k="company.name">{companyName}</T>
                    </div>
                    {companyAddress && (
                        <div className="text-slate-500">
                            <T k="company.address">{companyAddress}</T>
                        </div>
                    )}
                    {from?.company_gst && (
                        <div className="text-slate-500">
                            GSTIN: {from.company_gst}
                        </div>
                    )}
                    {(company.email || company.phone) && (
                        <div className="text-slate-500">
                            {[company.email, company.phone]
                                .filter(Boolean)
                                .join('  |  ')}
                        </div>
                    )}
                    {company.department && (
                        <div className="text-slate-500">
                            {company.department}
                        </div>
                    )}
                </div>
            ) : (
                <div />
            )}
            <div className="shrink-0 text-right">
                <Heading
                    className={`m-0 font-bold tracking-[1px] text-[var(--accent)] ${size.heading}`}
                >
                    <T k="heading">{layout.heading}</T>
                </Heading>
                <div>{number}</div>
                <div className="text-slate-500">{quotation.status_label}</div>
                <div className="text-slate-500">{quotation.currency}</div>
            </div>
        </header>
    );

    const customerBlock = (
        <div
            className={`flex items-start justify-between gap-6 ${variant === 'page' ? 'mt-3.5' : 'mt-5 flex-wrap'}`}
        >
            {sectionShown(layout, 'customer') ? (
                <div
                    className={`rounded-md border border-slate-200 bg-slate-100 p-2.5 ${variant === 'page' ? 'w-1/2' : 'w-full sm:w-[calc(50%-12px)]'}`}
                >
                    <div
                        className={`${size.label} tracking-[1px] text-slate-500 uppercase`}
                    >
                        Prepared for
                    </div>
                    <div className="font-bold">
                        <T k="cust.name">{customer.name ?? '—'}</T>
                    </div>
                    {customer.company && (
                        <div>
                            <T k="cust.company">{customer.company}</T>
                        </div>
                    )}
                    {customer.contact_person && (
                        <div>
                            <T k="cust.contact">
                                {`Contact: ${customer.contact_person}`}
                            </T>
                        </div>
                    )}
                    {customer.email && (
                        <div>
                            <T k="cust.email">{customer.email}</T>
                        </div>
                    )}
                    {customer.phone && (
                        <div>
                            <T k="cust.phone">{customer.phone}</T>
                        </div>
                    )}
                    {customer.billing_address && (
                        <div className="text-slate-500">
                            <T k="cust.address">{customer.billing_address}</T>
                        </div>
                    )}
                    {locality.length > 0 && (
                        <div className="text-slate-500">
                            <T k="cust.locality">{locality.join(', ')}</T>
                        </div>
                    )}
                    {customer.tax_number && (
                        <div className="text-slate-500">
                            <T k="cust.tax">{`Tax/GST: ${customer.tax_number}`}</T>
                        </div>
                    )}
                </div>
            ) : (
                <div className={variant === 'page' ? 'w-1/2' : 'hidden'} />
            )}

            <dl
                className={
                    variant === 'page'
                        ? 'w-1/2 text-right'
                        : 'w-full sm:w-[calc(50%-12px)] sm:text-right'
                }
            >
                {[
                    ['Quotation title', quotation.title || '—', 'meta.title'],
                    [
                        'Issue date',
                        formatDate(quotation.issue_date),
                        'meta.issue',
                    ],
                    ['Valid until', validity, 'meta.valid'],
                    [
                        'Sales executive',
                        [salesmanName, from?.designation]
                            .filter(Boolean)
                            .join(', ') || '—',
                        'meta.exec',
                    ],
                    ...(from && (from.phone || from.email)
                        ? [
                              [
                                  'Contact',
                                  [from.phone, from.email]
                                      .filter(Boolean)
                                      .join(' · '),
                                  'meta.contact',
                              ],
                          ]
                        : []),
                ].map(([label, value, key]) => (
                    <div
                        key={label}
                        className="flex items-start justify-between gap-3 py-1 sm:justify-end"
                    >
                        <dt
                            className={`${size.label} tracking-[1px] text-slate-500 uppercase`}
                        >
                            {label}
                        </dt>
                        <dd className="min-w-0 font-medium">
                            <T k={key}>{value}</T>
                        </dd>
                    </div>
                ))}
            </dl>
        </div>
    );

    const arranged = arrangeLines(quotation.items);
    const rowItems = arranged.rows.map((row) => row.item);
    const placement = layout.options.spec_placement;
    const specTable = (rows: LineSpecRow[]) => (
        <table className="w-full border-collapse">
            <tbody>
                {specTableRows(rows).map((entry, index) =>
                    'heading' in entry ? (
                        <tr key={index} className="bg-slate-100">
                            <td
                                colSpan={2}
                                className={`${size.cell} ${size.small} font-bold tracking-wide text-slate-700 uppercase`}
                            >
                                {entry.heading}
                            </td>
                        </tr>
                    ) : (
                        <tr key={index} className="border-b border-slate-200">
                            <td
                                className={`${size.cell} w-[45%] text-slate-600`}
                            >
                                {entry.row.name}
                            </td>
                            <td className={size.cell}>
                                {entry.row.value ?? '—'}
                                {entry.row.unit && entry.row.value
                                    ? ` ${entry.row.unit}`
                                    : ''}
                            </td>
                        </tr>
                    ),
                )}
            </tbody>
        </table>
    );

    const itemTable = (
        <div className={`${size.gap} overflow-x-auto`}>
            <table className="w-full border-collapse">
                <thead>
                    <tr className="bg-[var(--accent)]">
                        {columns.map((column) =>
                            column === 'tax' && gstIntra ? (
                                <Fragment key={column}>
                                    <HeaderCell size={size.th} right>
                                        CGST
                                    </HeaderCell>
                                    <HeaderCell size={size.th} right>
                                        SGST
                                    </HeaderCell>
                                </Fragment>
                            ) : (
                                <HeaderCell
                                    key={column}
                                    size={size.th}
                                    right={columnHeads[column][1]}
                                >
                                    {columnHeads[column][0]}
                                </HeaderCell>
                            ),
                        )}
                    </tr>
                </thead>
                <tbody>
                    {quotation.items.length === 0 && (
                        <tr className="border-b border-slate-200">
                            <td
                                colSpan={span}
                                className={`${td} text-center text-slate-500`}
                            >
                                No lines yet.
                            </td>
                        </tr>
                    )}
                    {arranged.rows.map((row, index) => {
                        const item = row.item;
                        const edge = groupEdges(
                            rowItems,
                            index,
                            quotation.groups,
                        );
                        const keySpecs =
                            row.subNumber === null && layout.options.key_specs
                                ? keySpecsText(item.spec_rows)
                                : '';
                        const underSpecs =
                            row.subNumber === null && placement === 'under_item'
                                ? (arranged.specs.find(
                                      (entry) => entry.main === item,
                                  )?.rows ?? [])
                                : [];

                        const rowKey = `r${index}`;
                        const hidden = rowHidden(rowKey);
                        const added = rowsAdded(rowKey);

                        return (
                            <Fragment key={`${item.name}-${index}`}>
                                {edge.starts && edge.group && (
                                    <tr className="border-b border-blue-200 bg-blue-50">
                                        <td
                                            colSpan={span}
                                            className={`${size.cell} font-bold text-[var(--accent)]`}
                                        >
                                            {showImages &&
                                                edge.group.image_url && (
                                                    <img
                                                        src={
                                                            edge.group.image_url
                                                        }
                                                        alt=""
                                                        className="mr-2 inline-block size-6 rounded-sm bg-white object-contain align-middle"
                                                    />
                                                )}
                                            <T k={`${rowKey}.group`}>
                                                {edge.group.name}
                                            </T>
                                        </td>
                                    </tr>
                                )}
                                {(!hidden || editing) && (
                                    <tr
                                        data-row={rowKey}
                                        data-removed={hidden ? '1' : undefined}
                                        className={`border-b border-slate-200 ${hidden ? 'bg-red-50 line-through opacity-50' : ''}`}
                                    >
                                        {columns.map((column) => {
                                            switch (column) {
                                                case 'item':
                                                    return (
                                                        <td
                                                            key="item"
                                                            className={`${td} ${edge.group ? 'pl-4' : ''} ${row.subNumber ? 'pl-6' : ''}`}
                                                        >
                                                            {row.subNumber && (
                                                                <span className="mr-1 text-slate-500">
                                                                    {
                                                                        row.subNumber
                                                                    }
                                                                </span>
                                                            )}
                                                            {showImages &&
                                                                !item.hide_image &&
                                                                item.image_url && (
                                                                    <img
                                                                        src={
                                                                            item.image_url
                                                                        }
                                                                        alt=""
                                                                        className="float-left mr-2 mb-1 size-12 rounded-sm border border-slate-200 bg-white object-contain"
                                                                    />
                                                                )}
                                                            <span className="font-bold">
                                                                <T
                                                                    k={`${rowKey}.name`}
                                                                >
                                                                    {item.name}
                                                                </T>
                                                            </span>
                                                            {item.sku && (
                                                                <span className="text-slate-500">
                                                                    {' '}
                                                                    ({item.sku})
                                                                </span>
                                                            )}
                                                            {item.description &&
                                                                !descriptionColumn && (
                                                                    <div
                                                                        className={`${size.small} text-slate-500`}
                                                                    >
                                                                        <T
                                                                            k={`${rowKey}.desc`}
                                                                        >
                                                                            {
                                                                                item.description
                                                                            }
                                                                        </T>
                                                                    </div>
                                                                )}
                                                            {item.specifications && (
                                                                <div
                                                                    className={`${size.small} text-slate-500`}
                                                                >
                                                                    {
                                                                        item.specifications
                                                                    }
                                                                </div>
                                                            )}
                                                            {keySpecs && (
                                                                <div
                                                                    className={`${size.small} text-slate-600`}
                                                                >
                                                                    {keySpecs}
                                                                </div>
                                                            )}
                                                            {layout.options
                                                                .included &&
                                                                row.included
                                                                    .length >
                                                                    0 && (
                                                                    <div
                                                                        className={`${size.small} text-slate-600`}
                                                                    >
                                                                        <span className="font-semibold">
                                                                            Included:
                                                                        </span>{' '}
                                                                        {includedText(
                                                                            row.included,
                                                                        )}
                                                                    </div>
                                                                )}
                                                        </td>
                                                    );
                                                case 'description':
                                                    return (
                                                        <td
                                                            key={column}
                                                            className={`${td} ${size.small} text-slate-600`}
                                                        >
                                                            <T
                                                                k={`${rowKey}.desc`}
                                                            >
                                                                {
                                                                    item.description
                                                                }
                                                            </T>
                                                        </td>
                                                    );
                                                case 'qty':
                                                    return (
                                                        <td
                                                            key={column}
                                                            className={num}
                                                        >
                                                            <T
                                                                k={`${rowKey}.qty`}
                                                            >
                                                                {`${item.quantity} ${item.unit ?? ''}`.trim()}
                                                            </T>
                                                        </td>
                                                    );
                                                case 'unit_price':
                                                    return (
                                                        <td
                                                            key={column}
                                                            className={num}
                                                        >
                                                            <T
                                                                k={`${rowKey}.price`}
                                                            >
                                                                {money(
                                                                    item.unit_price,
                                                                )}
                                                            </T>
                                                        </td>
                                                    );
                                                case 'discount':
                                                    return (
                                                        <td
                                                            key={column}
                                                            className={num}
                                                        >
                                                            <T
                                                                k={`${rowKey}.disc`}
                                                            >
                                                                {`${item.discount_percent.toFixed(2)}%`}
                                                            </T>
                                                        </td>
                                                    );
                                                case 'tax': {
                                                    if (!gstOn) {
                                                        return (
                                                            <td
                                                                key={column}
                                                                className={num}
                                                            >
                                                                <T
                                                                    k={`${rowKey}.tax`}
                                                                >
                                                                    {gstRateText(
                                                                        quotation.gst_split,
                                                                        item.tax_rate,
                                                                    )}
                                                                </T>
                                                            </td>
                                                        );
                                                    }

                                                    const tax =
                                                        lineTax(item).tax;
                                                    const [cgst, sgst] =
                                                        splitTax(tax);
                                                    const cell = (
                                                        key: string,
                                                        rate: number,
                                                        amount: number,
                                                    ) => (
                                                        <td
                                                            key={key}
                                                            className={`${num} whitespace-nowrap`}
                                                        >
                                                            <T
                                                                k={`${rowKey}.${key}`}
                                                            >
                                                                {`${rate.toFixed(2)}%`}
                                                            </T>
                                                            <div className="text-slate-500">
                                                                {money(amount)}
                                                            </div>
                                                        </td>
                                                    );

                                                    return gstIntra ? (
                                                        <Fragment key={column}>
                                                            {cell(
                                                                'cgst',
                                                                item.tax_rate /
                                                                    2,
                                                                cgst,
                                                            )}
                                                            {cell(
                                                                'sgst',
                                                                item.tax_rate /
                                                                    2,
                                                                sgst,
                                                            )}
                                                        </Fragment>
                                                    ) : (
                                                        cell(
                                                            'tax',
                                                            item.tax_rate,
                                                            tax,
                                                        )
                                                    );
                                                }
                                                case 'amount':
                                                    return (
                                                        <td
                                                            key={column}
                                                            className={num}
                                                        >
                                                            <T
                                                                k={`${rowKey}.amount`}
                                                            >
                                                                {money(
                                                                    item.line_total,
                                                                )}
                                                            </T>
                                                        </td>
                                                    );
                                            }
                                        })}
                                    </tr>
                                )}
                                {Array.from({ length: added }, (_, n) => (
                                    <tr
                                        key={`added-${n}`}
                                        data-row={`a.${rowKey}.${n + 1}`}
                                        className="border-b border-slate-200"
                                    >
                                        {columns.map((column) => (
                                            <Fragment key={column}>
                                                <td
                                                    className={
                                                        column === 'item' ||
                                                        column === 'description'
                                                            ? td
                                                            : num
                                                    }
                                                >
                                                    <T
                                                        k={`a.${rowKey}.${n + 1}.${HAND_COLUMN[column]}`}
                                                        blank
                                                    />
                                                </td>
                                                {column === 'tax' &&
                                                    gstIntra && (
                                                        <td className={num} />
                                                    )}
                                            </Fragment>
                                        ))}
                                    </tr>
                                ))}
                                {underSpecs.length > 0 && (
                                    <tr className="border-b border-slate-200">
                                        <td
                                            colSpan={span}
                                            className={`${size.cell} pl-6`}
                                        >
                                            {specTable(underSpecs)}
                                        </td>
                                    </tr>
                                )}
                                {edge.ends && edge.group && (
                                    <tr className="border-b border-slate-200 bg-slate-50">
                                        <td
                                            colSpan={span - 1}
                                            className={`${size.cell} font-bold text-slate-700`}
                                        >
                                            {edge.group.name} subtotal
                                        </td>
                                        <td className={`${num} font-bold`}>
                                            <T k={`${rowKey}.groupsub`}>
                                                {money(edge.group.subtotal)}
                                            </T>
                                        </td>
                                    </tr>
                                )}
                            </Fragment>
                        );
                    })}
                </tbody>
            </table>
            {layout.options.unchosen_extras && arranged.unchosen.length > 0 && (
                <div className={size.gap}>
                    <SectionTitle>
                        Optional extras (not included in the total)
                    </SectionTitle>
                    <table className="w-full border-collapse">
                        <tbody>
                            {arranged.unchosen.flatMap((entry) =>
                                entry.extras.map((extra, index) => (
                                    <tr
                                        key={`${entry.number}-${index}`}
                                        className="border-b border-slate-200"
                                    >
                                        <td className={td}>
                                            <span className="font-bold">
                                                {extra.name}
                                            </span>
                                            <span
                                                className={`${size.small} block text-slate-500`}
                                            >
                                                For item {entry.number},{' '}
                                                {entry.main.name}
                                            </span>
                                        </td>
                                        <td className={num}>
                                            {extra.quantity} {extra.unit}
                                        </td>
                                        <td className={num}>
                                            {money(extra.unit_price)}
                                        </td>
                                        <td className={num}>
                                            + {extra.tax_rate.toFixed(2)}% tax
                                        </td>
                                    </tr>
                                )),
                            )}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );

    // After the price table and totals (decision A3), one table per item.
    const specsBlock =
        placement === 'section' && arranged.specs.length > 0 ? (
            <div className={size.gap}>
                <SectionTitle>Technical specifications</SectionTitle>
                {arranged.specs.map((entry) => (
                    <div key={entry.number} className="mt-2 break-inside-avoid">
                        <p className="font-bold text-[var(--accent)]">
                            Item {entry.number} – {entry.main.name}
                            {entry.main.sku ? ` (${entry.main.sku})` : ''}
                        </p>
                        {specTable(entry.rows)}
                    </div>
                ))}
            </div>
        ) : null;
    const comparisons = quotation.show_comparison
        ? comparisonTables(quotation.items)
        : [];
    const compareBlock =
        comparisons.length > 0 ? (
            <>
                {comparisons.map((table) => (
                    <div key={table.category} className={size.gap}>
                        <SectionTitle>
                            Comparison – {table.category}
                        </SectionTitle>
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left">
                                <thead>
                                    <tr className="bg-slate-100 text-[0.85em] font-bold tracking-[0.5px] text-slate-700 uppercase">
                                        <td className="w-[28%] px-1.5 py-1">
                                            Parameter
                                        </td>
                                        {table.lines.map((line, index) => (
                                            <td
                                                key={index}
                                                className="px-1.5 py-1"
                                            >
                                                {line.name}
                                                {line.sku
                                                    ? ` (${line.sku})`
                                                    : ''}
                                            </td>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {table.rows.map((row) => (
                                        <tr
                                            key={row.name}
                                            className={`border-b border-slate-200 ${row.differs ? 'bg-amber-100' : ''}`}
                                        >
                                            <td className="px-1.5 py-1 text-slate-600">
                                                {row.name}
                                            </td>
                                            {row.values.map((value, index) => (
                                                <td
                                                    key={index}
                                                    className="px-1.5 py-1"
                                                >
                                                    {value ?? '—'}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ))}
            </>
        ) : null;
    // Datasheets of ticked lines, then the annexure.
    const datasheetPages = [
        ...new Set(
            quotation.items.flatMap((item) =>
                item.attach_datasheet ? (item.datasheet_urls ?? []) : [],
            ),
        ),
        ...(quotation.annexure_urls ?? []),
    ];
    const totalsShown = sectionShown(layout, 'totals');

    const totals = (
        <>
            <div className="mt-2.5 flex justify-end">
                <dl
                    className={
                        variant === 'page' ? 'w-[45%]' : 'w-full max-w-[320px]'
                    }
                >
                    <TotalRow
                        label="Subtotal"
                        k="t.subtotal"
                        value={money(quotation.subtotal)}
                    />
                    <TotalRow
                        label="Item discounts"
                        k="t.discount"
                        value={`-${money(quotation.discount_total)}`}
                    />
                    {quotation.additional_charges_total > 0 && (
                        <TotalRow
                            label="Additional charges"
                            k="t.charges"
                            value={money(quotation.additional_charges_total)}
                        />
                    )}
                    {quotation.additional_tax_total > 0 && (
                        <TotalRow
                            label="Additional charges tax"
                            k="t.chargetax"
                            value={money(quotation.additional_tax_total)}
                        />
                    )}
                    {totalLines.length > 0 ? (
                        totalLines.map((line) => (
                            <TotalRow
                                key={line.key}
                                label={line.label}
                                k={line.key}
                                value={money(line.amount)}
                            />
                        ))
                    ) : (
                        <TotalRow
                            label="Tax"
                            k="t.tax"
                            value={money(quotation.tax_total)}
                        />
                    )}
                    <div
                        className={`mt-1 flex items-center justify-between border-t-2 border-[var(--accent)] pt-1.5 font-bold text-[var(--accent)] ${size.grand}`}
                    >
                        <dt>Grand total</dt>
                        <dd>
                            <T k="t.grand">{money(quotation.total)}</T>
                        </dd>
                    </div>
                </dl>
            </div>

            {summary.length > 0 && (
                <section className={size.gap}>
                    <SectionTitle>GST summary</SectionTitle>
                    <table className="w-full border-collapse">
                        <thead>
                            <tr className="bg-[var(--accent)]">
                                <HeaderCell size={size.th}>GST rate</HeaderCell>
                                <HeaderCell size={size.th} right>
                                    Taxable value
                                </HeaderCell>
                                {gstIntra ? (
                                    <>
                                        <HeaderCell size={size.th} right>
                                            CGST
                                        </HeaderCell>
                                        <HeaderCell size={size.th} right>
                                            SGST
                                        </HeaderCell>
                                    </>
                                ) : (
                                    <HeaderCell size={size.th} right>
                                        IGST
                                    </HeaderCell>
                                )}
                                <HeaderCell size={size.th} right>
                                    Total tax
                                </HeaderCell>
                            </tr>
                        </thead>
                        <tbody>
                            {[
                                ...summary.map((row) => ({
                                    ...row,
                                    label: `${row.rate.toFixed(2)}%`,
                                    total: false,
                                })),
                                {
                                    label: 'Total',
                                    rate: 0,
                                    taxable: summary.reduce(
                                        (sum, row) => sum + row.taxable,
                                        0,
                                    ),
                                    tax: summary.reduce(
                                        (sum, row) => sum + row.tax,
                                        0,
                                    ),
                                    cgst: summary.reduce(
                                        (sum, row) => sum + row.cgst,
                                        0,
                                    ),
                                    sgst: summary.reduce(
                                        (sum, row) => sum + row.sgst,
                                        0,
                                    ),
                                    total: true,
                                },
                            ].map((row) => (
                                <tr
                                    key={row.label}
                                    className={`border-b border-slate-200 ${row.total ? 'bg-slate-100 font-bold' : ''}`}
                                >
                                    <td className={td}>
                                        {row.label}
                                        {gstIntra && !row.total && (
                                            <span className="text-slate-500">
                                                {` (${(row.rate / 2).toFixed(2)}% + ${(row.rate / 2).toFixed(2)}%)`}
                                            </span>
                                        )}
                                    </td>
                                    <td className={num}>
                                        {money(row.taxable)}
                                    </td>
                                    {gstIntra ? (
                                        <>
                                            <td className={num}>
                                                {money(row.cgst)}
                                            </td>
                                            <td className={num}>
                                                {money(row.sgst)}
                                            </td>
                                        </>
                                    ) : (
                                        <td className={num}>
                                            {money(row.tax)}
                                        </td>
                                    )}
                                    <td className={num}>{money(row.tax)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>
            )}

            {quotation.additional_charges.length > 0 && (
                <section className={size.gap}>
                    <SectionTitle>Additional charges</SectionTitle>
                    <table className="w-full border-collapse">
                        <thead>
                            <tr className="bg-[var(--accent)]">
                                <HeaderCell size={size.th}>Charge</HeaderCell>
                                <HeaderCell size={size.th} right>
                                    Amount
                                </HeaderCell>
                                <HeaderCell size={size.th} right>
                                    Tax
                                </HeaderCell>
                                <HeaderCell size={size.th} right>
                                    Total
                                </HeaderCell>
                            </tr>
                        </thead>
                        <tbody>
                            {quotation.additional_charges.map(
                                (charge, index) => (
                                    <tr
                                        key={`${charge.name}-${index}`}
                                        className="border-b border-slate-200"
                                    >
                                        <td className={td}>
                                            <T k={`c${index}.name`}>
                                                {charge.name}
                                            </T>
                                            {charge.description && (
                                                <div
                                                    className={`${size.small} text-slate-500`}
                                                >
                                                    {charge.description}
                                                </div>
                                            )}
                                        </td>
                                        <td className={num}>
                                            <T k={`c${index}.amount`}>
                                                {money(charge.amount)}
                                            </T>
                                        </td>
                                        <td className={num}>
                                            <T k={`c${index}.tax`}>
                                                {`${charge.tax_rate.toFixed(2)}%`}
                                            </T>
                                        </td>
                                        <td className={num}>
                                            <T k={`c${index}.total`}>
                                                {money(charge.line_total)}
                                            </T>
                                        </td>
                                    </tr>
                                ),
                            )}
                        </tbody>
                    </table>
                </section>
            )}
        </>
    );

    const terms = (
        <>
            <section
                className={`${size.gap} grid gap-x-4 ${variant === 'page' ? 'grid-cols-2' : 'sm:grid-cols-2'}`}
            >
                <div>
                    {quotation.payment_terms && (
                        <TermsBlock
                            title="Payment terms"
                            k="terms.payment"
                            body={quotation.payment_terms}
                        />
                    )}
                    {quotation.delivery_terms && (
                        <TermsBlock
                            title="Delivery terms"
                            k="terms.delivery"
                            body={quotation.delivery_terms}
                        />
                    )}
                    {quotation.validity_days != null &&
                        quotation.valid_until && (
                            <TermsBlock
                                title="Validity"
                                k="terms.validity"
                                body={`${formatValidityDays(quotation.validity_days)} from the issue date (until ${formatDate(quotation.valid_until)})`}
                            />
                        )}
                </div>
                <div>
                    {quotation.warranty_terms && (
                        <TermsBlock
                            title="Warranty terms"
                            k="terms.warranty"
                            body={quotation.warranty_terms}
                        />
                    )}
                    {quotation.terms && (
                        <TermsBlock
                            title="Terms & conditions"
                            k="terms.other"
                            body={quotation.terms}
                        />
                    )}
                </div>
            </section>

            {quotation.notes && (
                <section className="mt-2">
                    <TermsBlock
                        title="Notes"
                        k="terms.notes"
                        body={quotation.notes}
                    />
                </section>
            )}
        </>
    );

    const signature = (
        <div
            className={`mt-10 grid gap-8 ${variant === 'page' ? 'grid-cols-2' : 'sm:grid-cols-2'}`}
        >
            <div
                className={`border-t border-slate-400 pt-1 ${size.small} text-slate-600`}
            >
                <T k="sig.customer">
                    Customer acceptance: name, signature and date
                </T>
            </div>
            <div
                className={`border-t border-slate-400 pt-1 ${size.small} text-slate-600 ${variant === 'page' ? 'text-right' : 'sm:text-right'}`}
            >
                {from?.signature_url && (
                    <img
                        src={from.signature_url}
                        alt="Signature"
                        className={`mb-1 max-h-[60px] max-w-[160px] object-contain ${variant === 'page' ? 'ml-auto' : 'sm:ml-auto'}`}
                    />
                )}
                <T k="sig.company">
                    {`For ${companyName}, authorised signatory`}
                </T>
                {salesmanName && (
                    <div>
                        <T k="sig.name">
                            {`${salesmanName}${from?.designation ? `, ${from.designation}` : ''}`}
                        </T>
                    </div>
                )}
            </div>
        </div>
    );

    const blocks: Record<string, ReactNode> = {
        header,
        customer: customerBlock,
        items: (
            <>
                {itemTable}
                {!totalsShown && specsBlock}
                {!totalsShown && compareBlock}
            </>
        ),
        totals: (
            <>
                {totals}
                {specsBlock}
                {compareBlock}
            </>
        ),
        terms,
        signature,
    };

    return (
        <HandContext.Provider value={{ edits: hand, editing }}>
            <article
                className={`mx-auto max-w-full bg-white text-slate-900 ${size.article} ${className}`}
                style={
                    {
                        '--accent': layout.accent_color,
                        ...ownStyle,
                    } as CSSProperties
                }
            >
                {layout.sections.map((section) =>
                    // The customer slot also holds the dates, so it always prints.
                    section.enabled ||
                    section.key === 'customer' ||
                    section.key === 'header' ? (
                        <Fragment key={section.key}>
                            {blocks[section.key]}
                        </Fragment>
                    ) : null,
                )}

                <footer className="mt-6 flex items-center justify-between border-t border-slate-200 pt-2 text-[8px] text-slate-400">
                    <span>
                        {companyName} | {number}
                    </span>
                    <span>
                        Valid until{' '}
                        {quotation.valid_until
                            ? formatDate(quotation.valid_until)
                            : '—'}
                    </span>
                </footer>

                {own &&
                    ownPages.append.map((url) => (
                        // Pages added after the quotation, full size, each on its own page.
                        <img
                            key={url}
                            src={url}
                            alt=""
                            className="block max-w-none break-before-page"
                            style={{
                                width: '210mm',
                                height: '297mm',
                                marginLeft: `-${own.margins.left}mm`,
                                marginTop: `${own.margins.bottom + 8}mm`,
                            }}
                        />
                    ))}

                {datasheetPages.map((url) => (
                    // Datasheet pages of ticked items (A14), after the design's added pages.
                    <div
                        key={url}
                        className="mt-6 break-before-page text-center"
                    >
                        <img
                            src={url}
                            alt="Attached page"
                            className="inline-block max-w-full border border-slate-200"
                            style={
                                variant === 'page'
                                    ? { maxHeight: '255mm' }
                                    : undefined
                            }
                        />
                    </div>
                ))}
            </article>
        </HandContext.Provider>
    );
}

export function formatMoney(value: number, currency: string): string {
    try {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: currency || 'USD',
            maximumFractionDigits: 2,
        }).format(Number.isFinite(value) ? value : 0);
    } catch {
        return `${currency || 'USD'} ${(Number.isFinite(value) ? value : 0).toFixed(2)}`;
    }
}

function HeaderCell({
    size,
    right = false,
    children,
}: {
    size: string;
    right?: boolean;
    children: ReactNode;
}) {
    return (
        <th
            className={`${size} font-semibold tracking-[0.6px] text-white uppercase ${right ? 'text-right' : 'text-left'}`}
        >
            {children}
        </th>
    );
}

function TotalRow({
    label,
    value,
    k,
}: {
    label: string;
    value: string;
    k: string;
}) {
    return (
        <div className="flex items-center justify-between py-0.5">
            <dt className="text-slate-600">{label}</dt>
            <dd>
                <T k={k}>{value}</T>
            </dd>
        </div>
    );
}

function SectionTitle({ children }: { children: ReactNode }) {
    return (
        <h2 className="mb-1 text-[10px] font-semibold tracking-[1px] text-slate-600 uppercase">
            {children}
        </h2>
    );
}

function TermsBlock({
    title,
    body,
    k,
}: {
    title: string;
    body: string;
    k: string;
}) {
    return (
        <div className="mb-2.5">
            <SectionTitle>{title}</SectionTitle>
            <div className="whitespace-pre-line text-slate-700">
                <T k={k}>{body}</T>
            </div>
        </div>
    );
}
