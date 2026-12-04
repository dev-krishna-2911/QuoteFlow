<?php

namespace App\Actions\SalesExecutive;

use App\Models\Department;
use App\Models\Product;
use App\Models\QuotationAdditionalCharge;
use Illuminate\Validation\ValidationException;

/**
 * Server-side quotation arithmetic. Client-sent names, prices, taxes and
 * totals are ignored; every line is rebuilt from the department's product
 * catalog, permitted discount cap, and validated additional charges.
 */
class QuotationCalculator
{
    /** Standard permitted line discount for quotations created in this module. */
    public const MAX_DISCOUNT_PERCENT = 25.0;

    public const MAX_ITEMS = 50;

    public const MAX_QUANTITY = 100000;

    public const MAX_ADDITIONAL_CHARGES = 20;

    public const MAX_CHARGE_AMOUNT = 1000000;

    /**
     * @param  list<array{product_id:int|string, quantity:int|string, discount_percent?:float|int|string|null}>  $rows
     * @param  list<array{name:string, description?:string|null, amount:float|int|string, tax_treatment?:string|null, tax_rate?:float|int|string|null}>  $chargeRows
     * @return array{
     *     lines: list<array<string, mixed>>,
     *     charges: list<array<string, mixed>>,
     *     subtotal: float,
     *     discount_total: float,
     *     additional_charges_total: float,
     *     additional_tax_total: float,
     *     tax_total: float,
     *     total: float
     * }
     */
    public function calculate(Department $department, array $rows, array $chargeRows = []): array
    {
        $productIds = array_values(array_unique(array_map(
            static fn (array $row): int => (int) $row['product_id'],
            $rows,
        )));

        $products = Product::query()
            ->where('department_id', $department->id)
            ->whereIn('id', $productIds)
            ->get()
            ->keyBy('id');

        $lines = [];
        $subtotal = 0.0;
        $discountTotal = 0.0;
        $itemTaxTotal = 0.0;
        $total = 0.0;

        foreach ($rows as $index => $row) {
            $product = $products->get((int) $row['product_id']);

            if (! $product instanceof Product) {
                throw ValidationException::withMessages([
                    "items.$index.product_id" => 'The selected product is not available in your department.',
                ]);
            }

            if (! $product->isActive()) {
                throw ValidationException::withMessages([
                    "items.$index.product_id" => 'The selected product is no longer available.',
                ]);
            }

            $quantity = (int) $row['quantity'];

            if ($quantity < 1 || $quantity > self::MAX_QUANTITY) {
                throw ValidationException::withMessages([
                    "items.$index.quantity" => 'Quantity must be between 1 and '.self::MAX_QUANTITY.'.',
                ]);
            }

            $permittedDiscount = $this->permittedDiscount($product);
            $discountPercent = round((float) ($row['discount_percent'] ?? 0), 2);

            if ($discountPercent < 0 || $discountPercent > $permittedDiscount) {
                throw ValidationException::withMessages([
                    "items.$index.discount_percent" => 'The maximum permitted discount for this product is '.$permittedDiscount.'%.',
                ]);
            }

            $unitPrice = round((float) $product->unit_price, 2);
            $taxRate = round((float) $product->tax_rate, 2);
            $lineSubtotal = round($unitPrice * $quantity, 2);
            $lineDiscount = round($lineSubtotal * ($discountPercent / 100), 2);
            $taxable = $lineSubtotal - $lineDiscount;
            $lineTax = round($taxable * ($taxRate / 100), 2);
            $lineTotal = round($taxable + $lineTax, 2);

            $lines[] = [
                'product_id' => $product->id,
                'name' => $product->name,
                'sku' => $product->sku,
                'description' => $product->description,
                'specifications' => $product->specifications,
                'currency' => $product->currency ?: 'USD',
                'unit' => $product->unit,
                'unit_price' => $unitPrice,
                'quantity' => $quantity,
                'discount_percent' => $discountPercent,
                'tax_rate' => $taxRate,
                'line_subtotal' => $lineSubtotal,
                'line_discount' => $lineDiscount,
                'line_tax' => $lineTax,
                'line_total' => $lineTotal,
            ];

            $subtotal += $lineSubtotal;
            $discountTotal += $lineDiscount;
            $itemTaxTotal += $lineTax;
            $total += $lineTotal;
        }

        [$charges, $chargesTotal, $chargesTaxTotal] = $this->calculateCharges($chargeRows);

        return [
            'lines' => $lines,
            'charges' => $charges,
            'subtotal' => round($subtotal, 2),
            'discount_total' => round($discountTotal, 2),
            'additional_charges_total' => round($chargesTotal, 2),
            'additional_tax_total' => round($chargesTaxTotal, 2),
            'tax_total' => round($itemTaxTotal + $chargesTaxTotal, 2),
            'total' => round($total + $chargesTotal + $chargesTaxTotal, 2),
        ];
    }

