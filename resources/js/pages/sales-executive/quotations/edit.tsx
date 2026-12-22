import { Head, Link } from '@inertiajs/react';
import { ArrowLeft } from 'lucide-react';
import {
    ApprovalBanners,
    type ApprovalInfo,
    type QuotationEmailRow,
} from '@/components/sales-executive/quotation-approval';
import {
    formLinesFromSaved,
    QuotationForm,
    type QuotationFormFrom,
    type SavedQuotationLine,
    type QuotationCustomer,
    type QuotationExecutive,
    type QuotationProduct,
    type QuotationLayoutChoices,
} from '@/components/sales-executive/quotation-form';
import type { StateOption } from '@/lib/gst';
import type { QuotationLayoutDesign } from '@/lib/quotation-layout';
import type { RequirementLead } from '@/components/sales-executive/requirement-panel';
import type {
    QuotationRequirement,
    RequirementSource,
} from '@/lib/quotation-requirement';
import { Button } from '@/components/ui/button';

type QuotationItem = SavedQuotationLine;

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
    company,
    layouts,
    builtInLayout,
    requirement,
    states = [],
}: {
    states?: StateOption[];
    /** The saved customer requirement and its points (P3.12). */
    requirement?: QuotationRequirement;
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
        annexure?: number[];
        assigned_to: number | null;
        customer: { id: number | null } & Partial<
            Record<
                | 'name'
                | 'company'
                | 'email'
                | 'phone'
                | 'billing_address'
                | 'tax_number'
                | 'city'
                | 'state'
                | 'country'
                | 'postal_code',
                string | null
            >
        >;
        items: (QuotationItem & {
            image_id?: number | null;
            image_url?: string | null;
        })[];
        groups?: {
            id: number;
            name: string;
            image_id?: number | null;
            image_url?: string | null;
        }[];
        hide_images?: boolean;
        gst_split?: 'intra' | 'inter' | null;
        show_comparison?: boolean;
        signature_on?: boolean;
        requirement_text?: string | null;
        requirement_source?: RequirementSource | null;
        lead?: RequirementLead | null;
        from?: QuotationFormFrom | null;
        layout_id: number | null;
        layout: QuotationLayoutDesign;
        revision?: number;
        approval?: ApprovalInfo;
        additional_charges: QuotationCharge[];
        emails?: QuotationEmailRow[];
        history?: {
            id: number;
            text: string;
            by: string | null;
            at: string | null;
        }[];
    };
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
    maxDiscountPercent: number;
    apiIntegrationEnabled: boolean;
    layouts: QuotationLayoutChoices;
    builtInLayout: QuotationLayoutDesign;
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
            <Head title={`Edit ${quotation.number}`} />
            <div className="flex flex-col gap-6">
                <QuotationForm
                    mode="edit"
                    states={states}
                    heading={{
                        title: `Edit ${quotation.number}${quotation.revision ? ` · Rev ${quotation.revision}` : ''}`,
                        description: `${department.name} - draft quotations only`,
                        actions: (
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
                        ),
                        below: quotation.approval ? (
                            <ApprovalBanners
                                status={quotation.status}
                                approval={quotation.approval}
                                ownApprovalBlocked={false}
                                reviewing={false}
                            />
                        ) : null,
                    }}
                    activity={{
                        emails: quotation.emails ?? [],
                        history: quotation.history ?? [],
                    }}
                    quotationId={quotation.id}
                    quotationNumber={quotation.number}
                    company={{
                        ...company,
                        department: `${department.name}${department.code ? ` (${department.code})` : ''}`,
                    }}
                    customers={customers}
                    products={products}
                    executives={executives}
                    maxDiscountPercent={maxDiscountPercent}
                    canCreateCustomer={abilities.createCustomer}
                    canGenerateLink={abilities.generateLink}
                    canImportLines={abilities.importLines ?? false}
                    canSaveDefaultTerms={abilities.saveDefaultTerms ?? false}
                    canSaveToItems={abilities.saveToItems ?? false}
                    from={quotation.from ?? null}
                    requirement={requirement ?? null}
                    leadInfo={quotation.lead ?? null}
                    canSaveLead={abilities.saveLead ?? false}
                    layouts={layouts}
                    builtInLayout={builtInLayout}
                    currentLayout={quotation.layout}
                    apiIntegrationEnabled={apiIntegrationEnabled}
                    initial={{
                        title: quotation.title ?? '',
                        customer_id: quotation.customer.id ?? '',
                        // Typed only on this quotation (not in Customers).
                        new_customer:
                            quotation.customer.id === null
                                ? {
                                      name: quotation.customer.name ?? '',
                                      phone: quotation.customer.phone ?? '',
                                      company: quotation.customer.company ?? '',
                                      email: quotation.customer.email ?? '',
                                      billing_address:
                                          quotation.customer.billing_address ??
                                          '',
                                      tax_number:
                                          quotation.customer.tax_number ?? '',
                                      city: quotation.customer.city ?? '',
                                      state: quotation.customer.state ?? '',
                                      country: quotation.customer.country ?? '',
                                      postal_code:
                                          quotation.customer.postal_code ?? '',
                                  }
                                : undefined,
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
                                ? formLinesFromSaved(quotation.items, groupKey)
                                : [
                                      {
                                          line_type: 'catalog' as const,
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
                        groups: (quotation.groups ?? []).map((group) => ({
                            key: groupKey(group.id),
                            name: group.name,
                            image_id: group.image_id ?? null,
                            image_url: group.image_url ?? null,
                        })),
                        hide_images: quotation.hide_images ?? false,
                        gst_split: quotation.gst_split ?? null,
                        signature_on: quotation.signature_on ?? true,
                        requirement_text: quotation.requirement_text ?? '',
                        requirement_source: quotation.requirement_source ?? '',
                        show_comparison: quotation.show_comparison ?? false,
                        layout_id: quotation.layout_id ?? '',
                        annexure: quotation.annexure ?? [],
                    }}
                />
            </div>
        </>
    );
}

/** Form key for a saved group, so lines can point at it while editing. */
function groupKey(groupId: number | null | undefined): string {
    return groupId ? `saved-${groupId}` : '';
}
