import { FileUp, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

/** One line the server read from the file, ready to become a form line. */
export type ImportedLine =
    | {
          line_type: 'catalog';
          product_id: number;
          name: string;
          sku: string | null;
          unit: string | null;
          quantity: number;
          unit_price: number;
          currency: string;
          tax_rate: number;
          discount_percent: number;
      }
    | {
          line_type: 'custom';
          name: string;
          description: string | null;
          unit: string | null;
          quantity: number;
          unit_price: number;
          tax_rate: number;
          discount_percent: number;
      };

type RowStatus = 'catalog' | 'new' | 'attention' | 'skipped';

type ImportRow = {
    row: number;
    status: RowStatus;
    reason: string | null;
    label: string;
    line: ImportedLine | null;
};

type ImportResult = {
    columns: { index: number; heading: string | null; field: string | null }[];
    has_header: boolean;
    truncated: boolean;
    rows: ImportRow[];
    counts: Record<RowStatus, number>;
    source: string;
};

const FIELD_LABELS: Record<string, string> = {
    name: 'Item name',
    sku: 'Model / code',
    description: 'Description',
    quantity: 'Quantity',
    unit: 'Unit',
    unit_price: 'Unit price',
    discount_percent: 'Discount %',
    tax_rate: 'Tax %',
};

const STATUS: Record<RowStatus, { label: string; className: string }> = {
    catalog: {
        label: 'Catalog match',
        className: 'bg-emerald-500/10 text-emerald-700',
    },
    new: { label: 'New line', className: 'bg-slate-500/10 text-slate-700' },
    attention: {
        label: 'Needs attention',
        className: 'bg-amber-500/15 text-amber-700',
    },
    skipped: { label: 'Skipped', className: 'bg-slate-500/5 text-slate-400' },
};

const IGNORE = '__ignore';

function xsrfToken(): string {
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);

    return match ? decodeURIComponent(match[1]) : '';
}

/**
 * Import from file: a CSV/TSV file or rows pasted from a spreadsheet. The
 * server reads the rows and says what each would become; the ticked rows go
 * back to the form as "Add in one click" chips. Nothing is added or saved here.
 */
