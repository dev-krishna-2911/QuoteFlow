import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    ArrowLeft,
    CheckCircle2,
    Copy,
    FileText,
    Link2,
    PenLine,
    Pencil,
    Printer,
    RotateCcw,
    Send,
    Trash2,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import {
    ApprovalBanners,
    ApproveButton,
    EmailHistory,
    ReturnWithCommentButton,
    SendToCustomerButton,
    SubmitForApprovalButton,
    UnlockEditButton,
    VersionChips,
    type ApprovalInfo,
    type ApproverChoices,
    type CustomerEmailDefaults,
    type QuotationEmailRow,
    type QuotationVersion,
} from '@/components/sales-executive/quotation-approval';
import { ApprovalReview } from '@/components/sales-executive/approval-review';
import { SalesStatusBadge } from '@/components/sales-executive/status-badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { formatValidityDays } from '@/lib/quotation-validity';
import { groupEdges, type QuotationGroupInfo } from '@/lib/quotation-groups';
import { keySpecsText, type LineSpecRow } from '@/lib/quotation-item-lines';
import type { QuotationLayoutDesign } from '@/lib/quotation-layout';
import { RequirementPanel } from '@/components/sales-executive/requirement-panel';
import { HandEditCheck } from '@/components/sales-executive/hand-edit-check';
import { HandEditDialog } from '@/components/sales-executive/hand-edit-dialog';
import { HandEditedChip } from '@/components/sales-executive/hand-text';
import type { HandEdits } from '@/components/sales-executive/hand-text';
import type {
    QuotationDocumentData,
    QuotationDocumentFrom,
} from '@/components/sales-executive/quotation-document';
import type { RequirementLead } from '@/components/sales-executive/requirement-panel';
import type { QuotationRequirement } from '@/lib/quotation-requirement';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import {
    downloadQuotationPdf,
    isPdfBusy,
    PdfButtonContent,
    pdfButtonBusyClass,
    usePdfDownload,
} from '@/lib/pdf-download';
import { gstLines } from '@/lib/gst';
import { cn } from '@/lib/utils';

type Item = {
    group_id?: number | null;
    id: number;
    name: string;
    line_type?: 'catalog' | 'custom' | 'item';
    line_role?: 'main' | 'included' | 'optional';
    parent_id?: number | null;
    is_chosen?: boolean;
    fixed_price?: boolean;
    spec_rows?: LineSpecRow[];
    spec_changes?: number;
    item_category?: string | null;
    product_id?: number | null;
    item_id?: number | null;
    attach_datasheet?: boolean;
    hide_image?: boolean;
    datasheet_urls?: string[];
    sku: string | null;
    description: string | null;
    specifications: string | null;
    unit: string | null;
    currency: string | null;
    unit_price: number;
    quantity: number;
    discount_percent: number;
    tax_rate: number;
    line_subtotal: number;
    line_discount: number;
    line_tax: number;
    line_total: number;
    image_url?: string | null;
};

type Charge = {
    id: number;
    name: string;
    description: string | null;
    amount: number;
    tax_treatment: string;
    tax_rate: number;
    line_tax: number;
};

type FollowUp = {
    id: number;
    note: string;
    follow_up_at: string | null;
    status: string;
};

type LinkRow = {
    id: number;
    created_at: string | null;
    expires_at: string | null;
    revoked_at: string | null;
    usable: boolean;
};

