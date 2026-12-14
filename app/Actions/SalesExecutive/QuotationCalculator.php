<?php

namespace App\Actions\SalesExecutive;

use App\Models\Department;
use App\Models\Item;
use App\Models\ItemSpecRow;
use App\Models\ItemSubProduct;
use App\Models\Product;
use App\Models\QuotationAdditionalCharge;
use App\Models\QuotationItem;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Server-side quotation arithmetic. Every amount is recomputed here; client
 * totals are always ignored.
 *
 * - Catalog lines: name, price, tax and discount cap come from the
 *   department's product catalog; client values for them are ignored.
 * - Custom lines: the sales executive's own name, unit, price and tax are
 *   kept (within limits), and every amount is still recomputed.
 * - Item lines (Items library, decision A8): priced like a custom line,
 *   unless the item has a fixed price; then its price, GST and discount cap
 *   come from the item. Included supply under it is never priced or
 *   counted; only chosen optional extras count. The spec "standard" each
 *   line is compared with comes from the server, never from the form.
 */
class QuotationCalculator
{
    /** Standard permitted line discount for quotations created in this module. */
    public const MAX_DISCOUNT_PERCENT = 25.0;

    public const MAX_ITEMS = 50;

    public const MAX_QUANTITY = 100000;

    public const MAX_ADDITIONAL_CHARGES = 20;

    public const MAX_CHARGE_AMOUNT = 1000000;

    /** Highest unit price accepted on a custom (typed) line. */
    public const MAX_UNIT_PRICE = 100000000;

    /** Custom lines may be discounted up to 100%; approval reviews it. */
    public const MAX_CUSTOM_DISCOUNT_PERCENT = 100.0;

    /**
     * @param  list<array<string, mixed>>  $rows  normalized lines: catalog, custom or item (with spec_rows, included and extras)
     * @param  list<array{name:string, description?:string|null, amount:float|int|string, tax_treatment?:string|null, tax_rate?:float|int|string|null}>  $chargeRows
     * @param  array<string, list<array{section: ?string, name: string, value: ?string, unit: ?string}>>  $standards  spec standards already on this quotation, by "item id|version"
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
    public function calculate(Department $department, array $rows, array $chargeRows = [], string $currency = 'USD', array $standards = []): array
    {
        if (count($rows) > self::MAX_ITEMS) {
            throw ValidationException::withMessages([
                'items' => 'A quotation holds at most '.self::MAX_ITEMS.' lines.',
            ]);
        }

        $productIds = [];
        $itemIds = [];
        foreach ($rows as $row) {
            if (self::isItem($row)) {
                $itemIds[] = (int) ($row['item_id'] ?? 0);
                foreach ([...self::subRows($row, 'included'), ...self::subRows($row, 'extras')] as $sub) {
                    $itemIds[] = (int) ($sub['child_item_id'] ?? 0);
                    $productIds[] = (int) ($sub['product_id'] ?? 0);
                }
            } elseif (! self::isCustom($row)) {
                $productIds[] = (int) ($row['product_id'] ?? 0);
            }
        }
        $productIds = array_values(array_unique($productIds));
        // Deleted items are loaded too: a line keeps its copy and is simply unlinked.
        $libraryItems = Item::withTrashed()
            ->where('department_id', $department->id)
            ->whereIn('id', array_values(array_unique(array_filter($itemIds))))
            ->with('specRows')
            ->get()
            ->keyBy('id');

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
            if (self::isItem($row)) {
                $line = $this->itemLine($index, $row, $currency, $libraryItems, $products, $standards);
                $lines[] = $line;
                foreach ([$line, ...$line['children']] as $part) {
                    $subtotal += $part['line_subtotal'];
                    $discountTotal += $part['line_discount'];
                    $itemTaxTotal += $part['line_tax'];
                    $total += $part['line_total'];
                }

                continue;
            }

            if (self::isCustom($row)) {
                $line = $this->customLine($index, $row, $currency);
                $lines[] = $line;
                $subtotal += $line['line_subtotal'];
                $discountTotal += $line['line_discount'];
                $itemTaxTotal += $line['line_tax'];
                $total += $line['line_total'];

                continue;
            }

            $product = $products->get((int) ($row['product_id'] ?? 0));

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

            // One currency per quotation: a catalog price in another currency
            // would be summed as if it were the same money.
            $productCurrency = strtoupper($product->currency ?: 'USD');
            if ($productCurrency !== strtoupper($currency)) {
                throw ValidationException::withMessages([
                    "items.$index.product_id" => $product->name.' is priced in '.$productCurrency.', but this quotation is in '.strtoupper($currency).'. Use one currency per quotation.',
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
                'line_type' => QuotationItem::TYPE_CATALOG,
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

    /**
     * @param  array<string, mixed>  $row
     */
    public static function isCustom(array $row): bool
    {
        return ($row['line_type'] ?? null) === QuotationItem::TYPE_CUSTOM;
    }

