import { Loader2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { readDesignFile } from '@/lib/quotation-design';
import { uploadCanvas } from '@/lib/quotation-image-upload';

export const MAX_ANNEXURE_PAGES = 10;

export const annexureUrl = (id: number) =>
    `/sales-executive/quotation-images/${id}`;

export type LibraryAnnexure = {
    id: number;
    name: string;
    pages: number[];
    author: string | null;
    can_delete: boolean;
};

export const pageCount = (count: number) =>
    `${count} ${count === 1 ? 'page' : 'pages'}`;

/** The pages of an annexure at a readable size. */
export function AnnexurePreview({
    annexure,
    onClose,
}: {
    annexure: { name: string; pages: number[] } | null;
    onClose: () => void;
}) {
    return (
        <Dialog
            open={annexure !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className="max-h-[90vh] overflow-y-auto border-slate-200 bg-white text-slate-900 sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle>{annexure?.name}</DialogTitle>
                    <DialogDescription className="text-slate-600">
                        {pageCount(annexure?.pages.length ?? 0)}, as it prints
                        after the quotation.
                    </DialogDescription>
                </DialogHeader>
                {annexure?.pages.map((id, index) => (
                    <img
                        key={id}
                        src={annexureUrl(id)}
                        alt={`${annexure.name}, page ${index + 1}`}
                        className="w-full rounded-lg border border-slate-200"
                    />
                ))}
            </DialogContent>
        </Dialog>
    );
}

/**
 * Choose a PDF or picture; each page is drawn in the browser and uploaded.
 * `room` is how many more pages fit.
 */
export function AnnexureUpload({
    label,
    room,
    onUploaded,
}: {
    label: string;
    room: number;
    onUploaded: (pages: number[], fileName: string) => void;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);

    const upload = async (file: File) => {
        setBusy(true);
        setProblem(null);

        try {
            // One more than fits, to know whether pages are left out.
            const drawn = await readDesignFile(file, room + 1);
            const added: number[] = [];

            for (const page of drawn.slice(0, room)) {
                added.push((await uploadCanvas(page, 'design_page')).id);
            }

            onUploaded(added, file.name.replace(/\.[^.]+$/, ''));

            if (drawn.length > room) {
                setProblem(
                    `Only ${MAX_ANNEXURE_PAGES} pages can be attached, so the rest of this file was left out.`,
                );
            }
        } catch (failure) {
            setProblem(
                failure instanceof Error ? failure.message : 'Upload failed.',
            );
        } finally {
            setBusy(false);
        }
    };

    return (
        <div>
            <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                disabled={busy || room <= 0}
                onClick={() => input.current?.click()}
            >
                {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                ) : (
                    <Upload className="size-4" />
                )}
                {busy ? 'Uploading…' : label}
            </Button>
            <input
                ref={input}
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                aria-label="Annexure file"
                className="hidden"
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';

                    if (file) {
                        void upload(file);
                    }
                }}
            />
            {problem && (
                <p role="alert" className="mt-2 text-sm text-red-600">
                    {problem}
                </p>
            )}
        </div>
    );
}
