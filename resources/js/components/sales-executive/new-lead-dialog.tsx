import { useForm } from '@inertiajs/react';
import { Loader2, Search, UserCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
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
import { requirementChips } from '@/lib/leads';
import type { LeadOptions } from '@/lib/leads';
import { readCustomerMessage } from '@/lib/quotation-requirement';

type FoundCustomer = {
    id: number;
    name: string;
    company: string | null;
    phone: string | null;
    email: string | null;
};

const labelClass = 'text-sm font-medium text-slate-700';
const inputClass = 'mt-1 h-10 border-slate-300 bg-white text-slate-900';
const selectClass =
    'mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900';
const digits = (value: string | null | undefined) =>
    String(value ?? '').replace(/\D/g, '');

/**
 * New lead (P9): a saved customer, or a typed one (a saved customer with the
 * same phone is offered instead of a duplicate), the requirement, source,
 * priority, owner and an optional next follow-up.
 */
export function NewLeadDialog({
    open,
    onOpenChange,
    options,
    me,
    canCreateCustomer,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    options: LeadOptions;
    me: number;
    canCreateCustomer: boolean;
}) {
    const form = useForm({
        customer_id: '' as number | '',
        customer_name: '',
        customer_phone: '',
        customer_company: '',
        customer_email: '',
        requirement: '',
        source: 'phone',
        priority: 'normal',
        assigned_to: me as number | '',
        next_follow_up_at: '',
    });
    const [picked, setPicked] = useState<FoundCustomer | null>(null);
    const [term, setTerm] = useState('');
    const [found, setFound] = useState<FoundCustomer[]>([]);
    const [chips, setChips] = useState<string[] | null>(null);
    const [reading, setReading] = useState(false);

    useEffect(() => {
        if (!open) {
            form.reset();
            form.clearErrors();
            setPicked(null);
            setFound([]);
            setChips(null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    // Saved customers matching what is typed (name, company or phone).
    useEffect(() => {
        if (picked || term.trim().length < 3) {
            setFound([]);

            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            const params = new URLSearchParams({
                search: term.trim(),
                per_page: '5',
            });
            void fetch(`/sales-executive/customers/search?${params}`, {
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
                signal: controller.signal,
            })
                .then((response) => (response.ok ? response.json() : null))
                .then((body: { data: FoundCustomer[] } | null) =>
                    setFound(body?.data ?? []),
                )
                .catch(() => undefined);
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [term, picked]);

    const typedPhone = digits(form.data.customer_phone);
    const samePhone =
        typedPhone.length >= 7
            ? found.find((customer) => digits(customer.phone) === typedPhone)
            : undefined;

    const pick = (customer: FoundCustomer) => {
        setPicked(customer);
        form.setData((data) => ({ ...data, customer_id: customer.id }));
        setFound([]);
    };

    const findFields = async () => {
        setReading(true);

        try {
            const result = await readCustomerMessage(form.data.requirement);
            setChips(requirementChips(result.points));
        } catch {
            setChips([]);
        } finally {
            setReading(false);
        }
    };

    const submit = () => {
        form.transform((data) =>
            data.customer_id === ''
                ? { ...data, customer_id: null }
                : {
                      ...data,
                      customer_name: '',
                      customer_phone: '',
                      customer_company: '',
                      customer_email: '',
                  },
        );
        form.post('/sales-executive/leads', {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    const typed = (
        field:
            | 'customer_name'
            | 'customer_phone'
            | 'customer_company'
            | 'customer_email',
        value: string,
    ) => {
        form.setData(field, value);

        if (field !== 'customer_email') {
            setTerm(value);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90svh] max-w-2xl overflow-y-auto border-slate-200 bg-white text-slate-900">
                <DialogHeader>
                    <DialogTitle>New lead</DialogTitle>
                    <DialogDescription className="text-slate-600">
                        What a customer asked for. Leads are visible to the
                        whole department.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <fieldset className="rounded-xl border border-slate-200 p-3">
                        <legend className="px-1 text-sm font-semibold text-slate-800">
                            Customer
                        </legend>
                        {picked ? (
                            <div className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 p-3 text-sm">
                                <div>
                                    <p className="font-semibold text-slate-900">
                                        {picked.company || picked.name}
                                    </p>
                                    <p className="text-slate-600">
                                        {[
                                            picked.company ? picked.name : '',
                                            picked.phone,
                                            picked.email,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                    onClick={() => {
                                        setPicked(null);
                                        form.setData('customer_id', '');
                                    }}
                                >
                                    Change
                                </Button>
                            </div>
                        ) : (
                            <>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <label className={labelClass}>
                                        Name *
                                        <Input
                                            value={form.data.customer_name}
                                            onChange={(event) =>
                                                typed(
                                                    'customer_name',
                                                    event.target.value,
                                                )
                                            }
                                            className={inputClass}
                                        />
                                    </label>
                                    <label className={labelClass}>
                                        Phone *
                                        <Input
                                            value={form.data.customer_phone}
                                            onChange={(event) =>
                                                typed(
                                                    'customer_phone',
                                                    event.target.value,
                                                )
                                            }
                                            className={inputClass}
                                        />
                                    </label>
                                    <label className={labelClass}>
                                        Company
                                        <Input
                                            value={form.data.customer_company}
                                            onChange={(event) =>
                                                typed(
                                                    'customer_company',
                                                    event.target.value,
                                                )
                                            }
                                            className={inputClass}
                                        />
                                    </label>
                                    <label className={labelClass}>
                                        Email
                                        <Input
                                            type="email"
                                            value={form.data.customer_email}
                                            onChange={(event) =>
                                                typed(
                                                    'customer_email',
                                                    event.target.value,
                                                )
                                            }
                                            className={inputClass}
                                        />
                                    </label>
                                </div>
                                {samePhone && (
                                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
                                        <span>
                                            This phone belongs to{' '}
                                            <strong>{samePhone.name}</strong>.
                                        </span>
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="bg-blue-600 text-white hover:bg-blue-700"
                                            onClick={() => pick(samePhone)}
                                        >
                                            <UserCheck className="size-4" />
                                            Use {samePhone.name}
                                        </Button>
                                    </div>
                                )}
                                {found.length > 0 && !samePhone && (
                                    <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                                        {found.map((customer) => (
                                            <li key={customer.id}>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        pick(customer)
                                                    }
                                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-800 hover:bg-slate-50"
                                                >
                                                    <Search className="size-3.5 text-slate-400" />
                                                    <span className="font-medium">
                                                        {customer.company ||
                                                            customer.name}
                                                    </span>
                                                    <span className="text-slate-500">
                                                        {[
                                                            customer.company
                                                                ? customer.name
                                                                : '',
                                                            customer.phone,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' · ')}
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {!canCreateCustomer && (
                                    <p className="mt-2 text-xs text-slate-500">
                                        You may not add customers: choose a
                                        saved one from the matches.
                                    </p>
                                )}
                            </>
                        )}
                        {[
                            form.errors.customer_id,
                            form.errors.customer_name,
                            form.errors.customer_phone,
                            form.errors.customer_email,
                        ]
                            .filter(Boolean)
                            .map((error) => (
                                <p
                                    key={error}
                                    className="mt-2 text-sm text-red-600"
                                >
                                    {error}
                                </p>
                            ))}
                    </fieldset>

                    <div>
                        <label
                            htmlFor="lead-requirement"
                            className={labelClass}
                        >
                            Requirement *
                        </label>
                        <textarea
                            id="lead-requirement"
                            rows={4}
                            maxLength={4000}
                            value={form.data.requirement}
                            onChange={(event) => {
                                form.setData('requirement', event.target.value);
                                setChips(null);
                            }}
                            placeholder="Customer needs a 5 kW laser machine that cuts 5 mm mild steel"
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
                        />
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 border-slate-300 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50"
                                disabled={
                                    reading ||
                                    form.data.requirement.trim().length < 3
                                }
                                onClick={() => void findFields()}
                            >
                                {reading && (
                                    <Loader2 className="size-3.5 animate-spin" />
                                )}
                                Find fields in the text
                            </Button>
                            {chips?.length === 0 && (
                                <span className="text-xs text-slate-500">
                                    Nothing recognised; the text is kept as
                                    written.
                                </span>
                            )}
                            {chips?.map((chip) => (
                                <span
                                    key={chip}
                                    className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800"
                                >
                                    {chip}
                                </span>
                            ))}
                        </div>
                        {form.errors.requirement && (
                            <p className="mt-1 text-sm text-red-600">
                                {form.errors.requirement}
                            </p>
                        )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className={labelClass}>
                            Source *
                            <select
                                value={form.data.source}
                                onChange={(event) =>
                                    form.setData('source', event.target.value)
                                }
                                className={selectClass}
                            >
                                {Object.entries(options.sources).map(
                                    ([value, label]) => (
                                        <option key={value} value={value}>
                                            {label}
                                        </option>
                                    ),
                                )}
                            </select>
                        </label>
                        <label className={labelClass}>
                            Priority
                            <select
                                value={form.data.priority}
                                onChange={(event) =>
                                    form.setData('priority', event.target.value)
                                }
                                className={selectClass}
                            >
                                {Object.entries(options.priorities).map(
                                    ([value, label]) => (
                                        <option key={value} value={value}>
                                            {label}
                                        </option>
                                    ),
                                )}
                            </select>
                        </label>
                        <label className={labelClass}>
                            Salesman
                            <select
                                value={form.data.assigned_to}
                                onChange={(event) =>
                                    form.setData(
                                        'assigned_to',
                                        Number(event.target.value),
                                    )
                                }
                                className={selectClass}
                            >
                                {options.owners.map((owner) => (
                                    <option key={owner.id} value={owner.id}>
                                        {owner.name}
                                        {owner.id === me ? ' (me)' : ''}
                                    </option>
                                ))}
                            </select>
                            {form.errors.assigned_to && (
                                <span className="mt-1 block text-sm text-red-600">
                                    {form.errors.assigned_to}
                                </span>
                            )}
                        </label>
                        <label className={labelClass}>
                            Next follow-up
                            <Input
                                type="date"
                                value={form.data.next_follow_up_at}
                                onChange={(event) =>
                                    form.setData(
                                        'next_follow_up_at',
                                        event.target.value,
                                    )
                                }
                                className={inputClass}
                            />
                            {form.errors.next_follow_up_at && (
                                <span className="mt-1 block text-sm text-red-600">
                                    {form.errors.next_follow_up_at}
                                </span>
                            )}
                        </label>
                    </div>
                </div>

                <DialogFooter className="gap-2">
                    <Button
                        type="button"
                        variant="ghost"
                        className="text-slate-600"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        disabled={form.processing}
                        className="bg-blue-600 text-white hover:bg-blue-700"
                        onClick={submit}
                    >
                        {form.processing && (
                            <Loader2 className="size-4 animate-spin" />
                        )}
                        Save lead
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
