import { Head } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { useEffect } from 'react';
import { QuotationDocument } from '@/components/sales-executive/quotation-document';
import { Button } from '@/components/ui/button';
import type { QuotationGroupInfo } from '@/lib/quotation-groups';
import type { QuotationLayoutDesign } from '@/lib/quotation-layout';

/**
 * Print-friendly quotation view.
 *
 * The document itself is the shared QuotationDocument (also used by the
 * public link and the live preview in the form). This page adds the toolbar
 * and opens the print dialog. Props are unchanged.
 */

type QuotationItem = {
    group_id?: number | null;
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
    image_url?: string | null;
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
        id: number;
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
        assigned_executive: { name: string } | null;
        customer: QuotationCustomer;
        items: QuotationItem[];
        groups?: QuotationGroupInfo[];
        hide_images?: boolean;
        gst_split?: 'intra' | 'inter' | null;
        layout?: QuotationLayoutDesign;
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
    // Your own format prints from the server's PDF: only it splits pages
    // exactly on the letterhead's writing area.
    const ownDesign = Boolean(quotation.layout?.design);

    useEffect(() => {
        if (ownDesign) {
            return;
        }

        const timer = window.setTimeout(() => window.print(), 350);

        return () => window.clearTimeout(timer);
    }, [ownDesign]);

    if (ownDesign) {
        const pdfUrl = `/sales-executive/quotations/${quotation.id}/pdf`;

        return (
            <>
                <Head title={`Quotation ${quotation.number}`} />
                <div className="min-h-svh bg-slate-100 py-6">
                    <div className="mx-auto mb-4 flex w-[900px] max-w-full flex-wrap items-center justify-between gap-3 px-4">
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
                        <p className="text-sm text-slate-600">
                            Printed on your own format. Use the PDF viewer's
                            print button.
                        </p>
                        <Button
                            asChild
                            className="h-10 bg-blue-600 hover:bg-blue-700"
                        >
                            <a href={pdfUrl} target="_blank" rel="noreferrer">
                                <Printer className="size-4" />
                                Open PDF
                            </a>
                        </Button>
                    </div>
                    <iframe
                        src={pdfUrl}
                        title={`Quotation ${quotation.number} PDF`}
                        className="mx-auto block h-[85svh] w-[900px] max-w-full rounded-lg border border-slate-200 bg-white"
                    />
                </div>
            </>
        );
    }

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

                <QuotationDocument
                    variant="page"
                    quotation={{
                        ...quotation,
                        sales_executive:
                            quotation.assigned_executive?.name ?? null,
                        additional_charges: quotation.additional_charges.map(
                            (charge) => ({
                                ...charge,
                                line_total: charge.amount + charge.line_tax,
                            }),
                        ),
                    }}
                    company={{
                        ...company,
                        department: `${department.name}${department.code ? ` (${department.code})` : ''}`,
                    }}
                />
            </div>

            <style>{`
                @page { size: A4; margin: 12mm; }
            `}</style>
        </>
    );
}
