import { Head, router } from '@inertiajs/react';
import {
    Archive,
    ArchiveRestore,
    ListChecks,
    Pencil,
    Plus,
} from 'lucide-react';
import { useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { ItemSubTabs } from '@/components/sales-executive/item-tabs';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

type FieldValue = {
    id: number;
    value: string;
    keywords: string | null;
    archived: boolean;
    used: number;
};

type Field = {
    id: number;
    name: string;
    type: 'text' | 'number';
    unit: string | null;
    keywords: string | null;
    archived: boolean;
    values: FieldValue[];
};

type FieldDraft = {
    id: number | null;
    name: string;
    type: 'text' | 'number';
    unit: string;
    keywords: string;
};

type ValueDraft = { id: number | null; value: string; keywords: string };

const BASE = '/sales-executive/spec-fields';

export default function ItemFields({
    fields,
    abilities,
}: {
    fields: Field[];
    abilities: { manage: boolean };
}) {
    const [selectedId, setSelectedId] = useState<number | null>(
        fields.find((field) => !field.archived)?.id ?? fields[0]?.id ?? null,
    );
    const [fieldDraft, setFieldDraft] = useState<FieldDraft | null>(null);
    const [valueDraft, setValueDraft] = useState<ValueDraft | null>(null);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [showArchived, setShowArchived] = useState(false);

    const selected = fields.find((field) => field.id === selectedId) ?? null;
    const visibleFields = fields.filter(
        (field) => showArchived || !field.archived || field.id === selectedId,
    );

    const options = (done: () => void) => ({
        preserveScroll: true,
        preserveState: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
        onError: (bag: Record<string, string>) => setErrors(bag),
        onSuccess: done,
    });

    const saveField = () => {
        if (fieldDraft === null) {
            return;
        }

        const payload = {
            name: fieldDraft.name,
            type: fieldDraft.type,
            unit: fieldDraft.unit || null,
            keywords: fieldDraft.keywords || null,
        };

        if (fieldDraft.id === null) {
            router.post(
                BASE,
                payload,
                options(() => setFieldDraft(null)),
            );
        } else {
            router.put(
                `${BASE}/${fieldDraft.id}`,
                payload,
                options(() => setFieldDraft(null)),
            );
        }
    };

    const saveValue = () => {
        if (valueDraft === null || selected === null) {
            return;
        }

        const payload = {
            value: valueDraft.value,
            keywords: valueDraft.keywords || null,
        };

        if (valueDraft.id === null) {
            router.post(
                `${BASE}/${selected.id}/values`,
                payload,
                options(() => setValueDraft(null)),
            );
        } else {
            router.put(
                `${BASE}/${selected.id}/values/${valueDraft.id}`,
                payload,
                options(() => setValueDraft(null)),
            );
        }
    };

    return (
        <>
            <Head title="Fields and values" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Fields and values"
                    description="Parameter names and the values the spec grid suggests while typing. Archiving hides a suggestion; items keep what they have."
                    actions={
                        abilities.manage && (
                            <Button
                                className="bg-blue-600 hover:bg-blue-700"
                                onClick={() => {
                                    setErrors({});
                                    setFieldDraft({
                                        id: null,
                                        name: '',
                                        type: 'text',
                                        unit: '',
                                        keywords: '',
                                    });
                                }}
                            >
                                <Plus className="size-4" />
                                New field
                            </Button>
                        )
                    }
                />
                <SalesManageTabs />
                <ItemSubTabs />

                {fields.length === 0 ? (
                    <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                        <CardContent className="pt-6">
                            <SalesEmptyState
                                icon={ListChecks}
                                title="No fields yet"
                                description="Add a field such as “Laser power” with its usual values. The item editor then suggests them as you type."
                            />
                        </CardContent>
                    </Card>
                ) : (
                    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
                        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                            <CardHeader className="flex-row items-center justify-between">
                                <CardTitle className="text-base text-slate-900">
                                    Fields
                                </CardTitle>
                                <label className="flex items-center gap-2 text-xs text-slate-500">
                                    <input
                                        type="checkbox"
                                        checked={showArchived}
                                        onChange={(event) =>
                                            setShowArchived(
                                                event.target.checked,
                                            )
                                        }
                                    />
                                    Archived
                                </label>
                            </CardHeader>
                            <CardContent>
                                <ul className="flex flex-col gap-1">
                                    {visibleFields.map((field) => (
                                        <li key={field.id}>
                                            <button
                                                type="button"
                                                aria-current={
                                                    field.id === selectedId
                                                        ? 'true'
                                                        : undefined
                                                }
                                                onClick={() =>
                                                    setSelectedId(field.id)
                                                }
                                                className={cn(
                                                    'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors',
                                                    field.id === selectedId
                                                        ? 'bg-blue-50 text-blue-800'
                                                        : 'text-slate-700 hover:bg-slate-50',
                                                    field.archived &&
                                                        'text-slate-400',
                                                )}
                                            >
                                                <span>
                                                    {field.name}
                                                    {field.unit && (
                                                        <span className="text-slate-400">
                                                            {' '}
                                                            ({field.unit})
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="text-xs text-slate-400">
                                                    {field.archived
                                                        ? 'archived'
                                                        : field.values.filter(
                                                              (value) =>
                                                                  !value.archived,
                                                          ).length}
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </CardContent>
                        </Card>

                        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                            {selected === null ? (
                                <CardContent className="pt-6 text-sm text-slate-500">
                                    Choose a field.
                                </CardContent>
                            ) : (
                                <>
                                    <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <CardTitle className="text-base text-slate-900">
                                                {selected.name}
                                            </CardTitle>
                                            <p className="mt-1 text-sm text-slate-500">
                                                {selected.type === 'number'
                                                    ? 'Number'
                                                    : 'Text'}
                                                {selected.unit
                                                    ? ` · ${selected.unit}`
                                                    : ''}
                                                {selected.keywords
                                                    ? ` · also found as: ${selected.keywords}`
                                                    : ''}
                                            </p>
                                        </div>
                                        {abilities.manage && (
                                            <div className="flex flex-wrap gap-2">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="border-slate-300"
                                                    onClick={() => {
                                                        setErrors({});
                                                        setFieldDraft({
                                                            id: selected.id,
                                                            name: selected.name,
                                                            type: selected.type,
                                                            unit:
                                                                selected.unit ??
                                                                '',
                                                            keywords:
                                                                selected.keywords ??
                                                                '',
                                                        });
                                                    }}
                                                >
                                                    <Pencil className="size-4" />
                                                    Edit field
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="border-slate-300"
                                                    onClick={() =>
                                                        router.post(
                                                            `${BASE}/${selected.id}/archive`,
                                                            selected.archived
                                                                ? {
                                                                      restore: 1,
                                                                  }
                                                                : {},
                                                            {
                                                                preserveScroll: true,
                                                                preserveState: true,
                                                            },
                                                        )
                                                    }
                                                >
                                                    {selected.archived ? (
                                                        <ArchiveRestore className="size-4" />
                                                    ) : (
                                                        <Archive className="size-4" />
                                                    )}
                                                    {selected.archived
                                                        ? 'Restore field'
                                                        : 'Archive field'}
                                                </Button>
                                                {!selected.archived && (
                                                    <Button
                                                        size="sm"
                                                        className="bg-blue-600 hover:bg-blue-700"
                                                        onClick={() => {
                                                            setErrors({});
                                                            setValueDraft({
                                                                id: null,
                                                                value: '',
                                                                keywords: '',
                                                            });
                                                        }}
                                                    >
                                                        <Plus className="size-4" />
                                                        Add value
                                                    </Button>
                                                )}
                                            </div>
                                        )}
                                    </CardHeader>
                                    <CardContent>
                                        {selected.values.length === 0 ? (
                                            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                                                No values yet. The grid still
                                                accepts anything typed.
                                            </p>
                                        ) : (
                                            <table className="w-full text-sm">
                                                <thead>
                                                    <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                                        <th className="py-2 pr-3">
                                                            Value
                                                        </th>
                                                        <th className="py-2 pr-3">
                                                            Also found as
                                                        </th>
                                                        <th className="py-2 pr-3">
                                                            Used in items
                                                        </th>
                                                        {abilities.manage && (
                                                            <th className="py-2">
                                                                <span className="sr-only">
                                                                    Actions
                                                                </span>
                                                            </th>
                                                        )}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {selected.values.map(
                                                        (value) => (
                                                            <tr
                                                                key={value.id}
                                                                className={cn(
                                                                    'border-b border-slate-100 last:border-0',
                                                                    value.archived &&
                                                                        'text-slate-400',
                                                                )}
                                                            >
                                                                <td className="py-2 pr-3 font-medium">
                                                                    {
                                                                        value.value
                                                                    }
                                                                    {value.archived &&
                                                                        ' (archived)'}
                                                                </td>
                                                                <td className="py-2 pr-3 text-slate-500">
                                                                    {value.keywords ??
                                                                        '—'}
                                                                </td>
                                                                <td className="py-2 pr-3">
                                                                    {value.used}
                                                                </td>
                                                                {abilities.manage && (
                                                                    <td className="py-2 text-right">
                                                                        <div className="flex justify-end gap-1">
                                                                            <Button
                                                                                size="sm"
                                                                                variant="ghost"
                                                                                aria-label={`Edit ${value.value}`}
                                                                                onClick={() => {
                                                                                    setErrors(
                                                                                        {},
                                                                                    );
                                                                                    setValueDraft(
                                                                                        {
                                                                                            id: value.id,
                                                                                            value: value.value,
                                                                                            keywords:
                                                                                                value.keywords ??
                                                                                                '',
                                                                                        },
                                                                                    );
                                                                                }}
                                                                            >
                                                                                <Pencil className="size-4" />
                                                                            </Button>
                                                                            <Button
                                                                                size="sm"
                                                                                variant="ghost"
                                                                                aria-label={
                                                                                    value.archived
                                                                                        ? `Restore ${value.value}`
                                                                                        : `Archive ${value.value}`
                                                                                }
                                                                                onClick={() =>
                                                                                    router.put(
                                                                                        `${BASE}/${selected.id}/values/${value.id}`,
                                                                                        {
                                                                                            archived:
                                                                                                !value.archived,
                                                                                        },
                                                                                        {
                                                                                            preserveScroll: true,
                                                                                            preserveState: true,
                                                                                        },
                                                                                    )
                                                                                }
                                                                            >
                                                                                {value.archived ? (
                                                                                    <ArchiveRestore className="size-4" />
                                                                                ) : (
                                                                                    <Archive className="size-4" />
                                                                                )}
                                                                            </Button>
                                                                        </div>
                                                                    </td>
                                                                )}
                                                            </tr>
                                                        ),
                                                    )}
                                                </tbody>
                                            </table>
                                        )}
                                    </CardContent>
                                </>
                            )}
                        </Card>
                    </div>
                )}
            </div>

            <Dialog
                open={fieldDraft !== null}
                onOpenChange={(value) => !value && setFieldDraft(null)}
            >
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>
                            {fieldDraft?.id ? 'Edit field' : 'New field'}
                        </DialogTitle>
                        <DialogDescription className="text-slate-600">
                            Renaming a field does not change items that already
                            have rows.
                        </DialogDescription>
                    </DialogHeader>
                    {fieldDraft && (
                        <div className="grid gap-3">
                            <div className="grid gap-1.5">
                                <Label htmlFor="field-name">Name</Label>
                                <Input
                                    id="field-name"
                                    maxLength={80}
                                    value={fieldDraft.name}
                                    onChange={(event) =>
                                        setFieldDraft({
                                            ...fieldDraft,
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
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="grid gap-1.5">
                                    <Label>Kind</Label>
                                    <Select
                                        value={fieldDraft.type}
                                        onValueChange={(value) =>
                                            setFieldDraft({
                                                ...fieldDraft,
                                                type:
                                                    value === 'number'
                                                        ? 'number'
                                                        : 'text',
                                            })
                                        }
                                    >
                                        <SelectTrigger aria-label="Kind">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="text">
                                                Text
                                            </SelectItem>
                                            <SelectItem value="number">
                                                Number
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="field-unit">
                                        Unit (optional)
                                    </Label>
                                    <Input
                                        id="field-unit"
                                        maxLength={30}
                                        value={fieldDraft.unit}
                                        onChange={(event) =>
                                            setFieldDraft({
                                                ...fieldDraft,
                                                unit: event.target.value,
                                            })
                                        }
                                    />
                                </div>
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="field-keywords">
                                    Other names (optional, comma separated)
                                </Label>
                                <Input
                                    id="field-keywords"
                                    maxLength={255}
                                    value={fieldDraft.keywords}
                                    placeholder="e.g. source power, laser kw"
                                    onChange={(event) =>
                                        setFieldDraft({
                                            ...fieldDraft,
                                            keywords: event.target.value,
                                        })
                                    }
                                />
                            </div>
                            <ErrorList errors={errors} skip="name" />
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setFieldDraft(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={busy}
                            onClick={saveField}
                        >
                            {busy ? 'Saving…' : 'Save field'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={valueDraft !== null}
                onOpenChange={(value) => !value && setValueDraft(null)}
            >
                <DialogContent className="rounded-2xl border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>
                            {valueDraft?.id ? 'Edit value' : 'Add value'}
                        </DialogTitle>
                        <DialogDescription className="text-slate-600">
                            {selected?.name}. Items keep the value they already
                            have.
                        </DialogDescription>
                    </DialogHeader>
                    {valueDraft && (
                        <div className="grid gap-3">
                            <div className="grid gap-1.5">
                                <Label htmlFor="value-text">Value</Label>
                                <Input
                                    id="value-text"
                                    maxLength={120}
                                    value={valueDraft.value}
                                    onChange={(event) =>
                                        setValueDraft({
                                            ...valueDraft,
                                            value: event.target.value,
                                        })
                                    }
                                />
                                {errors.value && (
                                    <p className="text-sm text-red-600">
                                        {errors.value}
                                    </p>
                                )}
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="value-keywords">
                                    Other spellings (optional)
                                </Label>
                                <Input
                                    id="value-keywords"
                                    maxLength={255}
                                    value={valueDraft.keywords}
                                    onChange={(event) =>
                                        setValueDraft({
                                            ...valueDraft,
                                            keywords: event.target.value,
                                        })
                                    }
                                />
                            </div>
                            <ErrorList errors={errors} skip="value" />
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            variant="outline"
                            className="border-slate-300"
                            onClick={() => setValueDraft(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={busy}
                            onClick={saveValue}
                        >
                            {busy ? 'Saving…' : 'Save value'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function ErrorList({
    errors,
    skip,
}: {
    errors: Record<string, string>;
    skip: string;
}) {
    return (
        <>
            {Object.entries(errors)
                .filter(([key]) => key !== skip)
                .map(([key, message]) => (
                    <p key={key} className="text-sm text-red-600">
                        {message}
                    </p>
                ))}
        </>
    );
}
