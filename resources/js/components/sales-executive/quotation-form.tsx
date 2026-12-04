import { Link, router, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    Building2,
    Check,
    Link2,
    Loader2,
    Mail,
    Phone,
    Plus,
    Save,
    Search,
    Send,
    Trash2,
    UserPlus,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatCurrency } from '@/lib/format';

export type QuotationProduct = {
    id: number;
    name: string;
    sku: string | null;
    description: string | null;
    category: string | null;
    specifications: string | null;
    unit_price: string | number;
    currency: string | null;
    unit: string | null;
    tax_rate: string | number;
    max_discount_percent: string | number;
};

export type QuotationCustomer = {
    id: number;
    name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    contact_person: string | null;
    billing_address: string | null;
    tax_number: string | null;
    country: string | null;
    state: string | null;
    city: string | null;
    postal_code: string | null;
};

export type QuotationExecutive = {
    id: number;
    name: string;
};

export type QuotationFormItem = {
    product_id: number | '';
    quantity: number | string;
    discount_percent: number | string;
};

export type QuotationFormCharge = {
    name: string;
    description: string;
    amount: number | string;
    tax_treatment: 'non_taxable' | 'taxable';
    tax_rate: number | string;
};

export type QuotationFormValues = {
    title: string;
    customer_id: number | '';
    assigned_to: number | '';
    currency: string;
    issue_date: string;
    valid_until: string;
    notes: string;
    terms: string;
    payment_terms: string;
    delivery_terms: string;
    warranty_terms: string;
    items: QuotationFormItem[];
    additional_charges: QuotationFormCharge[];
};

const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'SAR', 'INR', 'PKR'];

const emptyItem = (productId: number | '' = ''): QuotationFormItem => ({
    product_id: productId,
    quantity: 1,
    discount_percent: 0,
});

const emptyCharge = (): QuotationFormCharge => ({
    name: '',
    description: '',
    amount: 0,
    tax_treatment: 'non_taxable',
    tax_rate: 0,
});

