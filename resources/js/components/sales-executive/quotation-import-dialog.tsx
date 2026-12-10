import {
    Check,
    Download,
    FileSpreadsheet,
    ImageIcon,
    Loader2,
    Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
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
import { cn } from '@/lib/utils';

/** A picture for an imported line: from the sheet (data URI) or added here. */
type LinePicture = { picture?: string | null; picture_file?: File | null };

/** One line the server read from the file, ready to become a form line. */
export type ImportedLine = LinePicture &
    (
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
              line_type: 'item';
              item_id: number;
              name: string;
              sku: string | null;
              unit: string | null;
              quantity: number;
              unit_price: number;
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
          }
    );

/** The customer read from the file's customer columns. */
export type ImportCustomer = {
    name: string | null;
    company: string | null;
    phone: string | null;
    email: string | null;
    saved: { id: number; name: string; company: string | null } | null;
};

/** What the dialog hands back besides the lines. */
export type ImportExtras = {
    customer: ImportCustomer | null;
    requirement: string | null;
};

type RowStatus = 'catalog' | 'item' | 'new' | 'attention' | 'skipped';

type ImportRow = {
    row: number;
    status: RowStatus;
    reason: string | null;
    label: string;
    line: ImportedLine | null;
    picture: string | null;
    picture_name: string | null;
};

type ImportResult = {
    columns: {
        index: number;
        heading: string | null;
        field: string | null;
        example?: string | null;
    }[];
    has_header: boolean;
    /** The row (from 1, among the non-empty rows) with the column names; 0 = none. */
    header_row: number;
    header_choices: { index: number; row: number; preview: string }[];
    truncated: boolean;
    rows: ImportRow[];
    counts: Record<RowStatus, number>;
    customer: ImportCustomer | null;
    sheets: { index: number; name: string; hidden: boolean }[] | null;
    sheet: number | null;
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
    picture: 'Picture file name',
    customer_name: 'Customer: name',
    customer_company: 'Customer: company',
    customer_phone: 'Customer: phone',
    customer_email: 'Customer: email',
};

