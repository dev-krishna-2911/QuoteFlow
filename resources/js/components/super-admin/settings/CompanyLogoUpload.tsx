import { useRef, useState } from 'react';
import { router } from '@inertiajs/react';
import { ImagePlus, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

const ACCEPTED = ['image/png', 'image/jpeg', 'image/jpg'];
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Company logo upload. Client-side preview; backend re-validates type/size,
 * stores under a safe generated name, preserves existing logo on failure.
 */
export function CompanyLogoUpload({
    currentLogoUrl,
    disabled = false,
}: {
    currentLogoUrl: string | null;
    disabled?: boolean;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const shown = preview ?? currentLogoUrl;

    const onPick = () => inputRef.current?.click();

    const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];

        setError(null);

        if (!file) {
            return;
        }

        if (!ACCEPTED.includes(file.type)) {
            setError('Only PNG, JPG or JPEG images are allowed.');
            e.target.value = '';
            return;
        }

        if (file.size > MAX_BYTES) {
            setError('Logo must be 2 MB or smaller.');
            e.target.value = '';
            return;
        }

        // Local preview before saving.
        const reader = new FileReader();
        reader.onload = () =>
            setPreview(
                typeof reader.result === 'string' ? reader.result : null,
            );
        reader.readAsDataURL(file);

        const formData = new FormData();
        formData.append('logo', file);

        setProcessing(true);

        router.post('/super-admin/settings/logo', formData, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                toast.success('Logo uploaded.');
                setPreview(null);
            },
            onError: (errors) => {
                const message =
                    (errors.logo as string | undefined) ??
                    'Logo upload failed. Your existing logo was preserved.';
                setError(message);
                toast.error(message);
                setPreview(null); // preserve existing logo
            },
            onFinish: () => {
                setProcessing(false);
                if (inputRef.current) {
                    inputRef.current.value = '';
                }
            },
        });
    };

    return (
        <div className="flex items-center gap-4">
            <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {shown ? (
                    <img
                        src={shown}
                        alt="Current company logo"
                        className="size-full object-contain"
                    />
                ) : (
                    <ImagePlus className="size-6 text-slate-400" aria-hidden />
                )}
            </div>

            <div className="grid gap-1">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onPick}
                    disabled={disabled || processing}
                    className="h-9"
                >
                    {processing ? (
                        <>
                            <Loader2
                                className="size-4 animate-spin"
                                aria-hidden
                            />{' '}
                            Uploading…
                        </>
                    ) : (
                        'Upload Logo'
                    )}
                </Button>
                <p className="text-xs text-slate-500">
                    PNG, JPG or JPEG. Max 2 MB.
                </p>
                {error ? (
                    <p
                        role="alert"
                        className="text-xs font-medium text-red-600"
                    >
                        {error}
                    </p>
                ) : null}
            </div>

            <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg"
                className="hidden"
                onChange={onFile}
                aria-label="Upload company logo"
            />
        </div>
    );
}
