import { Head, Link } from '@inertiajs/react';
import { ArrowLeft } from 'lucide-react';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import {
    QuotationForm,
    type QuotationCustomer,
    type QuotationExecutive,
    type QuotationProduct,
} from '@/components/sales-executive/quotation-form';
import { Button } from '@/components/ui/button';

type QuotationItem = {
    product_id: number | null;
    quantity: number;
    discount_percent: number;
};

type QuotationCharge = {
    name: string;
    description: string | null;
    amount: number;
    tax_treatment: 'non_taxable' | 'taxable';
    tax_rate: number;
};

export default function EditQuotation({
    quotation,
    department,
    customers,
    products,
    executives,
    maxDiscountPercent,
    apiIntegrationEnabled,
    abilities,
}: {
    quotation: {
        id: number;
        number: string;
        status: string;
        title: string | null;
        currency: string | null;
        issue_date: string | null;
        valid_until: string | null;
        notes: string | null;
        terms: string | null;
        payment_terms: string | null;
        delivery_terms: string | null;
        warranty_terms: string | null;
        assigned_to: number | null;
        customer: { id: number | null };
        items: QuotationItem[];
        additional_charges: QuotationCharge[];
    };
    department: { id: number; name: string; code: string | null };
    customers: QuotationCustomer[];
    products: QuotationProduct[];
    executives: QuotationExecutive[];
    maxDiscountPercent: number;
    apiIntegrationEnabled: boolean;
    abilities: { createCustomer: boolean; generateLink: boolean };
}) {
    return (
        <>
            <Head title={`Edit ${quotation.number}`} />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title={`Edit ${quotation.number}`}
                    description={`${department.name} - draft quotations only`}
                    actions={
                        <Button
                            asChild
                            variant="outline"
                            className="h-10 border-slate-300"
                        >
                            <Link
                                href={`/sales-executive/quotations/${quotation.id}`}
                            >
                                <ArrowLeft className="size-4" />
                                Back to quotation
                            </Link>
                        </Button>
                    }
                />
                <QuotationForm
                    mode="edit"
                    quotationId={quotation.id}
                    customers={customers}
                    products={products}
                    executives={executives}
                    maxDiscountPercent={maxDiscountPercent}
                    canCreateCustomer={abilities.createCustomer}
                    canGenerateLink={abilities.generateLink}
                    apiIntegrationEnabled={apiIntegrationEnabled}
                    initial={{
                        title: quotation.title ?? '',
                        customer_id: quotation.customer.id ?? '',
                        assigned_to: quotation.assigned_to ?? '',
                        currency: quotation.currency ?? 'USD',
                        issue_date: quotation.issue_date ?? '',
                        valid_until: quotation.valid_until ?? '',
                        notes: quotation.notes ?? '',
                        terms: quotation.terms ?? '',
                        payment_terms: quotation.payment_terms ?? '',
                        delivery_terms: quotation.delivery_terms ?? '',
                        warranty_terms: quotation.warranty_terms ?? '',
                        items:
                            quotation.items.length > 0
                                ? quotation.items.map((item) => ({
                                      product_id: item.product_id ?? '',
                                      quantity: item.quantity,
                                      discount_percent: item.discount_percent,
                                  }))
                                : [
                                      {
                                          product_id: products[0]?.id ?? '',
                                          quantity: 1,
                                          discount_percent: 0,
                                      },
                                  ],
                        additional_charges: quotation.additional_charges.map(
                            (charge) => ({
                                name: charge.name,
                                description: charge.description ?? '',
                                amount: charge.amount,
                                tax_treatment: charge.tax_treatment,
                                tax_rate: charge.tax_rate,
                            }),
                        ),
                    }}
                />
            </div>
        </>
    );
}