    /**
     * @param  array<string, mixed>  $row
     */
    public static function isItem(array $row): bool
    {
        return ($row['line_type'] ?? null) === QuotationItem::TYPE_ITEM;
    }

    /**
     * @param  array<string, mixed>  $row
     * @return list<array<string, mixed>>
     */
    private static function subRows(array $row, string $key): array
    {
        $list = $row[$key] ?? [];

        return is_array($list) ? array_values(array_filter($list, 'is_array')) : [];
    }

    /**
     * A main item line with its included and optional sub-lines under
     * "children". Amounts on the main line are its own; the caller adds the
     * chosen extras.
     *
     * @param  array<string, mixed>  $row
     * @param  Collection<int, Item>  $items
     * @param  Collection<int, Product>  $products
     * @param  array<string, list<array{section: ?string, name: string, value: ?string, unit: ?string}>>  $standards
     * @return array<string, mixed>
     */
    private function itemLine(int $index, array $row, string $currency, $items, $products, array $standards): array
    {
        $item = $this->libraryItem($items, $row['item_id'] ?? null, "items.$index.item_id");
        $fixed = $item !== null && $item->fixed_price;

        $name = trim((string) ($row['name'] ?? ''));
        if ($name === '') {
            $name = $item->name ?? '';
        }
        if ($name === '') {
            throw ValidationException::withMessages(["items.$index.name" => 'Give this line a name.']);
        }
        if (mb_strlen($name) > 160) {
            throw ValidationException::withMessages(["items.$index.name" => 'The line name may not be longer than 160 characters.']);
        }

        $quantity = (int) ($row['quantity'] ?? 0);
        if ($quantity < 1 || $quantity > self::MAX_QUANTITY) {
            throw ValidationException::withMessages(["items.$index.quantity" => 'Quantity must be between 1 and '.self::MAX_QUANTITY.'.']);
        }

        $specRows = $this->lineSpecRows($row['spec_rows'] ?? null);

        if ($fixed) {
            // The item's price plus the price of each choice picked on the line.
            $unitPrice = $item->priceFor($specRows);
            $taxRate = round((float) $item->tax_rate, 2);
            $cap = round(max(0.0, min(self::MAX_DISCOUNT_PERCENT, (float) ($item->max_discount_percent ?? 0))), 2);
        } else {
            $unitPrice = round((float) ($row['unit_price'] ?? 0), 2);
            $taxRate = round((float) ($row['tax_rate'] ?? 0), 2);
            $cap = self::MAX_CUSTOM_DISCOUNT_PERCENT;
        }

        if ($unitPrice <= 0 || $unitPrice > self::MAX_UNIT_PRICE) {
            throw ValidationException::withMessages([
                "items.$index.unit_price" => $fixed
                    ? 'This item has a fixed price of 0. Ask an approver to set its price.'
                    : 'Enter a unit price above 0 and up to '.self::MAX_UNIT_PRICE.'.',
            ]);
        }
        if ($item !== null) {
            $this->withinRange($item, $unitPrice, $specRows, $name, $currency, "items.$index.unit_price");
        }
        if ($taxRate < 0 || $taxRate > 100) {
            throw ValidationException::withMessages(["items.$index.tax_rate" => 'The tax rate must be between 0 and 100.']);
        }

        $discountPercent = round((float) ($row['discount_percent'] ?? 0), 2);
        if ($discountPercent < 0 || $discountPercent > $cap) {
            throw ValidationException::withMessages([
                "items.$index.discount_percent" => $fixed
                    ? 'This item has a fixed price; the most discount allowed is '.$cap.'%.'
                    : 'The discount must be between 0 and 100%.',
            ]);
        }

        // The lowest allowed price holds after the discount too.
        $range = $item?->priceRange($specRows);
        if ($range !== null && round($unitPrice * (1 - $discountPercent / 100), 2) < $range['min'] - 0.005) {
            throw ValidationException::withMessages([
                "items.$index.discount_percent" => 'This discount takes "'.$name.'" below its lowest price, '.$currency.' '.number_format($range['min'], 2).'.',
            ]);
        }

        [$version, $standard] = $this->specStandard($item, (int) ($row['item_version'] ?? 0), $standards);

        $description = trim((string) ($row['description'] ?? ''));
        $unit = trim((string) ($row['unit'] ?? ''));
        $sku = $item !== null ? $item->code : trim((string) ($row['sku'] ?? ''));

        $lineSubtotal = round($unitPrice * $quantity, 2);
        $lineDiscount = round($lineSubtotal * ($discountPercent / 100), 2);
        $taxable = $lineSubtotal - $lineDiscount;
        $lineTax = round($taxable * ($taxRate / 100), 2);

        $included = self::subRows($row, 'included');
        $extras = self::subRows($row, 'extras');
        if (count($included) + count($extras) > Item::MAX_SUB_PRODUCTS) {
            throw ValidationException::withMessages(["items.$index" => 'An item line has at most '.Item::MAX_SUB_PRODUCTS.' sub-products.']);
        }

        $children = [];
        foreach ($included as $subIndex => $sub) {
            $children[] = $this->subLine($index, "included.$subIndex", $sub, QuotationItem::ROLE_INCLUDED, $quantity, $currency, $items, $products);
        }
        foreach ($extras as $subIndex => $sub) {
            $children[] = $this->subLine($index, "extras.$subIndex", $sub, QuotationItem::ROLE_OPTIONAL, $quantity, $currency, $items, $products);
        }

        return [
            'product_id' => null,
            'item_id' => $item?->id,
            'item_version' => $item === null ? null : $version,
            'item_category' => $item?->category,
            // Datasheet pages come from the item, never from the form (A14).
            'attach_datasheet' => ($item->datasheet ?? []) !== [] && filter_var($row['attach_datasheet'] ?? false, FILTER_VALIDATE_BOOLEAN),
            'datasheet' => ($item->datasheet ?? []) === [] ? null : $item?->datasheet,
            'line_type' => QuotationItem::TYPE_ITEM,
            'line_role' => QuotationItem::ROLE_MAIN,
            'fixed_price' => $fixed,
            'name' => $name,
            'sku' => $sku === null || $sku === '' ? null : mb_substr($sku, 0, 60),
            'description' => $description === '' ? null : mb_substr($description, 0, 500),
            'specifications' => null,
            'spec_rows' => $specRows,
            'spec_standard' => $item === null ? null : $standard,
            'spec_changes' => $item === null ? 0 : self::countSpecChanges($specRows, $standard),
            'currency' => $currency,
            'unit' => $unit === '' ? null : mb_substr($unit, 0, 40),
            'unit_price' => $unitPrice,
            'quantity' => $quantity,
            'discount_percent' => $discountPercent,
            'tax_rate' => $taxRate,
            'line_subtotal' => $lineSubtotal,
            'line_discount' => $lineDiscount,
            'line_tax' => $lineTax,
            'line_total' => round($taxable + $lineTax, 2),
            'children' => $children,
        ];
    }

