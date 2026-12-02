import { router } from '@inertiajs/react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

type Preview = {
    total_rows: number;
    valid_rows: number;
    invalid_rows: number;
    duplicate_rows: number;
    errors: string[];
    rows: unknown[];
};

function xsrfToken(): string {
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);

    return match ? decodeURIComponent(match[1]) : '';
}

/**
 * CSV import. Validates backend; preview before commit; department forced
 * server-side; blocked when `csv_import` feature entitlement is disabled.
 */
export function CSVImportModal({
    open,
    onOpenChange,
    canImportCsv,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    canImportCsv: boolean;
}) {
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const reset = () => {
        setFile(null);
        setPreview(null);
        setError(null);
    };

    const runPreview = async () => {
        if (!file) return;
        setBusy(true);
        setError(null);

        try {
            const fd = new FormData();
            fd.append('csv', file);
            const res = await fetch(
                '/department-admin/employees/import/preview',
                {
                    method: 'POST',
                    body: fd,
                    headers: {
                        'X-XSRF-TOKEN': xsrfToken(),
                        Accept: 'application/json',
                    },
                    credentials: 'same-origin',
                },
            );

            if (!res.ok) {
                const body = await res.json().catch(() => null);
                throw new Error(body?.message ?? 'Preview failed.');
            }

            setPreview(await res.json());
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Preview failed.');
        } finally {
            setBusy(false);
        }
    };

    const commit = () => {
        if (!file) return;
        router.post(
            '/department-admin/employees/import',
            { csv: file },
            {
                forceFormData: true,
                preserveScroll: true,
                onSuccess: () => {
                    reset();
                    onOpenChange(false);
                },
                onError: (errs) =>
                    setError(Object.values(errs)[0] ?? 'Import failed.'),
            },
        );
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(v) => {
                onOpenChange(v);
                if (!v) reset();
            }}
        >
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Import CSV</DialogTitle>
                    <DialogDescription>
                        Import employees into your department. Columns:{' '}
                        <code>name,email</code>. Department is assigned
                        automatically; other department columns are ignored.
                    </DialogDescription>
                </DialogHeader>

                {!canImportCsv ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
                        CSV import is not enabled for your department.
                    </p>
                ) : (
                    <div className="grid gap-3">
                        <input
                            type="file"
                            accept=".csv,text/csv"
                            onChange={(e) => {
                                setFile(e.target.files?.[0] ?? null);
                                setPreview(null);
                                setError(null);
                            }}
                            className="text-sm"
                        />
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => void runPreview()}
                            disabled={!file || busy}
                        >
                            {busy ? 'Validating…' : 'Preview'}
                        </Button>

                        {error ? (
                            <p className="text-sm text-red-600">{error}</p>
                        ) : null}

                        {preview ? (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                                <p>Total rows: {preview.total_rows}</p>
                                <p className="text-green-600">
                                    Valid rows: {preview.valid_rows}
                                </p>
                                <p className="text-red-600">
                                    Invalid rows: {preview.invalid_rows}
                                </p>
                                <p className="text-amber-600">
                                    Duplicate rows: {preview.duplicate_rows}
                                </p>
                                {preview.errors.length > 0 ? (
                                    <ul className="mt-2 max-h-32 list-disc space-y-0.5 overflow-y-auto pl-4 text-xs text-red-600">
                                        {preview.errors
                                            .slice(0, 20)
                                            .map((e, i) => (
                                                <li key={i}>{e}</li>
                                            ))}
                                    </ul>
                                ) : null}
                            </div>
                        ) : null}
                    </div>
                )}

                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="bg-blue-600 hover:bg-blue-700"
                        onClick={commit}
                        disabled={!canImportCsv || !file}
                    >
                        Import CSV
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
