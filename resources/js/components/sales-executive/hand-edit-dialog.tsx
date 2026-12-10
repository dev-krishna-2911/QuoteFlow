import { router } from '@inertiajs/react';
import {
    Check,
    Minus,
    Plus,
    Redo2,
    RotateCcw,
    TriangleAlert,
    Undo2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { EMPTY_HAND, readRuns } from '@/components/sales-executive/hand-text';
import type {
    HandEdits,
    HandRun,
} from '@/components/sales-executive/hand-text';
import { QuotationDocument } from '@/components/sales-executive/quotation-document';
import type {
    QuotationDocumentCompany,
    QuotationDocumentData,
} from '@/components/sales-executive/quotation-document';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

const MAX_ADDED = 20;

/** A deep copy, so the editor never changes the page's own props. */
function copyEdits(edits: HandEdits | null | undefined): HandEdits {
    const source = edits ?? EMPTY_HAND;

    return {
        text: Object.fromEntries(
            Object.entries(source.text).map(([key, runs]) => [
                key,
                runs.map((run) => ({ ...run })),
            ]),
        ),
        hide: [...source.hide],
        add: { ...source.add },
    };
}

/**
 * Edit manually (E4): the quotation page exactly as it prints, ready to type
 * on. Bold, italic and underline are the only formatting (D-K); pasted text
 * comes in as plain words. Rows of the item table can be removed (and put
 * back) or added. Saving sends plain runs to the server, which checks them
 * again; the totals typed are not recalculated, and the draft still has to
 * be approved (D-L).
 */
export function HandEditDialog({
    open,
    onClose,
    quotationId,
    quotation,
    company,
}: {
    open: boolean;
    onClose: () => void;
    quotationId: number;
    quotation: QuotationDocumentData;
    company: QuotationDocumentCompany;
}) {
    const had = !!quotation.manual;
    const [edits, setEdits] = useState<HandEdits>(() =>
        copyEdits(quotation.manual),
    );
    const [version, setVersion] = useState(0);
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [hint, setHint] = useState<string | null>(null);
    const stage = useRef<HTMLDivElement>(null);
    const baseline = useRef<Record<string, string>>({});

    // What each spot showed when the page was (re)drawn: only spots typed
    // on since then, plus the earlier hand edits, are saved.
    useEffect(() => {
        if (!open) {
            return;
        }

        const timer = window.setTimeout(() => {
            const next: Record<string, string> = {};
            stage.current
                ?.querySelectorAll<HTMLElement>('[data-hand]')
                .forEach((element) => {
                    next[element.dataset.hand ?? ''] = JSON.stringify(
                        readRuns(element),
                    );
                });
            baseline.current = next;
        }, 0);

        return () => window.clearTimeout(timer);
    }, [open, version]);

    const collect = (): HandEdits => {
        const text: Record<string, HandRun[]> = { ...edits.text };
        stage.current
            ?.querySelectorAll<HTMLElement>('[data-hand]')
            .forEach((element) => {
                const key = element.dataset.hand ?? '';
                const runs = readRuns(element);

                if (JSON.stringify(runs) !== baseline.current[key]) {
                    text[key] = runs;
                }
            });

        // An added row's cell left empty is not worth keeping.
        Object.keys(text).forEach((key) => {
            if (key.startsWith('a.') && text[key].length === 0) {
                delete text[key];
            }
        });

        return { text, hide: [...edits.hide], add: { ...edits.add } };
    };

    const currentRow = (): string | null => {
        const node = window.getSelection()?.anchorNode ?? null;
        const element =
            node instanceof HTMLElement ? node : (node?.parentElement ?? null);

        if (!element || !stage.current?.contains(element)) {
            return null;
        }

        return (
            element.closest<HTMLElement>('tr[data-row]')?.dataset.row ?? null
        );
    };

    const redraw = (next: HandEdits) => {
        setEdits(next);
        setVersion((value) => value + 1);
        setDirty(true);
    };

    const addRow = () => {
        const row = currentRow();

        if (!row) {
            setHint('Click in a row of the item table first.');

            return;
        }

        const main = row.startsWith('a.') ? row.split('.')[1] : row;
        const next = collect();
        const count = next.add[main] ?? 0;

        if (count >= MAX_ADDED) {
            setHint(`At most ${MAX_ADDED} rows can be added after one line.`);

            return;
        }

        next.add[main] = count + 1;
        setHint(null);
        redraw(next);
    };

    const removeRow = () => {
        const row = currentRow();

        if (!row) {
            setHint('Click in a row of the item table first.');

            return;
        }

        const next = collect();

        if (row.startsWith('a.')) {
            // An added row: drop its cells and move the later ones up.
            const [, main, number] = row.split('.');
            const position = Number(number);
            const count = next.add[main] ?? 0;
            const prefix = `a.${main}.`;
            const text: Record<string, HandRun[]> = {};

            Object.entries(next.text).forEach(([key, runs]) => {
                if (!key.startsWith(prefix)) {
                    text[key] = runs;

                    return;
                }

                const [, , n, column] = key.split('.');
                const at = Number(n);

                if (at < position) {
                    text[key] = runs;
                } else if (at > position) {
                    text[`${prefix}${at - 1}.${column}`] = runs;
                }
            });

            next.text = text;

            if (count <= 1) {
                delete next.add[main];
            } else {
                next.add[main] = count - 1;
            }
        } else if (next.hide.includes(row)) {
            next.hide = next.hide.filter((key) => key !== row);
        } else {
            next.hide = [...next.hide, row];
        }

        setHint(null);
        redraw(next);
    };

    const format = (
        command: 'bold' | 'italic' | 'underline' | 'undo' | 'redo',
    ) => {
        // execCommand is the only way to reach the browser's own undo stack
        // and bold/italic/underline in a contentEditable; readRuns keeps
        // nothing but the three marks.
        document.execCommand(command, false);
    };

    const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
        event.preventDefault();
        const text = event.clipboardData.getData('text/plain');
        document.execCommand('insertText', false, text);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            document.execCommand('insertLineBreak');
        }
    };

    const close = () => {
        if (
            dirty &&
            !window.confirm('Throw away what you typed on the page?')
        ) {
            return;
        }

        onClose();
    };

    const save = () => {
        const manual = collect();
        const changed =
            Object.keys(manual.text).length > 0 ||
            manual.hide.length > 0 ||
            Object.values(manual.add).some((count) => count > 0);

        if (!changed) {
            // Saving with nothing typed keeps the form.
            onClose();

            return;
        }

        setSaving(true);
        setError(null);
        router.put(
            `/sales-executive/quotations/${quotationId}/hand-edits`,
            { manual },
            {
                preserveScroll: true,
                onSuccess: () => onClose(),
                onError: (errors) =>
                    setError(
                        errors.manual ??
                            Object.values(errors)[0] ??
                            'The typed page was not saved.',
                    ),
                onFinish: () => setSaving(false),
            },
        );
    };

    const dropAll = () => {
        if (
            !window.confirm(
                'Remove every hand edit? The page follows the form again.',
            )
        ) {
            return;
        }

        router.delete(`/sales-executive/quotations/${quotationId}/hand-edits`);
    };

    // Drawn once per version, so typing never makes React redraw the spots.
    const page = useMemo(
        () => (
            <QuotationDocument
                key={version}
                quotation={quotation}
                company={company}
                variant="page"
                editing
                hand={edits}
            />
        ),
        [version, quotation, company, edits],
    );

    const tool =
        'h-8 gap-1 border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50';

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (!next) {
                    close();
                }
            }}
        >
            <DialogContent
                className="flex h-[95vh] w-[min(980px,96vw)] max-w-none flex-col gap-3 bg-white p-4 text-slate-900 sm:max-w-none"
                onEscapeKeyDown={(event) => {
                    event.preventDefault();
                    close();
                }}
                onInteractOutside={(event) => event.preventDefault()}
            >
                <DialogHeader>
                    <DialogTitle className="text-slate-900">
                        Edit manually
                    </DialogTitle>
                    <DialogDescription className="text-slate-500">
                        Click any outlined text and type. Bold, italic and
                        underline only; pasted text comes in as plain words.
                    </DialogDescription>
                </DialogHeader>

                <div
                    role="toolbar"
                    aria-label="Edit tools"
                    className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1.5"
                    onMouseDown={(event) => {
                        // Keep the caret in the page while a tool is clicked.
                        if ((event.target as HTMLElement).closest('button')) {
                            event.preventDefault();
                        }
                    }}
                >
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={tool}
                        onClick={() => format('undo')}
                        title="Undo (Ctrl+Z)"
                        aria-label="Undo"
                    >
                        <Undo2 className="size-4" />
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={tool}
                        onClick={() => format('redo')}
                        title="Redo (Ctrl+Y)"
                        aria-label="Redo"
                    >
                        <Redo2 className="size-4" />
                    </Button>
                    <span className="mx-1 h-5 w-px bg-slate-300" />
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={`${tool} font-bold`}
                        onClick={() => format('bold')}
                        title="Bold (Ctrl+B)"
                    >
                        B
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={`${tool} italic`}
                        onClick={() => format('italic')}
                        title="Italic (Ctrl+I)"
                    >
                        I
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={`${tool} underline`}
                        onClick={() => format('underline')}
                        title="Underline (Ctrl+U)"
                    >
                        U
                    </Button>
                    <span className="mx-1 h-5 w-px bg-slate-300" />
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={tool}
                        onClick={addRow}
                        title="Add an empty row below the row you are in"
                    >
                        <Plus className="size-4" />
                        Row
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={tool}
                        onClick={removeRow}
                        title="Remove the row you are in (again to put it back)"
                    >
                        <Minus className="size-4" />
                        Row
                    </Button>
                    {hint && (
                        <span className="ml-1 text-xs text-amber-700">
                            {hint}
                        </span>
                    )}
                </div>

                <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-slate-200 p-4">
                    <div
                        ref={stage}
                        data-hand-stage
                        onInput={() => setDirty(true)}
                        onPaste={onPaste}
                        onDrop={(event) => event.preventDefault()}
                        onKeyDown={onKeyDown}
                    >
                        {page}
                    </div>
                </div>

                {error && (
                    <p role="alert" className="text-sm text-red-600">
                        {error}
                    </p>
                )}
                <div className="flex flex-wrap items-center justify-end gap-2">
                    <p className="mr-auto flex items-center gap-1.5 text-xs text-slate-500">
                        <TriangleAlert className="size-3.5 text-amber-600" />
                        Totals you type are not recalculated. The approver sees
                        "Edited by hand" next to the calculated totals.
                    </p>
                    {had && (
                        <Button
                            type="button"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            onClick={dropAll}
                        >
                            <RotateCcw className="size-4" />
                            Undo all hand edits
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="outline"
                        className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        onClick={close}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="bg-blue-600 hover:bg-blue-700"
                        disabled={saving}
                        onClick={save}
                    >
                        <Check className="size-4" />
                        Save hand edits
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
