import { useForm } from '@inertiajs/react';
import { ImagePlus, Pencil } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import PlatformLogo from '@/components/platform-logo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/super-admin/searchable-select';
import { PlatformIdentityModal } from './PlatformIdentityModal';
import { SettingsModal } from './SettingsModal';

export type CurrencyOption = { code: string; label: string };

export type GeneralSettings = {
    platformName: string | null;
    companyName: string | null;
    companyEmail: string | null;
    contactNumber: string | null;
    timezone: string | null;
    currency: string | null;
    companyLogoUrl: string | null;
    supportEmail: string | null;
    appName: string | null;
    locale?: string | null;
    fallbackLocale?: string | null;
};

type FieldErrors = Record<string, string | undefined>;

function Row({ label, value }: { label: string; value: string | null }) {
    return (
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 py-2 first:border-t-0">
            <span className="text-sm text-slate-500">{label}</span>
            <span className="truncate text-right text-sm font-medium text-slate-800">
                {value ?? '—'}
            </span>
        </div>
    );
}

/**
 * General Settings section + Edit Settings modal.
 */
export function GeneralSettingsPanel({
    settings,
    timezones,
    currencies,
    canUpdate,
}: {
    settings: GeneralSettings;
    timezones: string[];
    currencies: CurrencyOption[];
    canUpdate: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [identityOpen, setIdentityOpen] = useState(false);
    const [identityFocusUpload, setIdentityFocusUpload] = useState(false);

    const form = useForm({
        company_name: settings.companyName ?? '',
        company_email: settings.companyEmail ?? '',
        contact_number: settings.contactNumber ?? '',
        timezone: settings.timezone ?? 'UTC',
        currency: settings.currency ?? 'USD',
        locale: settings.locale ?? 'en',
        fallback_locale: settings.fallbackLocale ?? 'en',
        support_email: settings.supportEmail ?? '',
    });

    const errors = form.errors as FieldErrors;

    const openModal = () => {
        form.clearErrors();
        setOpen(true);
    };

    const openIdentity = (upload = false) => {
        setIdentityFocusUpload(upload);
        setIdentityOpen(true);
    };

    const save = (e?: React.FormEvent) => {
        e?.preventDefault();

        form.post('/super-admin/settings', {
            preserveScroll: true,
            onSuccess: () => {
                toast.success('Settings saved.');
                setOpen(false); // close only after backend confirms success
            },
            onError: () => {
                // keep modal open, preserve entered values, errors shown
            },
        });
    };

    return (
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
                <div>
                    <CardTitle className="text-base text-slate-900">
                        General Settings
                    </CardTitle>
                    <p className="mt-1 text-sm text-slate-500">
                        Platform-wide identity and regional defaults.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Badge
                        variant="outline"
                        className="border-blue-200 bg-blue-50 text-blue-700"
                    >
                        Super Admin Only
                    </Badge>
                    {canUpdate ? (
                        <Button
                            type="button"
                            size="sm"
                            onClick={openModal}
                            className="h-9 bg-blue-600 text-white hover:bg-blue-700"
                        >
                            <Pencil className="size-4" aria-hidden /> Edit
                            Settings
                        </Button>
                    ) : null}
                </div>
            </CardHeader>

            <CardContent className="space-y-6">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-4">
                            <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                                <PlatformLogo className="size-full" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs font-semibold tracking-wide text-blue-600 uppercase">
                                    Platform Identity
                                </p>
                                <p className="truncate text-base font-semibold text-slate-900">
                                    {settings.platformName ??
                                        settings.appName ??
                                        'QuoteFlow'}
                                </p>
                                <p className="mt-0.5 text-xs text-slate-500">
                                    Application-wide branding. Personal profile
                                    details remain unchanged.
                                </p>
                            </div>
                        </div>

                        {canUpdate ? (
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => openIdentity()}
                                    className="h-9 bg-blue-600 text-white hover:bg-blue-700"
                                >
                                    <Pencil className="size-4" aria-hidden />{' '}
                                    Edit Identity
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => openIdentity(true)}
                                    className="h-9"
                                >
                                    <ImagePlus className="size-4" aria-hidden />{' '}
                                    Upload / Change Image
                                </Button>
                            </div>
                        ) : null}
                    </div>
                </div>

                <div>
                    <Row
                        label="Platform Name"
                        value={settings.platformName ?? settings.appName}
                    />
                    <Row label="Company Name" value={settings.companyName} />
                    <Row label="Company Email" value={settings.companyEmail} />
                    <Row
                        label="Contact Number"
                        value={settings.contactNumber}
                    />
                    <Row label="Time Zone" value={settings.timezone} />
                    <Row label="Currency" value={settings.currency} />
                    <Row label="Support Email" value={settings.supportEmail} />
                </div>
            </CardContent>

            <SettingsModal
                open={open}
                onOpenChange={setOpen}
                title="Edit General Settings"
                description="Update platform-wide identity and regional defaults."
                processing={form.processing}
                onSave={() => save()}
                onCancel={() => form.reset()}
            >
                <form onSubmit={save} className="flex flex-col gap-4">
                    <Field
                        label="Company Name"
                        error={errors.company_name}
                        htmlFor="company_name"
                    >
                        <Input
                            id="company_name"
                            value={form.data.company_name}
                            onChange={(e) =>
                                form.setData('company_name', e.target.value)
                            }
                            className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                        />
                    </Field>

                    <Field
                        label="Company Email"
                        error={errors.company_email}
                        htmlFor="company_email"
                    >
                        <Input
                            id="company_email"
                            type="email"
                            value={form.data.company_email}
                            onChange={(e) =>
                                form.setData('company_email', e.target.value)
                            }
                            className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                        />
                    </Field>

                    <Field
                        label="Contact Number"
                        error={errors.contact_number}
                        htmlFor="contact_number"
                    >
                        <Input
                            id="contact_number"
                            type="tel"
                            value={form.data.contact_number}
                            placeholder="+1 555 123 4567"
                            onChange={(e) =>
                                form.setData('contact_number', e.target.value)
                            }
                            className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                        />
                    </Field>

                    <Field
                        label="Time Zone"
                        error={errors.timezone}
                        htmlFor="timezone"
                    >
                        <SearchableSelect
                            id="timezone"
                            aria-label="Time Zone"
                            value={form.data.timezone}
                            onChange={(v) => form.setData('timezone', v)}
                            options={timezones.map((tz) => ({
                                value: tz,
                                label: tz,
                            }))}
                            placeholder="Search timezone…"
                            searchPlaceholder="Search IANA timezone…"
                        />
                    </Field>

                    <Field
                        label="Currency"
                        error={errors.currency}
                        htmlFor="currency"
                    >
                        <SearchableSelect
                            id="currency"
                            aria-label="Currency"
                            value={form.data.currency}
                            onChange={(v) => form.setData('currency', v)}
                            options={currencies.map((c) => ({
                                value: c.code,
                                label: c.label,
                            }))}
                            placeholder="Search currency…"
                            searchPlaceholder="Search currency…"
                        />
                    </Field>

                    <Field
                        label="Support Email"
                        error={errors.support_email}
                        htmlFor="support_email"
                    >
                        <Input
                            id="support_email"
                            type="email"
                            value={form.data.support_email}
                            onChange={(e) =>
                                form.setData('support_email', e.target.value)
                            }
                            className="h-11 border-slate-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
                        />
                    </Field>
                </form>
            </SettingsModal>

            {identityOpen ? (
                <PlatformIdentityModal
                    open={identityOpen}
                    onOpenChange={(value) => {
                        setIdentityOpen(value);

                        if (!value) {
                            setIdentityFocusUpload(false);
                        }
                    }}
                    currentName={
                        settings.platformName ?? settings.appName ?? ''
                    }
                    currentLogoUrl={settings.companyLogoUrl}
                    focusUpload={identityFocusUpload}
                />
            ) : null}
        </Card>
    );
}

function Field({
    label,
    htmlFor,
    error,
    children,
}: {
    label: string;
    htmlFor: string;
    error?: string;
    children: React.ReactNode;
}) {
    return (
        <div className="grid gap-2">
            <Label
                htmlFor={htmlFor}
                className="text-sm font-medium text-slate-700"
            >
                {label}
            </Label>
            {children}
            {error ? (
                <p className="text-sm font-medium text-red-600">{error}</p>
            ) : null}
        </div>
    );
}
