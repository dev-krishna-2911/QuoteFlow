import { Head } from '@inertiajs/react';
import { Clock, Download, FileText, Printer } from 'lucide-react';
import { QuotationDocument } from '@/components/sales-executive/quotation-document';
import type { QuotationGroupInfo } from '@/lib/quotation-groups';
import type { QuotationLayoutDesign } from '@/lib/quotation-layout';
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
    group_id?: number | null;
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
    image_url?: string | null;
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
        sales_executive: string | null;
        customer: PublicCustomer;
        items: PublicItem[];
        groups?: QuotationGroupInfo[];
        hide_images?: boolean;
        gst_split?: 'intra' | 'inter' | null;
        layout?: QuotationLayoutDesign;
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

                    <QuotationDocument
                        variant="screen"
                        quotation={quotation}
                        company={company}
                    />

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
