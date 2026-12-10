import { ChevronDown, ChevronUp, Maximize2, PenLine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
    QuotationDocument,
    type QuotationDocumentCompany,
    type QuotationDocumentData,
} from '@/components/sales-executive/quotation-document';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

/** Width of the printed page in the shared document. */
const PAGE_WIDTH = 794;

/**
 * Live preview of the quotation being edited: the shared document, scaled to
 * the card's width and redrawn on every change. It can be folded, and
 * "Full size" shows the page at its real size.
 */
export function QuotationPreviewCard({
    quotation,
    company,
    onHandEdit,
    handEditBusy = false,
}: {
    quotation: QuotationDocumentData;
    company: QuotationDocumentCompany;
    /** Edit on the page (E4): the form saves the draft, then opens the editor. */
    onHandEdit?: () => void;
    handEditBusy?: boolean;
}) {
    const [open, setOpen] = useState(true);
    const [fullSize, setFullSize] = useState(false);

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h2 className="text-base font-semibold text-slate-900">
                        Live preview
                    </h2>
                    <p className="text-sm text-slate-500">
                        How the quotation will print. Amounts are confirmed by
                        the server on save.
                    </p>
                    {quotation.layout?.design && (
                        <p className="mt-1 text-xs text-slate-500">
                            On your own format the page breaks are exact in the
                            PDF (Print after saving).
                        </p>
                    )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                    {onHandEdit && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-800"
                            onClick={onHandEdit}
                            disabled={handEditBusy}
                            title="Type anything on the quotation itself, then Save. The draft is saved first."
                        >
                            <PenLine className="size-4" />
                            {handEditBusy ? 'Saving…' : 'Edit on the page'}
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-slate-600"
                        onClick={() => setFullSize(true)}
                    >
                        <Maximize2 className="size-4" />
                        Full size
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-slate-600"
                        aria-expanded={open}
                        aria-controls="quotation-live-preview"
                        aria-label={open ? 'Fold preview' : 'Show preview'}
                        onClick={() => setOpen((value) => !value)}
                    >
                        {open ? (
                            <ChevronUp className="size-4" />
                        ) : (
                            <ChevronDown className="size-4" />
                        )}
                    </Button>
                </div>
            </div>

            {open && (
                <div
                    id="quotation-live-preview"
                    className="mt-4 max-h-[60vh] min-h-[24rem] overflow-x-hidden overflow-y-auto rounded-lg border border-slate-200 bg-slate-100 xl:h-[calc(100vh-15rem)] xl:max-h-none"
                >
                    <ScaledPage>
                        <QuotationDocument
                            variant="page"
                            quotation={quotation}
                            company={company}
                        />
                    </ScaledPage>
                </div>
            )}

            <Dialog open={fullSize} onOpenChange={setFullSize}>
                <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl border-slate-200 bg-slate-100 text-slate-900 sm:max-w-[860px]">
                    <DialogHeader>
                        <DialogTitle className="text-slate-900">
                            Quotation preview
                        </DialogTitle>
                        <DialogDescription className="text-slate-500">
                            Full size, from the form as it is now. Amounts are
                            confirmed by the server on save.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="overflow-x-auto">
                        <QuotationDocument
                            variant="page"
                            quotation={quotation}
                            company={company}
                        />
                    </div>
                </DialogContent>
            </Dialog>
        </section>
    );
}

/** Shrinks a fixed-width page to fit its container's width. */
export function ScaledPage({ children }: { children: React.ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(0.4);

    useEffect(() => {
        const element = ref.current;

        if (!element) {
            return;
        }

        const update = () =>
            setScale(Math.min(1, element.clientWidth / PAGE_WIDTH));
        update();

        const observer = new ResizeObserver(update);
        observer.observe(element);

        return () => observer.disconnect();
    }, []);

    return (
        <div ref={ref} className="w-full">
            <div style={{ width: PAGE_WIDTH, zoom: scale }}>{children}</div>
        </div>
    );
}