export function QuotationImportDialog({
    open,
    onOpenChange,
    room,
    onReady,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** How many more lines the quotation can take (50 at most). */
    room: number;
    onReady: (lines: ImportedLine[], source: string) => void;
}) {
    const [mode, setMode] = useState<'file' | 'paste'>('file');
    const [file, setFile] = useState<File | null>(null);
    const [text, setText] = useState('');
    const [result, setResult] = useState<ImportResult | null>(null);
    const [picked, setPicked] = useState<Set<number>>(new Set());
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const reset = () => {
        setFile(null);
        setText('');
        setResult(null);
        setPicked(new Set());
        setError(null);
    };

    const read = async (columns?: (string | null)[]) => {
        const body = new FormData();

        if (mode === 'file' && file) {
            body.append('file', file);
        } else {
            body.append('text', text);
        }

        columns?.forEach((field, index) =>
            body.append(`columns[${index}]`, field ?? ''),
        );

        setLoading(true);
        setError(null);

        try {
            const response = await fetch(
                '/sales-executive/quotations/import-lines',
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                        'X-XSRF-TOKEN': xsrfToken(),
                    },
                    body,
                },
            );
            const json = (await response.json().catch(() => ({}))) as
                | ImportResult
                | { message?: string; errors?: Record<string, string[]> };

            if (!response.ok || !('rows' in json)) {
                const errors = 'errors' in json ? json.errors : undefined;
                setError(
                    (errors ? Object.values(errors)[0]?.[0] : undefined) ??
                        ('message' in json ? json.message : undefined) ??
                        'The rows could not be read.',
                );
                setResult(null);

                return;
            }

            setResult(json);
            // Tick every usable row, up to the room left on the quotation.
            setPicked(
                new Set(
                    json.rows
                        .filter((row) => row.line !== null)
                        .slice(0, room)
                        .map((row) => row.row),
                ),
            );
        } catch {
            setError('No connection. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const usable = result?.rows.filter((row) => row.line !== null) ?? [];
    const pickedCount = picked.size;
    const canRead = mode === 'file' ? file !== null : text.trim() !== '';

    const toggle = (row: number, on: boolean) => {
        setPicked((current) => {
            const next = new Set(current);

            if (on) {
                next.add(row);
            } else {
                next.delete(row);
            }

            return next;
        });
    };

    const changeColumn = (index: number, value: string) => {
        if (!result) {
            return;
        }

        const columns = result.columns.map((column) =>
            column.index === index
                ? value === IGNORE
                    ? null
                    : value
                : // A field can be read from one column only.
                  column.field === value
                  ? null
                  : column.field,
        );
        void read(columns);
    };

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
            <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl border-slate-200 bg-white text-slate-900 sm:max-w-4xl">
                <DialogHeader>
                    <DialogTitle className="text-slate-900">
                        Import lines
                    </DialogTitle>
                    <DialogDescription className="text-slate-500">
                        A CSV file (up to 1 MB) or rows copied from a
                        spreadsheet. Nothing is added until you choose the
                        lines, and the server checks every price on save.
                    </DialogDescription>
                </DialogHeader>

                {!result && (
                    <div className="space-y-4">
                        <div
                            className="inline-flex rounded-lg border border-slate-200 p-1"
                            role="tablist"
                        >
                            {(
                                [
                                    ['file', 'Choose a file'],
                                    ['paste', 'Paste rows'],
                                ] as const
                            ).map(([value, label]) => (
                                <button
                                    key={value}
                                    type="button"
                                    role="tab"
                                    aria-selected={mode === value}
                                    className={`rounded-md px-3 py-1.5 text-sm font-medium ${mode === value ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                                    onClick={() => {
                                        setMode(value);
                                        setError(null);
                                    }}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        {mode === 'file' ? (
                            <div>
                                <Label
                                    htmlFor="import-file"
                                    className="text-slate-700"
                                >
                                    CSV or TSV file
                                </Label>
                                <input
                                    id="import-file"
                                    type="file"
                                    accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
                                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-700 file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm"
                                    onChange={(event) =>
                                        setFile(event.target.files?.[0] ?? null)
                                    }
                                />
                                <p className="mt-1 text-xs text-slate-500">
                                    Headings such as Item, Model, Qty, Unit,
                                    Rate, Disc % and GST % are recognised. Excel
                                    files: save as CSV, or copy the rows and
                                    paste them.
                                </p>
                            </div>
                        ) : (
                            <div>
                                <Label
                                    htmlFor="import-text"
                                    className="text-slate-700"
                                >
                                    Rows
                                </Label>
                                <textarea
                                    id="import-text"
                                    rows={8}
                                    value={text}
                                    onChange={(event) =>
                                        setText(event.target.value)
                                    }
                                    placeholder={
                                        'Item\tQty\tUnit\tRate\nSteel bottle 1 L\t4\tpcs\t250'
                                    }
                                    className="mt-1 w-full rounded-md border border-slate-300 bg-white p-2 font-mono text-xs text-slate-900"
                                />
                                <p className="mt-1 text-xs text-slate-500">
                                    Copy cells from Excel or Google Sheets.
                                    Without a heading row the columns are read
                                    as item, quantity, unit, price, discount %
                                    and tax %; you can change them next.
                                </p>
                            </div>
                        )}
                    </div>
                )}

                {result && (
                    <div className="space-y-4">
                        <p className="text-sm text-slate-600">
                            <span className="font-medium text-slate-900">
                                {result.source}
                            </span>
                            : {result.counts.catalog} catalog matches,{' '}
                            {result.counts.new} new lines,{' '}
                            {result.counts.attention} need attention,{' '}
                            {result.counts.skipped} skipped.
                            {result.truncated &&
                                ' Only the first 500 rows were read.'}
                        </p>

                        <div>
                            <p className="mb-1 text-xs font-medium text-slate-500 uppercase">
                                Columns
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {result.columns.map((column) => (
                                    <div key={column.index} className="w-40">
                                        <Label
                                            htmlFor={`import-column-${column.index}`}
                                            className="block truncate text-xs text-slate-500"
                                        >
                                            {column.heading ??
                                                `Column ${column.index + 1}`}
                                        </Label>
                                        <Select
                                            value={column.field ?? IGNORE}
                                            onValueChange={(value) =>
                                                changeColumn(
                                                    column.index,
                                                    value,
                                                )
                                            }
                                            disabled={loading}
                                        >
                                            <SelectTrigger
                                                id={`import-column-${column.index}`}
                                                className="mt-1 h-9 border-slate-300 bg-white text-xs text-slate-900"
                                            >
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value={IGNORE}>
                                                    Ignore this column
                                                </SelectItem>
                                                {Object.entries(
                                                    FIELD_LABELS,
                                                ).map(([value, label]) => (
                                                    <SelectItem
                                                        key={value}
                                                        value={value}
                                                    >
                                                        {label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                                    <tr>
                                        <th className="w-10 px-3 py-2">
                                            <span className="sr-only">Use</span>
                                        </th>
                                        <th className="px-3 py-2">Row</th>
                                        <th className="px-3 py-2">Item</th>
                                        <th className="px-3 py-2 text-right">
                                            Qty
                                        </th>
                                        <th className="px-3 py-2 text-right">
                                            Price
                                        </th>
                                        <th className="px-3 py-2">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {result.rows.map((row) => {
                                        const on = picked.has(row.row);
                                        const full = !on && pickedCount >= room;

                                        return (
                                            <tr
                                                key={row.row}
                                                className="border-t border-slate-100 align-top"
                                            >
                                                <td className="px-3 py-2">
                                                    {row.line && (
                                                        <Checkbox
                                                            checked={on}
                                                            disabled={full}
                                                            aria-label={`Use row ${row.row}`}
                                                            onCheckedChange={(
                                                                value,
                                                            ) =>
                                                                toggle(
                                                                    row.row,
                                                                    value ===
                                                                        true,
                                                                )
                                                            }
                                                        />
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-slate-500">
                                                    {row.row}
                                                </td>
                                                <td className="px-3 py-2 text-slate-900">
                                                    {row.label}
                                                </td>
                                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                                    {row.line
                                                        ? `${row.line.quantity}${row.line.unit ? ` ${row.line.unit}` : ''}`
                                                        : '—'}
                                                </td>
                                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                                    {row.line
                                                        ? row.line.unit_price.toLocaleString(
                                                              'en-US',
                                                              {
                                                                  maximumFractionDigits: 2,
                                                              },
                                                          )
                                                        : '—'}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <span
                                                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[row.status].className}`}
                                                    >
                                                        {
                                                            STATUS[row.status]
                                                                .label
                                                        }
                                                    </span>
                                                    {row.reason && (
                                                        <div className="mt-0.5 text-xs text-slate-500">
                                                            {row.reason}
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        {usable.length > room && (
                            <p className="text-xs text-amber-700">
                                The quotation has room for {room} more{' '}
                                {room === 1 ? 'line' : 'lines'} (50 at most), so
                                not every row can be ticked.
                            </p>
                        )}
                    </div>
                )}

                {error && (
                    <p className="text-sm text-red-600" role="alert">
                        {error}
                    </p>
                )}

                <DialogFooter className="gap-2">
                    {result ? (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                                onClick={reset}
                            >
                                Start again
                            </Button>
                            <Button
                                type="button"
                                className="bg-blue-600 hover:bg-blue-700"
                                disabled={pickedCount === 0 || loading}
                                onClick={() => {
                                    onReady(
                                        result.rows.flatMap((row) =>
                                            row.line && picked.has(row.row)
                                                ? [row.line]
                                                : [],
                                        ),
                                        result.source,
                                    );
                                    onOpenChange(false);
                                    reset();
                                }}
                            >
                                Show {pickedCount} in one click
                            </Button>
                        </>
                    ) : (
                        <Button
                            type="button"
                            className="bg-blue-600 hover:bg-blue-700"
                            disabled={!canRead || loading}
                            onClick={() => void read()}
                        >
                            {loading ? (
                                <Loader2 className="size-4 animate-spin" />
                            ) : (
                                <FileUp className="size-4" />
                            )}
                            Read rows
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