    /**
     * The department's library item for an id. Another department's id is
     * refused; a deleted item of this department unlinks the line, which
     * keeps its own copy.
     *
     * @param  Collection<int, Item>  $items
     */
    private function libraryItem($items, mixed $id, string $errorKey): ?Item
    {
        $id = (int) $id;
        if ($id <= 0) {
            return null;
        }

        $item = $items->get($id);
        if (! $item instanceof Item) {
            throw ValidationException::withMessages([$errorKey => 'This item is not available in your department.']);
        }

        return $item->trashed() ? null : $item;
    }

    /**
     * Refuses a price outside the item's allowed range (fixed-price and
     * unranged items have none).
     *
     * @param  list<array<string, mixed>>  $specRows
     */
    private function withinRange(Item $item, float $unitPrice, array $specRows, string $name, string $currency, string $errorKey): void
    {
        $range = $item->priceRange($specRows);
        if ($range === null || ($unitPrice >= $range['min'] - 0.005 && $unitPrice <= $range['max'] + 0.005)) {
            return;
        }

        throw ValidationException::withMessages([
            $errorKey => '"'.$name.'": the unit price must be from '.$currency.' '.number_format($range['min'], 2).' to '.number_format($range['max'], 2).'.',
        ]);
    }

    /**
     * One included or optional sub-line. Included lines are never priced.
     * An optional extra that is a fixed-price item takes the item's price.
     *
     * @param  array<string, mixed>  $sub
     * @param  Collection<int, Item>  $items
     * @param  Collection<int, Product>  $products
     * @return array<string, mixed>
     */
    private function subLine(int $index, string $path, array $sub, string $role, int $mainQuantity, string $currency, $items, $products): array
    {
        $error = fn (string $message) => ValidationException::withMessages(["items.$index.$path" => $message]);

        $child = $this->libraryItem($items, $sub['child_item_id'] ?? null, "items.$index.$path");
        $productId = (int) ($sub['product_id'] ?? 0);
        $product = $child === null && $productId > 0 ? $products->get($productId) : null;
        if ($child === null && $productId > 0 && ! $product instanceof Product) {
            throw $error('This product is not available in your department.');
        }
        $product = $product instanceof Product ? $product : null;

        $name = trim((string) ($sub['name'] ?? ''));
        if ($name === '') {
            $name = $child->name ?? $product->name ?? '';
        }
        if ($name === '' || mb_strlen($name) > 150) {
            throw $error('Each sub-product needs a name of up to 150 characters.');
        }

        $perMain = (int) ($sub['per_main'] ?? 1);
        $followsMain = filter_var($sub['follows_main'] ?? true, FILTER_VALIDATE_BOOLEAN);
        $quantity = $followsMain ? $perMain * $mainQuantity : $perMain;
        if ($perMain < 1 || $quantity > self::MAX_QUANTITY) {
            throw $error('"'.$name.'": the quantity must be from 1 to '.self::MAX_QUANTITY.'.');
        }

        // The brand picked for this sub-line, one the item really offers.
        $choice = $child?->brandChoice();
        $brandRows = [];
        if ($choice !== null) {
            $brand = trim((string) ($sub['brand'] ?? '')) ?: $choice['value'];
            if (! in_array($brand, $choice['options'], true)) {
                throw $error('"'.$name.'": choose one of its brands.');
            }
            $brandRows = [['section' => 'General', 'name' => $choice['name'], 'value' => $brand, 'unit' => null, 'is_key' => false, 'is_printed' => true]];
        }

        $optional = $role === QuotationItem::ROLE_OPTIONAL;
        $chosen = $optional && filter_var($sub['chosen'] ?? false, FILTER_VALIDATE_BOOLEAN);
        $unitPrice = 0.0;
        $taxRate = 0.0;
        $fixed = false;

        if ($optional) {
            $fixed = $child !== null && $child->fixed_price;
            $unitPrice = round($fixed ? $child->priceFor($brandRows) : (float) ($sub['unit_price'] ?? 0), 2);
            $taxRate = round($fixed ? (float) $child->tax_rate : (float) ($sub['tax_rate'] ?? 0), 2);
            if ($unitPrice < 0 || $unitPrice > self::MAX_UNIT_PRICE || $taxRate < 0 || $taxRate > 100) {
                throw $error('"'.$name.'": enter a price up to '.self::MAX_UNIT_PRICE.' and GST from 0 to 100.');
            }
            // The brand's range; choices not made on a sub-line allow their whole span.
            if ($chosen && $child !== null) {
                $this->withinRange($child, $unitPrice, $brandRows, $name, $currency, "items.$index.$path");
            }
        }

        $label = (string) ($sub['label'] ?? '');
        $note = trim((string) ($sub['note'] ?? ''));
        $unit = trim((string) ($sub['unit'] ?? ''));
        $lineSubtotal = $chosen ? round($unitPrice * $quantity, 2) : 0.0;
        $lineTax = round($lineSubtotal * ($taxRate / 100), 2);

        return [
            'product_id' => $product?->id,
            'item_id' => $child?->id,
            'item_version' => $child?->version,
            // The library item's own picture prints beside the sub-line.
            'image_id' => $child?->image_id,
            'hide_image' => filter_var($sub['hide_image'] ?? false, FILTER_VALIDATE_BOOLEAN),
            'line_type' => QuotationItem::TYPE_ITEM,
            'line_role' => $role,
            'is_chosen' => $optional ? $chosen : true,
            'follows_main' => $followsMain,
            'per_main' => $perMain,
            'sub_label' => isset(ItemSubProduct::LABELS[$label]) ? $label : 'accessory',
            'note' => $note === '' ? null : mb_substr($note, 0, 255),
            'fixed_price' => $fixed,
            'name' => $name,
            'sku' => $child->code ?? $product?->sku,
            // Printed under the sub-line's name.
            'description' => $brandRows === [] ? null : $choice['name'].': '.$brandRows[0]['value'],
            'specifications' => null,
            'spec_rows' => $brandRows === [] ? null : $brandRows,
            'currency' => $currency,
            'unit' => $unit === '' ? null : mb_substr($unit, 0, 40),
            'unit_price' => $unitPrice,
            'quantity' => $quantity,
            'discount_percent' => 0.0,
            'tax_rate' => $taxRate,
            'line_subtotal' => $lineSubtotal,
            'line_discount' => 0.0,
            'line_tax' => $lineTax,
            'line_total' => round($lineSubtotal + $lineTax, 2),
        ];
    }

