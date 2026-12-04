import { Head } from '@inertiajs/react';
import {
    QuotationForm,
    type QuotationCustomer,
    type QuotationExecutive,
    type QuotationProduct,
} from '@/components/sales-executive/quotation-form';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';

export default function CreateQuotation({
    department,
    customers,
    products,
    executives,
    defaults,
    maxDiscountPercent,
    linkExpiryDays,
    apiIntegrationEnabled,
    abilities,
}: {
    department: { id: number; name: string; code: string | null };
    customers: QuotationCustomer[];
    products: QuotationProduct[];
    executives: QuotationExecutive[];
    defaults: {
        issue_date: string;
        valid_until: string;
        assigned_to: number;
        currency: string;
    };
    maxDiscountPercent: number;
    linkExpiryDays: number;
    apiIntegrationEnabled: boolean;
    abilities: { createCustomer: boolean; generateLink: boolean };
}) {
    return (
        <>
            <Head title="Create New Quotation" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Create New Quotation"
                    description={`${department.name}${department.code ? ` (${department.code})` : ''} - prices, discounts and tax are validated on the server`}
                />
                <QuotationForm
                    mode="create"
                    customers={customers}
                    products={products}
                    executives={executives}
                    defaults={defaults}
                    maxDiscountPercent={maxDiscountPercent}
                    canCreateCustomer={abilities.createCustomer}
                    canGenerateLink={abilities.generateLink}
                    apiIntegrationEnabled={apiIntegrationEnabled}
                    initial={{
                        title: '',
                        customer_id: customers[0]?.id ?? '',
                        assigned_to: defaults.assigned_to,
                        currency: defaults.currency,
                        issue_date: defaults.issue_date,
                        valid_until: defaults.valid_until,
                        notes: '',
                        terms: '',
                        payment_terms: '',
                        delivery_terms: '',
                        warranty_terms: '',
                        items: [
                            {
                                product_id: products[0]?.id ?? '',
                                quantity: 1,
                                discount_percent: 0,
                            },
                        ],
                        additional_charges: [],
                    }}
                />
                <p className="text-xs text-slate-500">
                    Secure quotation links stay valid for {linkExpiryDays} days
                    and can be revoked at any time.
                </p>
            </div>
        </>
    );
}
