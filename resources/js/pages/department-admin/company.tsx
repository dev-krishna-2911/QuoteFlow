import { Head, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { QuotationLogoCard } from '@/components/department-admin/quotation-logo-card';
import Heading from '@/components/heading';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type CompanyValues = {
    company_name: string;
    company_address: string;
    company_gst: string;
    company_state: string;
};

type StateOption = { code: string; name: string };

/** The first 2 digits of a GSTIN are the state code. */
function stateFromGstin(gstin: string, states: StateOption[]) {
    const match = /^(\d{2})[A-Z0-9]{13}$/i.exec(gstin.trim());

    return match ? states.find((state) => state.code === match[1]) : undefined;
}

/**
 * Department Admin → Company details: the logo, name, address, GST number and
 * state printed on this department's quotations. The state decides whether a
 * new quotation shows CGST + SGST (same state) or IGST (any other state).
 */
export default function DepartmentAdminCompany({
    department,
    company,
    fallback,
    effectiveState,
    states,
    logo,
}: {
    department: { name: string };
    company: CompanyValues;
    fallback: { company_name: string; company_address: string };
    effectiveState: StateOption | null;
    states: StateOption[];
    logo: { url: string | null; own: boolean };
}) {
    const form = useForm<CompanyValues>(company);
    const errors = form.errors as Partial<Record<keyof CompanyValues, string>>;
    const gstState = stateFromGstin(form.data.company_gst, states);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.put('/department-admin/company', { preserveScroll: true });
    };

    const field = (
        key: 'company_name' | 'company_address' | 'company_gst',
        label: string,
        props: { maxLength: number; placeholder?: string; hint?: string },
    ) => (
        <div>
            <Label htmlFor={key} className="text-slate-700">
                {label}
            </Label>
            <Input
                id={key}
                value={form.data[key]}
                maxLength={props.maxLength}
                placeholder={props.placeholder}
                onChange={(event) => form.setData(key, event.target.value)}
                aria-invalid={Boolean(errors[key])}
                className="mt-1 h-11 border-slate-300 bg-white text-slate-900"
            />
            {props.hint && (
                <p className="mt-1 text-xs text-slate-500">{props.hint}</p>
            )}
            {errors[key] && (
                <p className="mt-1 text-sm text-red-600">{errors[key]}</p>
            )}
        </div>
    );

    return (
        <>
            <Head title="Company details" />
            <div className="flex h-full flex-1 flex-col gap-6 rounded-xl p-4">
                <Heading
                    title="Company details"
                    description={`What ${department.name} quotations print in the From part. Sales executives can still type their own values on their Quotation profile.`}
                />
                <QuotationLogoCard logo={logo} />
                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Company and GST
                        </CardTitle>
                        <CardDescription>
                            The state decides the GST on new quotations: a
                            customer in the same state gets CGST + SGST, a
                            customer in another state or abroad gets IGST.
                            Quotations already made do not change.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form
                            onSubmit={submit}
                            className="grid gap-4 md:grid-cols-2"
                        >
                            {field('company_name', 'Company name', {
                                maxLength: 160,
                                placeholder: fallback.company_name,
                                hint: form.data.company_name.trim()
                                    ? undefined
                                    : 'Empty: the platform company name is used.',
                            })}
                            {field('company_gst', 'GST number', {
                                maxLength: 30,
                                placeholder: '24ABCDE1234F1Z5',
                                hint: gstState
                                    ? `This number is from ${gstState.name}.`
                                    : undefined,
                            })}
                            <div className="md:col-span-2">
                                {field('company_address', 'Address', {
                                    maxLength: 500,
                                    placeholder: fallback.company_address,
                                })}
                            </div>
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
                                    onChange={(event) =>
                                        form.setData(
                                            'company_state',
                                            event.target.value,
                                        )
                                    }
                                    aria-invalid={Boolean(errors.company_state)}
                                    className="mt-1 h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
                                >
                                    <option value="">
                                        {gstState
                                            ? `From the GST number (${gstState.name})`
                                            : 'Choose a state'}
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
                                {errors.company_state && (
                                    <p className="mt-1 text-sm text-red-600">
                                        {errors.company_state}
                                    </p>
                                )}
                            </div>
                            <div className="flex items-end">
                                <p className="text-sm text-slate-600">
                                    {effectiveState
                                        ? `Quotations now use ${effectiveState.name}.`
                                        : 'No state yet: GST cannot be split automatically.'}
                                </p>
                            </div>
                            <div className="flex justify-end md:col-span-2">
                                <Button
                                    type="submit"
                                    disabled={form.processing}
                                    className="bg-blue-600 hover:bg-blue-700"
                                >
                                    Save company details
                                </Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