    /**
     * The line's own copy of the spec table, cleaned: at most 150 rows and 4
     * key specs; rows without a parameter are dropped.
     *
     * @return list<array{section: ?string, name: string, value: ?string, unit: ?string, is_key: bool, is_printed: bool}>
     */
    private function lineSpecRows(mixed $rows): array
    {
        $out = [];
        $keys = 0;
        $clip = fn (mixed $value, int $max): ?string => is_scalar($value) && trim((string) $value) !== '' ? mb_substr(trim((string) $value), 0, $max) : null;

        foreach (is_array($rows) ? array_slice($rows, 0, Item::MAX_SPEC_ROWS) : [] as $row) {
            if (! is_array($row)) {
                continue;
            }
            $name = $clip($row['name'] ?? null, 120);
            if ($name === null) {
                continue;
            }
            $isKey = filter_var($row['is_key'] ?? false, FILTER_VALIDATE_BOOLEAN) && $keys < Item::MAX_KEY_SPECS;
            $keys += $isKey ? 1 : 0;
            $out[] = [
                'section' => $clip($row['section'] ?? null, 80),
                'name' => $name,
                'value' => $clip($row['value'] ?? null, 255),
                'unit' => $clip($row['unit'] ?? null, 30),
                'is_key' => $isKey,
                'is_printed' => filter_var($row['is_printed'] ?? true, FILTER_VALIDATE_BOOLEAN),
            ];
        }

        return $out;
    }

