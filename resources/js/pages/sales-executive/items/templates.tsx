import { Head, router } from '@inertiajs/react';
import { LayoutList, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { ItemSubTabs } from '@/components/sales-executive/item-tabs';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export type TemplateRow = {
    section: string | null;
    name: string;
    unit: string | null;
    is_key: boolean;
};

type Template = {
    id: number;
    name: string;
    category: string | null;
    items: number;
    rows: TemplateRow[];
};

type Draft = {
    id: number | null;
    name: string;
    category: string;
    rows: TemplateRow[];
};

const MAX_ROWS = 150;

const blankRow = (): TemplateRow => ({
    section: '',
    name: '',
    unit: '',
    is_key: false,
});

export default function ItemTemplates({
    templates,
    missingStarters,
    itemsCount,
    abilities,
}: {
    templates: Template[];
    missingStarters: string[];
    itemsCount: number;
    abilities: { manage: boolean };
}) {
    const [draft, setDraft] = useState<Draft | null>(null);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [deleting, setDeleting] = useState<Template | null>(null);

    const open = (template: Template | null) => {
        setErrors({});
        setDraft(
            template === null
                ? { id: null, name: '', category: '', rows: [blankRow()] }
                : {
                      id: template.id,
                      name: template.name,
                      category: template.category ?? '',
                      rows: template.rows.map((row) => ({
                          ...row,
                          section: row.section ?? '',
                          unit: row.unit ?? '',
                      })),
                  },
        );
    };

    const setRow = (index: number, patch: Partial<TemplateRow>) =>
        setDraft((current) =>
            current === null
                ? current
                : {
                      ...current,
                      rows: current.rows.map((row, i) =>
                          i === index ? { ...row, ...patch } : row,
                      ),
                  },
        );

    const keyCount = draft?.rows.filter((row) => row.is_key).length ?? 0;

    const save = () => {
        if (draft === null) {
            return;
        }

        const payload = {
            name: draft.name,
            category: draft.category || null,
            rows: draft.rows
                .filter((row) => row.name.trim() !== '')
                .map((row) => ({
                    section: row.section || null,
                    name: row.name,
                    unit: row.unit || null,
                    is_key: row.is_key,
                })),
        };
        const options = {
            preserveScroll: true,
            onStart: () => setBusy(true),
            onFinish: () => setBusy(false),
            onError: (bag: Record<string, string>) => setErrors(bag),
            onSuccess: () => setDraft(null),
        };

        if (draft.id === null) {
            router.post('/sales-executive/spec-templates', payload, options);
        } else {
            router.put(
                `/sales-executive/spec-templates/${draft.id}`,
                payload,
                options,
            );
        }
    };

    return (
        <>
            <Head title="Spec templates" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Spec templates"
                    description="Ready-made lists of spec rows. Load one into an item to fill only the values."
                    actions={
                        abilities.manage && (
                            <>
                                {missingStarters.length > 0 && (
                                    <Button
                                        variant="outline"
                                        className="border-slate-300"
                                        onClick={() =>
                                            router.post(
                                                '/sales-executive/spec-templates/starters',
                                                {},
                                                { preserveScroll: true },
                                            )
                                        }
                                    >
                                        <Sparkles className="size-4" />
                                        Add starter templates (
                                        {missingStarters.length})
                                    </Button>
                                )}
                                <Button
                                    className="bg-blue-600 hover:bg-blue-700"
                                    onClick={() => open(null)}
                                >
                                    <Plus className="size-4" />
                                    New template
                                </Button>
                            </>
                        )
                    }
                />
                <SalesManageTabs />
                <ItemSubTabs
                    itemCount={itemsCount}
                    templateCount={templates.length}
                />

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardContent className="pt-6">
                        {templates.length === 0 ? (
                            <SalesEmptyState
                                icon={LayoutList}
                                title="No spec templates yet"
                                description={
                                    missingStarters.length > 0
                                        ? `Start with ${missingStarters.join(', ')}, or make your own. You can also save an item's rows as a template from the item editor.`
                                        : 'Make one here, or save an item’s rows as a template from the item editor.'
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[640px] text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-3 pr-3">
                                                Template
                                            </th>
                                            <th className="py-3 pr-3">
                                                Category
                                            </th>
                                            <th className="py-3 pr-3">Rows</th>
                                            <th className="py-3 pr-3">
                                                Key specs
                                            </th>
                                            <th className="py-3 pr-3">
                                                Items in category
                                            </th>
                                            {abilities.manage && (
                                                <th className="py-3">
                                                    <span className="sr-only">
                                                        Actions
                                                    </span>
                                                </th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {templates.map((template) => (
                                            <tr
                                                key={template.id}
                                                className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                                            >
                                                <td className="py-3 pr-3 font-medium text-slate-900">
                                                    {template.name}
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    {template.category ?? '—'}
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    {template.rows.length}
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    {template.rows
                                                        .filter(
                                                            (row) => row.is_key,
                                                        )
                                                        .map((row) => row.name)
                                                        .join(', ') || '—'}
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    {template.items}
                                                </td>
                                                {abilities.manage && (
                                                    <td className="py-3 text-right">
                                                        <div className="flex justify-end gap-1">
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                aria-label={`Edit ${template.name}`}
                                                                onClick={() =>
                                                                    open(
                                                                        template,
                                                                    )
                                                                }
                                                            >
                                                                <Pencil className="size-4" />
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                className="hover:bg-red-50 hover:text-red-700"
                                                                aria-label={`Delete ${template.name}`}
                                                                onClick={() =>
                                                                    setDeleting(
                                                                        template,
                                                                    )
                                                                }
                                                            >
                                                                <Trash2 className="size-4" />
                                                            </Button>
                                                        </div>
                                                    </td>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <Dialog
                open={draft !== null}
                onOpenChange={(value) => !value && setDraft(null)}
            >
                <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-slate-200 bg-white text-slate-900 sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>
                            {draft?.id ? 'Edit template' : 'New template'}
                        </DialogTitle>
                        <DialogDescription className="text-slate-600">
                            Items that already used it keep their rows. A blank
                            section continues the one above. Mark up to 4 key
                            specs.
                        </DialogDescription>
                    </DialogHeader>
                    {draft && (
                        <div className="grid gap-4">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="grid gap-1.5">
                                    <Label htmlFor="template-name">Name</Label>
                                    <Input
                                        id="template-name"
                                        maxLength={80}
                                        value={draft.name}
                                        onChange={(event) =>
                                            setDraft({
                                                ...draft,
                                                name: event.target.value,
                                            })
                                        }
                                    />
                                    {errors.name && (
                                        <p className="text-sm text-red-600">
                                            {errors.name}
                                        </p>
                                    )}
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="template-category">
                                        Category (optional)
                                    </Label>
                                    <Input
                                        id="template-category"
                                        maxLength={80}
                                        value={draft.category}
                                        onChange={(event) =>
                                            setDraft({
                                                ...draft,
                                                category: event.target.value,
                                            })
                                        }
                                    />
                                </div>
                            </div>
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                                <table className="w-full min-w-[560px] text-sm">
                                    <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500 uppercase">
                                        <tr>
                                            <th className="px-2 py-2">
                                                Section
                                            </th>
                                            <th className="px-2 py-2">
                                                Parameter
                                            </th>
                                            <th className="px-2 py-2">Unit</th>
                                            <th className="px-2 py-2">Key</th>
                                            <th className="px-2 py-2">
                                                <span className="sr-only">
                                                    Remove
                                                </span>
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {draft.rows.map((row, index) => (
                                            <tr
                                                key={index}
                                                className="border-t border-slate-100"
                                            >
                                                <td className="px-2 py-1">
                                                    <Input
                                                        aria-label={`Section of row ${index + 1}`}
                                                        maxLength={80}
                                                        value={
                                                            row.section ?? ''
                                                        }
                                                        placeholder={
                                                            index > 0
                                                                ? 'same as above'
                                                                : 'General'
                                                        }
                                                        onChange={(event) =>
                                                            setRow(index, {
                                                                section:
                                                                    event.target
                                                                        .value,
                                                            })
                                                        }
                                                    />
                                                </td>
                                                <td className="px-2 py-1">
                                                    <Input
                                                        aria-label={`Parameter of row ${index + 1}`}
                                                        maxLength={120}
                                                        value={row.name}
                                                        onChange={(event) =>
                                                            setRow(index, {
                                                                name: event
                                                                    .target
                                                                    .value,
                                                            })
                                                        }
                                                        onKeyDown={(event) => {
                                                            if (
                                                                event.key ===
                                                                    'Enter' &&
                                                                index ===
                                                                    draft.rows
                                                                        .length -
                                                                        1 &&
                                                                draft.rows
                                                                    .length <
                                                                    MAX_ROWS
                                                            ) {
                                                                event.preventDefault();
                                                                setDraft({
                                                                    ...draft,
                                                                    rows: [
                                                                        ...draft.rows,
                                                                        blankRow(),
                                                                    ],
                                                                });
                                                            }
                                                        }}
                                                    />
                                                </td>
                                                <td className="w-28 px-2 py-1">
                                                    <Input
                                                        aria-label={`Unit of row ${index + 1}`}
                                                        maxLength={30}
                                                        value={row.unit ?? ''}
                                                        onChange={(event) =>
                                                            setRow(index, {
                                                                unit: event
                                                                    .target
                                                                    .value,
                                                            })
                                                        }
                                                    />
                                                </td>
                                                <td className="px-2 py-1 text-center">
                                                    <Checkbox
                                                        aria-label={`Row ${index + 1} is a key spec`}
                                                        checked={row.is_key}
                                                        disabled={
                                                            !row.is_key &&
                                                            keyCount >= 4
                                                        }
                                                        onCheckedChange={(
                                                            checked,
                                                        ) =>
                                                            setRow(index, {
                                                                is_key:
                                                                    checked ===
                                                                    true,
                                                            })
                                                        }
                                                    />
                                                </td>
                                                <td className="px-2 py-1">
                                                    <button
                                                        type="button"
                                                        aria-label={`Remove row ${index + 1}`}
                                                        className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                                        onClick={() =>
                                                            setDraft({
                                                                ...draft,
                                                                rows: draft.rows.filter(
                                                                    (_, i) =>
                                                                        i !==
                                                                        index,
                                                                ),
                                                            })
                                                        }
                                                    >
                                                        <X className="size-4" />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {Object.entries(errors)
                                .filter(([key]) => key !== 'name')
                                .map(([key, message]) => (
                                    <p
                                        key={key}
                                        className="text-sm text-red-600"
                                    >
                                        {message}
                                    </p>
                                ))}
                            <Button
                                type="button"
                                variant="outline"
                                className="w-fit border-slate-300"
                                disabled={draft.rows.length >= MAX_ROWS}
                                onClick={() =>
                                    setDraft({
                                        ...draft,
                                        rows: [...draft.rows, blankRow()],
                                    })
                                }
                            >
                                <Plus className="size-4" />
                                Add row
                            </Button>
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setDraft(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={busy}
                            onClick={save}
                        >
                            {busy ? 'Saving…' : 'Save template'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={deleting !== null}
                onOpenChange={(value) => !value && setDeleting(null)}
            >
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>Delete “{deleting?.name}”?</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            Items made from it keep their spec rows.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setDeleting(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            className="bg-red-600 hover:bg-red-700"
                            onClick={() =>
                                deleting &&
                                router.delete(
                                    `/sales-executive/spec-templates/${deleting.id}`,
                                    {
                                        preserveScroll: true,
                                        onFinish: () => setDeleting(null),
                                    },
                                )
                            }
                        >
                            Delete
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