export function QuotationForm({
    mode,
    quotationId,
    customers,
    products,
    executives,
    defaults,
    maxDiscountPercent,
    canCreateCustomer,
    canGenerateLink,
    apiIntegrationEnabled = false,
    initial,
}: {
    mode: 'create' | 'edit';
    quotationId?: number;
    customers: QuotationCustomer[];
    products: QuotationProduct[];
    executives: QuotationExecutive[];
    defaults?: {
        issue_date: string;
        valid_until: string;
        assigned_to: number;
        currency: string;
    };
    maxDiscountPercent: number;
    canCreateCustomer: boolean;
    canGenerateLink: boolean;
    apiIntegrationEnabled?: boolean;
    initial?: QuotationFormValues;
}) {
    const [customerDialog, setCustomerDialog] = useState(false);
    const [selectedCustomerId, setSelectedCustomerId] = useState<number | ''>(
        initial?.customer_id ?? '',
    );
    const [currency, setCurrency] = useState(
        initial?.currency ?? defaults?.currency ?? 'USD',
    );

    const form = useForm<QuotationFormValues>(
        initial ?? {
            title: '',
            customer_id: '',
            assigned_to: defaults?.assigned_to ?? '',
            currency: defaults?.currency ?? 'USD',
            issue_date:
                defaults?.issue_date ?? new Date().toISOString().slice(0, 10),
            valid_until:
                defaults?.valid_until ??
                new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
            notes: '',
            terms: '',
            payment_terms: '',
            delivery_terms: '',
            warranty_terms: '',
            items: [emptyItem()],
            additional_charges: [],
        },
    );

    const [customerOptions, setCustomerOptions] = useState(customers);
    const [productOptions, setProductOptions] = useState(products);

    const selectCustomer = (customer: QuotationCustomer) => {
        setSelectedCustomerId(customer.id);
        form.setData('customer_id', customer.id);
    };

    useEffect(() => {
        const stop = router.on('flash', (event) => {
            const flash = (
                event as CustomEvent<{
                    flash?: { customer_created?: QuotationCustomer };
                }>
            ).detail?.flash;

            const created = flash?.customer_created;

            if (!created) {
                return;
            }

            setCustomerOptions((current) =>
                current.some((item) => item.id === created.id)
                    ? current
                    : [...current, created],
            );
            selectCustomer(created);
        });

        return () => {
            stop();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const productMap = useMemo(
        () => new Map(productOptions.map((product) => [product.id, product])),
        [productOptions],
    );
    const customerMap = useMemo(
        () =>
            new Map(customerOptions.map((customer) => [customer.id, customer])),
        [customerOptions],
    );

    const selectedCustomer =
        selectedCustomerId === ''
            ? undefined
            : customerMap.get(Number(selectedCustomerId));

    const totals = useMemo(() => {
        let subtotal = 0;
        let itemDiscount = 0;
        let itemTax = 0;
        let chargesTotal = 0;
        let chargesTax = 0;

        for (const item of form.data.items) {
            const product =
                item.product_id === ''
                    ? undefined
                    : productMap.get(Number(item.product_id));

            if (!product) {
                continue;
            }

            const price = Number(product.unit_price);
            const taxRate = Number(product.tax_rate);
            const quantity = Math.max(0, Number(item.quantity) || 0);
            const cap = Math.min(
                maxDiscountPercent,
                Number(product.max_discount_percent) || maxDiscountPercent,
            );
            const discountPercent = Math.min(
                cap,
                Math.max(0, Number(item.discount_percent) || 0),
            );

            const lineSubtotal = price * quantity;
            const lineDiscount = lineSubtotal * (discountPercent / 100);
            const lineTax = (lineSubtotal - lineDiscount) * (taxRate / 100);

            subtotal += lineSubtotal;
            itemDiscount += lineDiscount;
            itemTax += lineTax;
        }

        for (const charge of form.data.additional_charges) {
            const amount = Math.max(0, Number(charge.amount) || 0);
            chargesTotal += amount;

            if (charge.tax_treatment === 'taxable') {
                chargesTax += amount * ((Number(charge.tax_rate) || 0) / 100);
            }
        }

        return {
            subtotal,
            itemDiscount,
            itemTax,
            chargesTotal,
            chargesTax,
            tax: itemTax + chargesTax,
            total:
                subtotal - itemDiscount + itemTax + chargesTotal + chargesTax,
        };
    }, [
        form.data.items,
        form.data.additional_charges,
        productMap,
        maxDiscountPercent,
    ]);

    const setItem = (index: number, patch: Partial<QuotationFormItem>) => {
        form.setData(
            'items',
            form.data.items.map((item, itemIndex) =>
                itemIndex === index ? { ...item, ...patch } : item,
            ),
        );
    };

    const addItem = () => {
        form.setData('items', [
            ...form.data.items,
            emptyItem(productOptions[0]?.id ?? ''),
        ]);
    };

    const removeItem = (index: number) => {
        form.setData(
            'items',
            form.data.items.filter((_, itemIndex) => itemIndex !== index),
        );
    };

    const updateCharge = (
        index: number,
        patch: Partial<QuotationFormCharge>,
    ) => {
        form.setData(
            'additional_charges',
            form.data.additional_charges.map((charge, chargeIndex) =>
                chargeIndex === index ? { ...charge, ...patch } : charge,
            ),
        );
    };

    const addCharge = () => {
        form.setData('additional_charges', [
            ...form.data.additional_charges,
            emptyCharge(),
        ]);
    };

    const removeCharge = (index: number) => {
        form.setData(
            'additional_charges',
            form.data.additional_charges.filter(
                (_, chargeIndex) => chargeIndex !== index,
            ),
        );
    };

    const submit = (options: { submit?: boolean; generateLink?: boolean }) => {
        form.transform((data) => ({
            ...data,
            currency: currency,
            submit: options.submit ?? false,
            generate_link: options.generateLink ?? false,
        }));

        if (mode === 'create') {
            form.post('/sales-executive/quotations');

            return;
        }

        form.put(`/sales-executive/quotations/${quotationId ?? ''}`);
    };

    const errors = form.errors as Record<string, string | undefined>;

    return (
        <div className="grid gap-4 xl:grid-cols-[1.65fr_1fr] xl:items-start">
            <div className="space-y-4">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Quotation details
                            </h2>
                            <p className="text-sm text-slate-500">
                                Title, customer, dates and assigned Sales
                                Executive.
                            </p>
                        </div>
                        {canCreateCustomer && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-slate-300"
                                onClick={() => setCustomerDialog(true)}
                            >
                                <UserPlus className="size-4" />
                                New customer
                            </Button>
                        )}
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                            <Label htmlFor="title">Quotation title</Label>
                            <Input
                                id="title"
                                value={form.data.title}
                                onChange={(event) =>
                                    form.setData('title', event.target.value)
                                }
                                className="mt-1 h-11 border-slate-300"
                                placeholder="e.g. Laser cutting system upgrade"
                                aria-invalid={Boolean(errors.title)}
                            />
                            {errors.title && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.title}
                                </p>
                            )}
                        </div>

                        <div className="sm:col-span-2">
                            <CustomerSearchFields
                                selected={selectedCustomer}
                                canCreateCustomer={canCreateCustomer}
                                integrationEnabled={apiIntegrationEnabled}
                                onSelect={(customer) => {
                                    setCustomerOptions((current) =>
                                        current.some(
                                            (existing) =>
                                                existing.id === customer.id,
                                        )
                                            ? current
                                            : [...current, customer],
                                    );
                                    selectCustomer(customer);
                                }}
                                onClear={() => {
                                    setSelectedCustomerId('');
                                    form.setData('customer_id', '');
                                }}
                                onRequestCreate={() => setCustomerDialog(true)}
                                invalid={Boolean(errors.customer_id)}
                                error={errors.customer_id}
                            />
                        </div>

                        <div>
                            <Label htmlFor="issue_date">Issue date</Label>
                            <Input
                                id="issue_date"
                                type="date"
                                value={form.data.issue_date}
                                onChange={(event) =>
                                    form.setData(
                                        'issue_date',
                                        event.target.value,
                                    )
                                }
                                className="mt-1 h-11 border-slate-300"
                                aria-invalid={Boolean(errors.issue_date)}
                            />
                            {errors.issue_date && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.issue_date}
                                </p>
                            )}
                        </div>
                        <div>
                            <Label htmlFor="valid_until">
                                Valid until (optional)
                            </Label>
                            <Input
                                id="valid_until"
                                type="date"
                                value={form.data.valid_until}
                                onChange={(event) =>
                                    form.setData(
                                        'valid_until',
                                        event.target.value,
                                    )
                                }
                                className="mt-1 h-11 border-slate-300"
                                aria-invalid={Boolean(errors.valid_until)}
                            />
                            {errors.valid_until && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.valid_until}
                                </p>
                            )}
                        </div>
                        <div>
                            <Label htmlFor="assigned_to">
                                Assigned Sales Executive
                            </Label>
                            <Select
                                value={
                                    form.data.assigned_to === ''
                                        ? undefined
                                        : String(form.data.assigned_to)
                                }
                                onValueChange={(value) =>
                                    form.setData('assigned_to', Number(value))
                                }
                            >
                                <SelectTrigger
                                    id="assigned_to"
                                    className="mt-1 h-11 border-slate-300"
                                >
                                    <SelectValue placeholder="Select an executive" />
                                </SelectTrigger>
                                <SelectContent>
                                    {executives.map((executive) => (
                                        <SelectItem
                                            key={executive.id}
                                            value={String(executive.id)}
                                        >
                                            {executive.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {errors.assigned_to && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.assigned_to}
                                </p>
                            )}
                        </div>
                        <div>
                            <Label htmlFor="currency">Currency</Label>
                            <Select
                                value={currency}
                                onValueChange={(value) => {
                                    setCurrency(value);
                                    form.setData('currency', value);
                                }}
                            >
                                <SelectTrigger
                                    id="currency"
                                    className="mt-1 h-11 border-slate-300"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {CURRENCIES.map((code) => (
                                        <SelectItem key={code} value={code}>
                                            {code}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {errors.currency && (
                                <p className="mt-1 text-sm text-red-600">
                                    {errors.currency}
                                </p>
                            )}
                        </div>
                    </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Products &amp; services
                            </h2>
                            <p className="text-sm text-slate-500">
                                Prices, tax and discount limits come from your
                                department catalog.
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-slate-300"
                            onClick={addItem}
                            disabled={
                                form.data.items.length >= 50 ||
                                productOptions.length === 0
                            }
                        >
                            <Plus className="size-4" />
                            Add item
                        </Button>
                    </div>

                    {productOptions.length === 0 ? (
                        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
                            No active products or services exist for this
                            department. Quotations need at least one active
                            catalog item.
                        </p>
                    ) : null}

                    <div className="mt-4 space-y-3">
                        {form.data.items.map((item, index) => {
                            const product =
                                item.product_id === ''
                                    ? undefined
                                    : productMap.get(Number(item.product_id));
                            const cap = Math.min(
                                maxDiscountPercent,
                                Number(product?.max_discount_percent) ||
                                    maxDiscountPercent,
                            );

                            return (
                                <div
                                    key={index}
                                    className="rounded-xl border border-slate-200 p-3"
                                >
                                    <div className="grid gap-3 sm:grid-cols-[2.2fr_0.8fr_0.8fr]">
                                        <div>
                                            <Label htmlFor={`product-${index}`}>
                                                Product / service
                                            </Label>
                                            <SearchPicker
                                                id={`product-${index}`}
                                                placeholder="Search by name, code, category or description"
                                                selectedLabel={
                                                    product
                                                        ? `${product.name}${product.sku ? ` (${product.sku})` : ''}`
                                                        : ''
                                                }
                                                endpoint="/sales-executive/products/search"
                                                initialItem={product}
                                                mapItem={(row) => {
                                                    const option =
                                                        row as QuotationProduct;

                                                    return {
                                                        id: option.id,
                                                        label: `${option.name}${option.sku ? ` (${option.sku})` : ''}`,
                                                        description: `${formatCurrency(Number(option.unit_price))} | tax ${Number(option.tax_rate)}%${option.category ? ` | ${option.category}` : ''}`,
                                                    };
                                                }}
                                                onSelect={(row) => {
                                                    const option =
                                                        row as QuotationProduct;
                                                    const max = Math.min(
                                                        maxDiscountPercent,
                                                        Number(
                                                            option.max_discount_percent,
                                                        ) || maxDiscountPercent,
                                                    );

                                                    setProductOptions(
                                                        (current) =>
                                                            current.some(
                                                                (existing) =>
                                                                    existing.id ===
                                                                    option.id,
                                                            )
                                                                ? current
                                                                : [
                                                                      ...current,
                                                                      option,
                                                                  ],
                                                    );

                                                    setItem(index, {
                                                        product_id: option.id,
                                                        discount_percent:
                                                            Math.min(
                                                                Number(
                                                                    item.discount_percent,
                                                                ) || 0,
                                                                max,
                                                            ),
                                                    });
                                                }}
                                                onClear={() =>
                                                    setItem(index, {
                                                        product_id: '',
                                                    })
                                                }
                                                invalid={Boolean(
                                                    errors[
                                                        `items.${index}.product_id`
                                                    ],
                                                )}
                                            />
                                            {errors[
                                                `items.${index}.product_id`
                                            ] && (
                                                <p className="mt-1 text-sm text-red-600">
                                                    {
                                                        errors[
                                                            `items.${index}.product_id`
                                                        ]
                                                    }
                                                </p>
                                            )}
                                        </div>
                                        <div>
                                            <Label
                                                htmlFor={`quantity-${index}`}
                                            >
                                                Quantity
                                            </Label>
                                            <Input
                                                id={`quantity-${index}`}
                                                type="number"
                                                min={1}
                                                max={100000}
                                                value={item.quantity}
                                                onChange={(event) =>
                                                    setItem(index, {
                                                        quantity:
                                                            event.target.value,
                                                    })
                                                }
                                                className="mt-1 h-11 border-slate-300"
                                            />
                                            {errors[
                                                `items.${index}.quantity`
                                            ] && (
                                                <p className="mt-1 text-sm text-red-600">
                                                    {
                                                        errors[
                                                            `items.${index}.quantity`
                                                        ]
                                                    }
                                                </p>
                                            )}
                                        </div>
                                        <div>
                                            <Label
                                                htmlFor={`discount-${index}`}
                                            >
                                                Discount %
                                            </Label>
                                            <Input
                                                id={`discount-${index}`}
                                                type="number"
                                                min={0}
                                                max={cap}
                                                step="0.01"
                                                value={item.discount_percent}
                                                onChange={(event) =>
                                                    setItem(index, {
                                                        discount_percent:
                                                            event.target.value,
                                                    })
                                                }
                                                className="mt-1 h-11 border-slate-300"
                                            />
                                            {errors[
                                                `items.${index}.discount_percent`
                                            ] && (
                                                <p className="mt-1 text-sm text-red-600">
                                                    {
                                                        errors[
                                                            `items.${index}.discount_percent`
                                                        ]
                                                    }
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {product && (
                                        <div className="mt-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-500">
                                            {product.description && (
                                                <p>{product.description}</p>
                                            )}
                                            {product.specifications && (
                                                <p className="mt-1">
                                                    Specs:{' '}
                                                    {product.specifications}
                                                </p>
                                            )}
                                            <p className="mt-1">
                                                {formatCurrency(
                                                    Number(product.unit_price),
                                                )}{' '}
                                                per {product.unit ?? 'unit'} |
                                                tax {Number(product.tax_rate)}%
                                                | max discount {cap}%
                                            </p>
                                        </div>
                                    )}

                                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                        <span>
                                            Line total:{' '}
                                            {formatCurrency(
                                                lineTotal(
                                                    item,
                                                    product,
                                                    maxDiscountPercent,
                                                ),
                                            )}
                                        </span>
                                        {form.data.items.length > 1 && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 text-red-600 hover:text-red-700"
                                                onClick={() =>
                                                    removeItem(index)
                                                }
                                            >
                                                <Trash2 className="size-3.5" />
                                                Remove
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Additional charges
                            </h2>
                            <p className="text-sm text-slate-500">
                                Add freight, installation, service or other
                                charges.
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-slate-300"
                            onClick={addCharge}
                            disabled={form.data.additional_charges.length >= 20}
                        >
                            <Plus className="size-4" />
                            Add charge
                        </Button>
                    </div>

                    {form.data.additional_charges.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-500">
                            No additional charges added.
                        </p>
                    ) : (
                        <div className="mt-4 space-y-3">
                            {form.data.additional_charges.map(
                                (charge, index) => (
                                    <div
                                        key={index}
                                        className="rounded-xl border border-slate-200 p-3"
                                    >
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <div>
                                                <Label
                                                    htmlFor={`charge-name-${index}`}
                                                >
                                                    Charge name
                                                </Label>
                                                <Input
                                                    id={`charge-name-${index}`}
                                                    value={charge.name}
                                                    onChange={(event) =>
                                                        updateCharge(index, {
                                                            name: event.target
                                                                .value,
                                                        })
                                                    }
                                                    className="mt-1 h-11 border-slate-300"
                                                    placeholder="e.g. Installation"
                                                />
                                                {errors[
                                                    `additional_charges.${index}.name`
                                                ] && (
                                                    <p className="mt-1 text-sm text-red-600">
                                                        {
                                                            errors[
                                                                `additional_charges.${index}.name`
                                                            ]
                                                        }
                                                    </p>
                                                )}
                                            </div>
                                            <div>
                                                <Label
                                                    htmlFor={`charge-amount-${index}`}
                                                >
                                                    Amount
                                                </Label>
                                                <Input
                                                    id={`charge-amount-${index}`}
                                                    type="number"
                                                    min={0}
                                                    step="0.01"
                                                    value={charge.amount}
                                                    onChange={(event) =>
                                                        updateCharge(index, {
                                                            amount: event.target
                                                                .value,
                                                        })
                                                    }
                                                    className="mt-1 h-11 border-slate-300"
                                                />
                                                {errors[
                                                    `additional_charges.${index}.amount`
                                                ] && (
                                                    <p className="mt-1 text-sm text-red-600">
                                                        {
                                                            errors[
                                                                `additional_charges.${index}.amount`
                                                            ]
                                                        }
                                                    </p>
                                                )}
                                            </div>
                                            <div className="sm:col-span-2">
                                                <Label
                                                    htmlFor={`charge-description-${index}`}
                                                >
                                                    Description (optional)
                                                </Label>
                                                <Input
                                                    id={`charge-description-${index}`}
                                                    value={charge.description}
                                                    onChange={(event) =>
                                                        updateCharge(index, {
                                                            description:
                                                                event.target
                                                                    .value,
                                                        })
                                                    }
                                                    className="mt-1 h-11 border-slate-300"
                                                />
                                            </div>
                                            <div>
                                                <Label
                                                    htmlFor={`charge-tax-${index}`}
                                                >
                                                    Tax treatment
                                                </Label>
                                                <Select
                                                    value={charge.tax_treatment}
                                                    onValueChange={(
                                                        value:
                                                            | 'non_taxable'
                                                            | 'taxable',
                                                    ) =>
                                                        updateCharge(index, {
                                                            tax_treatment:
                                                                value,
                                                        })
                                                    }
                                                >
                                                    <SelectTrigger
                                                        id={`charge-tax-${index}`}
                                                        className="mt-1 h-11 border-slate-300"
                                                    >
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="non_taxable">
                                                            Non-taxable
                                                        </SelectItem>
                                                        <SelectItem value="taxable">
                                                            Taxable
                                                        </SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div>
                                                <Label
                                                    htmlFor={`charge-rate-${index}`}
                                                >
                                                    Tax rate %
                                                </Label>
                                                <Input
                                                    id={`charge-rate-${index}`}
                                                    type="number"
                                                    min={0}
                                                    max={100}
                                                    step="0.01"
                                                    disabled={
                                                        charge.tax_treatment ===
                                                        'non_taxable'
                                                    }
                                                    value={charge.tax_rate}
                                                    onChange={(event) =>
                                                        updateCharge(index, {
                                                            tax_rate:
                                                                event.target
                                                                    .value,
                                                        })
                                                    }
                                                    className="mt-1 h-11 border-slate-300"
                                                />
                                            </div>
                                        </div>
                                        <div className="mt-2 flex justify-end">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 text-red-600 hover:text-red-700"
                                                onClick={() =>
                                                    removeCharge(index)
                                                }
                                            >
                                                <Trash2 className="size-3.5" />
                                                Remove
                                            </Button>
                                        </div>
                                    </div>
                                ),
                            )}
                        </div>
                    )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="text-base font-semibold text-slate-900">
                        Notes &amp; terms
                    </h2>
                    <div className="mt-4 grid gap-4">
                        <TextArea
                            id="payment_terms"
                            label="Payment terms"
                            value={form.data.payment_terms}
                            onChange={(value) =>
                                form.setData('payment_terms', value)
                            }
                            error={errors.payment_terms}
                            placeholder="e.g. 50% advance, balance before dispatch"
                        />
                        <TextArea
                            id="delivery_terms"
                            label="Delivery terms"
                            value={form.data.delivery_terms}
                            onChange={(value) =>
                                form.setData('delivery_terms', value)
                            }
                            error={errors.delivery_terms}
                            placeholder="e.g. 4-6 weeks from purchase order"
                        />
                        <TextArea
                            id="warranty_terms"
                            label="Warranty terms"
                            value={form.data.warranty_terms}
                            onChange={(value) =>
                                form.setData('warranty_terms', value)
                            }
                            error={errors.warranty_terms}
                            placeholder="e.g. 12 months against manufacturing defects"
                        />
                        <TextArea
                            id="notes"
                            label="Notes"
                            value={form.data.notes}
                            onChange={(value) => form.setData('notes', value)}
                            error={errors.notes}
                            placeholder="Internal notes or a short message for the customer"
                        />
                        <TextArea
                            id="terms"
                            label="Other terms & conditions"
                            value={form.data.terms}
                            onChange={(value) => form.setData('terms', value)}
                            error={errors.terms}
                            placeholder="Additional conditions"
                        />
                    </div>
                </section>
            </div>

            <aside className="space-y-4 xl:sticky xl:top-6">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="text-base font-semibold text-slate-900">
                        Summary
                    </h2>
                    <p className="text-sm text-slate-500">
                        Server recalculates every price, discount and tax on
                        save.
                    </p>
                    <dl className="mt-4 space-y-2 text-sm">
                        <div className="flex justify-between">
                            <dt className="text-slate-500">Subtotal</dt>
                            <dd className="font-medium text-slate-900">
                                {money(totals.subtotal, currency)}
                            </dd>
                        </div>
                        <div className="flex justify-between">
                            <dt className="text-slate-500">Item discounts</dt>
                            <dd className="font-medium text-red-600">
                                -{money(totals.itemDiscount, currency)}
                            </dd>
                        </div>
                        <div className="flex justify-between">
                            <dt className="text-slate-500">
                                Additional charges
                            </dt>
                            <dd className="font-medium text-slate-900">
                                {money(totals.chargesTotal, currency)}
                            </dd>
                        </div>
                        {totals.chargesTax > 0 && (
                            <div className="flex justify-between">
                                <dt className="text-slate-500">
                                    Additional tax
                                </dt>
                                <dd className="font-medium text-slate-900">
                                    {money(totals.chargesTax, currency)}
                                </dd>
                            </div>
                        )}
                        <div className="flex justify-between">
                            <dt className="text-slate-500">Tax</dt>
                            <dd className="font-medium text-slate-900">
                                {money(totals.tax, currency)}
                            </dd>
                        </div>
                        <div className="flex justify-between border-t border-slate-200 pt-2 text-base">
                            <dt className="font-semibold text-slate-900">
                                Grand total
                            </dt>
                            <dd className="font-semibold text-blue-600">
                                {money(totals.total, currency)}
                            </dd>
                        </div>
                    </dl>

                    {errors.items && (
                        <p className="mt-3 text-sm text-red-600">
                            {errors.items}
                        </p>
                    )}
                    {errors.additional_charges && (
                        <p className="mt-3 text-sm text-red-600">
                            {errors.additional_charges}
                        </p>
                    )}

                    <div className="mt-5 flex flex-col gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-11 border-slate-300"
                            disabled={form.processing}
                            onClick={() => submit({})}
                        >
                            {form.processing ? (
                                <Loader2 className="size-4 animate-spin" />
                            ) : (
                                <Save className="size-4" />
                            )}
                            Save draft
                        </Button>
                        {canGenerateLink && (
                            <Button
                                type="button"
                                className="h-11 bg-blue-600 hover:bg-blue-700"
                                disabled={form.processing}
                                onClick={() => submit({ generateLink: true })}
                            >
                                <Link2 className="size-4" />
                                Generate quotation link
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="outline"
                            className="h-11 border-slate-300"
                            disabled={form.processing}
                            onClick={() => submit({ submit: true })}
                        >
                            <Send className="size-4" />
                            Submit for approval
                        </Button>
                        <Button
                            asChild
                            type="button"
                            variant="ghost"
                            className="h-10 text-slate-600"
                        >
                            <Link href="/sales-executive">Cancel</Link>
                        </Button>
                    </div>
                    {canGenerateLink && (
                        <p className="mt-3 text-xs text-slate-500">
                            Secure links expire exactly 15 days after they are
                            created.
                        </p>
                    )}
                </section>
            </aside>

            <CustomerDialog
                open={customerDialog}
                onOpenChange={setCustomerDialog}
            />
        </div>
    );
}

function money(value: number, currency: string): string {
    try {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency,
            maximumFractionDigits: 2,
        }).format(Number.isFinite(value) ? value : 0);
    } catch {
        return `${currency} ${value.toFixed(2)}`;
    }
}

function lineTotal(
    item: QuotationFormItem,
    product: QuotationProduct | undefined,
    maxDiscountPercent: number,
): number {
    if (!product) {
        return 0;
    }

    const price = Number(product.unit_price);
    const quantity = Math.max(0, Number(item.quantity) || 0);
    const cap = Math.min(
        maxDiscountPercent,
        Number(product.max_discount_percent) || maxDiscountPercent,
    );
    const discount = Math.min(
        cap,
        Math.max(0, Number(item.discount_percent) || 0),
    );
    const subtotal = price * quantity;
    const taxable = subtotal - subtotal * (discount / 100);

    return taxable + taxable * (Number(product.tax_rate) / 100);
}

function TextArea({
    id,
    label,
    value,
    onChange,
    placeholder,
    error,
}: {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    error?: string;
}) {
    return (
        <div>
            <Label htmlFor={id}>{label}</Label>
            <textarea
                id={id}
                rows={3}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-blue-500 focus-visible:ring-[3px] focus-visible:ring-blue-500/30"
            />
            {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
        </div>
    );
}

function CustomerSearchFields({
    selected,
    onSelect,
    onClear,
    onRequestCreate,
    canCreateCustomer,
    integrationEnabled,
    invalid,
    error,
}: {
    selected?: QuotationCustomer;
    onSelect: (customer: QuotationCustomer) => void;
    onClear: () => void;
    onRequestCreate: () => void;
    canCreateCustomer: boolean;
    integrationEnabled: boolean;
    invalid?: boolean;
    error?: string;
}) {
    const [companyName, setCompanyName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [results, setResults] = useState<QuotationCustomer[]>([]);
    const [loading, setLoading] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);
    const [hasSearched, setHasSearched] = useState(false);
    const requestSequence = useRef(0);

    const hasFilters =
        companyName.trim() !== '' || email.trim() !== '' || phone.trim() !== '';

    useEffect(() => {
        if (!hasFilters) {
            requestSequence.current += 1;
            setResults([]);
            setLoading(false);
            setSearchError(null);
            setHasSearched(false);

            return;
        }

        const controller = new AbortController();
        const sequence = ++requestSequence.current;
        setLoading(true);
        setSearchError(null);

        const timer = window.setTimeout(() => {
            const params = new URLSearchParams({ per_page: '12' });

            if (companyName.trim() !== '') {
                params.set('company_name', companyName.trim());
            }

            if (email.trim() !== '') {
                params.set('email', email.trim());
            }

            if (phone.trim() !== '') {
                params.set('phone', phone.trim());
            }

            fetch(`/sales-executive/customers/search?${params.toString()}`, {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
                signal: controller.signal,
            })
                .then(async (response) => {
                    let payload: {
                        data?: QuotationCustomer[];
                        message?: string;
                    } = {};

                    try {
                        payload = (await response.json()) as typeof payload;
                    } catch {
                        payload = {};
                    }

                    if (!response.ok) {
                        if (response.status === 401) {
                            throw new Error(
                                'Your session has expired. Sign in again to search customers.',
                            );
                        }

                        if (response.status === 403) {
                            throw new Error(
                                'You do not have permission to search customers in this department.',
                            );
                        }

                        if (response.status === 422) {
                            throw new Error(
                                payload.message ??
                                    'The search criteria are invalid.',
                            );
                        }

                        if (response.status >= 500) {
                            throw new Error(
                                'The customer service is unavailable right now. Please try again.',
                            );
                        }

                        throw new Error(
                            payload.message ?? 'Unable to search customers.',
                        );
                    }

                    return payload;
                })
                .then((payload) => {
                    if (sequence !== requestSequence.current) {
                        return;
                    }

                    setResults(payload.data ?? []);
                    setHasSearched(true);
                })
                .catch((cause: unknown) => {
                    if (
                        controller.signal.aborted ||
                        sequence !== requestSequence.current
                    ) {
                        return;
                    }

                    setResults([]);
                    setHasSearched(true);
                    setSearchError(
                        cause instanceof Error
                            ? cause.message
                            : 'Network error. Check your connection and try again.',
                    );
                })
                .finally(() => {
                    if (
                        sequence === requestSequence.current &&
                        !controller.signal.aborted
                    ) {
                        setLoading(false);
                    }
                });
        }, 300);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [companyName, email, phone, hasFilters]);

    const resetSearch = () => {
        requestSequence.current += 1;
        setCompanyName('');
        setEmail('');
        setPhone('');
        setResults([]);
        setSearchError(null);
        setHasSearched(false);
        setLoading(false);
    };

    const changeField =
        (setter: (value: string) => void) =>
        (value: string): void => {
            if (selected) {
                onClear();
            }

            setter(value);
        };

    const choose = (customer: QuotationCustomer): void => {
        onSelect(customer);
        resetSearch();
    };

    return (
        <div className="mt-1 space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
                <div>
                    <Label htmlFor="customer-company-name">Company Name</Label>
                    <div className="relative mt-1">
                        <Building2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                        <Input
                            id="customer-company-name"
                            value={companyName}
                            onChange={(event) =>
                                changeField(setCompanyName)(event.target.value)
                            }
                            placeholder="Search by company name"
                            className="h-11 border-slate-300 pl-9"
                            autoComplete="off"
                            aria-invalid={invalid}
                            aria-describedby={
                                invalid ? 'customer-search-error' : undefined
                            }
                        />
                    </div>
                </div>
                <div>
                    <Label htmlFor="customer-email">Email Address</Label>
                    <div className="relative mt-1">
                        <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                        <Input
                            id="customer-email"
                            type="email"
                            value={email}
                            onChange={(event) =>
                                changeField(setEmail)(event.target.value)
                            }
                            placeholder="Search by customer email"
                            className="h-11 border-slate-300 pl-9"
                            autoComplete="off"
                            aria-invalid={invalid}
                            aria-describedby={
                                invalid ? 'customer-search-error' : undefined
                            }
                        />
                    </div>
                </div>
                <div>
                    <Label htmlFor="customer-phone">Phone Number</Label>
                    <div className="relative mt-1">
                        <Phone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                        <Input
                            id="customer-phone"
                            type="tel"
                            value={phone}
                            onChange={(event) =>
                                changeField(setPhone)(event.target.value)
                            }
                            placeholder="Search by phone number"
                            className="h-11 border-slate-300 pl-9"
                            autoComplete="off"
                            aria-invalid={invalid}
                            aria-describedby={
                                invalid ? 'customer-search-error' : undefined
                            }
                        />
                    </div>
                </div>
            </div>

            <p
                className={`text-xs ${
                    integrationEnabled ? 'text-emerald-600' : 'text-amber-600'
                }`}
            >
                {integrationEnabled
                    ? 'ERP/API integration is enabled for this department. Integration actions are available from the Integrations page.'
                    : 'ERP/API integration is disabled for this department. Customer and product search continues to use internal department records; ask your Department Admin or Super Admin to enable integrations when needed.'}
            </p>

            {loading && (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-500">
                    <Loader2 className="size-4 animate-spin" />
                    Searching customers...
                </div>
            )}

            {!loading && searchError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <span>{searchError}</span>
                </div>
            )}

            {!loading &&
                !searchError &&
                hasSearched &&
                results.length === 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-600">
                        <p className="font-medium text-slate-900">
                            No matching customers found.
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                            Try a different company name, email address, or
                            phone number.
                        </p>
                        {canCreateCustomer && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="mt-3 border-slate-300"
                                onClick={onRequestCreate}
                            >
                                <UserPlus className="size-4" />
                                Create new customer
                            </Button>
                        )}
                    </div>
                )}

            {!loading && !searchError && results.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <p className="border-b border-slate-100 px-3 py-2 text-xs font-medium text-slate-500">
                        {results.length} matching customer
                        {results.length === 1 ? '' : 's'} — select one to
                        auto-fill the quotation
                    </p>
                    <div className="max-h-72 overflow-y-auto">
                        {results.map((customer) => (
                            <button
                                key={customer.id}
                                type="button"
                                className="flex w-full items-start justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left last:border-0 hover:bg-slate-50"
                                onClick={() => choose(customer)}
                            >
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-slate-900">
                                        {customer.company ?? customer.name}
                                    </span>
                                    <span className="block truncate text-xs text-slate-500">
                                        {[
                                            customer.name,
                                            customer.contact_person,
                                        ]
                                            .filter(Boolean)
                                            .join(' | ')}
                                    </span>
                                    <span className="block truncate text-xs text-slate-500">
                                        {[customer.email, customer.phone]
                                            .filter(Boolean)
                                            .join(' | ')}
                                    </span>
                                </span>
                                <Check className="mt-0.5 size-4 shrink-0 text-blue-600 opacity-0" />
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {!hasFilters && !selected && (
                <p className="text-xs text-slate-500">
                    Search by any one field: company name, email address, or
                    phone number. You do not need to fill all three.
                </p>
            )}

            {selected && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                                Selected customer
                            </p>
                            <p className="mt-1 font-medium text-slate-900">
                                {selected.company ?? selected.name}
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-slate-500 hover:text-slate-700"
                            onClick={() => {
                                onClear();
                                resetSearch();
                            }}
                        >
                            <X className="size-4" />
                            Clear
                        </Button>
                    </div>
                    <div className="mt-2 grid gap-1 sm:grid-cols-2">
                        <p>
                            <span className="font-medium text-slate-900">
                                Customer:
                            </span>{' '}
                            {selected.name}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Contact:
                            </span>{' '}
                            {selected.contact_person ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Email:
                            </span>{' '}
                            {selected.email ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Phone:
                            </span>{' '}
                            {selected.phone ?? '—'}
                        </p>
                        <p className="sm:col-span-2">
                            <span className="font-medium text-slate-900">
                                Billing address:
                            </span>{' '}
                            {selected.billing_address ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Tax/GST:
                            </span>{' '}
                            {selected.tax_number ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Country:
                            </span>{' '}
                            {selected.country ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                State:
                            </span>{' '}
                            {selected.state ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                City:
                            </span>{' '}
                            {selected.city ?? '—'}
                        </p>
                        <p>
                            <span className="font-medium text-slate-900">
                                Postal code:
                            </span>{' '}
                            {selected.postal_code ?? '—'}
                        </p>
                    </div>
                </div>
            )}

            {error && (
                <p id="customer-search-error" className="text-sm text-red-600">
                    {error}
                </p>
            )}
        </div>
    );
}

type SearchRow = Record<string, unknown> & { id: number };

function SearchPicker({
    id,
    placeholder,
    endpoint,
    mapItem,
    onSelect,
    onClear,
    selectedLabel,
    initialItem,
    invalid,
}: {
    id: string;
    placeholder: string;
    endpoint: string;
    mapItem: (row: SearchRow) => {
        id: number;
        label: string;
        description: string;
    };
    onSelect: (row: SearchRow) => void;
    onClear?: () => void;
    selectedLabel: string;
    initialItem?: QuotationProduct;
    invalid?: boolean;
}) {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<SearchRow[]>([]);
    const [label, setLabel] = useState(selectedLabel);
    const container = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setLabel(selectedLabel);
    }, [selectedLabel]);

    useEffect(() => {
        const handler = (event: MouseEvent) => {
            if (
                container.current &&
                !container.current.contains(event.target as Node)
            ) {
                setOpen(false);
            }
        };

        document.addEventListener('mousedown', handler);

        return () => document.removeEventListener('mousedown', handler);
    }, []);

    useEffect(() => {
        if (!open) {
            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            setLoading(true);
            const params = new URLSearchParams({ per_page: '12' });

            if (query.trim() !== '') {
                params.set('search', query.trim());
            }

            fetch(`${endpoint}?${params.toString()}`, {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
                signal: controller.signal,
            })
                .then((response) => response.json())
                .then((payload: { data?: SearchRow[] }) => {
                    setResults(payload.data ?? []);
                })
                .catch(() => {
                    if (!controller.signal.aborted) {
                        setResults([]);
                    }
                })
                .finally(() => {
                    if (!controller.signal.aborted) {
                        setLoading(false);
                    }
                });
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [open, query, endpoint]);

    return (
        <div className="relative mt-1" ref={container}>
            <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                    id={id}
                    value={open ? query : label}
                    onFocus={() => {
                        setOpen(true);
                        setQuery('');
                    }}
                    onChange={(event) => {
                        setQuery(event.target.value);
                        setOpen(true);
                    }}
                    placeholder={placeholder}
                    className="h-11 border-slate-300 pl-9"
                    aria-invalid={invalid}
                    autoComplete="off"
                />
                {label && !open && (
                    <button
                        type="button"
                        className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                        aria-label="Clear selection"
                        onClick={() => {
                            setLabel('');
                            setQuery('');
                            onClear?.();
                        }}
                    >
                        <X className="size-3.5" />
                    </button>
                )}
            </div>

            {open && (
                <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    {loading ? (
                        <div className="flex items-center gap-2 px-3 py-2 text-sm text-slate-500">
                            <Loader2 className="size-4 animate-spin" />
                            Searching...
                        </div>
                    ) : results.length === 0 ? (
                        <p className="px-3 py-2 text-sm text-slate-500">
                            No matching records.
                        </p>
                    ) : (
                        results.map((row) => {
                            const mapped = mapItem(row);

                            return (
                                <button
                                    key={mapped.id}
                                    type="button"
                                    className="flex w-full items-start justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left last:border-0 hover:bg-slate-50"
                                    onClick={() => {
                                        onSelect(row);
                                        setLabel(mapped.label);
                                        setOpen(false);
                                    }}
                                >
                                    <span className="min-w-0">
                                        <span className="block truncate text-sm font-medium text-slate-900">
                                            {mapped.label}
                                        </span>
                                        {mapped.description && (
                                            <span className="block truncate text-xs text-slate-500">
                                                {mapped.description}
                                            </span>
                                        )}
                                    </span>
                                    <Check className="mt-0.5 size-4 shrink-0 text-blue-600 opacity-0" />
                                </button>
                            );
                        })
                    )}
                </div>
            )}

            {initialItem && !open && !label && (
                <p className="mt-1 text-xs text-slate-500">
                    {initialItem.name}
                </p>
            )}
        </div>
    );
}

function CustomerDialog({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const form = useForm({
        name: '',
        company: '',
        contact_person: '',
        email: '',
        phone: '',
        billing_address: '',
        tax_number: '',
        country: '',
        state: '',
        city: '',
        postal_code: '',
    });

    const create = () => {
        form.post('/sales-executive/customers', {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                onOpenChange(false);
            },
        });
    };

    const field = (
        key: keyof typeof form.data,
        label: string,
        options?: { type?: string; required?: boolean; className?: string },
    ) => (
        <div className={options?.className}>
            <Label htmlFor={`new-customer-${key}`}>
                {label}
                {options?.required ? '' : ' (optional)'}
            </Label>
            <Input
                id={`new-customer-${key}`}
                type={options?.type ?? 'text'}
                value={form.data[key]}
                onChange={(event) => form.setData(key, event.target.value)}
                className="mt-1 h-10 border-slate-300"
                aria-invalid={Boolean(form.errors[key])}
            />
            {form.errors[key] && (
                <p className="mt-1 text-sm text-red-600">{form.errors[key]}</p>
            )}
        </div>
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>New customer</DialogTitle>
                    <DialogDescription>
                        Customers are scoped to your department only. These
                        details auto-fill quotation documents.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-3 sm:grid-cols-2">
                    {field('name', 'Customer name', { required: true })}
                    {field('company', 'Company')}
                    {field('contact_person', 'Contact person')}
                    {field('email', 'Email', { type: 'email' })}
                    {field('phone', 'Phone')}
                    {field('tax_number', 'GST / tax number')}
                    {field('billing_address', 'Billing address', {
                        className: 'sm:col-span-2',
                    })}
                    {field('country', 'Country')}
                    {field('state', 'State')}
                    {field('city', 'City')}
                    {field('postal_code', 'Postal code')}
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
                        onClick={create}
                    >
                        {form.processing && (
                            <Loader2 className="size-4 animate-spin" />
                        )}
                        Create customer
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