const STATUS: Record<RowStatus, { label: string; className: string }> = {
    catalog: {
        label: 'Catalog match',
        className: 'bg-emerald-500/10 text-emerald-700',
    },
    item: { label: 'Saved item', className: 'bg-blue-500/10 text-blue-700' },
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

/** The text kept as the customer requirement: one row per line. */
function requirementOf(rows: ImportRow[]): string {
    return rows
        .filter((row) => row.status !== 'skipped')
        .map((row) =>
            row.line
                ? `${row.label} - ${row.line.quantity}${row.line.unit ? ` ${row.line.unit}` : ''}`
                : row.label,
        )
        .join('\n')
        .slice(0, 4000);
}

/**
 * Import from file: a CSV/TSV file, an Excel .xlsx workbook or rows pasted
 * from a spreadsheet. The server reads the rows and says what each would
 * become; the ticked rows go back to the form as "Add in one click" chips.
 * Nothing is added or saved here.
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
    onReady: (
        lines: ImportedLine[],
        source: string,
        extras: ImportExtras,
    ) => void;
}) {
    const [file, setFile] = useState<File | null>(null);
    const [text, setText] = useState('');
    const [from, setFrom] = useState<'file' | 'text'>('file');
    const [result, setResult] = useState<ImportResult | null>(null);
    const [picked, setPicked] = useState<Set<number>>(new Set());
    const [quantities, setQuantities] = useState<Record<number, string>>({});
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [dragging, setDragging] = useState(false);
    // Pictures for a Photo column, matched by file name; a sheet picture wins.
    const [pictureFiles, setPictureFiles] = useState<File[]>([]);
    const [useCustomer, setUseCustomer] = useState(true);
    const [keepRequirement, setKeepRequirement] = useState(false);
    const fileInput = useRef<HTMLInputElement>(null);

    const reset = () => {
        setFile(null);
        setText('');
        setFrom('file');
        setResult(null);
        setPicked(new Set());
        setQuantities({});
        setError(null);
        setPictureFiles([]);
        setUseCustomer(true);
        setKeepRequirement(false);
    };

    const matchedFile = (row: ImportRow): File | null => {
        if (!row.picture_name) {
            return null;
        }

        const wanted = row.picture_name.toLowerCase();

        return (
            pictureFiles.find(
                (picture) => picture.name.toLowerCase() === wanted,
            ) ?? null
        );
    };

    const read = async (
        options: {
            columns?: (string | null)[];
            sheet?: number | null;
            header?: boolean;
            headerRow?: number;
            source?: 'file' | 'text';
            upload?: File | null;
            remembered?: boolean;
        } = {},
    ) => {
        const source = options.source ?? from;
        const upload = options.upload ?? file;
        const body = new FormData();

        if (source === 'file' && upload) {
            body.append('file', upload);

            if (options.sheet !== undefined && options.sheet !== null) {
                body.append('sheet', String(options.sheet));
            }
        } else {
            body.append('text', text);
        }

        if (options.headerRow !== undefined) {
            body.append('header_row', String(options.headerRow));
        } else if (options.header !== undefined) {
            body.append('header', options.header ? '1' : '0');
        }

        options.columns?.forEach((field, index) =>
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

            // "Your choices are remembered for files with the same headings."
            const remembered =
                !options.columns && !options.remembered
                    ? rememberedColumns(json)
                    : null;

            if (remembered) {
                setLoading(false);
                await read({
                    ...options,
                    columns: remembered,
                    remembered: true,
                });

                return;
            }

            setResult(json);
            setQuantities({});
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

    const chooseFile = (chosen: File | null) => {
        if (!chosen) {
            return;
        }

        setFile(chosen);
        setFrom('file');
        void read({ source: 'file', upload: chosen });
    };

    const usable = result?.rows.filter((row) => row.line !== null) ?? [];
    const pickedCount = picked.size;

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
        rememberColumns(result, columns);
        void read({
            columns,
            sheet: result.sheet,
            headerRow: result.header_row,
            remembered: true,
        });
    };

    const quantityOf = (row: ImportRow): number => {
        const typed = quantities[row.row];

        if (typed === undefined || !row.line) {
            return row.line?.quantity ?? 0;
        }

        const value = Math.round(Number(typed));

        return Number.isFinite(value)
            ? Math.min(100000, Math.max(1, value))
            : row.line.quantity;
    };

    const pictureNames = (result?.rows ?? []).filter(
        (row) => row.line !== null && row.picture === null && row.picture_name,
    );

    const show = () => {
        if (!result) {
            return;
        }

        const rows = result.rows.map((row) =>
            row.line
                ? { ...row, line: { ...row.line, quantity: quantityOf(row) } }
                : row,
        );

        onReady(
            rows.flatMap((row) =>
                row.line && picked.has(row.row)
                    ? [
                          {
                              ...row.line,
                              picture: row.picture,
                              picture_file: row.picture
                                  ? null
                                  : matchedFile(row),
                          },
                      ]
                    : [],
            ),
            result.source,
            {
                customer:
                    useCustomer && result.customer ? result.customer : null,
                requirement: keepRequirement ? requirementOf(rows) : null,
            },
        );
        onOpenChange(false);
        reset();
    };

    const money = (value: number) =>
        value.toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });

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
            <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl border-slate-200 bg-white text-slate-900 sm:max-w-5xl">
                <DialogHeader>
                    <DialogTitle className="text-slate-900">
                        Import items from a file
                    </DialogTitle>
                    <DialogDescription className="text-slate-500">
                        A CSV or Excel file, or rows copied from a spreadsheet.
                        Each row becomes a one-click item in the Items card.
                        Pictures placed in an Excel sheet come along with their
                        row.
                    </DialogDescription>
                </DialogHeader>

                {!result && (
                    <div className="space-y-4">
                        <div
                            onDragOver={(event) => {
                                event.preventDefault();
                                setDragging(true);
                            }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={(event) => {
                                event.preventDefault();
                                setDragging(false);
                                chooseFile(
                                    event.dataTransfer.files?.[0] ?? null,
                                );
                            }}
                            className={cn(
                                'flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-7 text-center transition-colors',
                                dragging
                                    ? 'border-blue-500 bg-blue-50'
                                    : 'border-slate-300 bg-slate-50/60',
                            )}
                        >
                            <span className="flex size-10 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                                {loading && from === 'file' ? (
                                    <Loader2 className="size-5 animate-spin" />
                                ) : (
                                    <FileSpreadsheet className="size-5" />
                                )}
                            </span>
                            <p className="font-semibold text-slate-900">
                                Drop a CSV or Excel file here
                            </p>
                            <p className="text-xs text-slate-500">
                                CSV or TSV up to 1 MB, Excel (.xlsx) up to 10
                                MB, 500 rows. Pictures placed in the Excel rows
                                come along. Old .xls files: save them as .xlsx
                                first.
                            </p>
                            <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
                                <Button
                                    type="button"
                                    className="bg-blue-600 text-white hover:bg-blue-700"
                                    disabled={loading}
                                    onClick={() => fileInput.current?.click()}
                                >
                                    <Upload className="size-4" />
                                    Choose file
                                </Button>
                                <a
                                    href="/sales-executive/quotations/import-lines/sample"
                                    className="inline-flex items-center gap-1.5 text-sm text-slate-700 hover:text-blue-700"
                                >
                                    <Download className="size-4" />
                                    Download sample file
                                </a>
                            </div>
                            <input
                                ref={fileInput}
                                id="import-file"
                                type="file"
                                accept=".xlsx,.xlsm,.csv,.tsv,.txt,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                className="sr-only"
                                aria-label="Choose a CSV or Excel file"
                                onChange={(event) => {
                                    chooseFile(event.target.files?.[0] ?? null);
                                    event.target.value = '';
                                }}
                            />
                        </div>

                        <div>
                            <Label
                                htmlFor="import-text"
                                className="text-slate-800"
                            >
                                Or paste rows copied from Excel or Google Sheets
                            </Label>
                            <textarea
                                id="import-text"
                                rows={4}
                                value={text}
                                onChange={(event) =>
                                    setText(event.target.value)
                                }
                                placeholder={
                                    'Item\tQty\tRate\nFuture X 6 kW\t2\t32,50,000'
                                }
                                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900"
                            />
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                                    disabled={text.trim() === '' || loading}
                                    onClick={() => {
                                        setFrom('text');
                                        void read({ source: 'text' });
                                    }}
                                >
                                    {loading && from === 'text' ? (
                                        <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                        <Check className="size-4" />
                                    )}
                                    Read pasted rows
                                </Button>
                                <span className="text-xs text-slate-500">
                                    Copy with the heading row, if there is one.
                                </span>
                            </div>
                        </div>
                    </div>
                )}

                {result && (
                    <div className="space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2 py-1 font-medium text-blue-800">
                                    <FileSpreadsheet className="size-4" />
                                    {result.source}
                                </span>
                                {result.sheets && result.sheets.length > 0 && (
                                    <span className="text-slate-500">
                                        Sheet
                                    </span>
                                )}
                                {result.sheets && result.sheets.length > 0 && (
                                    <Select
                                        value={String(result.sheet ?? 0)}
                                        onValueChange={(value) =>
                                            void read({ sheet: Number(value) })
                                        }
                                        disabled={loading}
                                    >
                                        <SelectTrigger
                                            aria-label="Sheet"
                                            className="h-8 w-auto min-w-28 border-slate-300 bg-white text-sm text-slate-900"
                                        >
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {result.sheets.map((sheet) => (
                                                <SelectItem
                                                    key={sheet.index}
                                                    value={String(sheet.index)}
                                                >
                                                    {sheet.name}
                                                    {sheet.hidden
                                                        ? ' (hidden)'
                                                        : ''}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                                <span className="text-slate-500">
                                    {result.rows.length}{' '}
                                    {result.rows.length === 1 ? 'row' : 'rows'}
                                    {result.truncated &&
                                        ' (only the first 500 were read)'}
                                </span>
                                {loading && (
                                    <Loader2 className="size-4 animate-spin text-slate-400" />
                                )}
                            </div>
                            <button
                                type="button"
                                className="text-sm font-medium text-blue-700 hover:underline"
                                onClick={reset}
                            >
                                {from === 'file'
                                    ? 'Choose another file'
                                    : 'Paste other rows'}
                            </button>
                        </div>

                        <section>
                            <h3 className="text-sm font-semibold text-slate-900">
                                1. Match the columns
                            </h3>
                            <p className="text-xs text-slate-500">
                                Guessed from the headings. Your choices are
                                remembered for files with the same headings.
                            </p>
                            {result.sheets && result.sheets.length > 1 && (
                                <p className="mt-1 text-xs text-slate-500">
                                    This workbook has {result.sheets.length}{' '}
                                    sheets (tabs). The one with the item columns
                                    was opened; pick another with{' '}
                                    <span className="font-medium">Sheet</span>{' '}
                                    above if needed.
                                </p>
                            )}
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                                <span id="import-header-row">
                                    Column names are in
                                </span>
                                <Select
                                    value={String(result.header_row)}
                                    disabled={loading}
                                    onValueChange={(value) =>
                                        void read({
                                            sheet: result.sheet,
                                            headerRow: Number(value),
                                        })
                                    }
                                >
                                    <SelectTrigger
                                        aria-labelledby="import-header-row"
                                        className="h-8 w-auto max-w-md min-w-56 border-slate-300 bg-white text-sm text-slate-900"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="0">
                                            No row: the file has no column names
                                        </SelectItem>
                                        {result.header_choices.map((choice) => (
                                            <SelectItem
                                                key={choice.index}
                                                value={String(choice.index)}
                                            >
                                                Row {choice.row}
                                                {choice.preview
                                                    ? `: ${choice.preview}`
                                                    : ''}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                                Rows above the column names (a title or a note)
                                are left out. Then choose below what each column
                                is.
                            </p>
                            <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                                <table className="w-full text-sm">
                                    <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase">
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
                                        {result.columns.map((column) => (
                                            <tr
                                                key={column.index}
                                                className="border-t border-slate-100"
                                            >
                                                <td className="px-3 py-1.5 font-medium text-slate-900">
                                                    {column.heading ??
                                                        `Column ${column.index + 1}`}
                                                </td>
                                                <td className="max-w-56 truncate px-3 py-1.5 text-slate-500">
                                                    {column.example ?? '—'}
                                                </td>
                                                <td className="px-3 py-1.5">
                                                    <Select
                                                        value={
                                                            column.field ??
                                                            IGNORE
                                                        }
                                                        onValueChange={(
                                                            value,
                                                        ) =>
                                                            changeColumn(
                                                                column.index,
                                                                value,
                                                            )
                                                        }
                                                        disabled={loading}
                                                    >
                                                        <SelectTrigger
                                                            aria-label={`Use ${column.heading ?? `column ${column.index + 1}`} as`}
                                                            className="h-9 border-slate-300 bg-white text-sm text-slate-900"
                                                        >
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem
                                                                value={IGNORE}
                                                            >
                                                                Ignore this
                                                                column
                                                            </SelectItem>
                                                            {Object.entries(
                                                                FIELD_LABELS,
                                                            ).map(
                                                                ([
                                                                    value,
                                                                    label,
                                                                ]) => (
                                                                    <SelectItem
                                                                        key={
                                                                            value
                                                                        }
                                                                        value={
                                                                            value
                                                                        }
                                                                    >
                                                                        {label}
                                                                    </SelectItem>
                                                                ),
                                                            )}
                                                        </SelectContent>
                                                    </Select>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        <section>
                            <h3 className="text-sm font-semibold text-slate-900">
                                2. Check the rows
                            </h3>
                            <p className="text-xs text-slate-500">
                                Catalog items keep their catalog price and
                                discount limit. Totals in the file are not used:
                                the quotation works out its own.
                            </p>
                            {result.rows.length === 0 ? (
                                <p className="mt-2 text-sm text-amber-700">
                                    No rows on this sheet. Choose another sheet.
                                </p>
                            ) : (
                                <div className="mt-2 max-h-80 overflow-auto rounded-lg border border-slate-200">
                                    <table className="w-full text-sm">
                                        <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500 uppercase">
                                            <tr>
                                                <th className="w-10 px-3 py-2">
                                                    <span className="sr-only">
                                                        Use
                                                    </span>
                                                </th>
                                                <th className="px-3 py-2">
                                                    Row
                                                </th>
                                                <th className="px-3 py-2">
                                                    Item
                                                </th>
                                                <th className="px-3 py-2">
                                                    Qty
                                                </th>
                                                <th className="px-3 py-2 text-right">
                                                    Price
                                                </th>
                                                <th className="px-3 py-2">
                                                    Photo
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {result.rows.map((row) => {
                                                const on = picked.has(row.row);
                                                const full =
                                                    !on && pickedCount >= room;
                                                const photo = matchedFile(row);

                                                return (
                                                    <tr
                                                        key={row.row}
                                                        className="border-t border-slate-100 align-top"
                                                    >
                                                        <td className="px-3 py-2.5">
                                                            {row.line && (
                                                                <Checkbox
                                                                    checked={on}
                                                                    disabled={
                                                                        full
                                                                    }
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
                                                        <td className="px-3 py-2.5 text-slate-500">
                                                            {row.row}
                                                        </td>
                                                        <td className="px-3 py-2.5">
                                                            <p className="font-medium text-slate-900">
                                                                {row.label}
                                                            </p>
                                                            <span
                                                                className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[row.status].className}`}
                                                            >
                                                                {
                                                                    STATUS[
                                                                        row
                                                                            .status
                                                                    ].label
                                                                }
                                                            </span>
                                                            {row.reason && (
                                                                <p className="mt-0.5 text-xs text-slate-500">
                                                                    {row.reason}
                                                                </p>
                                                            )}
                                                            {row.picture && (
                                                                <p className="mt-0.5 text-xs text-slate-500">
                                                                    Photo from
                                                                    the Excel
                                                                    sheet
                                                                </p>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-2.5">
                                                            {row.line ? (
                                                                <div className="flex items-center gap-1.5">
                                                                    <input
                                                                        type="number"
                                                                        min={1}
                                                                        max={
                                                                            100000
                                                                        }
                                                                        aria-label={`Quantity for row ${row.row}`}
                                                                        value={
                                                                            quantities[
                                                                                row
                                                                                    .row
                                                                            ] ??
                                                                            String(
                                                                                row
                                                                                    .line
                                                                                    .quantity,
                                                                            )
                                                                        }
                                                                        onChange={(
                                                                            event,
                                                                        ) =>
                                                                            setQuantities(
                                                                                (
                                                                                    current,
                                                                                ) => ({
                                                                                    ...current,
                                                                                    [row.row]:
                                                                                        event
                                                                                            .target
                                                                                            .value,
                                                                                }),
                                                                            )
                                                                        }
                                                                        className="h-9 w-24 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900"
                                                                    />
                                                                    {row.line
                                                                        .unit && (
                                                                        <span className="text-xs text-slate-500">
                                                                            {
                                                                                row
                                                                                    .line
                                                                                    .unit
                                                                            }
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                '—'
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-900">
                                                            {row.line
                                                                ? money(
                                                                      row.line
                                                                          .unit_price,
                                                                  )
                                                                : '—'}
                                                        </td>
                                                        <td className="px-3 py-2.5">
                                                            {row.picture ? (
                                                                <img
                                                                    src={
                                                                        row.picture
                                                                    }
                                                                    alt=""
                                                                    className="size-9 rounded border border-slate-200 object-cover"
                                                                />
                                                            ) : photo ? (
                                                                <span
                                                                    className="flex size-9 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-500"
                                                                    title={
                                                                        photo.name
                                                                    }
                                                                >
                                                                    <ImageIcon className="size-4" />
                                                                </span>
                                                            ) : null}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                            {pictureNames.length > 0 && (
                                <div className="mt-3">
                                    <Label
                                        htmlFor="import-pictures"
                                        className="text-slate-700"
                                    >
                                        Pictures for the Photo column
                                    </Label>
                                    <input
                                        id="import-pictures"
                                        type="file"
                                        multiple
                                        accept="image/*"
                                        className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-700 file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm"
                                        onChange={(event) =>
                                            setPictureFiles(
                                                Array.from(
                                                    event.target.files ?? [],
                                                ),
                                            )
                                        }
                                    />
                                    <p className="mt-1 text-xs text-slate-500">
                                        {
                                            pictureNames.filter((row) =>
                                                matchedFile(row),
                                            ).length
                                        }{' '}
                                        of {pictureNames.length} rows matched by
                                        file name. Web links are never
                                        downloaded.
                                    </p>
                                </div>
                            )}
                            {usable.length > room && (
                                <p className="mt-2 text-xs text-amber-700">
                                    The quotation has room for {room} more{' '}
                                    {room === 1 ? 'line' : 'lines'} (50 at
                                    most), so not every row can be ticked.
                                </p>
                            )}
                        </section>

                        <section className="space-y-2">
                            <h3 className="text-sm font-semibold text-slate-900">
                                3. Options
                            </h3>
                            {result.customer && (
                                <div className="rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
                                    <p>
                                        Customer in the file:{' '}
                                        <span className="font-medium text-slate-900">
                                            {result.customer.saved?.name ??
                                                result.customer.name ??
                                                result.customer.company}
                                        </span>
                                        {(result.customer.saved?.company ??
                                            result.customer.company) &&
                                            ` · ${result.customer.saved?.company ?? result.customer.company}`}
                                        {result.customer.phone
                                            ? ` (${result.customer.phone})`
                                            : ''}{' '}
                                        <span
                                            className={`ml-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${result.customer.saved ? 'bg-emerald-500/10 text-emerald-700' : 'bg-slate-500/10 text-slate-700'}`}
                                        >
                                            {result.customer.saved
                                                ? 'Saved customer'
                                                : 'New customer'}
                                        </span>
                                    </p>
                                    <div
                                        role="radiogroup"
                                        aria-label="Customer in the file"
                                        className="mt-2 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                                    >
                                        {(
                                            [
                                                [true, 'Use on this quotation'],
                                                [false, 'Skip'],
                                            ] as const
                                        ).map(([value, label]) => (
                                            <button
                                                key={label}
                                                type="button"
                                                role="radio"
                                                aria-checked={
                                                    useCustomer === value
                                                }
                                                onClick={() =>
                                                    setUseCustomer(value)
                                                }
                                                className={`rounded-md px-3 py-1 text-sm font-medium ${useCustomer === value ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                    <p className="mt-1.5 text-xs text-slate-500">
                                        {!useCustomer
                                            ? 'The customer on the form is left as it is.'
                                            : result.customer.saved
                                              ? 'The saved customer is picked for this quotation.'
                                              : 'Their details go into this quotation only. They are not added to Customers unless you press Save customer.'}
                                    </p>
                                </div>
                            )}
                            <label className="flex items-start gap-2 text-sm text-slate-700">
                                <Checkbox
                                    checked={keepRequirement}
                                    onCheckedChange={(value) =>
                                        setKeepRequirement(value === true)
                                    }
                                    className="mt-0.5"
                                />
                                <span>
                                    Also show these rows as a checklist
                                    (Customer requirement, beside the form)
                                    <span className="block text-xs text-slate-500">
                                        Each row becomes a point you can tick
                                        off as you add it to the quotation, so
                                        nothing the customer asked for is
                                        missed. It does not add any lines.
                                    </span>
                                </span>
                            </label>
                            <p className="text-xs text-slate-500">
                                The ticked rows go into{' '}
                                <span className="font-medium">
                                    Add in one click
                                </span>{' '}
                                in the Items card. Click one there to add it as
                                a line. A new import replaces the earlier
                                file&apos;s items there; lines already added
                                stay.
                            </p>
                        </section>
                    </div>
                )}

                {error && (
                    <p
                        className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                        role="alert"
                    >
                        {error}
                    </p>
                )}

                <DialogFooter className="gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                        onClick={() => {
                            onOpenChange(false);
                            reset();
                        }}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="bg-blue-600 text-white hover:bg-blue-700"
                        disabled={!result || pickedCount === 0 || loading}
                        onClick={show}
                    >
                        <Check className="size-4" />
                        Show {pickedCount}{' '}
                        {pickedCount === 1 ? 'item' : 'items'} in one click
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

const MEMORY_KEY = 'quoteflow.import-columns.';

/** The column choices saved for files with these headings, if any differ. */
function rememberedColumns(result: ImportResult): (string | null)[] | null {
    if (!result.has_header || typeof window === 'undefined') {
        return null;
    }

    try {
        const saved = window.localStorage.getItem(
            MEMORY_KEY + headingKey(result),
        );
        const columns = saved ? (JSON.parse(saved) as unknown) : null;

        if (
            !Array.isArray(columns) ||
            columns.length !== result.columns.length ||
            columns.some(
                (field) =>
                    field !== null &&
                    (typeof field !== 'string' || !(field in FIELD_LABELS)),
            )
        ) {
            return null;
        }

        const same = columns.every(
            (field, index) => field === result.columns[index]?.field,
        );

        return same ? null : (columns as (string | null)[]);
    } catch {
        return null;
    }
}

function rememberColumns(
    result: ImportResult,
    columns: (string | null)[],
): void {
    if (!result.has_header || typeof window === 'undefined') {
        return;
    }

    try {
        window.localStorage.setItem(
            MEMORY_KEY + headingKey(result),
            JSON.stringify(columns),
        );
    } catch {
        // Storage full or blocked: the choice is simply not remembered.
    }
}

function headingKey(result: ImportResult): string {
    return result.columns
        .map((column) => (column.heading ?? '').toLowerCase())
        .join('|')
        .slice(0, 400);
}
