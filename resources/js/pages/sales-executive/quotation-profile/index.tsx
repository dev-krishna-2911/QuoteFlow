import { Head, useForm } from '@inertiajs/react';
import { AlertTriangle, Pencil, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { uploadQuotationPicture } from '@/lib/quotation-image-upload';
import {
    DELIVERY_PRESETS,
    PAYMENT_PRESETS,
    WARRANTY_PRESETS,
} from '@/lib/quotation-terms';

/** P5: PNG, JPG or WebP, at most 1 MB. */
const SIGNATURE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const SIGNATURE_MAX_BYTES = 1024 * 1024;

type Profile = {
    display_name: string | null;
    designation: string | null;
    contact_email: string | null;
    phone: string | null;
    company_name: string | null;
    company_address: string | null;
    company_gst: string | null;
    company_state: string | null;
    industry: string | null;
    default_payment_terms: string | null;
    default_delivery_terms: string | null;
    default_warranty_terms: string | null;
    default_validity_days: number | null;
    signature_image_id: number | null;
    signature_url: string | null;
    logo_image_id: number | null;
    logo_url: string | null;
};

type FormValues = {
    [K in Exclude<keyof Profile, 'signature_url' | 'logo_url'>]: K extends
        | 'default_validity_days'
        | 'signature_image_id'
        | 'logo_image_id'
        ? number | ''
        : string;
};

const SUMMARY_TOTAL = 9;

type DepartmentCompany = {
    company_name: string;
    company_address: string;
    company_gst: string;
    company_state: string;
    company_state_name: string;
};

type StateOption = { code: string; name: string };

/**
 * Manage Quotations → Quotation profile (newquotation.md P5): what customers
 * see in the "From" part, and the terms new quotations start with. Separate
 * from the login account (My Profile).
 */
export default function QuotationProfile({
    profile,
    saved,
    missing,
    maxValidityDays,
    departmentCompany,
    departmentLogoUrl,
    states,
    abilities,
}: {
    profile: Profile;
    saved: boolean;
    missing: string[];
    maxValidityDays: number;
    departmentCompany: DepartmentCompany;
    departmentLogoUrl: string | null;
    states: StateOption[];
    abilities: { update: boolean };
}) {
    const initial = (): FormValues => ({
        display_name: profile.display_name ?? '',
        designation: profile.designation ?? '',
        contact_email: profile.contact_email ?? '',
        phone: profile.phone ?? '',
        company_name: profile.company_name ?? '',
        company_address: profile.company_address ?? '',
        company_gst: profile.company_gst ?? '',
        company_state: profile.company_state ?? '',
        industry: profile.industry ?? '',
        default_payment_terms: profile.default_payment_terms ?? '',
        default_delivery_terms: profile.default_delivery_terms ?? '',
        default_warranty_terms: profile.default_warranty_terms ?? '',
        default_validity_days: profile.default_validity_days ?? '',
        signature_image_id: profile.signature_image_id ?? '',
        logo_image_id: profile.logo_image_id ?? '',
    });
    const form = useForm<FormValues>(initial());
    const [editing, setEditing] = useState(!saved && abilities.update);
    const [confirming, setConfirming] = useState(false);
    const [signatureUrl, setSignatureUrl] = useState(profile.signature_url);
    const [signatureBusy, setSignatureBusy] = useState(false);
    const [signatureError, setSignatureError] = useState<string | null>(null);
    const [logoUrl, setLogoUrl] = useState(profile.logo_url);
    const [logoBusy, setLogoBusy] = useState(false);
    const [logoError, setLogoError] = useState<string | null>(null);

    const chooseLogo = async (file: File | undefined) => {
        setLogoError(null);

        if (!file) {
            return;
        }

        setLogoBusy(true);

        try {
            const picture = await uploadQuotationPicture(file);
            form.setData('logo_image_id', picture.id);
            setLogoUrl(picture.url);
        } catch (problem) {
            setLogoError(
                problem instanceof Error
                    ? problem.message
                    : 'The logo could not be uploaded.',
            );
        } finally {
            setLogoBusy(false);
        }
    };

    const chooseSignature = async (file: File | undefined) => {
        setSignatureError(null);

        if (!file) {
            return;
        }

        if (!SIGNATURE_TYPES.includes(file.type)) {
            setSignatureError('Choose a PNG, JPG or WebP picture.');

            return;
        }

        if (file.size > SIGNATURE_MAX_BYTES) {
            setSignatureError('The signature can be at most 1 MB.');

            return;
        }

        setSignatureBusy(true);

        try {
            const picture = await uploadQuotationPicture(file);
            form.setData('signature_image_id', picture.id);
            setSignatureUrl(picture.url);
        } catch (problem) {
            setSignatureError(
                problem instanceof Error
                    ? problem.message
                    : 'The picture could not be uploaded.',
            );
        } finally {
            setSignatureBusy(false);
        }
    };
    const errors = form.errors as Partial<Record<keyof FormValues, string>>;
    const filled = SUMMARY_TOTAL - missing.length;
    const critical = missing.filter((label) =>
        ['Company name', 'Your name', 'Email'].includes(label),
    );

    const submit = (event: FormEvent) => {
        event.preventDefault();
        setConfirming(true);
    };

    const save = () =>
        form.put('/sales-executive/quotation-profile', {
            preserveScroll: true,
            onSuccess: () => {
                setConfirming(false);
                setEditing(false);
            },
            onError: () => setConfirming(false),
        });

    const cancel = () => {
        form.setData(initial());
        setSignatureUrl(profile.signature_url);
        setSignatureError(null);
        setLogoUrl(profile.logo_url);
        setLogoError(null);
        form.clearErrors();
        setEditing(false);
    };

    const text = (
        key: Exclude<keyof FormValues, 'default_validity_days'>,
        label: string,
        props: {
            type?: string;
            placeholder?: string;
            maxLength: number;
            inherited?: string;
        },
    ) => (
        <div>
            <Label htmlFor={key} className="text-slate-700">
                {label}
            </Label>
            <Input
                id={key}
                type={props.type ?? 'text'}
                value={form.data[key]}
                maxLength={props.maxLength}
                placeholder={props.inherited || props.placeholder}
                disabled={!editing}
                onChange={(event) => form.setData(key, event.target.value)}
                aria-invalid={Boolean(errors[key])}
                className="mt-1 h-11 border-slate-300 bg-white text-slate-900 disabled:bg-slate-50 disabled:text-slate-600 disabled:opacity-100"
            />
            {props.inherited !== undefined && (
                <InheritedHint
                    own={String(form.data[key])}
                    inherited={props.inherited}
                />
            )}
            {errors[key] && (
                <p className="mt-1 text-sm text-red-600">{errors[key]}</p>
            )}
        </div>
    );

    const terms = (
        key:
            | 'default_payment_terms'
            | 'default_delivery_terms'
            | 'default_warranty_terms',
        label: string,
        presets: readonly string[],
    ) => (
        <div>
            <Label htmlFor={key} className="text-slate-700">
                {label}
            </Label>
            {editing && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                    {presets.map((preset) => (
                        <button
                            key={preset}
                            type="button"
                            aria-pressed={form.data[key].trim() === preset}
                            onClick={() => form.setData(key, preset)}
                            className={`rounded-full border px-2.5 py-0.5 text-xs ${form.data[key].trim() === preset ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-700'}`}
                        >
                            {preset}
                        </button>
                    ))}
                </div>
            )}
            <textarea
                id={key}
                rows={2}
                maxLength={2000}
                value={form.data[key]}
                disabled={!editing}
                onChange={(event) => form.setData(key, event.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30 disabled:bg-slate-50 disabled:text-slate-600"
            />
            {errors[key] && (
                <p className="mt-1 text-sm text-red-600">{errors[key]}</p>
            )}
        </div>
    );

    return (
        <>
            <Head title="Quotation profile" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Quotation profile"
                    description="What customers see in the From part of your quotations, and the terms new quotations start with. Your login (My Profile) is not changed here."
                />
                <SalesManageTabs />

                <form onSubmit={submit} className="flex flex-col gap-4">
                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h2 className="text-base font-semibold text-slate-900">
                                    {filled} of {SUMMARY_TOTAL} filled
                                </h2>
                                {missing.length > 0 ? (
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        {missing.map((label) => (
                                            <span
                                                key={label}
                                                className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800"
                                            >
                                                {label}
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="mt-1 text-sm text-emerald-700">
                                        Everything is filled in.
                                    </p>
                                )}
                            </div>
                            {abilities.update &&
                                (editing ? (
                                    <div className="flex gap-2">
                                        {saved && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                                                onClick={cancel}
                                            >
                                                Cancel
                                            </Button>
                                        )}
                                        <Button
                                            type="submit"
                                            disabled={form.processing}
                                            className="bg-blue-600 hover:bg-blue-700"
                                        >
                                            Save changes
                                        </Button>
                                    </div>
                                ) : (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                                        onClick={() => setEditing(true)}
                                    >
                                        <Pencil className="size-4" />
                                        Edit
                                    </Button>
                                ))}
                        </div>
                        {critical.length > 0 && (
                            <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                                {critical.join(', ')}{' '}
                                {critical.length === 1 ? 'is' : 'are'} missing,
                                so the From part of your quotations may print
                                blank.
                            </p>
                        )}
                        {!saved && (
                            <p className="mt-3 text-sm text-slate-500">
                                Filled in from your login and the company
                                settings. Check it and save.
                            </p>
                        )}
                    </section>

                    <div className="grid gap-4 lg:grid-cols-2">
                        <Card title="Salesman">
                            {text('display_name', 'Name on quotations', {
                                maxLength: 120,
                            })}
                            {text('designation', 'Designation', {
                                maxLength: 120,
                                placeholder: 'e.g. Sales Manager',
                            })}
                            {text('contact_email', 'Email', {
                                type: 'email',
                                maxLength: 190,
                            })}
                            {text('phone', 'Phone', {
                                type: 'tel',
                                maxLength: 30,
                                placeholder: '+91 98765 43210',
                            })}
                        </Card>

                        <Card
                            title="Company"
                            hint="Leave a field empty to use your department's company details. Anything you type here wins."
                        >
                            {text('company_name', 'Company name', {
                                maxLength: 160,
                                inherited: departmentCompany.company_name,
                            })}
                            {text('company_address', 'Address', {
                                maxLength: 500,
                                inherited: departmentCompany.company_address,
                            })}
                            {text('company_gst', 'GST number', {
                                maxLength: 30,
                                inherited: departmentCompany.company_gst,
                            })}
                            <div>
                                <Label
                                    htmlFor="company_state"
                                    className="text-slate-700"
                                >
                                    State
                                </Label>
                                <select
                                    id="company_state"
                                    value={form.data.company_state}
                                    disabled={!editing}
                                    onChange={(event) =>
                                        form.setData(
                                            'company_state',
                                            event.target.value,
                                        )
                                    }
                                    aria-invalid={Boolean(errors.company_state)}
                                    className="mt-1 h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30 disabled:bg-slate-50 disabled:text-slate-600"
                                >
                                    <option value="">
                                        {form.data.company_gst.trim() !== ''
                                            ? 'From your GST number'
                                            : departmentCompany.company_state_name
                                              ? `Department's state (${departmentCompany.company_state_name})`
                                              : 'Not set'}
                                    </option>
                                    {states.map((state) => (
                                        <option
                                            key={state.code}
                                            value={state.code}
                                        >
                                            {state.name}
                                        </option>
                                    ))}
                                </select>
                                <p className="mt-1 text-xs text-slate-500">
                                    Decides the GST: a customer in the same
                                    state gets CGST + SGST, any other customer
                                    gets IGST.
                                </p>
                                {errors.company_state && (
                                    <p className="mt-1 text-sm text-red-600">
                                        {errors.company_state}
                                    </p>
                                )}
                            </div>
                            {text('industry', 'Industry', {
                                maxLength: 80,
                                placeholder: 'e.g. Laser machines',
                            })}
                        </Card>
                    </div>

                    <Card
                        title="Default terms"
                        hint="New quotations start with these. Save as my default on the Create page changes them too."
                    >
                        {terms(
                            'default_payment_terms',
                            'Payment terms',
                            PAYMENT_PRESETS,
                        )}
                        {terms(
                            'default_delivery_terms',
                            'Delivery time',
                            DELIVERY_PRESETS,
                        )}
                        <div>
                            <Label
                                htmlFor="default_validity_days"
                                className="text-slate-700"
                            >
                                Quotation validity (days)
                            </Label>
                            <Input
                                id="default_validity_days"
                                type="number"
                                min={1}
                                max={maxValidityDays}
                                step={1}
                                value={form.data.default_validity_days}
                                disabled={!editing}
                                onChange={(event) =>
                                    form.setData(
                                        'default_validity_days',
                                        event.target.value === ''
                                            ? ''
                                            : Number(event.target.value),
                                    )
                                }
                                aria-invalid={Boolean(
                                    errors.default_validity_days,
                                )}
                                className="mt-1 h-11 w-40 border-slate-300 bg-white text-slate-900 disabled:bg-slate-50 disabled:text-slate-600 disabled:opacity-100"
                                placeholder="14"
                            />
                            {errors.default_validity_days && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.default_validity_days}
                                </p>
                            )}
                        </div>
                        {terms(
                            'default_warranty_terms',
                            'Warranty',
                            WARRANTY_PRESETS,
                        )}
                    </Card>

                    <Card
                        title="Logo on quotations"
                        hint="Printed at the top of your quotations. Leave it empty to use your department's logo."
                    >
                        <div className="flex flex-wrap items-center gap-4">
                            <div className="flex h-20 w-48 items-center justify-center rounded-lg border border-slate-200 bg-white p-2">
                                {(logoUrl ?? departmentLogoUrl) ? (
                                    <img
                                        src={logoUrl ?? departmentLogoUrl ?? ''}
                                        alt="Logo on your quotations"
                                        className="max-h-full max-w-full object-contain"
                                    />
                                ) : (
                                    <span className="text-xs text-slate-400">
                                        No logo
                                    </span>
                                )}
                            </div>
                            <p className="text-sm text-slate-600">
                                {logoUrl
                                    ? 'Your own logo.'
                                    : "Your department's logo."}
                            </p>
                            {editing && (
                                <div className="flex gap-2">
                                    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">
                                        <Upload className="size-4" />
                                        {logoBusy
                                            ? 'Uploading…'
                                            : 'Upload my logo'}
                                        <input
                                            type="file"
                                            accept="image/png,image/jpeg,image/webp"
                                            className="sr-only"
                                            disabled={logoBusy}
                                            onChange={(event) => {
                                                void chooseLogo(
                                                    event.target.files?.[0],
                                                );
                                                event.target.value = '';
                                            }}
                                        />
                                    </label>
                                    {logoUrl && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                                            onClick={() => {
                                                form.setData(
                                                    'logo_image_id',
                                                    '',
                                                );
                                                setLogoUrl(null);
                                            }}
                                        >
                                            <Trash2 className="size-4" />
                                            Use department logo
                                        </Button>
                                    )}
                                </div>
                            )}
                        </div>
                        {(logoError ?? errors.logo_image_id) && (
                            <p className="text-sm text-red-600">
                                {logoError ?? errors.logo_image_id}
                            </p>
                        )}
                    </Card>

                    <Card
                        title="Signature or stamp (optional)"
                        hint="Printed above your name in the signature block. Each quotation has a Print signature switch."
                    >
                        <div className="flex flex-wrap items-center gap-4">
                            {signatureUrl ? (
                                <img
                                    src={signatureUrl}
                                    alt="Your signature"
                                    className="h-16 max-w-[200px] rounded border border-slate-200 bg-white object-contain p-1"
                                />
                            ) : (
                                <span className="text-sm text-slate-500">
                                    No signature image: your name prints
                                    instead.
                                </span>
                            )}
                            {editing && (
                                <div className="flex gap-2">
                                    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">
                                        <Upload className="size-4" />
                                        {signatureBusy
                                            ? 'Uploading…'
                                            : 'Upload image'}
                                        <input
                                            type="file"
                                            accept="image/png,image/jpeg,image/webp"
                                            className="sr-only"
                                            disabled={signatureBusy}
                                            onChange={(event) => {
                                                void chooseSignature(
                                                    event.target.files?.[0],
                                                );
                                                event.target.value = '';
                                            }}
                                        />
                                    </label>
                                    {signatureUrl && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                                            onClick={() => {
                                                form.setData(
                                                    'signature_image_id',
                                                    '',
                                                );
                                                setSignatureUrl(null);
                                            }}
                                        >
                                            <Trash2 className="size-4" />
                                            Remove
                                        </Button>
                                    )}
                                </div>
                            )}
                        </div>
                        {(signatureError ?? errors.signature_image_id) && (
                            <p className="text-sm text-red-600">
                                {signatureError ?? errors.signature_image_id}
                            </p>
                        )}
                    </Card>
                </form>
            </div>

            <Dialog open={confirming} onOpenChange={setConfirming}>
                <DialogContent className="border-slate-200 bg-white text-slate-900">
                    <DialogHeader>
                        <DialogTitle>Save your quotation profile?</DialogTitle>
                        <DialogDescription className="text-slate-600">
                            New quotations will use these details. Quotations
                            you already made keep their own copy.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                            onClick={() => setConfirming(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={form.processing}
                            className="bg-blue-600 hover:bg-blue-700"
                            onClick={save}
                        >
                            {form.processing ? 'Saving…' : 'Save'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function Card({
    title,
    hint,
    children,
}: {
    title: string;
    hint?: string;
    children: ReactNode;
}) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {hint && <p className="text-sm text-slate-500">{hint}</p>}
            <div className="mt-4 grid gap-4">{children}</div>
        </section>
    );
}

/** Under a company field: what prints when it is left empty. */
function InheritedHint({ own, inherited }: { own: string; inherited: string }) {
    if (inherited.trim() === '') {
        return null;
    }

    return (
        <p className="mt-1 text-xs text-slate-500">
            {own.trim() === ''
                ? "Using your department's details."
                : `Your own value. The department's is: ${inherited}`}
        </p>
    );
}
