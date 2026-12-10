import { useForm } from '@inertiajs/react';
import { ImagePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import PasswordInput from '@/components/password-input';
import QuoteFlowLogo from '@/components/quote-flow-logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SettingsModal } from './SettingsModal';

const ACCEPTED = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

type IdentityForm = {
    platform_name: string;
    current_password: string;
    logo: File | null;
};

/**
 * Edit the global platform name and logo in one password-verified action.
 * The selected image is only previewed locally until Save Changes submits it.
 */
export function PlatformIdentityModal({
    open,
    onOpenChange,
    currentName,
    currentLogoUrl,
    focusUpload = false,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    currentName: string;
    currentLogoUrl: string | null;
    focusUpload?: boolean;
}) {
    const fileRef = useRef<HTMLInputElement>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    const [logoFailed, setLogoFailed] = useState(false);

    const form = useForm<IdentityForm>({
        platform_name: currentName,
        current_password: '',
        logo: null,
    });

    useEffect(() => {
        if (open && focusUpload) {
            fileRef.current?.click();
        }
    }, [open, focusUpload]);

    const shownLogo = preview ?? (logoFailed ? null : (currentLogoUrl ?? null));

    const pick = () => fileRef.current?.click();

    const onFile = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];

        setFileError(null);

        if (!file) {
            return;
        }

        if (!ACCEPTED.includes(file.type)) {
            setFileError('Only PNG, JPG, JPEG or WebP images are allowed.');
            event.target.value = '';
            return;
        }

        if (file.size > MAX_BYTES) {
            setFileError('Image must be 2 MB or smaller.');
            event.target.value = '';
            return;
        }

        form.setData('logo', file);
        setLogoFailed(false);

        const reader = new FileReader();
        reader.onload = () =>
            setPreview(
                typeof reader.result === 'string' ? reader.result : null,
            );
        reader.readAsDataURL(file);
    };

    const submit = (event?: React.FormEvent) => {
        event?.preventDefault();

        if (form.processing) {
            return;
        }

        form.post('/super-admin/settings/platform-identity', {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                onOpenChange(false);
            },
            // Keep the modal open so the current password can be corrected.
            onError: () => {
                form.setData('current_password', '');
            },
        });
    };

    const cancel = () => {
        form.reset();
        form.clearErrors();
        setPreview(null);
        setFileError(null);
        setLogoFailed(false);
    };

    return (
        <SettingsModal
            open={open}
            onOpenChange={onOpenChange}
            title="Edit Platform Identity"
            description="Update the name and logo shown across every module. Your current Super Admin password is required."
            processing={form.processing}
            onSave={() => submit()}
            onCancel={cancel}
        >
            <form onSubmit={submit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
                    <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                        {shownLogo ? (
                            <img
                                src={shownLogo}
                                alt="Platform logo preview"
                                className="size-full object-contain"
                                onError={() => setLogoFailed(true)}
                            />
                        ) : (
                            <QuoteFlowLogo className="size-10" />
                        )}
                    </div>

                    <div className="grid min-w-0 gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={pick}
                            disabled={form.processing}
                            className="h-9 w-fit"
                        >
                            <ImagePlus className="size-4" aria-hidden />
                            Upload / Change Image
                        </Button>
                        <p className="text-xs text-slate-500">
                            PNG, JPG, JPEG or WebP. Max 2 MB.
                        </p>
                        {preview ? (
                            <p className="text-xs font-medium text-blue-600">
                                New image selected. It is saved when you click
                                Save Changes.
                            </p>
                        ) : null}
                        {fileError ? (
                            <p
                                role="alert"
                                className="text-xs font-medium text-red-600"
                            >
                                {fileError}
                            </p>
                        ) : null}
                        {form.errors.logo ? (
                            <p
                                role="alert"
                                className="text-xs font-medium text-red-600"
                            >
                                {form.errors.logo}
                            </p>
                        ) : null}
                    </div>

                    <input
                        ref={fileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/webp"
                        className="hidden"
                        onChange={onFile}
                        aria-label="Upload platform logo"
                    />
                </div>

                <div className="grid gap-2">
                    <Label
                        htmlFor="platform_identity_name"
                        className="text-sm font-medium text-slate-700"
                    >
                        Platform Name
                    </Label>
                    <Input
                        id="platform_identity_name"
                        value={form.data.platform_name}
                        placeholder="QuoteFlow Enterprise"
                        onChange={(event) =>
                            form.setData('platform_name', event.target.value)
                        }
                        className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                        disabled={form.processing}
                        aria-invalid={Boolean(form.errors.platform_name)}
                        aria-describedby={
                            form.errors.platform_name
                                ? 'platform_identity_name_error'
                                : undefined
                        }
                    />
                    {form.errors.platform_name ? (
                        <p
                            id="platform_identity_name_error"
                            role="alert"
                            className="text-sm font-medium text-red-600"
                        >
                            {form.errors.platform_name}
                        </p>
                    ) : null}
                </div>

                <div className="grid gap-2">
                    <Label
                        htmlFor="platform_identity_password"
                        className="text-sm font-medium text-slate-700"
                    >
                        Current Super Admin password
                    </Label>
                    <PasswordInput
                        id="platform_identity_password"
                        autoComplete="current-password"
                        value={form.data.current_password}
                        onChange={(event) =>
                            form.setData('current_password', event.target.value)
                        }
                        placeholder="Enter your current password"
                        className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                        disabled={form.processing}
                        aria-invalid={Boolean(form.errors.current_password)}
                        aria-describedby={
                            form.errors.current_password
                                ? 'platform_identity_password_error'
                                : undefined
                        }
                    />
                    {form.errors.current_password ? (
                        <p
                            id="platform_identity_password_error"
                            role="alert"
                            className="text-sm font-medium text-red-600"
                        >
                            {form.errors.current_password}
                        </p>
                    ) : null}
                </div>
            </form>
        </SettingsModal>
    );
}
