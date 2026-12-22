import { Head, router } from '@inertiajs/react';
import { Package, Search } from 'lucide-react';
import { useState } from 'react';
import { SalesEmptyState } from '@/components/sales-executive/empty-state';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { SalesPageHeading } from '@/components/sales-executive/page-heading';
import { SalesPagination } from '@/components/sales-executive/pagination';
import { SalesStatusBadge } from '@/components/sales-executive/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatCurrency } from '@/lib/format';
import { gstSplitText } from '@/lib/gst';

type Product = {
    id: number;
    name: string;
    sku: string | null;
    description: string | null;
    unit_price: number;
    tax_rate: number;
    status: string;
    updated_at: string | null;
};

type Paginated<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
};

export default function ProductsIndex({
    department,
    products,
    filters,
    canManagePricing,
}: {
    department: { id: number; name: string; code: string | null };
    products: Paginated<Product>;
    filters: { search: string; status: string };
    canManagePricing: boolean;
}) {
    const [search, setSearch] = useState(filters.search);
    const [status, setStatus] = useState(filters.status);

    const applyFilters = (overrides: Record<string, string> = {}) => {
        router.get(
            '/sales-executive/products',
            { search, status, ...overrides },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const goToPage = (page: number) => {
        router.get(
            '/sales-executive/products',
            { search, status, product_page: page },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    return (
        <>
            <Head title="Products & Services" />
            <div className="flex flex-col gap-6">
                <SalesPageHeading
                    title="Products & Services"
                    description={`${department.name} catalog used when building quotations`}
                />

                <SalesManageTabs />

                <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
                    {canManagePricing
                        ? 'You can maintain catalog pricing for this department.'
                        : 'This catalog is read-only for your role. Prices and tax rates are managed by your department administrator and are revalidated on every quotation save.'}
                </div>

                <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                    <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                            Department catalog
                        </CardTitle>
                        <form
                            className="flex flex-wrap gap-2 pt-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                applyFilters();
                            }}
                        >
                            <div className="relative min-w-[240px] flex-1">
                                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    placeholder="Search name, SKU or description"
                                    className="h-10 border-slate-300 pl-9"
                                    aria-label="Search products"
                                />
                            </div>
                            <Select
                                value={status || 'all'}
                                onValueChange={(value) => {
                                    const next = value === 'all' ? '' : value;
                                    setStatus(next);
                                    applyFilters({ status: next });
                                }}
                            >
                                <SelectTrigger
                                    className="h-10 w-[160px] border-slate-300"
                                    aria-label="Filter by availability"
                                >
                                    <SelectValue placeholder="All items" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All items
                                    </SelectItem>
                                    <SelectItem value="active">
                                        Active
                                    </SelectItem>
                                    <SelectItem value="inactive">
                                        Inactive
                                    </SelectItem>
                                </SelectContent>
                            </Select>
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
                                    setStatus('');
                                    router.get(
                                        '/sales-executive/products',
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
                        {products.data.length === 0 ? (
                            <SalesEmptyState
                                icon={Package}
                                title="No catalog items"
                                description={
                                    filters.search || filters.status
                                        ? 'No product or service matches the current filters.'
                                        : 'Your department administrator has not added any products or services yet. Quotations need at least one active item.'
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[760px] text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                            <th className="py-3 pr-3">
                                                Product / service
                                            </th>
                                            <th className="py-3 pr-3">SKU</th>
                                            <th className="py-3 pr-3 text-right">
                                                Unit price
                                            </th>
                                            <th className="py-3 pr-3 text-right">
                                                Tax
                                            </th>
                                            <th className="py-3 text-right">
                                                Availability
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {products.data.map((product) => (
                                            <tr
                                                key={product.id}
                                                className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                                            >
                                                <td className="py-3 pr-3">
                                                    <span className="block font-medium text-slate-900">
                                                        {product.name}
                                                    </span>
                                                    <span className="line-clamp-2 block text-xs text-slate-400">
                                                        {product.description ??
                                                            'No description'}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-3 text-slate-600">
                                                    {product.sku ?? '—'}
                                                </td>
                                                <td className="py-3 pr-3 text-right font-medium text-slate-900">
                                                    {formatCurrency(
                                                        product.unit_price,
                                                    )}
                                                </td>
                                                <td className="py-3 pr-3 text-right text-slate-600">
                                                    {product.tax_rate}%
                                                    <span className="block text-xs whitespace-nowrap text-slate-500">
                                                        {gstSplitText(
                                                            product.tax_rate,
                                                        )}
                                                    </span>
                                                </td>
                                                <td className="py-3 text-right">
                                                    <SalesStatusBadge
                                                        status={product.status}
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="mt-4">
                            <SalesPagination
                                page={products.current_page}
                                lastPage={products.last_page}
                                total={products.total}
                                onPageChange={goToPage}
                            />
                        </div>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
