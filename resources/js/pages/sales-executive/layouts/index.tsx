import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    ArchiveRestore,
    Copy,
    LayoutTemplate,
    Pencil,
    Plus,
    Star,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDate } from '@/lib/format';
import type {
    LayoutColumnKey,
    LayoutSectionKey,
    QuotationLayoutDesign,
} from '@/lib/quotation-layout';

type LayoutRow = QuotationLayoutDesign & {
    id: number;
    is_default: boolean;
    archived: boolean;
    updated_at: string | null;
    author: string | null;
    quotations: number;
};

export default function LayoutsIndex({
    layouts,
    builtIn,
    labels,
    abilities,
}: {
    layouts: LayoutRow[];
    builtIn: QuotationLayoutDesign;
    labels: {
        sections: Record<LayoutSectionKey, string>;
        columns: Record<LayoutColumnKey, string>;
    };
    abilities: { manage: boolean };
}) {
    const { errors } = usePage().props as { errors: Record<string, string> };
    const [deleting, setDeleting] = useState<LayoutRow | null>(null);
    const active = layouts.filter((layout) => !layout.archived);
    const archived = layouts.filter((layout) => layout.archived);
    const hasDefault = active.some((layout) => layout.is_default);
    const post = (url: string) =>
        router.post(url, {}, { preserveScroll: true });

    return (
        <>
            <Head title="Layouts" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Layouts"
                    description="How quotations print: heading, colour, sections and item columns. Shared by your department."
                    actions={
                        abilities.manage && (
                            <Button
                                asChild
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                            >
                                <Link href="/sales-executive/layouts/create">
                                    <Plus className="size-4" />
                                    New layout
                                </Link>
                            </Button>
                        )
                    }
                />

                <SalesManageTabs />

                {(errors.layout || errors.title) && (
                    <p
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                    >
                        {errors.layout ?? errors.title}
                    </p>
                )}

                <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
                    {hasDefault
                        ? 'New quotations start with the default layout. Each quotation keeps a copy of its layout, so changing a layout never changes a saved quotation.'
                        : 'No default layout yet, so new quotations use the built-in Standard design. Each quotation keeps a copy of its layout, so changing a layout never changes a saved quotation.'}
                </p>

                {active.length === 0 ? (
                    <SalesEmptyState
                        icon={LayoutTemplate}
                        title="No layouts yet"
                        description={`Quotations print with the built-in ${builtIn.title} design. Add a layout to choose the heading, colour, sections and columns.`}
                    />
                ) : (
                    <div className="grid gap-4 lg:grid-cols-2">
                        {active.map((layout) => (
                            <LayoutCard
                                key={layout.id}
                                layout={layout}
                                labels={labels}
                                manage={abilities.manage}
                                onDefault={() =>
                                    post(
                                        `/sales-executive/layouts/${layout.id}/default`,
                                    )
                                }
                                onDuplicate={() =>
                                    post(
                                        `/sales-executive/layouts/${layout.id}/duplicate`,
                                    )
                                }
                                onDelete={() => setDeleting(layout)}
                            />
                        ))}
                    </div>
                )}

                {archived.length > 0 && (
                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <h2 className="text-base font-semibold text-slate-900">
                            Deleted layouts
                        </h2>
                        <p className="text-sm text-slate-500">
                            Quotations that used them keep their copy.
                        </p>
                        <ul className="mt-3 divide-y divide-slate-100">
                            {archived.map((layout) => (
                                <li
                                    key={layout.id}
                                    className="flex items-center justify-between gap-3 py-2"
                                >
                                    <span className="text-sm text-slate-700">
                                        {layout.title}
                                        <span className="ml-2 text-xs text-slate-500">
                                            v{layout.version}
                                        </span>
                                    </span>
                                    {abilities.manage && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="border-slate-300"
                                            onClick={() =>
                                                post(
                                                    `/sales-executive/layouts/${layout.id}/restore`,
                                                )
                                            }
                                        >
                                            <ArchiveRestore className="size-4" />
                                            Restore
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>

            <Dialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
            >
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>Delete “{deleting?.title}”?</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            {deleting?.quotations
                                ? `${deleting.quotations} quotation(s) used it and keep their copy. `
                                : ''}
                            {deleting?.is_default
                                ? 'Another layout becomes the default. '
                                : ''}
                            You can restore it later.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setDeleting(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            className="bg-red-600 hover:bg-red-700"
                            onClick={() => {
                                if (deleting) {
                                    router.delete(
                                        `/sales-executive/layouts/${deleting.id}`,
                                        {
                                            preserveScroll: true,
                                            onFinish: () => setDeleting(null),
                                        },
                                    );
                                }
                            }}
                        >
                            <Trash2 className="size-4" />
                            Delete layout
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function LayoutCard({
    layout,
    labels,
    manage,
    onDefault,
    onDuplicate,
    onDelete,
}: {
    layout: LayoutRow;
    labels: {
        sections: Record<LayoutSectionKey, string>;
        columns: Record<LayoutColumnKey, string>;
    };
    manage: boolean;
    onDefault: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
}) {
    const shown = layout.sections.filter((section) => section.enabled);

    return (
        <article className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
                        <span
                            aria-hidden
                            className="inline-block size-3 rounded-full"
                            style={{ background: layout.accent_color }}
                        />
                        {layout.title}
                        {layout.is_default && (
                            <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                                Default
                            </span>
                        )}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                        Heading “{layout.heading}” · version {layout.version}
                        {layout.author ? ` · by ${layout.author}` : ''}
                        {layout.updated_at
                            ? ` · changed ${formatDate(layout.updated_at)}`
                            : ''}
                        {` · used by ${layout.quotations} quotation${layout.quotations === 1 ? '' : 's'}`}
                    </p>
                </div>
            </div>

            <h3 className="mt-4 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Sections, in order
            </h3>
            <ol className="mt-1.5 flex flex-wrap gap-1.5">
                {shown.map((section, index) => (
                    <li
                        key={section.key}
                        className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-700"
                    >
                        {index + 1}. {labels.sections[section.key]}
                    </li>
                ))}
            </ol>

            <h3 className="mt-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Item table columns
            </h3>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {layout.columns.map((column) => (
                    <li
                        key={column}
                        className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs text-slate-700"
                    >
                        {labels.columns[column]}
                    </li>
                ))}
            </ul>

            {manage && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="border-slate-300"
                    >
                        <Link
                            href={`/sales-executive/layouts/${layout.id}/edit`}
                        >
                            <Pencil className="size-4" />
                            Edit
                        </Link>
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-slate-300"
                        onClick={onDuplicate}
                    >
                        <Copy className="size-4" />
                        Duplicate
                    </Button>
                    {!layout.is_default && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-slate-300"
                            onClick={onDefault}
                        >
                            <Star className="size-4" />
                            Set as default
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="ml-auto text-red-600 hover:bg-red-50 hover:text-red-700"
                        onClick={onDelete}
                    >
                        <Trash2 className="size-4" />
                        Delete
                    </Button>
                </div>
            )}
        </article>
    );
}
