import { Head } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';

/**
 * Print-friendly quotation view.
 *
 * NOTE: this file was rebuilt on 2026-12-04 and is NOT the original
 * implementation — the original was lost. It renders the same `quotation`,
 * `department` and `company` props the controller has always supplied, and is
 * laid out to match the dompdf template in resources/views/pdf/quotation.blade.php.
 */

type QuotationItem = {
    id: number;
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

type QuotationCharge = {
    id: number;
    name: string;
    description: string | null;
    amount: number;
    tax_rate: number;
    line_tax: number;
};

type QuotationCustomer = {
    id: number | null;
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

export default function PrintQuotation({
    quotation,
    department,
    company,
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
        assigned_executive: { name: string } | null;
        customer: QuotationCustomer;
        items: QuotationItem[];
        additional_charges: QuotationCharge[];
    };
    department: { id: number; name: string; code: string | null };
    company: {
        name: string;
        email: string | null;
        phone: string | null;
        address: string | null;
        logo_url: string | null;
    };
}) {
    useEffect(() => {
        const timer = window.setTimeout(() => window.print(), 350);

        return () => window.clearTimeout(timer);
    }, []);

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

            <div className="min-h-svh bg-slate-100 py-6 print:bg-white print:py-0">
                <div className="mx-auto mb-5 flex w-[794px] max-w-full items-center justify-between gap-3 px-4 print:hidden">
                    <Button
                        asChild
                        variant="outline"
                        className="h-10 border-slate-300 bg-white"
                    >
                        <a href="/sales-executive">
                            <ArrowLeft className="size-4" />
                            Back to dashboard
                        </a>
                    </Button>
                    <Button
                        type="button"
                        className="h-10 bg-blue-600 hover:bg-blue-700"
                        onClick={() => window.print()}
                    >
                        <Printer className="size-4" />
                        Print
                    </Button>
                </div>

                <article className="mx-auto w-[794px] max-w-full bg-white px-[42px] py-[40px] text-[11px] leading-snug text-slate-900 shadow-lg print:w-full print:shadow-none">
                    <header className="flex items-start justify-between gap-6 border-b-2 border-blue-700 pb-3">
                        <div className="min-w-0">
                            {company.logo_url && (
                                <img
                                    src={company.logo_url}
                                    alt=""
                                    className="mb-2 h-10 w-auto object-contain"
                                />
                            )}
                            <div className="text-[20px] leading-tight font-bold text-blue-900">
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
                            <div className="text-slate-500">
                                {department.name}
                                {department.code ? ` (${department.code})` : ''}
                            </div>
                        </div>
                        <div className="shrink-0 text-right">
                            <h1 className="m-0 text-[18px] font-bold tracking-[1px] text-blue-900">
                                QUOTATION
                            </h1>
                            <div>{quotation.number}</div>
                            <div className="text-slate-500">
                                {quotation.status_label}
                            </div>
                            <div className="text-slate-500">
                                {quotation.currency}
                            </div>
                        </div>
                    </header>

                    <div className="mt-3.5 flex items-start justify-between gap-6">
                        <div className="w-1/2 rounded-md border border-slate-200 bg-slate-100 p-2.5">
                            <div className="text-[9px] tracking-[1px] text-slate-500 uppercase">
                                Prepared for
                            </div>
                            <div className="font-bold">
                                {quotation.customer.name ?? '—'}
                            </div>
                            {quotation.customer.company && (
                                <div>{quotation.customer.company}</div>
                            )}
                            {quotation.customer.contact_person && (
                                <div>
                                    Contact: {quotation.customer.contact_person}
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

                        <dl className="w-1/2 text-right">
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
                                value={
                                    quotation.assigned_executive?.name ?? '—'
                                }
                            />
                        </dl>
                    </div>

                    <table className="mt-4 w-full border-collapse">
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
                            {quotation.items.map((item) => (
                                <tr
                                    key={item.id}
                                    className="border-b border-slate-200"
                                >
                                    <td className="px-1.5 py-1.5 align-top">
                                        <span className="font-bold">
                                            {item.name}
                                        </span>
                                        {item.sku && (
                                            <span className="text-slate-500">
                                                {' '}
                                                ({item.sku})
                                            </span>
                                        )}
                                        {item.description && (
                                            <div className="text-[9px] text-slate-500">
                                                {item.description}
                                            </div>
                                        )}
                                        {item.specifications && (
                                            <div className="text-[9px] text-slate-500">
                                                {item.specifications}
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-1.5 py-1.5 text-right align-top whitespace-nowrap">
                                        {money(item.unit_price)}
                                    </td>
                                    <td className="px-1.5 py-1.5 text-right align-top whitespace-nowrap">
                                        {item.quantity} {item.unit}
                                    </td>
                                    <td className="px-1.5 py-1.5 text-right align-top">
                                        {item.discount_percent.toFixed(2)}%
                                    </td>
                                    <td className="px-1.5 py-1.5 text-right align-top">
                                        {item.tax_rate.toFixed(2)}%
                                    </td>
                                    <td className="px-1.5 py-1.5 text-right align-top whitespace-nowrap">
                                        {money(item.line_total)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className="mt-2.5 flex justify-end">
                        <dl className="w-[45%]">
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
                            <div className="mt-1 flex items-center justify-between border-t-2 border-blue-700 pt-1.5 text-[13px] font-bold text-blue-700">
                                <dt>Grand total</dt>
                                <dd>{money(quotation.total)}</dd>
                            </div>
                        </dl>
                    </div>

                    {quotation.additional_charges.length > 0 && (
                        <section className="mt-4">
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
                                        (charge) => (
                                            <tr
                                                key={charge.id}
                                                className="border-b border-slate-200"
                                            >
                                                <td className="px-1.5 py-1.5 align-top">
                                                    {charge.name}
                                                    {charge.description && (
                                                        <div className="text-[9px] text-slate-500">
                                                            {charge.description}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-1.5 py-1.5 text-right align-top">
                                                    {money(charge.amount)}
                                                </td>
                                                <td className="px-1.5 py-1.5 text-right align-top">
                                                    {charge.tax_rate.toFixed(2)}
                                                    %
                                                </td>
                                                <td className="px-1.5 py-1.5 text-right align-top">
                                                    {money(
                                                        charge.amount +
                                                            charge.line_tax,
                                                    )}
                                                </td>
                                            </tr>
                                        ),
                                    )}
                                </tbody>
                            </table>
                        </section>
                    )}

                    <section className="mt-4 grid grid-cols-2 gap-x-4">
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
                            <TermsBlock title="Notes" body={quotation.notes} />
                        </section>
                    )}

                    <footer className="mt-8 flex items-center justify-between border-t border-slate-200 pt-2 text-[8px] text-slate-400">
                        <span>
                            {company.name} | {quotation.number}
                        </span>
                        <span>
                            Valid until{' '}
                            {quotation.valid_until
                                ? formatDate(quotation.valid_until)
                                : '—'}
                        </span>
                    </footer>
                </article>
            </div>

            <style>{`
                @page { size: A4; margin: 12mm; }
            `}</style>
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
            className={`px-1.5 py-1.5 text-[9px] font-semibold tracking-[0.6px] text-white uppercase ${align === 'right' ? 'text-right' : 'text-left'}`}
        >
            {children}
        </th>
    );
}

function MetaRow({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-start justify-end gap-3 py-1">
            <dt className="text-[9px] tracking-[1px] text-slate-500 uppercase">
                {label}
            </dt>
            <dd className="min-w-0 font-medium">{value}</dd>
        </div>
    );
}

function TotalRow({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between py-0.5">
            <dt className="text-slate-600">{label}</dt>
            <dd>{value}</dd>
        </div>
    );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
    return (
        <h2 className="mb-1 text-[10px] font-semibold tracking-[1px] text-slate-600 uppercase">
            {children}
        </h2>
    );
}

function TermsBlock({ title, body }: { title: string; body: string }) {
    return (
        <div className="mb-2.5">
            <SectionTitle>{title}</SectionTitle>
            <div className="whitespace-pre-line">{body}</div>
        </div>
    );
}