    /**
     * The saved item's spec rows the line is compared with (A10, A11). A
     * version already on this quotation keeps its standard; anything else
     * takes the item as it is now.
     *
     * @param  array<string, list<array{section: ?string, name: string, value: ?string, unit: ?string}>>  $standards
     * @return array{0: int, 1: list<array{section: ?string, name: string, value: ?string, unit: ?string}>}
     */
    private function specStandard(?Item $item, int $version, array $standards): array
    {
        if ($item === null) {
            return [0, []];
        }

        if ($version > 0 && isset($standards[$item->id.'|'.$version])) {
            return [$version, $standards[$item->id.'|'.$version]];
        }

        return [$item->version, array_values($item->specRows->map(fn (ItemSpecRow $row): array => [
            'section' => $row->section,
            'name' => $row->name,
            'value' => $row->value,
            'unit' => $row->unit,
            // The choices the item offers: picking one of them is not a change.
            ...($row->options === null ? [] : ['options' => $row->options]),
            // What each choice adds to the price, and the spec a choice goes along with.
            ...($row->option_prices === null ? [] : ['option_prices' => $row->option_prices]),
            ...($row->options === null || $row->follows === null ? [] : ['follows' => $row->follows]),
        ])->all())];
    }

    /**
     * How many spec rows differ from the standard: changed values, added
     * rows and removed rows. A blank section continues the one above.
     *
     * @param  list<array{section: ?string, name: string, value: ?string, unit: ?string, is_key?: bool, is_printed?: bool}>  $rows
     * @param  list<array{section: ?string, name: string, value: ?string, unit: ?string, options?: list<string>}>  $standard
     */
    public static function countSpecChanges(array $rows, array $standard): int
    {
        $text = fn (?string $value, ?string $unit): string => mb_strtolower(trim(($value ?? '').' '.($unit ?? '')));
        $index = function (array $list): array {
            $out = [];
            $section = '';
            foreach ($list as $row) {
                $section = ($row['section'] ?? null) ?: $section;
                $out[mb_strtolower($section.'|'.$row['name'])] = mb_strtolower(trim(($row['value'] ?? '').' '.($row['unit'] ?? '')));
            }

            return $out;
        };

        // What the item offers as a choice, per row, next to its default.
        $offered = [];
        $section = '';
        foreach ($standard as $row) {
            $section = ($row['section'] ?? null) ?: $section;
            foreach ($row['options'] ?? [] as $option) {
                $offered[mb_strtolower($section.'|'.$row['name'])][] = $text((string) $option, $row['unit'] ?? null);
            }
        }

        $mine = $index($rows);
        $base = $index($standard);
        $changes = 0;
        foreach ($mine as $key => $value) {
            $changes += (! array_key_exists($key, $base) || ($base[$key] !== $value && ! in_array($value, $offered[$key] ?? [], true))) ? 1 : 0;
        }
        foreach (array_keys($base) as $key) {
            $changes += array_key_exists($key, $mine) ? 0 : 1;
        }

        return $changes;
    }

