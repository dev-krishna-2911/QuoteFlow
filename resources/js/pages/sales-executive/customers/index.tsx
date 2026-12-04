import { Head, Link, router, useForm } from '@inertiajs/react';
import { Download, Pencil, Plus, Search, Upload, Users } from 'lucide-react';
import { useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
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
import { formatCurrency, formatDate } from '@/lib/format';

type Customer = {
    id: number;
    name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    quotations_count: number;
    total_value: number;
    last_activity: string | null;
};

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
    abilities,
}: {
    department: { id: number; name: string; code: string | null };
    customers: Paginated<Customer>;
    filters: { search: string };
    abilities: {
        create: boolean;
        update: boolean;
        import: boolean;
        export: boolean;
    };
}) {
    const [search, setSearch] = useState(filters.search);
    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<Customer | null>(null);
    const [importOpen, setImportOpen] = useState(false);

    const applySearch = () => {
        router.get(
            '/sales-executive/customers',
            { search },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const goToPage = (page: number) => {
        router.get(
            '/sales-executive/customers',
            { search, customer_page: page },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    return (
        <>
            <Head title="Customers" />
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
                                    New customer
                                </Button>
                            )}
                        </>
                    }
                />

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            All customers
                        </CardTitle>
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
                                    placeholder="Search name, email, phone or company"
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
                                        {},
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
                                title="No customers yet"
                                description={
                                    filters.search
                                        ? 'No customer matches this search in your department.'
                                        : 'Add a customer to start creating quotations for your department.'
                                }
                                action={
                                    abilities.create ? (
                                        <Button
                                            className="bg-blue-600 hover:bg-blue-700"
                                            onClick={() => setCreateOpen(true)}
                                        >
                                            <Plus className="size-4" />
                                            New customer
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[860px] text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-3 pr-3">Name</th>
                                            <th className="py-3 pr-3">
                                                Contact
                                            </th>
                                            <th className="py-3 pr-3">
                                                Company
                                            </th>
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
                                                <td className="py-3 pr-3 font-medium text-slate-900">
                                                    {customer.name}
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    <span className="block">
                                                        {customer.email ?? '—'}
                                                    </span>
                                                    <span className="block text-xs text-slate-400">
                                                        {customer.phone ?? ''}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    {customer.company ?? '—'}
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
                                                        <Button
                                                            asChild
                                                            variant="ghost"
                                                            size="sm"
                                                            className="text-slate-600"
                                                        >
                                                            <Link
                                                                href={`/sales-executive/quotations/create?customer=${customer.id}`}
                                                            >
                                                                Quote
                                                            </Link>
                                                        </Button>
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
        name: customer?.name ?? '',
        email: customer?.email ?? '',
        phone: customer?.phone ?? '',
        company: customer?.company ?? '',
    });

    const submit = () => {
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
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>
                        {customer ? 'Edit customer' : 'New customer'}
                    </DialogTitle>
                    <DialogDescription>
                        Customers are visible only inside your department.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-3">
                    <div>
                        <Label htmlFor="customer-name">Name</Label>
                        <Input
                            id="customer-name"
                            value={form.data.name}
                            onChange={(event) =>
                                form.setData('name', event.target.value)
                            }
                            className="mt-1 h-10 border-slate-300"
                            aria-invalid={Boolean(form.errors.name)}
                        />
                        {form.errors.name && (
                            <p className="mt-1 text-sm text-red-600">
                                {form.errors.name}
                            </p>
                        )}
                    </div>
                    <div>
                        <Label htmlFor="customer-email">Email</Label>
                        <Input
                            id="customer-email"
                            type="email"
                            value={form.data.email}
                            onChange={(event) =>
                                form.setData('email', event.target.value)
                            }
                            className="mt-1 h-10 border-slate-300"
                            aria-invalid={Boolean(form.errors.email)}
                        />
                        {form.errors.email && (
                            <p className="mt-1 text-sm text-red-600">
                                {form.errors.email}
                            </p>
                        )}
                    </div>
                    <div>
                        <Label htmlFor="customer-phone">Phone</Label>
                        <Input
                            id="customer-phone"
                            value={form.data.phone}
                            onChange={(event) =>
                                form.setData('phone', event.target.value)
                            }
                            className="mt-1 h-10 border-slate-300"
                        />
                    </div>
                    <div>
                        <Label htmlFor="customer-company">Company</Label>
                        <Input
                            id="customer-company"
                            value={form.data.company}
                            onChange={(event) =>
                                form.setData('company', event.target.value)
                            }
                            className="mt-1 h-10 border-slate-300"
                        />
                    </div>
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
                        disabled={form.processing}
                        onClick={submit}
                    >
                        {customer ? 'Save changes' : 'Create customer'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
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
