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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Profile fields "Edit for this quotation" may change (P3). */
export const FROM_FIELDS = [
    'display_name',
    'designation',
    'contact_email',
    'phone',
    'company_name',
    'company_gst',
    'company_address',
    'industry',
] as const;

export type FromField = (typeof FROM_FIELDS)[number];

export type FromFields = Record<FromField, string>;

const LABELS: Record<FromField, string> = {
    display_name: 'Name',
    designation: 'Designation',
    contact_email: 'Email',
    phone: 'Phone',
    company_name: 'Company name',
    company_gst: 'GST number',
    company_address: 'Company address',
    industry: 'Industry',
};

const MAX: Record<FromField, number> = {
    display_name: 120,
    designation: 120,
    contact_email: 190,
    phone: 30,
    company_name: 160,
    company_gst: 30,
    company_address: 500,
    industry: 80,
};

export function emptyFromFields(): FromFields {
    return Object.fromEntries(
        FROM_FIELDS.map((key) => [key, '']),
    ) as FromFields;
}

/** The same checks the server runs, so a mistake shows before saving. */
function problems(values: FromFields): Partial<Record<FromField, string>> {
    const found: Partial<Record<FromField, string>> = {};
    const email = values.contact_email.trim();

    if (email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        found.contact_email = 'Enter a valid email address.';
    }

    if (!/^[0-9+()\-\s.]*$/.test(values.phone)) {
        found.phone = 'Use digits, spaces and + ( ) - . only.';
    }

    return found;
}

/**
 * "Edit for this quotation" (P3 From details): changes the profile fields on
 * this quotation only. The quotation profile itself is not changed.
 */
export function FromDetailsDialog({
    open,
    onOpenChange,
    initial,
    editedHere,
    onSave,
    onReset,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initial: FromFields;
    editedHere: boolean;
    onSave: (values: FromFields) => void;
    onReset: () => void;
}) {
    const [values, setValues] = useState<FromFields>(initial);
    const [tried, setTried] = useState(false);
    const errors = problems(values);
    const blocked = Object.keys(errors).length > 0;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="bg-white text-slate-900 sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Edit for this quotation</DialogTitle>
                    <DialogDescription className="text-slate-600">
                        These details print on this quotation only. Your
                        quotation profile stays as it is.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-3 sm:grid-cols-2">
                    {FROM_FIELDS.map((key) => (
                        <div
                            key={key}
                            className={
                                key === 'company_address'
                                    ? 'grid gap-1.5 sm:col-span-2'
                                    : 'grid gap-1.5'
                            }
                        >
                            <Label htmlFor={`from-${key}`}>{LABELS[key]}</Label>
                            {key === 'company_address' ? (
                                <textarea
                                    id={`from-${key}`}
                                    rows={3}
                                    maxLength={MAX[key]}
                                    value={values[key]}
                                    onChange={(event) =>
                                        setValues({
                                            ...values,
                                            [key]: event.target.value,
                                        })
                                    }
                                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
                                />
                            ) : (
                                <Input
                                    id={`from-${key}`}
                                    type={
                                        key === 'contact_email'
                                            ? 'email'
                                            : 'text'
                                    }
                                    maxLength={MAX[key]}
                                    value={values[key]}
                                    onChange={(event) =>
                                        setValues({
                                            ...values,
                                            [key]: event.target.value,
                                        })
                                    }
                                    className="bg-white text-slate-900"
                                    aria-invalid={
                                        tried && errors[key] !== undefined
                                    }
                                />
                            )}
                            {tried && errors[key] && (
                                <p className="text-xs text-red-600">
                                    {errors[key]}
                                </p>
                            )}
                        </div>
                    ))}
                </div>

                <DialogFooter className="gap-2 sm:justify-between">
                    {editedHere ? (
                        <Button
                            type="button"
                            variant="ghost"
                            className="text-slate-700"
                            onClick={onReset}
                        >
                            Use my profile again
                        </Button>
                    ) : (
                        <span />
                    )}
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="bg-white text-slate-900"
                            onClick={() => onOpenChange(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            className="bg-blue-600 text-white hover:bg-blue-700"
                            type="button"
                            onClick={() => {
                                setTried(true);

                                if (!blocked) {
                                    onSave(values);
                                }
                            }}
                        >
                            Use for this quotation
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
