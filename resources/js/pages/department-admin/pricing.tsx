import { Head, Link, router } from '@inertiajs/react';
import { useState } from 'react';
import { SalesManageTabs } from '@/components/sales-executive/manage-tabs';
import { SalesPagination } from '@/components/sales-executive/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type Item = {
    id: number;
    name: string;
    code: string | null;
    category: string | null;
    price: number;
    tax_rate: number;
    fixed_price: boolean;
    min: number | null;
    max: number | null;
    brands: { name: string; price: number }[];
};

type Props = {
    department: { id: number; name: string };
    filters: { search: string };
    items: {
        data: Item[];
        current_page: number;
        last_page: number;
        total: number;
    };
    canEdit: boolean;
};

const amount = (value: number) =>
    value.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

export default function DepartmentAdminPricing({
    department,
    filters,
    items,
    canEdit,
}: Props) {
    const [search, setSearch] = useState(filters.search);
    const go = (change: Record<string, string | number>) =>
        router.get(
            '/department-admin/pricing',
            { search, ...change },
            { preserveState: true, preserveScroll: true },
        );

    return (
        <>
            <Head title="Pricing" />
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Pricing
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        The price list of {department.name}: usual price, the
                        range sales staff may use, and brand prices.
                    </p>
                </div>

                <SalesManageTabs />

                <form
                    className="flex gap-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        go({});
                    }}
                >
                    <Input
                        aria-label="Search items"
                        placeholder="Search name, code or category"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="max-w-sm bg-white"
                    />
                    <Button type="submit" variant="outline">
                        Search
                    </Button>
                </form>

                <Card className="rounded-2xl border-slate-200 shadow-sm">
                    <CardContent className="overflow-x-auto pt-6">
                        {items.data.length === 0 ? (
                            <p className="text-sm text-slate-500">
                                No items found.
                            </p>
                        ) : (
                            <table className="w-full min-w-[720px] text-sm">
                                <thead>
                                    <tr className="border-b border-slate-200 text-left text-slate-500">
                                        <th className="py-2 pr-3 font-medium">
                                            Item
                                        </th>
                                        <th className="py-2 pr-3 text-right font-medium">
                                            Price
                                        </th>
                                        <th className="py-2 pr-3 text-right font-medium">
                                            Allowed range
                                        </th>
                                        <th className="py-2 pr-3 font-medium">
                                            Brands
                                        </th>
                                        <th className="py-2 pr-3 text-right font-medium">
                                            GST %
                                        </th>
                                        {canEdit && <th />}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 align-top">
                                    {items.data.map((item) => (
                                        <tr key={item.id}>
                                            <td className="py-3 pr-3">
                                                <p className="font-medium text-slate-800">
                                                    {item.name}
                                                </p>
                                                <p className="text-xs text-slate-500">
                                                    {[item.code, item.category]
                                                        .filter(Boolean)
                                                        .join(' · ')}
                                                </p>
                                            </td>
                                            <td className="py-3 pr-3 text-right tabular-nums">
                                                {item.price > 0 ? (
                                                    amount(item.price)
                                                ) : (
                                                    <span className="text-slate-400">
                                                        Set on quotation
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3 pr-3 text-right tabular-nums">
                                                {item.fixed_price ? (
                                                    <Badge variant="outline">
                                                        Fixed
                                                    </Badge>
                                                ) : item.min !== null &&
                                                  item.max !== null ? (
                                                    `${amount(item.min)} – ${amount(item.max)}`
                                                ) : (
                                                    <span className="text-slate-400">
                                                        No limit
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3 pr-3 text-slate-600">
                                                {item.brands.length === 0
                                                    ? '—'
                                                    : item.brands.map(
                                                          (brand) => (
                                                              <p
                                                                  key={
                                                                      brand.name
                                                                  }
                                                              >
                                                                  {brand.name}:{' '}
                                                                  <span className="tabular-nums">
                                                                      {item.price >
                                                                      0
                                                                          ? amount(
                                                                                brand.price,
                                                                            )
                                                                          : `+${amount(brand.price)}`}
                                                                  </span>
                                                              </p>
                                                          ),
                                                      )}
                                            </td>
                                            <td className="py-3 pr-3 text-right tabular-nums">
                                                {item.tax_rate}
                                            </td>
                                            {canEdit && (
                                                <td className="py-3 text-right">
                                                    <Button
                                                        asChild
                                                        variant="outline"
                                                        size="sm"
                                                    >
                                                        <Link
                                                            href={`/sales-executive/items/${item.id}/edit`}
                                                        >
                                                            Edit price
                                                        </Link>
                                                    </Button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </CardContent>
                </Card>

                <SalesPagination
                    page={items.current_page}
                    lastPage={items.last_page}
                    total={items.total}
                    onPageChange={(page) => go({ page })}
                />
            </div>
        </>
    );
}
