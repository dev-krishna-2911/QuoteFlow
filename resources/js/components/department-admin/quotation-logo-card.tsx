import { router } from '@inertiajs/react';
import { Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';

/** The logo printed on this department's quotations. */
export function QuotationLogoCard({
    logo,
}: {
    logo: { url: string | null; own: boolean };
}) {
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const upload = (file: File) => {
        if (file.size > 2 * 1024 * 1024) {
            setError('The logo must be 2 MB or smaller.');

            return;
        }

        setError(null);
        router.post(
            '/department-admin/settings/logo',
            { logo: file },
            {
                forceFormData: true,
                preserveScroll: true,
                onStart: () => setBusy(true),
                onFinish: () => setBusy(false),
                onError: (errors) => setError(errors.logo ?? 'Upload failed.'),
            },
        );
    };

    return (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
                <CardTitle className="text-base text-slate-900">
                    Quotation logo
                </CardTitle>
                <CardDescription>
                    Printed at the top of your department&apos;s quotations and
                    their PDF. PNG or JPG, up to 2 MB.
                </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-4">
                <div className="flex h-24 w-56 items-center justify-center rounded-lg border border-slate-200 bg-white p-3">
                    {logo.url ? (
                        <img
                            src={logo.url}
                            alt="Current quotation logo"
                            className="max-h-full max-w-full object-contain"
                        />
                    ) : (
                        <span className="text-sm text-slate-500">No logo</span>
                    )}
                </div>
                <div className="space-y-2">
                    <p className="text-sm text-slate-500">
                        {logo.own
                            ? 'Your department logo.'
                            : 'Using the platform logo.'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            disabled={busy}
                            onClick={() => input.current?.click()}
                        >
                            <Upload className="size-4" />
                            {busy ? 'Uploading…' : 'Upload logo'}
                        </Button>
                        {logo.own && (
                            <Button
                                type="button"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                    router.delete(
                                        '/department-admin/settings/logo',
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                <Trash2 className="size-4" />
                                Remove
                            </Button>
                        )}
                    </div>
                    {error && (
                        <p role="alert" className="text-sm text-red-600">
                            {error}
                        </p>
                    )}
                </div>
                <input
                    ref={input}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    aria-label="Upload quotation logo"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';

                        if (file) {
                            upload(file);
                        }
                    }}
                />
            </CardContent>
        </Card>
    );
}
