import { router } from '@inertiajs/react';
import { Download, FileSpreadsheet, Images } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { pictureAsPngFile } from '@/lib/quotation-image-upload';
import { cn } from '@/lib/utils';

type PlanStatus = 'new' | 'update' | 'skip' | 'error';

type PlanRow = {
    row: number;
    name: string;
    code: string | null;
    status: PlanStatus;
    reasons: string[];
    specs: number;
    subs: number;
    part_of: string[];
    only_links: boolean;
};

type PlanColumn = {
    index: number;
    heading: string;
    field: string;
    example: string | null;
};

type ColumnChoice = { value: string; label: string; group: string };

type Plan = {
    rows: PlanRow[];
    problems: string[];
    counts: Record<PlanStatus, number>;
    truncated: boolean;
    sheets: { items: string | null; specs: string | null; subs: string | null };
    columns: PlanColumn[];
    header_row: number;
    needs_name: boolean;
    choices: ColumnChoice[];
};

/** The "Use it as" menu, grouped the way the server lists it. */
function ColumnSelect({
    column,
    choices,
    disabled,
    onChange,
}: {
    column: PlanColumn;
    choices: ColumnChoice[];
    disabled: boolean;
    onChange: (field: string) => void;
}) {
    const groups = [...new Set(choices.map((choice) => choice.group))];

    return (
        <select
            value={column.field}
            disabled={disabled}
            aria-label={`Use the column “${column.heading || column.index + 1}” as`}
            onChange={(event) => onChange(event.target.value)}
            className={cn(
                'h-8 w-full rounded-md border bg-white px-2 text-sm text-slate-800',
                column.field === ''
                    ? 'border-slate-200 text-slate-500'
                    : 'border-slate-300',
            )}
        >
            {groups.map((group) => (
                <optgroup key={group} label={group}>
                    {choices
                        .filter((choice) => choice.group === group)
                        .map((choice) => (
                            <option key={choice.value} value={choice.value}>
                                {choice.label}
                            </option>
                        ))}
                </optgroup>
            ))}
        </select>
    );
}

type Mode = 'skip' | 'update';

const BASE = '/sales-executive/items/import';

const STATUS: Record<PlanStatus, { label: string; tone: string }> = {
    new: { label: 'New', tone: 'bg-emerald-50 text-emerald-700' },
    update: { label: 'Update', tone: 'bg-blue-50 text-blue-700' },
    skip: { label: 'Skip', tone: 'bg-slate-100 text-slate-600' },
    error: { label: 'Problem', tone: 'bg-red-50 text-red-700' },
};

function xsrfToken(): string {
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);

    return match ? decodeURIComponent(match[1]) : '';
}

/** The first validation message, or the server's message. */
function problemOf(json: unknown, fallback: string): string {
    if (json && typeof json === 'object') {
        const body = json as {
            message?: string;
            errors?: Record<string, string[]>;
        };

        return (
            (body.errors ? Object.values(body.errors)[0]?.[0] : undefined) ??
            body.message ??
            fallback
        );
    }

    return fallback;
}

/**
 * "Import from Excel" on the Items page (P7.7): choose a file, read it
 * (nothing is saved), check the preview, then Import.
 */
