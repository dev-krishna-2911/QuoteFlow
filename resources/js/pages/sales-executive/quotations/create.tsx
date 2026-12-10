import { Head } from '@inertiajs/react';
import {
    emptyCustomItem,
    QuotationForm,
    type QuotationFormFrom,
    type QuotationCustomer,
    type QuotationExecutive,
    type QuotationProduct,
    type QuotationLayoutChoices,
    type QuotationStartLead,
} from '@/components/sales-executive/quotation-form';
import type { QuotationLayoutDesign } from '@/lib/quotation-layout';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import {
    lineFromItem,
    type LibraryItem,
} from '@/components/sales-executive/item-line';

export default function CreateQuotation({
    department,
    from,
    customers,
    products,
    executives,
    defaults,
    maxDiscountPercent,
    linkExpiryDays,
    apiIntegrationEnabled,
    abilities,
    company,
    layouts,
    builtInLayout,
    startItem = null,
    lead = null,
}: {
    /** Create quotation from a lead (P9). */
    lead?: QuotationStartLead | null;
    /** From "Use" on the Items list: the quotation starts with this item. */
    startItem?: LibraryItem | null;
    department: { id: number; name: string; code: string | null };
    company: {
        name: string;
        email: string | null;
        phone: string | null;
        address: string | null;
        logo_url: string | null;
    };
    customers: QuotationCustomer[];
    products: QuotationProduct[];
    executives: QuotationExecutive[];
    defaults: {
        issue_date: string;
        valid_until: string;
        assigned_to: number;
        currency: string;
        payment_terms?: string;
        delivery_terms?: string;
        warranty_terms?: string;
    };
    maxDiscountPercent: number;
    linkExpiryDays: number;
    apiIntegrationEnabled: boolean;
    layouts: QuotationLayoutChoices;
    builtInLayout: QuotationLayoutDesign;
    from: QuotationFormFrom;
    abilities: {
        createCustomer: boolean;
        generateLink: boolean;
        importLines?: boolean;
        saveDefaultTerms?: boolean;
        saveToItems?: boolean;
        saveLead?: boolean;
    };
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
                    company={{
                        ...company,
                        department: `${department.name}${department.code ? ` (${department.code})` : ''}`,
                    }}
                    customers={customers}
                    products={products}
                    executives={executives}
                    defaults={defaults}
                    maxDiscountPercent={maxDiscountPercent}
                    canCreateCustomer={abilities.createCustomer}
                    canGenerateLink={abilities.generateLink}
                    canImportLines={abilities.importLines ?? false}
                    canSaveDefaultTerms={abilities.saveDefaultTerms ?? false}
                    canSaveToItems={abilities.saveToItems ?? false}
                    from={from}
                    layouts={layouts}
                    builtInLayout={builtInLayout}
                    apiIntegrationEnabled={apiIntegrationEnabled}
                    startLead={lead}
                    canSaveLead={abilities.saveLead ?? false}
                    openPaste={
                        typeof window !== 'undefined' &&
                        new URLSearchParams(window.location.search).get(
                            'paste',
                        ) === '1'
                    }
                    initial={{
                        title: '',
                        customer_id: customers[0]?.id ?? '',
                        assigned_to: defaults.assigned_to,
                        currency: defaults.currency,
                        issue_date: defaults.issue_date,
                        valid_until: defaults.valid_until,
                        notes: '',
                        terms: '',
                        // From the quotation profile's default terms (P5).
                        payment_terms: defaults.payment_terms ?? '',
                        delivery_terms: defaults.delivery_terms ?? '',
                        warranty_terms: defaults.warranty_terms ?? '',
                        // "Use" on the Items list starts with that item. No
                        // catalog yet: start with a custom line instead of an
                        // empty picker.
                        items: [
                            startItem
                                ? lineFromItem(startItem)
                                : products.length > 0
                                  ? {
                                        line_type: 'catalog',
                                        product_id: products[0].id,
                                        quantity: 1,
                                        discount_percent: 0,
                                    }
                                  : emptyCustomItem(),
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
