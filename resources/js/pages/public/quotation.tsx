import { Head } from '@inertiajs/react';
import { Clock, Download, FileText, Printer } from 'lucide-react';
import { formatDate } from '@/lib/format';
import { Button } from '@/components/ui/button';

/**
 * Public, unauthenticated customer view of a quotation.
 *
 * NOTE: this file was rebuilt on 2026-12-04 and is NOT the original
 * implementation — the original was lost. It renders the same `quotation`,
 * `company`, `expires_at`, `pdf_url` and `pdf_download_url` props the
 * controller has always supplied. The backend enforces link expiry and
 * revocation before this page is reached, and the payload it receives already
 * excludes internal identifiers.
 */

type PublicItem = {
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
};

type PublicCharge = {
    name: string;
    description: string | null;
    amount: number;
    tax_rate: number;
    line_total: number;
};

type PublicCustomer = {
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

export default function PublicQuotation({
    quotation,
    company,
    expires_at,
    pdf_url,
    pdf_download_url,
}: {
    quotation: {
        number: string;
        title: string | null;
        status_label: string;
        currency: string;
        issue_date: string;
        valid_until: string | null;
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
        sales_executive: string | null;
        customer: PublicCustomer;
        items: PublicItem[];
        additional_charges: PublicCharge[];
    };
    company: {
        name: string;
        email: string | null;
        phone: string | null;
        address: string | null;
        logo_url: string | null;
        department: string | null;
    };
    expires_at: string | null;
    pdf_url: string;
    pdf_download_url: string;
}) {
    const money = (value: number) => formatMoney(value, quotation.currency);
    const locality = [
        quotation.customer.city,
        quotation.customer.state,
        quotation.customer.postal_code,
        quotation.customer.country,
    ].filter(Boolean);

    return (
        <>
            <Head title={`Quotation ${quotation.number}`} />

            <div className="relative min-h-svh bg-[#0b0e14] print:bg-white">
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 print:hidden"
                    style={{
                        backgroundImage:
                            'radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)',
                        backgroundSize: '22px 22px',
                    }}
                />

                <div className="relative z-10 mx-auto flex max-w-[880px] flex-col gap-5 px-4 py-8 sm:px-6">
                    <header className="flex flex-wrap items-start justify-between gap-4 print:hidden">
                        <div className="min-w-0">
                            <p className="flex items-center gap-2 text-sm font-semibold text-white">
                                <FileText aria-hidden className="size-4" />
                                {company.name}
                            </p>
                            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
                                Quotation {quotation.number}
                            </h1>
                            {expires_at && (
                                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                                    <Clock aria-hidden className="size-3.5" />
                                    This link expires on{' '}
                                    {formatDate(expires_at)}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                asChild
                                className="h-11 bg-blue-600 hover:bg-blue-700"
                            >
                                <a href={pdf_download_url}>
                                    <Download className="size-4" />
                                    Download PDF
                                </a>
                            </Button>
                            <Button
                                asChild
                                variant="outline"
                                className="h-11 border-white/20 bg-transparent text-slate-200 hover:bg-white/10 hover:text-white"
                            >
                                <a
                                    href={pdf_url}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    <Printer className="size-4" />
                                    View / print
                                </a>
                            </Button>
                        </div>
                    </header>

                    <article className="rounded-2xl border border-slate-200 bg-white px-6 py-7 text-[12px] leading-relaxed text-slate-900 shadow-2xl shadow-black/40 sm:px-9 sm:py-10">
                        <div className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-blue-700 pb-4">
                            <div className="min-w-0">
                                {company.logo_url && (
                                    <img
                                        src={company.logo_url}
                                        alt=""
                                        className="mb-2 h-10 w-auto object-contain"
                                    />
                                )}
                                <div className="text-xl font-bold text-blue-900">
                                    {company.name}
                                </div>
                                {company.address && (
                                    <div className="text-slate-500">
                                        {company.address}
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
                            <div className="shrink-0 text-right">
                                <h2 className="text-lg font-bold tracking-[1px] text-blue-900">
                                    QUOTATION
                                </h2>
                                <div>{quotation.number}</div>
                                <div className="text-slate-500">
                                    {quotation.status_label}
                                </div>
                                <div className="text-slate-500">
                                    {quotation.currency}
                                </div>
                            </div>
                        </div>

                        <div className="mt-5 grid gap-5 sm:grid-cols-2">
                            <div className="rounded-lg border border-slate-200 bg-slate-100 p-3">
                                <div className="text-[10px] tracking-[1px] text-slate-500 uppercase">
                                    Prepared for
                                </div>
                                <div className="font-semibold">
                                    {quotation.customer.name ?? '—'}
                                </div>
                                {quotation.customer.company && (
                                    <div>{quotation.customer.company}</div>
                                )}
                                {quotation.customer.contact_person && (
                                    <div>
                                        Contact:{' '}
                                        {quotation.customer.contact_person}
                                    </div>
                                )}
                                {quotation.customer.email && (
                                    <div>{quotation.customer.email}</div>
                                )}
                                {quotation.customer.phone && (
                                    <div>{quotation.customer.phone}</div>
                                )}
                                {quotation.customer.billing_address && (
                                    <div className="text-slate-500">
                                        {quotation.customer.billing_address}
                                    </div>
                                )}
                                {locality.length > 0 && (
                                    <div className="text-slate-500">
                                        {locality.join(', ')}
                                    </div>
                                )}
                                {quotation.customer.tax_number && (
                                    <div className="text-slate-500">
                                        Tax/GST: {quotation.customer.tax_number}
                                    </div>
                                )}
                            </div>

                            <dl className="sm:text-right">
                                <MetaRow
                                    label="Quotation title"
                                    value={quotation.title ?? '—'}
                                />
                                <MetaRow
                                    label="Issue date"
                                    value={formatDate(quotation.issue_date)}
                                />
                                <MetaRow
                                    label="Valid until"
                                    value={
                                        quotation.valid_until
                                            ? formatDate(quotation.valid_until)
                                            : '—'
                                    }
                                />
                                <MetaRow
                                    label="Sales executive"
                                    value={quotation.sales_executive ?? '—'}
                                />
                            </dl>
                        </div>

                        <div className="mt-6 overflow-x-auto">
                            <table className="w-full border-collapse">
                                <thead>
                                    <tr className="bg-blue-900">
                                        <Th>Product / service</Th>
                                        <Th align="right">Unit price</Th>
                                        <Th align="right">Qty</Th>
                                        <Th align="right">Disc.</Th>
                                        <Th align="right">Tax</Th>
                                        <Th align="right">Line total</Th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {quotation.items.map((item, index) => (
                                        <tr
                                            key={`${item.sku ?? item.name}-${index}`}
                                            className="border-b border-slate-200"
                                        >
                                            <td className="px-2 py-2 align-top">
                                                <span className="font-semibold">
                                                    {item.name}
                                                </span>
                                                {item.sku && (
                                                    <span className="text-slate-500">
                                                        {' '}
                                                        ({item.sku})
                                                    </span>
                                                )}
                                                {item.description && (
                                                    <div className="text-[10px] text-slate-500">
                                                        {item.description}
                                                    </div>
                                                )}
                                                {item.specifications && (
                                                    <div className="text-[10px] text-slate-500">
                                                        {item.specifications}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-2 py-2 text-right align-top whitespace-nowrap">
                                                {money(item.unit_price)}
                                            </td>
                                            <td className="px-2 py-2 text-right align-top whitespace-nowrap">
                                                {item.quantity} {item.unit}
                                            </td>
                                            <td className="px-2 py-2 text-right align-top">
                                                {item.discount_percent.toFixed(
                                                    2,
                                                )}
                                                %
                                            </td>
                                            <td className="px-2 py-2 text-right align-top">
                                                {item.tax_rate.toFixed(2)}%
                                            </td>
                                            <td className="px-2 py-2 text-right align-top whitespace-nowrap">
                                                {money(item.line_total)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <div className="mt-4 flex justify-end">
                            <dl className="w-full max-w-[320px]">
                                <TotalRow
                                    label="Subtotal"
                                    value={money(quotation.subtotal)}
                                />
                                <TotalRow
                                    label="Item discounts"
                                    value={`-${money(quotation.discount_total)}`}
                                />
                                {quotation.additional_charges_total > 0 && (
                                    <TotalRow
                                        label="Additional charges"
                                        value={money(
                                            quotation.additional_charges_total,
                                        )}
                                    />
                                )}
                                {quotation.additional_tax_total > 0 && (
                                    <TotalRow
                                        label="Additional charges tax"
                                        value={money(
                                            quotation.additional_tax_total,
                                        )}
                                    />
                                )}
                                <TotalRow
                                    label="Tax"
                                    value={money(quotation.tax_total)}
                                />
                                <div className="mt-1.5 flex items-center justify-between border-t-2 border-blue-700 pt-2 text-base font-bold text-blue-700">
                                    <dt>Grand total</dt>
                                    <dd>{money(quotation.total)}</dd>
                                </div>
                            </dl>
                        </div>

                        {quotation.additional_charges.length > 0 && (
                            <section className="mt-6">
                                <SectionTitle>Additional charges</SectionTitle>
                                <table className="w-full border-collapse">
                                    <thead>
                                        <tr className="bg-blue-900">
                                            <Th>Charge</Th>
                                            <Th align="right">Amount</Th>
                                            <Th align="right">Tax</Th>
                                            <Th align="right">Total</Th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {quotation.additional_charges.map(
                                            (charge, index) => (
                                                <tr
                                                    key={`${charge.name}-${index}`}
                                                    className="border-b border-slate-200"
                                                >
                                                    <td className="px-2 py-2 align-top">
                                                        {charge.name}
                                                        {charge.description && (
                                                            <div className="text-[10px] text-slate-500">
                                                                {
                                                                    charge.description
                                                                }
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="px-2 py-2 text-right align-top">
                                                        {money(charge.amount)}
                                                    </td>
                                                    <td className="px-2 py-2 text-right align-top">
                                                        {charge.tax_rate.toFixed(
                                                            2,
                                                        )}
                                                        %
                                                    </td>
                                                    <td className="px-2 py-2 text-right align-top">
                                                        {money(
                                                            charge.line_total,
                                                        )}
                                                    </td>
                                                </tr>
                                            ),
                                        )}
                                    </tbody>
                                </table>
                            </section>
                        )}

                        <section className="mt-6 grid gap-x-6 sm:grid-cols-2">
                            <div>
                                {quotation.payment_terms && (
                                    <TermsBlock
                                        title="Payment terms"
                                        body={quotation.payment_terms}
                                    />
                                )}
                                {quotation.delivery_terms && (
                                    <TermsBlock
                                        title="Delivery terms"
                                        body={quotation.delivery_terms}
                                    />
                                )}
                            </div>
                            <div>
                                {quotation.warranty_terms && (
                                    <TermsBlock
                                        title="Warranty terms"
                                        body={quotation.warranty_terms}
                                    />
                                )}
                                {quotation.terms && (
                                    <TermsBlock
                                        title="Terms & conditions"
                                        body={quotation.terms}
                                    />
                                )}
                            </div>
                        </section>

                        {quotation.notes && (
                            <section className="mt-2">
                                <TermsBlock
                                    title="Notes"
                                    body={quotation.notes}
                                />
                            </section>
                        )}

                        <div className="mt-10 grid gap-8 border-t border-slate-200 pt-6 sm:grid-cols-2">
                            <div className="border-t border-slate-400 pt-1 text-[10px] text-slate-600">
                                Customer acceptance — name, signature &amp; date
                            </div>
                            <div className="border-t border-slate-400 pt-1 text-[10px] text-slate-600 sm:text-right">
                                For {company.name} — authorised signatory
                                {quotation.sales_executive && (
                                    <div>{quotation.sales_executive}</div>
                                )}
                            </div>
                        </div>
                    </article>

                    <p className="text-center text-xs text-slate-500 print:hidden">
                        This quotation was shared with you by {company.name}.
                        Amounts are shown in {quotation.currency}.
                        {quotation.valid_until
                            ? ` Valid until ${formatDate(quotation.valid_until)}.`
                            : ''}
                    </p>
                </div>
            </div>
        </>
    );
}

function formatMoney(value: number, currency: string): string {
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

function Th({
    children,
    align = 'left',
}: {
    children: React.ReactNode;
    align?: 'left' | 'right';
}) {
    return (
        <th
            className={`px-2 py-2 text-[10px] font-semibold tracking-[0.6px] text-white uppercase ${align === 'right' ? 'text-right' : 'text-left'}`}
        >
            {children}
        </th>
    );
}

function MetaRow({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-start justify-between gap-3 py-1 sm:justify-end">
            <dt className="text-[10px] tracking-[1px] text-slate-500 uppercase">
                {label}
            </dt>
            <dd className="min-w-0 font-medium">{value}</dd>
        </div>
    );
}

function TotalRow({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between py-1">
            <dt className="text-slate-600">{label}</dt>
            <dd className="font-medium">{value}</dd>
        </div>
    );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
    return (
        <h3 className="mb-1.5 text-[10px] font-semibold tracking-[1px] text-slate-600 uppercase">
            {children}
        </h3>
    );
}

function TermsBlock({ title, body }: { title: string; body: string }) {
    return (
        <div className="mb-3">
            <SectionTitle>{title}</SectionTitle>
            <div className="whitespace-pre-line text-slate-700">{body}</div>
        </div>
    );
}