    public function permittedDiscount(Product $product): float
    {
        $productCap = (float) ($product->max_discount_percent ?? self::MAX_DISCOUNT_PERCENT);
        $productCap = max(0.0, min(self::MAX_DISCOUNT_PERCENT, $productCap));

        return round($productCap, 2);
    }

    /**
     * @param  list<array{name:string, description?:string|null, amount:float|int|string, tax_treatment?:string|null, tax_rate?:float|int|string|null}>  $rows
     * @return array{0:list<array<string, mixed>>, 1:float, 2:float}
     */
    private function calculateCharges(array $rows): array
    {
        if (count($rows) > self::MAX_ADDITIONAL_CHARGES) {
            throw ValidationException::withMessages([
                'additional_charges' => 'Add at most '.self::MAX_ADDITIONAL_CHARGES.' additional charges.',
            ]);
        }

        $charges = [];
        $baseTotal = 0.0;
        $taxTotal = 0.0;

        foreach ($rows as $index => $row) {
            $name = trim((string) $row['name']);

            if ($name === '') {
                throw ValidationException::withMessages([
                    "additional_charges.$index.name" => 'An additional charge name is required.',
                ]);
            }

            $amount = round((float) $row['amount'], 2);

            if ($amount < 0 || $amount > self::MAX_CHARGE_AMOUNT) {
                throw ValidationException::withMessages([
                    "additional_charges.$index.amount" => 'The charge amount must be between 0 and '.self::MAX_CHARGE_AMOUNT.'.',
                ]);
            }

            $taxTreatment = (string) ($row['tax_treatment'] ?? QuotationAdditionalCharge::TAX_TREATMENT_NON_TAXABLE);

            if (! in_array($taxTreatment, QuotationAdditionalCharge::taxTreatments(), true)) {
                throw ValidationException::withMessages([
                    "additional_charges.$index.tax_treatment" => 'Select a valid tax treatment.',
                ]);
            }

            $taxRate = $taxTreatment === QuotationAdditionalCharge::TAX_TREATMENT_TAXABLE
                ? round((float) ($row['tax_rate'] ?? 0), 2)
                : 0.0;

            if ($taxRate < 0 || $taxRate > 100) {
                throw ValidationException::withMessages([
                    "additional_charges.$index.tax_rate" => 'The charge tax rate must be between 0 and 100.',
                ]);
            }

            $lineTax = round($amount * ($taxRate / 100), 2);

            $charges[] = [
                'name' => $name,
                'description' => isset($row['description']) ? trim((string) $row['description']) : null,
                'amount' => $amount,
                'tax_treatment' => $taxTreatment,
                'tax_rate' => $taxRate,
                'line_tax' => $lineTax,
                'sort_order' => $index,
            ];

            $baseTotal += $amount;
            $taxTotal += $lineTax;
        }

        return [$charges, round($baseTotal, 2), round($taxTotal, 2)];
    }
}