    /**
     * A typed line: the executive's own name, unit, price and tax, with every
     * amount recomputed here.
     *
     * @param  array<string, mixed>  $row
     * @return array{product_id:null, line_type:string, name:string, sku:null, description:?string, specifications:null, currency:string, unit:?string, unit_price:float, quantity:int, discount_percent:float, tax_rate:float, line_subtotal:float, line_discount:float, line_tax:float, line_total:float}
     */
    private function customLine(int $index, array $row, string $currency): array
    {
        $name = trim((string) ($row['name'] ?? ''));

        if ($name === '') {
            throw ValidationException::withMessages([
                "items.$index.name" => 'Give this line a name.',
            ]);
        }

        if (mb_strlen($name) > 160) {
            throw ValidationException::withMessages([
                "items.$index.name" => 'The line name may not be longer than 160 characters.',
            ]);
        }

        $quantity = (int) ($row['quantity'] ?? 0);

        if ($quantity < 1 || $quantity > self::MAX_QUANTITY) {
            throw ValidationException::withMessages([
                "items.$index.quantity" => 'Quantity must be between 1 and '.self::MAX_QUANTITY.'.',
            ]);
        }

        $unitPrice = round((float) ($row['unit_price'] ?? 0), 2);

        if ($unitPrice <= 0 || $unitPrice > self::MAX_UNIT_PRICE) {
            throw ValidationException::withMessages([
                "items.$index.unit_price" => 'Enter a unit price above 0 and up to '.self::MAX_UNIT_PRICE.'.',
            ]);
        }

        $taxRate = round((float) ($row['tax_rate'] ?? 0), 2);

        if ($taxRate < 0 || $taxRate > 100) {
            throw ValidationException::withMessages([
                "items.$index.tax_rate" => 'The tax rate must be between 0 and 100.',
            ]);
        }

        $discountPercent = round((float) ($row['discount_percent'] ?? 0), 2);

        if ($discountPercent < 0 || $discountPercent > self::MAX_CUSTOM_DISCOUNT_PERCENT) {
            throw ValidationException::withMessages([
                "items.$index.discount_percent" => 'The discount must be between 0 and 100%.',
            ]);
        }

        $description = trim((string) ($row['description'] ?? ''));
        $unit = trim((string) ($row['unit'] ?? ''));

        $lineSubtotal = round($unitPrice * $quantity, 2);
        $lineDiscount = round($lineSubtotal * ($discountPercent / 100), 2);
        $taxable = $lineSubtotal - $lineDiscount;
        $lineTax = round($taxable * ($taxRate / 100), 2);

        return [
            'product_id' => null,
            'line_type' => QuotationItem::TYPE_CUSTOM,
            'name' => $name,
            'sku' => null,
            'description' => $description === '' ? null : mb_substr($description, 0, 500),
            'specifications' => null,
            'currency' => $currency,
            'unit' => $unit === '' ? null : mb_substr($unit, 0, 40),
            'unit_price' => $unitPrice,
            'quantity' => $quantity,
            'discount_percent' => $discountPercent,
            'tax_rate' => $taxRate,
            'line_subtotal' => $lineSubtotal,
            'line_discount' => $lineDiscount,
            'line_tax' => $lineTax,
            'line_total' => round($taxable + $lineTax, 2),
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