export function ItemImportDialog({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const [file, setFile] = useState<File | null>(null);
    const [pictures, setPictures] = useState<File[]>([]);
    const [mode, setMode] = useState<Mode>('skip');
    const [plan, setPlan] = useState<Plan | null>(null);
    // What each column is, once changed in "Match the columns"; null = as read.
    const [columns, setColumns] = useState<string[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const reset = () => {
        setFile(null);
        setPictures([]);
        setPlan(null);
        setColumns(null);
        setError(null);
        setMode('skip');
    };

    const send = async (
        url: string,
        chosenMode: Mode,
        chosenColumns: string[] | null = columns,
    ) => {
        if (!file) {
            return null;
        }

        setLoading(true);
        setError(null);

        try {
            const body = new FormData();
            body.append('file', file);
            body.append('mode', chosenMode);

            if (chosenColumns) {
                body.append('columns', JSON.stringify(chosenColumns));
            }

            // Photos are turned into small PNG files here; the server reads PNG only.
            for (const picture of pictures) {
                body.append('pictures[]', await pictureAsPngFile(picture));
            }

            const response = await fetch(url, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    'X-XSRF-TOKEN': xsrfToken(),
                },
                body,
            });
            const json: unknown = await response.json().catch(() => ({}));

            if (!response.ok) {
                setError(problemOf(json, 'The file could not be read.'));

                return null;
            }

            return json;
        } catch (failure) {
            setError(
                failure instanceof Error && failure.message
                    ? failure.message
                    : 'No connection. Please try again.',
            );

            return null;
        } finally {
            setLoading(false);
        }
    };

    const preview = async (
        chosenMode: Mode = mode,
        chosenColumns: string[] | null = columns,
    ) => {
        const json = await send(`${BASE}/preview`, chosenMode, chosenColumns);
        setPlan(json ? (json as Plan) : null);
    };

    const chooseColumn = (index: number, field: string) => {
        if (!plan) {
            return;
        }

        const next = plan.columns.map((column) =>
            column.index === index ? field : column.field,
        );
        setColumns(next);
        void preview(mode, next);
    };

    const runImport = async () => {
        const json = (await send(BASE, mode)) as {
            message?: string;
            created?: number;
            updated?: number;
        } | null;

        if (!json) {
            return;
        }

        toast.success(json.message ?? 'Items imported.');
        onOpenChange(false);
        reset();
        router.reload();
    };

    const saving =
        plan && !plan.needs_name ? plan.counts.new + plan.counts.update : 0;

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                onOpenChange(next);

                if (!next) {
                    reset();
                }
            }}
        >
            <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-slate-200 bg-white text-slate-900 sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle>Import items from Excel</DialogTitle>
                    <DialogDescription className="text-slate-600">
                        An Excel or CSV file with one line per item. Any
                        headings work: check “Match the columns” after reading.
                        Add a “Sub-product of” column (the main item’s code) to
                        link included or optional items. Nothing is saved until
                        you press Import.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-col gap-4 text-sm">
                    <div className="flex flex-wrap items-center gap-3">
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50">
                            <FileSpreadsheet className="size-4 text-slate-500" />
                            <span>{file ? file.name : 'Choose a file'}</span>
                            <input
                                type="file"
                                accept=".xlsx,.xlsm,.csv,.zip"
                                className="sr-only"
                                aria-label="Excel or CSV file"
                                onChange={(event) => {
                                    setFile(event.target.files?.[0] ?? null);
                                    setPlan(null);
                                    setColumns(null);
                                    setError(null);
                                }}
                            />
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50">
                            <Images className="size-4 text-slate-500" />
                            <span>
                                {pictures.length > 0
                                    ? `${pictures.length} picture${pictures.length === 1 ? '' : 's'} chosen`
                                    : 'Choose pictures (optional)'}
                            </span>
                            <input
                                type="file"
                                accept="image/*"
                                multiple
                                className="sr-only"
                                aria-label="Pictures named in the Image column"
                                onChange={(event) => {
                                    setPictures(
                                        Array.from(event.target.files ?? []),
                                    );
                                    setPlan(null);
                                    setError(null);
                                }}
                            />
                        </label>
                        <a
                            href={`${BASE}/sample`}
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                        >
                            <Download className="size-4" />
                            Download sample file
                        </a>
                    </div>
                    <p className="-mt-2 text-xs text-slate-500">
                        Easiest: choose one ZIP file that holds the CSV or Excel
                        file and its pictures. Or choose the file, then the
                        pictures: they are matched to the “Image” column by file
                        name (select them all at once).
                    </p>

                    <fieldset className="flex flex-col gap-2">
                        <legend className="mb-1 font-medium text-slate-800">
                            When an item already exists (same code, or same
                            name)
                        </legend>
                        {(
                            [
                                ['skip', 'Skip it — keep the saved item'],
                                [
                                    'update',
                                    'Update it from the file — saved as a new version',
                                ],
                            ] as const
                        ).map(([value, label]) => (
                            <label
                                key={value}
                                className="flex items-center gap-2 text-slate-700"
                            >
                                <input
                                    type="radio"
                                    name="item-import-mode"
                                    value={value}
                                    checked={mode === value}
                                    onChange={() => {
                                        setMode(value);

                                        if (plan) {
                                            void preview(value);
                                        }
                                    }}
                                />
                                {label}
                            </label>
                        ))}
                    </fieldset>

                    {error && (
                        <p
                            role="alert"
                            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700"
                        >
                            {error}
                        </p>
                    )}

                    {plan && (
                        <div className="flex flex-col gap-3">
                            {plan.columns.length > 0 && (
                                <details
                                    open={plan.needs_name || columns !== null}
                                    className="rounded-lg border border-slate-200"
                                >
                                    <summary className="cursor-pointer px-3 py-2 font-medium text-slate-800">
                                        Match the columns
                                        <span className="ml-2 font-normal text-slate-500">
                                            headings on row {plan.header_row};
                                            change any choice and the preview
                                            updates
                                        </span>
                                    </summary>
                                    <div className="overflow-x-auto border-t border-slate-200">
                                        <table className="w-full text-left">
                                            <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                                                <tr>
                                                    <th className="px-3 py-2">
                                                        Column in your file
                                                    </th>
                                                    <th className="px-3 py-2">
                                                        Example
                                                    </th>
                                                    <th className="w-64 px-3 py-2">
                                                        Use it as
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {plan.columns.map((column) => (
                                                    <tr
                                                        key={column.index}
                                                        className="border-t border-slate-100"
                                                    >
                                                        <td className="px-3 py-1.5 font-medium text-slate-800">
                                                            {column.heading || (
                                                                <span className="text-slate-400">
                                                                    (no heading)
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="max-w-48 truncate px-3 py-1.5 text-slate-500">
                                                            {column.example ??
                                                                '—'}
                                                        </td>
                                                        <td className="px-3 py-1.5">
                                                            <ColumnSelect
                                                                column={column}
                                                                choices={
                                                                    plan.choices
                                                                }
                                                                disabled={
                                                                    loading
                                                                }
                                                                onChange={(
                                                                    field,
                                                                ) =>
                                                                    chooseColumn(
                                                                        column.index,
                                                                        field,
                                                                    )
                                                                }
                                                            />
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </details>
                            )}
                            <p className="text-slate-700">
                                Read sheet “{plan.sheets.items}”
                                {plan.sheets.specs &&
                                    `, specs from “${plan.sheets.specs}”`}
                                {plan.sheets.subs &&
                                    `, sub-products from “${plan.sheets.subs}”`}
                                . {plan.counts.new} new, {plan.counts.update} to
                                update, {plan.counts.skip} skipped,{' '}
                                {plan.counts.error} with problems.
                            </p>
                            {plan.truncated && (
                                <p className="text-amber-700">
                                    Only the first 300 items are read. Split the
                                    file to import more.
                                </p>
                            )}
                            {plan.problems.length > 0 && (
                                <ul className="list-disc rounded-lg border border-amber-200 bg-amber-50 py-2 pr-3 pl-7 text-amber-900">
                                    {plan.problems.map((problem) => (
                                        <li key={problem}>{problem}</li>
                                    ))}
                                </ul>
                            )}
                            <div className="overflow-x-auto rounded-lg border border-slate-200">
                                <table className="w-full text-left">
                                    <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                                        <tr>
                                            <th className="px-3 py-2">Row</th>
                                            <th className="px-3 py-2">Item</th>
                                            <th className="px-3 py-2">
                                                Status
                                            </th>
                                            <th className="px-3 py-2">Specs</th>
                                            <th className="px-3 py-2">
                                                Sub-products
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {plan.rows.map((row, index) => (
                                            <tr
                                                key={`${row.row}-${index}`}
                                                className="border-t border-slate-100 align-top"
                                            >
                                                <td className="px-3 py-2 text-slate-500">
                                                    {row.row}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <div className="font-medium text-slate-900">
                                                        {row.name || '—'}
                                                    </div>
                                                    {row.code && (
                                                        <div className="text-xs text-slate-500">
                                                            {row.code}
                                                        </div>
                                                    )}
                                                    {row.only_links && (
                                                        <div className="text-xs text-slate-500">
                                                            Saved item: gets the
                                                            new sub-products
                                                        </div>
                                                    )}
                                                    {row.part_of.length > 0 && (
                                                        <div className="text-xs text-blue-700">
                                                            Sub-product of{' '}
                                                            {row.part_of.join(
                                                                ', ',
                                                            )}
                                                        </div>
                                                    )}
                                                    {row.reasons.map(
                                                        (reason) => (
                                                            <div
                                                                key={reason}
                                                                className="text-xs text-red-700"
                                                            >
                                                                {reason}
                                                            </div>
                                                        ),
                                                    )}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <span
                                                        className={cn(
                                                            'rounded-full px-2 py-0.5 text-xs font-medium',
                                                            STATUS[row.status]
                                                                .tone,
                                                        )}
                                                    >
                                                        {
                                                            STATUS[row.status]
                                                                .label
                                                        }
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2 text-slate-700">
                                                    {row.specs}
                                                </td>
                                                <td className="px-3 py-2 text-slate-700">
                                                    {row.subs}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button
                        variant="outline"
                        className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    {plan ? (
                        <Button
                            className="bg-blue-600 text-white hover:bg-blue-700"
                            disabled={loading || saving === 0}
                            onClick={() => void runImport()}
                        >
                            {saving === 0
                                ? 'Nothing to import'
                                : `Import ${saving} item${saving === 1 ? '' : 's'}`}
                        </Button>
                    ) : (
                        <Button
                            className="bg-blue-600 text-white hover:bg-blue-700"
                            disabled={loading || !file}
                            onClick={() => void preview()}
                        >
                            {loading ? 'Reading…' : 'Read the file'}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
