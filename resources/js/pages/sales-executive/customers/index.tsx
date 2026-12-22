import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    Archive,
    ArchiveRestore,
    Download,
    FilePlus2,
    Pencil,
    Plus,
    Search,
    Upload,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { SalesPagination } from '@/components/sales-executive/pagination';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
    STATE_LIST_ID,
    StateSuggestions,
} from '@/components/sales-executive/state-suggestions';
import { formatCurrency, formatDate } from '@/lib/format';
import type { StateOption } from '@/lib/gst';

type Customer = {
    id: number;
    name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    billing_address: string | null;
    city: string | null;
    state: string | null;
    tax_number: string | null;
    notes: string | null;
    archived: boolean;
    quotations_count: number;
    total_value: number;
    last_activity: string | null;
};

type StatusFilter = 'active' | 'archived' | 'all';

type Paginated<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
};

export default function CustomersIndex({
    department,
    customers,
    filters,
    counts,
    abilities,
    states,
}: {
    department: { id: number; name: string; code: string | null };
    states: StateOption[];
    customers: Paginated<Customer>;
    filters: { search: string; status: StatusFilter };
    counts: { active: number; archived: number };
    abilities: {
        create: boolean;
        update: boolean;
        import: boolean;
        export: boolean;
        quote: boolean;
    };
}) {
    const [search, setSearch] = useState(filters.search);
    const status = filters.status;
    const setStatus = (next: StatusFilter) =>
        router.get(
            '/sales-executive/customers',
            { search, status: next },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    const archive = (customer: Customer) => {
        if (
            window.confirm(
                `Archive ${customer.name}? Archived customers are hidden from search. Old quotations keep their own copy.`,
            )
        ) {
            router.post(
                `/sales-executive/customers/${customer.id}/archive`,
                {},
                { preserveScroll: true },
            );
        }
    };
    const restore = (customer: Customer) =>
        router.post(
            `/sales-executive/customers/${customer.id}/restore`,
            {},
            {
                preserveScroll: true,
                onError: (errors) =>
                    window.alert(
                        errors.restore ?? 'The customer was not restored.',
                    ),
            },
        );
    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<Customer | null>(null);
    const [importOpen, setImportOpen] = useState(false);

    const applySearch = () => {
        router.get(
            '/sales-executive/customers',
            { search, status },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const goToPage = (page: number) => {
        router.get(
            '/sales-executive/customers',
            { search, status, customer_page: page },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    return (
        <>
            <Head title="Customers" />
            <StateSuggestions states={states} />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Customers"
                    description={`${department.name} customer directory with quotation history`}
                    actions={
                        <>
                            {abilities.export && (
                                <Button
                                    asChild
                                    variant="outline"
                                    className="h-10 border-slate-300"
                                >
                                    <a href="/sales-executive/customers/export">
                                        <Download className="size-4" />
                                        Export CSV
                                    </a>
                                </Button>
                            )}
                            {abilities.import && (
                                <Button
                                    variant="outline"
                                    className="h-10 border-slate-300"
                                    onClick={() => setImportOpen(true)}
                                >
                                    <Upload className="size-4" />
                                    Import CSV
                                </Button>
                            )}
                            {abilities.create && (
                                <Button
                                    className="h-10 bg-blue-600 hover:bg-blue-700"
                                    onClick={() => setCreateOpen(true)}
                                >
                                    <Plus className="size-4" />
                                    Add customer
                                </Button>
                            )}
                        </>
                    }
                />

                <SalesManageTabs />

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <CardTitle className="text-base text-slate-900">
                                Customers
                            </CardTitle>
                            <div
                                role="group"
                                aria-label="Show customers"
                                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                            >
                                {(
                                    [
                                        ['active', `Active (${counts.active})`],
                                        [
                                            'archived',
                                            `Archived (${counts.archived})`,
                                        ],
                                        ['all', 'All'],
                                    ] as [StatusFilter, string][]
                                ).map(([value, label]) => (
                                    <button
                                        key={value}
                                        type="button"
                                        aria-pressed={status === value}
                                        onClick={() => setStatus(value)}
                                        className={`rounded-md px-3 py-1.5 text-sm font-medium ${status === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <form
                            className="flex flex-wrap gap-2 pt-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                applySearch();
                            }}
                        >
                            <div className="relative min-w-[240px] flex-1">
                                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    placeholder="Search name, company, phone, email or city"
                                    className="h-10 border-slate-300 pl-9"
                                    aria-label="Search customers"
                                />
                            </div>
                            <Button
                                type="submit"
                                className="h-10 bg-blue-600 hover:bg-blue-700"
                            >
                                Search
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-10 border-slate-300"
                                onClick={() => {
                                    setSearch('');
                                    router.get(
                                        '/sales-executive/customers',
                                        { status },
                                        {
                                            preserveState: true,
                                            preserveScroll: true,
                                            replace: true,
                                        },
                                    );
                                }}
                            >
                                Reset
                            </Button>
                        </form>
                    </CardHeader>
                    <CardContent>
                        {customers.data.length === 0 ? (
                            <SalesEmptyState
                                icon={Users}
                                title={
                                    status === 'archived'
                                        ? 'No archived customers'
                                        : 'No customers yet'
                                }
                                description={
                                    filters.search
                                        ? 'No customer matches this search in your department.'
                                        : status === 'archived'
                                          ? 'Archived customers show here and can be restored.'
                                          : 'Add a customer to start creating quotations for your department.'
                                }
                                action={
                                    abilities.create ? (
                                        <Button
                                            className="bg-blue-600 hover:bg-blue-700"
                                            onClick={() => setCreateOpen(true)}
                                        >
                                            <Plus className="size-4" />
                                            Add customer
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[1080px] text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-3 pr-3">
                                                Customer
                                            </th>
                                            <th className="py-3 pr-3">Phone</th>
                                            <th className="py-3 pr-3">Email</th>
                                            <th className="py-3 pr-3">
                                                Location / GST
                                            </th>
                                            <th className="py-3 pr-3">Notes</th>
                                            <th className="py-3 pr-3 text-right">
                                                Quotations
                                            </th>
                                            <th className="py-3 pr-3 text-right">
                                                Total value
                                            </th>
                                            <th className="py-3 pr-3">
                                                Last activity
                                            </th>
                                            <th className="py-3 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {customers.data.map((customer) => (
                                            <tr
                                                key={customer.id}
                                                className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                                            >
                                                <td className="py-3 pr-3">
                                                    <span className="block font-medium text-slate-900">
                                                        {customer.name}
                                                        {customer.archived && (
                                                            <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                                                Archived
                                                            </span>
                                                        )}
                                                    </span>
                                                    <span className="block text-xs text-slate-500">
                                                        {customer.company ?? ''}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-3 whitespace-nowrap text-slate-700">
                                                    {customer.phone ?? '—'}
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    {customer.email ?? (
                                                        <span className="text-slate-400">
                                                            No email
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    <span className="block">
                                                        {[
                                                            customer.city,
                                                            customer.state,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(', ') || '—'}
                                                    </span>
                                                    {customer.tax_number && (
                                                        <span className="block text-xs text-slate-400">
                                                            GST{' '}
                                                            {
                                                                customer.tax_number
                                                            }
                                                        </span>
                                                    )}
                                                </td>
                                                <td
                                                    className="max-w-[200px] truncate py-3 pr-3 text-slate-600"
                                                    title={customer.notes ?? ''}
                                                >
                                                    {customer.notes ?? '—'}
                                                </td>
                                                <td className="py-3 pr-3 text-right text-slate-600">
                                                    {customer.quotations_count}
                                                </td>
                                                <td className="py-3 pr-3 text-right font-medium text-slate-900">
                                                    {formatCurrency(
                                                        customer.total_value,
                                                    )}
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    {formatDate(
                                                        customer.last_activity,
                                                    )}
                                                </td>
                                                <td className="py-3 text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        {abilities.quote &&
                                                            !customer.archived && (
                                                                <Button
                                                                    asChild
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className="text-slate-600"
                                                                >
                                                                    <Link
                                                                        href={`/sales-executive/quotations/create?customer=${customer.id}`}
                                                                        title={`New quotation for ${customer.name}`}
                                                                        aria-label={`New quotation for ${customer.name}`}
                                                                    >
                                                                        <FilePlus2 className="size-3.5" />
                                                                        New
                                                                        quotation
                                                                    </Link>
                                                                </Button>
                                                            )}
                                                        {abilities.update && (
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="text-slate-600"
                                                                onClick={() =>
                                                                    setEditing(
                                                                        customer,
                                                                    )
                                                                }
                                                            >
                                                                <Pencil className="size-3.5" />
                                                                Edit
                                                            </Button>
                                                        )}
                                                        {abilities.update &&
                                                            (customer.archived ? (
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className="text-blue-700"
                                                                    onClick={() =>
                                                                        restore(
                                                                            customer,
                                                                        )
                                                                    }
                                                                >
                                                                    <ArchiveRestore className="size-3.5" />
                                                                    Restore
                                                                </Button>
                                                            ) : (
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className="text-slate-500"
                                                                    onClick={() =>
                                                                        archive(
                                                                            customer,
                                                                        )
                                                                    }
                                                                >
                                                                    <Archive className="size-3.5" />
                                                                    Archive
                                                                </Button>
                                                            ))}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="mt-4">
                            <SalesPagination
                                page={customers.current_page}
                                lastPage={customers.last_page}
                                total={customers.total}
                                onPageChange={goToPage}
                            />
                        </div>
                    </CardContent>
                </Card>
            </div>

            <CustomerFormDialog
                key={`create-${String(createOpen)}`}
                open={createOpen}
                onOpenChange={setCreateOpen}
                customer={null}
            />
            <CustomerFormDialog
                key={`edit-${editing?.id ?? 'none'}`}
                open={editing !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setEditing(null);
                    }
                }}
                customer={editing}
            />
            <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
        </>
    );
}

function CustomerFormDialog({
    open,
    onOpenChange,
    customer,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    customer: Customer | null;
}) {
    const form = useForm({
        directory: true,
        name: customer?.name ?? '',
        phone: customer?.phone ?? '',
        company: customer?.company ?? '',
        email: customer?.email ?? '',
        billing_address: customer?.billing_address ?? '',
        city: customer?.city ?? '',
        state: customer?.state ?? '',
        tax_number: customer?.tax_number ?? '',
        notes: customer?.notes ?? '',
    });

    const submit = () => {
        if (
            customer &&
            !window.confirm(
                'New quotations will use the new details. Existing quotations keep their own copy.',
            )
        ) {
            return;
        }

        const options = {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onOpenChange(false);
            },
        };

        if (customer) {
            form.put(`/sales-executive/customers/${customer.id}`, options);
        } else {
            form.post('/sales-executive/customers', options);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="bg-white text-slate-900 sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="text-slate-900">
                        {customer ? 'Edit customer' : 'Add customer'}
                    </DialogTitle>
                    <DialogDescription className="text-slate-500">
                        Shared by your department and picked on every quotation.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid max-h-[60vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                    <CustomerField
                        form={form}
                        name="name"
                        label="Customer name *"
                    />
                    <CustomerField form={form} name="phone" label="Phone *" />
                    <CustomerField form={form} name="company" label="Company" />
                    <CustomerField
                        form={form}
                        name="email"
                        label="Email"
                        type="email"
                    />
                    <div className="sm:col-span-2">
                        <CustomerField
                            form={form}
                            name="billing_address"
                            label="Address"
                        />
                    </div>
                    <CustomerField form={form} name="city" label="City" />
                    <CustomerField
                        form={form}
                        name="state"
                        label="State"
                        list={STATE_LIST_ID}
                    />
                    <CustomerField
                        form={form}
                        name="tax_number"
                        label="GST number"
                    />
                    <div className="sm:col-span-2">
                        <Label
                            htmlFor="customer-notes"
                            className="text-slate-700"
                        >
                            Notes
                        </Label>
                        <textarea
                            id="customer-notes"
                            rows={3}
                            maxLength={2000}
                            value={form.data.notes}
                            onChange={(event) =>
                                form.setData('notes', event.target.value)
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
                        />
                        {form.errors.notes && (
                            <p className="mt-1 text-sm text-red-600">
                                {form.errors.notes}
                            </p>
                        )}
                    </div>
                </div>
                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        className="border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="bg-blue-600 hover:bg-blue-700"
                        disabled={form.processing}
                        onClick={submit}
                    >
                        {customer ? 'Save changes' : 'Add customer'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

type CustomerFieldName =
    | 'name'
    | 'phone'
    | 'company'
    | 'email'
    | 'billing_address'
    | 'city'
    | 'state'
    | 'tax_number';

function CustomerField({
    form,
    name,
    label,
    type = 'text',
    list,
}: {
    form: {
        data: Record<CustomerFieldName, string>;
        errors: Partial<Record<string, string>>;
        setData: (key: CustomerFieldName, value: string) => void;
    };
    name: CustomerFieldName;
    label: string;
    type?: string;
    /** A datalist of suggestions (the Indian states). */
    list?: string;
}) {
    const id = `customer-${name}`;
    const error = form.errors[name];

    return (
        <div>
            <Label htmlFor={id} className="text-slate-700">
                {label}
            </Label>
            <Input
                id={id}
                type={type}
                list={list}
                autoComplete={list ? 'off' : undefined}
                value={form.data[name]}
                onChange={(event) => form.setData(name, event.target.value)}
                className="mt-1 h-10 border-slate-300 bg-white text-slate-900"
                aria-invalid={Boolean(error)}
            />
            {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
        </div>
    );
}

function ImportDialog({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const form = useForm<{ csv: File | null }>({ csv: null });

    const submit = () => {
        form.post('/sales-executive/customers/import', {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onOpenChange(false);
            },
        });
    };

    const error = form.errors.csv;
    const errors = Array.isArray(error) ? error : error ? [error] : [];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Import customers from CSV</DialogTitle>
                    <DialogDescription>
                        Header row must include <code>name</code>; optional
                        columns: email, phone, company. Maximum 1000 rows.
                    </DialogDescription>
                </DialogHeader>
                <div>
                    <Label htmlFor="customer-csv">CSV file</Label>
                    <Input
                        id="customer-csv"
                        type="file"
                        accept=".csv,text/csv"
                        onChange={(event) =>
                            form.setData('csv', event.target.files?.[0] ?? null)
                        }
                        className="mt-1 h-10 border-slate-300"
                    />
                    {errors.length > 0 && (
                        <ul className="mt-2 space-y-1 text-sm text-red-600">
                            {errors.map((message) => (
                                <li key={message}>{message}</li>
                            ))}
                        </ul>
                    )}
                </div>
                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        className="border-slate-300"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        className="bg-blue-600 hover:bg-blue-700"
                        disabled={form.processing || !form.data.csv}
                        onClick={submit}
                    >
                        Import
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