export default function ShowQuotation({
    quotation,
    abilities,
    department,
    company,
    approval = null,
    customerEmail = null,
    basePath = '/sales-executive/quotations',
    requirement,
}: {
    /** What the customer asked for (P3.12); read-only here, never printed. */
    requirement?: QuotationRequirement;
    quotation: {
        /** The lead this quotation was made for (P9). */
        lead?: RequirementLead | null;
        /** Typed on the page by hand (E4). */
        manual?: HandEdits | null;
        manual_edited?: { at: string | null; by: string | null } | null;
        from?: QuotationDocumentFrom | null;
        id: number;
        number: string;
        title: string | null;
        status: string;
        status_label: string;
        currency: string;
        issue_date: string | null;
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
        approved_at: string | null;
        accepted_at: string | null;
        assigned_to: number | null;
        assigned_executive: {
            id: number;
            name: string;
            email: string | null;
        } | null;
        customer: {
            id: number | null;
            name: string | null;
            email: string | null;
            phone: string | null;
            company: string | null;
            contact_person: string | null;
            billing_address: string | null;
            tax_number: string | null;
            country: string | null;
            state: string | null;
            city: string | null;
            postal_code: string | null;
        };
        items: Item[];
        groups?: QuotationGroupInfo[];
        hide_images?: boolean;
        gst_split?: 'intra' | 'inter' | null;
        show_comparison?: boolean;
        layout?: QuotationLayoutDesign;
        revision?: number;
        versions?: QuotationVersion[];
        creator?: { id: number; name: string } | null;
        approval?: ApprovalInfo;
        emails?: QuotationEmailRow[];
        history?: {
            id: number;
            text: string;
            by: string | null;
            at: string | null;
        }[];
        additional_charges: Charge[];
        follow_ups: FollowUp[];
        links: LinkRow[];
        actions: {
            edit: boolean;
            submit: boolean;
            send: boolean;
            accept: boolean;
            duplicate: boolean;
            delete: boolean;
            reopen: boolean;
            share: boolean;
            approve: boolean;
            reject: boolean;
            unlock?: boolean;
            revise?: boolean;
            return?: boolean;
            own_approval_blocked?: boolean;
            hand_edit?: boolean;
        };
    };
    abilities: {
        update: boolean;
        share: boolean;
        approve: boolean;
        print: boolean;
        pdf: boolean;
    };
    department: { id: number; name: string; code: string | null };
    company: {
        name: string;
        email: string;
        phone: string;
        address: string;
        logo_url: string | null;
    };
    approval?: ApproverChoices | null;
    customerEmail?: CustomerEmailDefaults | null;
    basePath?: string;
}) {
    // Department Admin approvers open the same page read-only (D-F).
    const reviewing = basePath.startsWith('/department-admin');
    const page = usePage();
    const [linkUrl, setLinkUrl] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const pdfPhase = usePdfDownload(quotation.id);
    const actions = quotation.actions;
    const money = (value: number) => formatMoney(value, quotation.currency);
    // "Edit manually" from the form's preview opens the editor here (?hand=1).
    const [handEditing, setHandEditing] = useState(
        () =>
            /[?&]hand=1(&|$)/.test(page.url) &&
            !quotation.manual &&
            !!quotation.actions.hand_edit,
    );
    // The quotation as the shared document draws it, for Edit manually (E4).
    const documentData = useMemo<QuotationDocumentData>(
        () => ({
            ...quotation,
            issue_date: quotation.issue_date ?? '',
            sales_executive: quotation.assigned_executive?.name ?? null,
            additional_charges: quotation.additional_charges.map((charge) => ({
                ...charge,
                line_total: charge.amount + charge.line_tax,
            })),
        }),
        [quotation],
    );
    const documentCompany = useMemo(
        () => ({
            ...company,
            department: `${department.name}${department.code ? ` (${department.code})` : ''}`,
        }),
        [company, department],
    );
    const canHandEdit = !reviewing && abilities.update && !!actions.hand_edit;
    // Decision A11: the approver sees spec values changed from the item.
    const specChanges = quotation.items.reduce(
        (sum, item) => sum + (item.spec_changes ?? 0),
        0,
    );
    // Main lines only: included and optional sub-lines belong to their item.
    const mainLines = quotation.items.filter((item) => !item.parent_id);
    const customerLocation = [
        quotation.customer.city,
        quotation.customer.state,
        quotation.customer.country,
        quotation.customer.postal_code,
    ]
        .filter(Boolean)
        .join(', ');

    useEffect(() => {
        const stop = router.on('flash', (event) => {
            const flash = (
                event as CustomEvent<{
                    flash?: {
                        quotation_link?: { url?: string };
                    };
                }>
            ).detail?.flash;

            if (flash?.quotation_link?.url) {
                setLinkUrl(flash.quotation_link.url);
            }
        });

        return () => {
            stop();
        };
    }, []);

    const post = (path: string) => {
        router.post(path);
    };

    const remove = () => {
        if (
            window.confirm(
                'Delete this draft quotation? This cannot be undone.',
            )
        ) {
            router.delete(`/sales-executive/quotations/${quotation.id}`);
        }
    };

    const createLink = () => {
        router.post(
            `/sales-executive/quotations/${quotation.id}/links`,
            {},
            { preserveScroll: true },
        );
    };

    const copyLink = async () => {
        if (!linkUrl) {
            return;
        }

        try {
            await navigator.clipboard.writeText(linkUrl);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            window.prompt('Copy this secure link:', linkUrl);
        }
    };

    return (
        <>
            <Head title={quotation.number} />
            <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="mb-1 -ml-2 text-slate-500"
                        >
                            <Link
                                href={
                                    reviewing
                                        ? '/department-admin/quotations'
                                        : '/sales-executive'
                                }
                            >
                                <ArrowLeft className="size-4" />
                                {reviewing
                                    ? 'Back to approvals'
                                    : 'Back to dashboard'}
                            </Link>
                        </Button>
                        <div className="flex flex-wrap items-center gap-3">
                            <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
                                {quotation.number}
                                {quotation.revision ? (
                                    <span className="ml-2 text-base font-medium text-slate-500">
                                        · Rev {quotation.revision}
                                    </span>
                                ) : null}
                            </h1>
                            <SalesStatusBadge
                                status={quotation.status}
                                label={quotation.status_label}
                            />
                            {quotation.manual && <HandEditedChip />}
                        </div>
                        <p className="mt-1 text-sm text-slate-500">
                            {quotation.title ? `${quotation.title} · ` : ''}
                            {department.name} · Issued{' '}
                            {formatDate(quotation.issue_date)} · Valid until{' '}
                            {formatDate(quotation.valid_until)}
                            {quotation.validity_days != null &&
                                ` (${formatValidityDays(quotation.validity_days)})`}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {actions.edit && (
                            <Button
                                asChild
                                variant="outline"
                                className="h-10 border-slate-300"
                            >
                                <Link
                                    href={`/sales-executive/quotations/${quotation.id}/edit`}
                                >
                                    <Pencil className="size-4" />
                                    Edit
                                </Link>
                            </Button>
                        )}
                        {canHandEdit && !quotation.manual && (
                            <Button
                                variant="outline"
                                className="h-10 border-slate-300"
                                onClick={() => setHandEditing(true)}
                                title="Type anything on the page itself"
                            >
                                <PenLine className="size-4" />
                                Edit manually
                            </Button>
                        )}
                        {abilities.update &&
                            (actions.unlock || actions.revise) && (
                                <UnlockEditButton
                                    quotationId={quotation.id}
                                    status={quotation.status}
                                />
                            )}
                        {abilities.print && (
                            <Button
                                variant="outline"
                                className="h-10 border-slate-300"
                                onClick={() =>
                                    window.open(
                                        `/sales-executive/quotations/${quotation.id}/print`,
                                        '_blank',
                                        'noopener',
                                    )
                                }
                            >
                                <Printer className="size-4" />
                                Print
                            </Button>
                        )}
                        {abilities.pdf && (
                            <Button
                                asChild
                                variant="outline"
                                className="h-10 border-slate-300"
                            >
                                <a
                                    href={`${basePath}/${quotation.id}/pdf`}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    <FileText className="size-4" />
                                    View PDF
                                </a>
                            </Button>
                        )}
                        {abilities.pdf && (
                            <Button
                                type="button"
                                variant="outline"
                                className={cn(
                                    'relative h-10 overflow-hidden border-slate-300',
                                    pdfButtonBusyClass(pdfPhase),
                                )}
                                aria-busy={isPdfBusy(pdfPhase)}
                                onClick={() =>
                                    void downloadQuotationPdf(
                                        quotation.id,
                                        quotation.number,
                                    )
                                }
                            >
                                <PdfButtonContent phase={pdfPhase} />
                            </Button>
                        )}
                        {actions.submit && abilities.update && (
                            <SubmitForApprovalButton
                                quotationId={quotation.id}
                                choices={approval}
                                openOnLoad={/[?&]submit=1(&|$)/.test(page.url)}
                            />
                        )}
                        {actions.approve && (
                            <ApproveButton
                                quotationId={quotation.id}
                                summary={`Approve ${quotation.number}${
                                    quotation.customer.company ||
                                    quotation.customer.name
                                        ? ` for ${quotation.customer.company || quotation.customer.name}`
                                        : ''
                                }, total ${money(quotation.total)}?`}
                            />
                        )}
                        {actions.return && (
                            <ReturnWithCommentButton
                                quotationId={quotation.id}
                            />
                        )}
                        {customerEmail &&
                            ['approved', 'sent', 'accepted'].includes(
                                quotation.status,
                            ) && (
                                <SendToCustomerButton
                                    quotationId={quotation.id}
                                    defaults={customerEmail}
                                    resend={quotation.status !== 'approved'}
                                />
                            )}
                        {actions.send && (
                            <Button
                                variant={customerEmail ? 'outline' : 'default'}
                                className={
                                    customerEmail
                                        ? 'h-10 border-slate-300'
                                        : 'h-10 bg-indigo-600 hover:bg-indigo-700'
                                }
                                onClick={() =>
                                    post(
                                        `/sales-executive/quotations/${quotation.id}/send`,
                                    )
                                }
                            >
                                <Send className="size-4" />
                                {customerEmail
                                    ? 'Mark as sent (sent another way)'
                                    : 'Mark as sent'}
                            </Button>
                        )}
                        {actions.accept && (
                            <Button
                                className="h-10 bg-green-600 hover:bg-green-700"
                                onClick={() =>
                                    post(
                                        `/sales-executive/quotations/${quotation.id}/accept`,
                                    )
                                }
                            >
                                <CheckCircle2 className="size-4" />
                                Mark accepted
                            </Button>
                        )}
                        {actions.reopen && (
                            <Button
                                variant="outline"
                                className="h-10 border-slate-300"
                                onClick={() =>
                                    post(
                                        `/sales-executive/quotations/${quotation.id}/reopen`,
                                    )
                                }
                            >
                                <RotateCcw className="size-4" />
                                Reopen as draft
                            </Button>
                        )}
                        {actions.delete && (
                            <Button
                                variant="ghost"
                                className="h-10 text-red-600 hover:text-red-700"
                                onClick={remove}
                            >
                                <Trash2 className="size-4" />
                                Delete
                            </Button>
                        )}
                    </div>
                </div>

                <ApprovalBanners
                    status={quotation.status}
                    approval={
                        quotation.approval ?? {
                            approver: null,
                            submitted_by: null,
                            submitted_at: null,
                            message: null,
                            approved_by: null,
                            returned_by: null,
                            returned_at: null,
                            return_comment: null,
                        }
                    }
                    ownApprovalBlocked={!!actions.own_approval_blocked}
                    reviewing={reviewing}
                />
                {reviewing && (
                    <ApprovalReview
                        quotation={quotation}
                        customer={
                            quotation.customer?.company ??
                            quotation.customer?.name ??
                            null
                        }
                        pdfUrl={`${basePath}/${quotation.id}/pdf`}
                    />
                )}
                <VersionChips
                    versions={quotation.versions ?? []}
                    basePath={basePath}
                />
                {quotation.manual && (
                    <HandEditCheck
                        quotationId={quotation.id}
                        document={documentData}
                        company={documentCompany}
                        editedBy={quotation.manual_edited?.by ?? null}
                        editedAt={quotation.manual_edited?.at ?? null}
                        canEdit={canHandEdit}
                    />
                )}
                {handEditing && (
                    <HandEditDialog
                        open
                        onClose={() => setHandEditing(false)}
                        quotationId={quotation.id}
                        quotation={documentData}
                        company={documentCompany}
                    />
                )}

                <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
                    <div className="space-y-4">
                        <Card className="rounded-2xl border-slate-200 shadow-sm">
                            <CardHeader>
                                <CardTitle className="text-base text-slate-900">
                                    Line items
                                </CardTitle>
                                <CardDescription>
                                    Snapshot of catalog prices, tax and
                                    descriptions at save time.
                                </CardDescription>
                                {specChanges > 0 && (
                                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                                        {specChanges} spec value
                                        {specChanges === 1 ? '' : 's'} changed
                                        from the item&apos;s standard on this
                                        quotation. The changed lines are marked
                                        below.
                                    </p>
                                )}
                            </CardHeader>
                            <CardContent>
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[620px] text-sm">
                                        <thead>
                                            <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                                <th className="py-2 pr-3">
                                                    Item
                                                </th>
                                                <th className="py-2 pr-3 text-right">
                                                    Unit price
                                                </th>
                                                <th className="py-2 pr-3 text-right">
                                                    Qty
                                                </th>
                                                <th className="py-2 pr-3 text-right">
                                                    Disc.
                                                </th>
                                                <th className="py-2 pr-3 text-right">
                                                    Tax
                                                </th>
                                                <th className="py-2 text-right">
                                                    Total
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {quotation.items.map(
                                                (item, index) => {
                                                    const edge = groupEdges(
                                                        quotation.items,
                                                        index,
                                                        quotation.groups,
                                                    );
                                                    return (
                                                        <Fragment key={item.id}>
                                                            {edge.starts &&
                                                                edge.group && (
                                                                    <tr className="border-b border-blue-500/20 bg-blue-500/10">
                                                                        <td
                                                                            colSpan={
                                                                                6
                                                                            }
                                                                            className="py-2 pr-3 pl-2 font-semibold text-blue-600"
                                                                        >
                                                                            {!quotation.hide_images &&
                                                                                edge
                                                                                    .group
                                                                                    .image_url && (
                                                                                    <img
                                                                                        src={
                                                                                            edge
                                                                                                .group
                                                                                                .image_url
                                                                                        }
                                                                                        alt=""
                                                                                        className="mr-2 inline-block size-6 rounded-sm bg-white object-contain align-middle"
                                                                                    />
                                                                                )}
                                                                            {
                                                                                edge
                                                                                    .group
                                                                                    .name
                                                                            }
                                                                        </td>
                                                                    </tr>
                                                                )}
                                                            <tr className="border-b border-slate-100 align-top last:border-0">
                                                                <td className="py-2 pr-3">
                                                                    {!quotation.hide_images &&
                                                                        !item.hide_image &&
                                                                        item.image_url && (
                                                                            <img
                                                                                src={
                                                                                    item.image_url
                                                                                }
                                                                                alt={`Picture of ${item.name}`}
                                                                                className="float-left mr-3 mb-1 size-12 rounded-md border border-slate-200 bg-white object-contain"
                                                                            />
                                                                        )}
                                                                    <span
                                                                        className={`block font-medium text-slate-900 ${item.parent_id ? 'pl-4' : ''}`}
                                                                    >
                                                                        {item.parent_id
                                                                            ? '↳ '
                                                                            : ''}
                                                                        {
                                                                            item.name
                                                                        }
                                                                    </span>
                                                                    <LineBadges
                                                                        item={
                                                                            item
                                                                        }
                                                                    />
                                                                    {item.sku && (
                                                                        <span className="block text-xs text-slate-400">
                                                                            Code:{' '}
                                                                            {
                                                                                item.sku
                                                                            }
                                                                        </span>
                                                                    )}
                                                                    {item.description && (
                                                                        <span className="mt-1 block text-xs text-slate-500">
                                                                            {
                                                                                item.description
                                                                            }
                                                                        </span>
                                                                    )}
                                                                    {item.specifications && (
                                                                        <span className="mt-1 block text-xs text-slate-500">
                                                                            Specs:{' '}
                                                                            {
                                                                                item.specifications
                                                                            }
                                                                        </span>
                                                                    )}
                                                                </td>
                                                                <td className="py-2 pr-3 text-right whitespace-nowrap text-slate-600">
                                                                    {money(
                                                                        item.unit_price,
                                                                    )}
                                                                </td>
                                                                <td className="py-2 pr-3 text-right text-slate-600">
                                                                    {
                                                                        item.quantity
                                                                    }
                                                                    {item.unit
                                                                        ? ` ${item.unit}`
                                                                        : ''}
                                                                </td>
                                                                <td className="py-2 pr-3 text-right text-slate-600">
                                                                    {
                                                                        item.discount_percent
                                                                    }
                                                                    %
                                                                </td>
                                                                <td className="py-2 pr-3 text-right text-slate-600">
                                                                    {
                                                                        item.tax_rate
                                                                    }
                                                                    %
                                                                </td>
                                                                <td className="py-2 text-right font-medium whitespace-nowrap text-slate-900">
                                                                    {money(
                                                                        item.line_total,
                                                                    )}
                                                                </td>
                                                            </tr>
                                                            {edge.ends &&
                                                                edge.group && (
                                                                    <tr className="border-b border-slate-500/20 bg-slate-500/10">
                                                                        <td
                                                                            colSpan={
                                                                                5
                                                                            }
                                                                            className="py-2 pr-3 pl-2 text-sm font-medium"
                                                                        >
                                                                            {
                                                                                edge
                                                                                    .group
                                                                                    .name
                                                                            }{' '}
                                                                            subtotal
                                                                        </td>
                                                                        <td className="py-2 text-right font-semibold whitespace-nowrap">
                                                                            {money(
                                                                                edge
                                                                                    .group
                                                                                    .subtotal,
                                                                            )}
                                                                        </td>
                                                                    </tr>
                                                                )}
                                                        </Fragment>
                                                    );
                                                },
                                            )}
                                        </tbody>
                                    </table>
                                </div>

                                {quotation.additional_charges.length > 0 && (
                                    <div className="mt-5">
                                        <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            Additional charges
                                        </p>
                                        <ul className="mt-2 space-y-2">
                                            {quotation.additional_charges.map(
                                                (charge) => (
                                                    <li
                                                        key={charge.id}
                                                        className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2 text-sm"
                                                    >
                                                        <span>
                                                            <span className="block font-medium text-slate-900">
                                                                {charge.name}
                                                            </span>
                                                            {charge.description && (
                                                                <span className="block text-xs text-slate-500">
                                                                    {
                                                                        charge.description
                                                                    }
                                                                </span>
                                                            )}
                                                            {charge.tax_treatment ===
                                                                'taxable' && (
                                                                <span className="block text-xs text-slate-400">
                                                                    Taxable at{' '}
                                                                    {
                                                                        charge.tax_rate
                                                                    }
                                                                    %
                                                                </span>
                                                            )}
                                                        </span>
                                                        <span className="text-right font-medium text-slate-900">
                                                            {money(
                                                                charge.amount +
                                                                    charge.line_tax,
                                                            )}
                                                        </span>
                                                    </li>
                                                ),
                                            )}
                                        </ul>
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <TermCard
                                title="Payment terms"
                                value={quotation.payment_terms}
                            />
                            <TermCard
                                title="Delivery terms"
                                value={quotation.delivery_terms}
                            />
                            <TermCard
                                title="Warranty terms"
                                value={quotation.warranty_terms}
                            />
                            <TermCard
                                title="Terms & conditions"
                                value={quotation.terms}
                            />
                            <TermCard
                                title="Notes"
                                value={quotation.notes}
                                className="sm:col-span-2"
                            />
                        </div>
                    </div>

                    <div className="space-y-4">
                        {requirement?.text && (
                            <RequirementPanel
                                readOnly
                                text={requirement.text}
                                source={requirement.source}
                                lead={quotation.lead ?? null}
                                points={requirement.points}
                                lines={mainLines}
                                lineLabel={(index) => `Line ${index + 1}`}
                            />
                        )}

                        <Card className="rounded-2xl border-slate-200 shadow-sm">
                            <CardHeader>
                                <CardTitle className="text-base text-slate-900">
                                    Customer
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-1 text-sm">
                                <p className="font-medium text-slate-900">
                                    {quotation.customer.company ??
                                        quotation.customer.name ??
                                        '—'}
                                </p>
                                {quotation.customer.company &&
                                    quotation.customer.name && (
                                        <p className="text-slate-600">
                                            {quotation.customer.name}
                                        </p>
                                    )}
                                {quotation.customer.contact_person && (
                                    <p className="text-slate-600">
                                        Attn:{' '}
                                        {quotation.customer.contact_person}
                                    </p>
                                )}
                                <p className="text-slate-600">
                                    {quotation.customer.email ?? '—'}
                                </p>
                                <p className="text-slate-600">
                                    {quotation.customer.phone ?? '—'}
                                </p>
                                {quotation.customer.billing_address && (
                                    <p className="whitespace-pre-line text-slate-600">
                                        {quotation.customer.billing_address}
                                    </p>
                                )}
                                {customerLocation && (
                                    <p className="text-slate-600">
                                        {customerLocation}
                                    </p>
                                )}
                                {quotation.customer.tax_number && (
                                    <p className="text-slate-600">
                                        Tax/GST: {quotation.customer.tax_number}
                                    </p>
                                )}
                                {quotation.assigned_executive && (
                                    <p className="pt-1 text-xs text-slate-400">
                                        Assigned to{' '}
                                        {quotation.assigned_executive.name}
                                    </p>
                                )}
                            </CardContent>
                        </Card>

                        <Card className="rounded-2xl border-slate-200 shadow-sm">
                            <CardHeader>
                                <CardTitle className="text-base text-slate-900">
                                    Totals
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <dl className="space-y-2 text-sm">
                                    <div className="flex justify-between">
                                        <dt className="text-slate-500">
                                            Subtotal
                                        </dt>
                                        <dd className="font-medium text-slate-900">
                                            {money(quotation.subtotal)}
                                        </dd>
                                    </div>
                                    <div className="flex justify-between">
                                        <dt className="text-slate-500">
                                            Item discounts
                                        </dt>
                                        <dd className="font-medium text-red-600">
                                            −{money(quotation.discount_total)}
                                        </dd>
                                    </div>
                                    {quotation.additional_charges_total > 0 && (
                                        <div className="flex justify-between">
                                            <dt className="text-slate-500">
                                                Additional charges
                                            </dt>
                                            <dd className="font-medium text-slate-900">
                                                {money(
                                                    quotation.additional_charges_total,
                                                )}
                                            </dd>
                                        </div>
                                    )}
                                    {quotation.additional_tax_total > 0 && (
                                        <div className="flex justify-between">
                                            <dt className="text-slate-500">
                                                Additional charges tax
                                            </dt>
                                            <dd className="font-medium text-slate-900">
                                                {money(
                                                    quotation.additional_tax_total,
                                                )}
                                            </dd>
                                        </div>
                                    )}
                                    {(gstLines(
                                        quotation.gst_split,
                                        quotation.tax_total,
                                    ).length > 0
                                        ? gstLines(
                                              quotation.gst_split,
                                              quotation.tax_total,
                                          )
                                        : [
                                              {
                                                  key: 't.tax',
                                                  label: 'Tax',
                                                  amount: quotation.tax_total,
                                              },
                                          ]
                                    ).map((line) => (
                                        <div
                                            key={line.key}
                                            className="flex justify-between"
                                        >
                                            <dt className="text-slate-500">
                                                {line.label}
                                            </dt>
                                            <dd className="font-medium text-slate-900">
                                                {money(line.amount)}
                                            </dd>
                                        </div>
                                    ))}
                                    <div className="flex justify-between border-t border-slate-200 pt-2 text-base">
                                        <dt className="font-semibold text-slate-900">
                                            Grand total
                                        </dt>
                                        <dd className="font-semibold text-blue-600">
                                            {money(quotation.total)}
                                        </dd>
                                    </div>
                                </dl>
                                <p className="mt-3 text-xs text-slate-400">
                                    Approved:{' '}
                                    {formatDateTime(quotation.approved_at)} ·
                                    Accepted:{' '}
                                    {formatDateTime(quotation.accepted_at)}
                                </p>
                            </CardContent>
                        </Card>

                        {abilities.share && (
                            <Card className="rounded-2xl border-slate-200 shadow-sm">
                                <CardHeader>
                                    <CardTitle className="text-base text-slate-900">
                                        Secure link
                                    </CardTitle>
                                    <CardDescription>
                                        Share a read-only link that expires
                                        after 15 days. The token is stored
                                        hashed and can be revoked.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-3">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="h-10 w-full border-slate-300"
                                        onClick={createLink}
                                    >
                                        <Link2 className="size-4" />
                                        Generate secure link
                                    </Button>
                                    {linkUrl && (
                                        <div className="rounded-lg border border-green-200 bg-green-50 p-2">
                                            <p className="text-xs break-all text-green-800">
                                                {linkUrl}
                                            </p>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                className="mt-1 h-7 text-green-700"
                                                onClick={copyLink}
                                            >
                                                <Copy className="size-3.5" />
                                                {copied
                                                    ? 'Copied'
                                                    : 'Copy link'}
                                            </Button>
                                        </div>
                                    )}
                                    {quotation.links.length === 0 ? (
                                        <p className="text-sm text-slate-500">
                                            No links generated yet.
                                        </p>
                                    ) : (
                                        <ul className="space-y-2">
                                            {quotation.links.map((link) => (
                                                <li
                                                    key={link.id}
                                                    className="rounded-lg border border-slate-100 px-3 py-2 text-xs"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span
                                                            className={
                                                                link.usable
                                                                    ? 'font-medium text-green-700'
                                                                    : 'font-medium text-slate-400'
                                                            }
                                                        >
                                                            {link.usable
                                                                ? 'Active'
                                                                : 'Expired / revoked'}
                                                        </span>
                                                        {link.usable && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="sm"
                                                                className="h-7 text-red-600"
                                                                onClick={() =>
                                                                    router.delete(
                                                                        `/sales-executive/quotations/${quotation.id}/links/${link.id}`,
                                                                        {
                                                                            preserveScroll: true,
                                                                        },
                                                                    )
                                                                }
                                                            >
                                                                Revoke
                                                            </Button>
                                                        )}
                                                    </div>
                                                    <p className="mt-1 text-slate-500">
                                                        Expires{' '}
                                                        {formatDateTime(
                                                            link.expires_at,
                                                        )}
                                                    </p>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </CardContent>
                            </Card>
                        )}

                        <Card className="rounded-2xl border-slate-200 shadow-sm">
                            <CardHeader>
                                <CardTitle className="text-base text-slate-900">
                                    Email history
                                </CardTitle>
                                <CardDescription>
                                    Approval requests, notices and emails to the
                                    customer.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <EmailHistory emails={quotation.emails ?? []} />
                            </CardContent>
                        </Card>

                        <Card className="rounded-2xl border-slate-200 shadow-sm">
                            <CardHeader>
                                <CardTitle className="text-base text-slate-900">
                                    History
                                </CardTitle>
                                <CardDescription>
                                    The latest changes, newest first.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {(quotation.history ?? []).length === 0 ? (
                                    <p className="text-sm text-slate-500">
                                        Nothing recorded yet.
                                    </p>
                                ) : (
                                    <ol className="space-y-2.5 border-l border-slate-200 pl-4">
                                        {(quotation.history ?? []).map(
                                            (event) => (
                                                <li
                                                    key={event.id}
                                                    className="text-sm"
                                                >
                                                    <p className="text-slate-800">
                                                        {event.text}
                                                    </p>
                                                    <p className="text-xs text-slate-500">
                                                        {event.by
                                                            ? `${event.by} · `
                                                            : ''}
                                                        {formatDateTime(
                                                            event.at,
                                                        )}
                                                    </p>
                                                </li>
                                            ),
                                        )}
                                    </ol>
                                )}
                            </CardContent>
                        </Card>

                        {!reviewing && (
                            <Card className="rounded-2xl border-slate-200 shadow-sm">
                                <CardHeader className="flex flex-row items-center justify-between">
                                    <CardTitle className="text-base text-slate-900">
                                        Follow-ups
                                    </CardTitle>
                                    <Button
                                        asChild
                                        variant="ghost"
                                        size="sm"
                                        className="text-blue-600"
                                    >
                                        <Link href="/sales-executive/follow-ups">
                                            Open queue
                                        </Link>
                                    </Button>
                                </CardHeader>
                                <CardContent>
                                    {quotation.follow_ups.length === 0 ? (
                                        <p className="text-sm text-slate-500">
                                            No follow-ups recorded.
                                        </p>
                                    ) : (
                                        <ul className="space-y-2">
                                            {quotation.follow_ups.map(
                                                (followUp) => (
                                                    <li
                                                        key={followUp.id}
                                                        className="rounded-lg border border-slate-100 px-3 py-2"
                                                    >
                                                        <div className="flex items-center justify-between gap-2">
                                                            <SalesStatusBadge
                                                                status={
                                                                    followUp.status
                                                                }
                                                            />
                                                            <span className="text-xs text-slate-400">
                                                                {formatDateTime(
                                                                    followUp.follow_up_at,
                                                                )}
                                                            </span>
                                                        </div>
                                                        <p className="mt-1 text-sm text-slate-600">
                                                            {followUp.note}
                                                        </p>
                                                    </li>
                                                ),
                                            )}
                                        </ul>
                                    )}
                                </CardContent>
                            </Card>
                        )}

                        {actions.duplicate && (
                            <Button
                                type="button"
                                variant="outline"
                                className="h-10 w-full border-slate-300"
                                onClick={() =>
                                    post(
                                        `/sales-executive/quotations/${quotation.id}/duplicate`,
                                    )
                                }
                            >
                                <Copy className="size-4" />
                                Duplicate as new draft
                            </Button>
                        )}

                        {company.name && (
                            <p className="px-1 text-xs text-slate-400">
                                Issued by {company.name}
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
}

function TermCard({
    title,
    value,
    className,
}: {
    title: string;
    value: string | null;
    className?: string;
}) {
    return (
        <Card
            className={`rounded-2xl border-slate-200 shadow-sm ${className ?? ''}`}
        >
            <CardHeader>
                <CardTitle className="text-base text-slate-900">
                    {title}
                </CardTitle>
            </CardHeader>
            <CardContent className="text-sm whitespace-pre-line text-slate-600">
                {value || 'Not recorded.'}
            </CardContent>
        </Card>
    );
}

/** What kind of line this is: an item, its included supply or an extra. */
function LineBadges({ item }: { item: Item }) {
    const chip =
        'mt-0.5 mr-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium';
    const keySpecs =
        item.line_role === 'main' ? keySpecsText(item.spec_rows) : '';

    return (
        <>
            {item.line_type === 'custom' && (
                <span
                    className={`${chip} border-blue-200 bg-blue-50 text-blue-700`}
                >
                    Custom price
                </span>
            )}
            {item.line_role === 'included' && (
                <span
                    className={`${chip} border-slate-200 bg-slate-50 text-slate-600`}
                >
                    Included · not priced
                </span>
            )}
            {item.line_role === 'optional' && (
                <span
                    className={`${chip} ${item.is_chosen ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`}
                >
                    {item.is_chosen
                        ? 'Optional extra · added'
                        : 'Optional extra · not added'}
                </span>
            )}
            {item.fixed_price && item.line_role === 'main' && (
                <span
                    className={`${chip} border-slate-200 bg-slate-50 text-slate-600`}
                >
                    Fixed price
                </span>
            )}
            {item.attach_datasheet &&
                (item.datasheet_urls ?? []).length > 0 && (
                    <span
                        className={`${chip} border-slate-200 bg-slate-50 text-slate-600`}
                    >
                        Datasheet attached ·{' '}
                        {(item.datasheet_urls ?? []).length}{' '}
                        {(item.datasheet_urls ?? []).length === 1
                            ? 'page'
                            : 'pages'}
                    </span>
                )}
            {(item.spec_changes ?? 0) > 0 && (
                <span
                    className={`${chip} border-amber-200 bg-amber-50 text-amber-800`}
                >
                    {item.spec_changes} spec value
                    {item.spec_changes === 1 ? '' : 's'} changed
                </span>
            )}
            {keySpecs && (
                <span className="block text-xs text-slate-600">{keySpecs}</span>
            )}
        </>
    );
}
