import { CheckCircle2, Download, FileText, XCircle } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

/**
 * Background "Download PDF". The server queues the PDF and the queue worker
 * renders it, so the web server stays free and the user keeps working (even
 * on another page: this state lives outside any page, and the toast lives in
 * the app shell). When the PDF is ready it downloads by itself.
 *
 * Without a running queue worker the export never starts; after a short
 * wait the download falls back to the direct (blocking) PDF address.
 */

export type PdfPhase =
    | 'starting'
    | 'queued'
    | 'rendering'
    | 'downloading'
    | 'done'
    | 'failed';

const BASE = '/sales-executive/quotations';
const POLL_MS = 1000;
/** Still "queued" after this long: no worker is running. */
const QUEUE_FALLBACK_MS = 12_000;
/** Give up on a PDF that takes longer than this. */
const MAX_WAIT_MS = 180_000;

const phases = new Map<number, PdfPhase>();
const listeners = new Set<() => void>();

function setPhase(id: number, phase: PdfPhase | null): void {
    if (phase === null) {
        phases.delete(id);
    } else {
        phases.set(id, phase);
    }

    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

/** The download state of one quotation, for its buttons. */
export function usePdfDownload(id: number | undefined): PdfPhase | null {
    return useSyncExternalStore(
        subscribe,
        () => (id === undefined ? null : (phases.get(id) ?? null)),
        () => null,
    );
}

export function isPdfBusy(phase: PdfPhase | null): boolean {
    return phase !== null && phase !== 'done' && phase !== 'failed';
}

function xsrfHeaders(): Record<string, string> {
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);

    return {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(match ? { 'X-XSRF-TOKEN': decodeURIComponent(match[1]) } : {}),
    };
}

type ExportState = {
    export: string;
    status: 'queued' | 'rendering' | 'ready' | 'failed';
    download_url: string | null;
};

const sleep = (ms: number) =>
    new Promise((resolve) => window.setTimeout(resolve, ms));

function saveFile(url: string): void {
    // An attachment response downloads without leaving the page.
    const link = document.createElement('a');
    link.href = url;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
}

/**
 * Start a background PDF download for a saved quotation. Calling it again
 * while one is running for the same quotation just points at the toast.
 */
export async function downloadQuotationPdf(
    id: number,
    label: string,
): Promise<void> {
    if (isPdfBusy(phases.get(id) ?? null)) {
        toast.info(`The PDF for ${label} is already being prepared.`);

        return;
    }

    const toastId = `pdf-${id}`;
    const show = (phase: PdfPhase) => {
        setPhase(id, phase);
        toast.custom(
            () => (
                <PdfDownloadToast
                    label={label}
                    phase={phase}
                    onRetry={() => {
                        toast.dismiss(toastId);
                        void downloadQuotationPdf(id, label);
                    }}
                    onClose={() => toast.dismiss(toastId)}
                />
            ),
            {
                id: toastId,
                duration:
                    phase === 'done'
                        ? 3500
                        : phase === 'failed'
                          ? 10_000
                          : Infinity,
            },
        );
    };
    const finish = (phase: 'done' | 'failed') => {
        show(phase);
        window.setTimeout(() => {
            if (phases.get(id) === phase) {
                setPhase(id, null);
            }
        }, 3500);
    };
    const direct = () => {
        // No queue worker: the old direct download still works, just blocking.
        // The server builds it during this request, so the file arrives a few
        // seconds later: keep "Starting your download…" up meanwhile.
        show('downloading');
        saveFile(`${BASE}/${id}/pdf/download`);
        window.setTimeout(() => finish('done'), 8000);
    };

    show('starting');

    let state: ExportState;

    try {
        const response = await fetch(`${BASE}/${id}/pdf/export`, {
            method: 'POST',
            headers: xsrfHeaders(),
            credentials: 'same-origin',
        });

        if (!response.ok) {
            throw new Error(String(response.status));
        }

        state = (await response.json()) as ExportState;
    } catch {
        direct();

        return;
    }

    const started = Date.now();

    while (state.status !== 'ready') {
        if (state.status === 'failed' || Date.now() - started > MAX_WAIT_MS) {
            finish('failed');

            return;
        }

        if (
            state.status === 'queued' &&
            Date.now() - started > QUEUE_FALLBACK_MS
        ) {
            void fetch(`${BASE}/${id}/pdf/export?export=${state.export}`, {
                method: 'DELETE',
                headers: xsrfHeaders(),
                credentials: 'same-origin',
            });
            direct();

            return;
        }

        show(state.status === 'rendering' ? 'rendering' : 'queued');
        await sleep(POLL_MS);

        try {
            const response = await fetch(
                `${BASE}/${id}/pdf/export?export=${state.export}`,
                { headers: xsrfHeaders(), credentials: 'same-origin' },
            );

            if (!response.ok) {
                finish('failed');

                return;
            }

            state = (await response.json()) as ExportState;
        } catch {
            // A blip (or the server is busy): try again on the next tick.
        }
    }

    show('downloading');
    saveFile(state.download_url ?? '');
    finish('done');
}

const PHASE_TEXT: Record<PdfPhase, string> = {
    starting: 'Starting…',
    queued: 'In the queue, starting shortly…',
    rendering: 'Building pages and annexure…',
    downloading: 'Starting your download…',
    done: 'Downloaded. Check your downloads folder.',
    failed: 'The PDF could not be made.',
};

/** The animated document: a scan line sweeps it while the PDF is built. */
function PdfGlyph({ phase }: { phase: PdfPhase }) {
    if (phase === 'done') {
        return (
            <span className="flex size-10 shrink-0 animate-pdf-pop items-center justify-center rounded-xl bg-green-50 text-green-600 motion-reduce:animate-none">
                <CheckCircle2 className="size-5" aria-hidden />
            </span>
        );
    }

    if (phase === 'failed') {
        return (
            <span className="flex size-10 shrink-0 animate-pdf-pop items-center justify-center rounded-xl bg-red-50 text-red-600 motion-reduce:animate-none">
                <XCircle className="size-5" aria-hidden />
            </span>
        );
    }

    return (
        <span className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-blue-50 text-blue-600">
            {phase === 'downloading' ? (
                <Download
                    className="size-5 animate-pdf-drop motion-reduce:animate-none"
                    aria-hidden
                />
            ) : (
                <>
                    <FileText className="size-5" aria-hidden />
                    <span
                        aria-hidden
                        className="absolute top-2.5 left-2 h-0.5 w-6 animate-pdf-scan rounded-full bg-blue-500 shadow-[0_0_8px_2px_rgba(59,130,246,0.55)] motion-reduce:animate-none"
                    />
                </>
            )}
        </span>
    );
}

/** An endless shimmer bar while the server works. */
export function PdfProgressBar({ className }: { className?: string }) {
    return (
        <span
            aria-hidden
            className={cn(
                'block h-1 w-full overflow-hidden rounded-full bg-blue-100',
                className,
            )}
        >
            <span className="block h-full w-2/5 animate-pdf-bar rounded-full bg-gradient-to-r from-blue-400 via-blue-600 to-blue-400 motion-reduce:w-full motion-reduce:animate-none" />
        </span>
    );
}

function PdfDownloadToast({
    label,
    phase,
    onRetry,
    onClose,
}: {
    label: string;
    phase: PdfPhase;
    onRetry: () => void;
    onClose: () => void;
}) {
    const busy = isPdfBusy(phase);

    return (
        <div
            role="status"
            aria-live="polite"
            className="flex w-[356px] max-w-[calc(100vw-2rem)] items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-lg shadow-slate-900/10"
        >
            <PdfGlyph phase={phase} />
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">
                    {phase === 'done'
                        ? 'PDF ready'
                        : phase === 'failed'
                          ? 'Download failed'
                          : 'Preparing PDF'}{' '}
                    <span className="font-normal text-slate-500">
                        · {label}
                    </span>
                </p>
                <p
                    className={cn(
                        'mt-0.5 text-xs',
                        phase === 'failed' ? 'text-red-600' : 'text-slate-500',
                    )}
                >
                    {PHASE_TEXT[phase]}
                    {busy && ' You can keep working.'}
                </p>
                {busy && <PdfProgressBar className="mt-2" />}
                {phase === 'failed' && (
                    <div className="mt-2 flex gap-3 text-xs font-medium">
                        <button
                            type="button"
                            className="text-blue-600 hover:underline"
                            onClick={onRetry}
                        >
                            Try again
                        </button>
                        <button
                            type="button"
                            className="text-slate-500 hover:underline"
                            onClick={onClose}
                        >
                            Close
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

/** Extra classes for a Download PDF button while it works (blue, not greyed). */
export function pdfButtonBusyClass(phase: PdfPhase | null): string {
    return isPdfBusy(phase)
        ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-50 hover:text-blue-700'
        : '';
}

/** Icon + label for a Download PDF button, animated while it works. */
export function PdfButtonContent({ phase }: { phase: PdfPhase | null }) {
    const busy = isPdfBusy(phase);

    return (
        <>
            {phase === 'downloading' ? (
                <span className="relative inline-flex size-4 items-center justify-center overflow-hidden">
                    <Download
                        className="size-4 animate-pdf-drop motion-reduce:animate-none"
                        aria-hidden
                    />
                </span>
            ) : busy ? (
                <span
                    aria-hidden
                    className="inline-block size-4 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600 motion-reduce:animate-none"
                />
            ) : phase === 'done' ? (
                <CheckCircle2
                    className="size-4 animate-pdf-pop text-green-600 motion-reduce:animate-none"
                    aria-hidden
                />
            ) : (
                <Download className="size-4" aria-hidden />
            )}
            <span>
                {phase === 'downloading'
                    ? 'Downloading…'
                    : busy
                      ? 'Preparing PDF…'
                      : phase === 'done'
                        ? 'Downloaded'
                        : 'Download PDF'}
            </span>
            {busy && (
                <PdfProgressBar className="absolute inset-x-0 bottom-0 h-[3px] rounded-none bg-blue-100" />
            )}
        </>
    );
}
