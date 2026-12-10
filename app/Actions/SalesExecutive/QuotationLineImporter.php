<?php

namespace App\Actions\SalesExecutive;

use App\Models\Department;
use App\Models\Product;

/**
 * Reads quotation lines from a CSV/TSV file or rows pasted from a
 * spreadsheet, and says what each row would become. It adds nothing and
 * saves nothing: the form turns chosen rows into lines, and the server
 * recomputes every amount when the quotation is saved, as for typed lines.
 *
 * - Columns are guessed from the headings ("Qty", "Rate", "GST %"...), or
 *   taken from $columns when the user has changed them.
 * - A row that matches an active catalog product (SKU first, then exact
 *   name) keeps the catalog price, tax and discount limit.
 * - Other rows become custom lines with the file's price, unit and tax.
 * - Total rows ("Total", "GST", "Grand total") and empty rows are skipped.
 * - Numbers such as "1,25,000", "₹ 1,25,000.00" and "1.25 L" are read;
 *   text is never guessed into a number.
 */
final class QuotationLineImporter
{
    public const MAX_BYTES = 1048576;

    public const MAX_ROWS = 500;

    public const MAX_COLUMNS = 30;

    /** Fields a column can be read as, in the order of the sample file. */
    public const FIELDS = ['name', 'sku', 'description', 'quantity', 'unit', 'unit_price', 'discount_percent', 'tax_rate'];

    /** Column order assumed when the rows have no heading row. */
    private const POSITIONAL = ['name', 'quantity', 'unit', 'unit_price', 'discount_percent', 'tax_rate'];

    /** Normalised headings (lower case, letters and digits only) per field. */
    private const HEADINGS = [
        'name' => ['item', 'items', 'item name', 'name', 'product', 'product name', 'service', 'product service', 'particulars', 'description of goods', 'goods'],
        'sku' => ['sku', 'model', 'model no', 'model number', 'code', 'item code', 'product code', 'part no', 'part number'],
        'description' => ['description', 'details', 'specification', 'specifications', 'remarks', 'notes'],
        'quantity' => ['qty', 'quantity', 'nos', 'no of units', 'units required'],
        'unit' => ['unit', 'units', 'uom', 'unit of measure'],
        'unit_price' => ['unit price', 'price', 'rate', 'unit rate', 'price per unit', 'rate per unit', 'unit cost', 'cost', 'basic price', 'basic rate'],
        'discount_percent' => ['disc', 'discount', 'discount percent', 'disc percent'],
        'tax_rate' => ['gst', 'gst rate', 'tax', 'tax rate', 'vat', 'vat rate', 'igst'],
    ];

    private const TOTAL_ROW = '/^(sub ?total|total|grand total|net total|total amount|gst|igst|cgst|sgst|tax|vat|round ?off)$/';

    private const NUMBER_WORDS = [
        'one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'seven' => 7,
        'eight' => 8, 'nine' => 9, 'ten' => 10, 'eleven' => 11, 'twelve' => 12, 'fifteen' => 15,
        'twenty' => 20, 'dozen' => 12,
    ];

    /**
     * @param  list<string|null>|null  $columns  The field for each column (null = ignore), or null to guess.
     * @return array{
     *     columns: list<array{index:int, heading:?string, field:?string}>,
     *     has_header: bool,
     *     truncated: bool,
     *     rows: list<array{row:int, status:'catalog'|'new'|'attention'|'skipped', reason:?string, label:string, line:?array<string, mixed>}>,
     *     counts: array{catalog:int, new:int, attention:int, skipped:int}
     * }
     */
    public function parse(string $content, Department $department, ?array $columns = null): array
    {
        $records = $this->records($this->toUtf8($content));
        $truncated = false;

        if ($records === []) {
            return ['columns' => [], 'has_header' => false, 'truncated' => false, 'rows' => [], 'counts' => ['catalog' => 0, 'new' => 0, 'attention' => 0, 'skipped' => 0]];
        }

        $width = min(self::MAX_COLUMNS, max(array_map('count', $records)));
        $guessed = $this->guessHeader($records[0], $width);
        $hasHeader = $guessed !== null;
        $headings = $hasHeader ? array_map(fn (int $i): ?string => $this->clean($records[0][$i] ?? null), range(0, $width - 1)) : array_fill(0, $width, null);
        $fields = $columns !== null
            ? $this->fieldsFrom($columns, $width)
            : ($guessed ?? $this->positional($width));
        $dataRows = $hasHeader ? array_slice($records, 1, null, true) : $records;

        if (count($dataRows) > self::MAX_ROWS) {
            $dataRows = array_slice($dataRows, 0, self::MAX_ROWS, true);
            $truncated = true;
        }

        $products = $this->catalog($department);
        $rows = [];
        $counts = ['catalog' => 0, 'new' => 0, 'attention' => 0, 'skipped' => 0];

        foreach ($dataRows as $index => $record) {
            $row = $this->row($record, $fields, $index + 1, $products);

            if ($row === null) {
                continue;
            }

            $counts[$row['status']]++;
            $rows[] = $row;
        }

        return [
            'columns' => array_map(fn (int $i): array => ['index' => $i, 'heading' => $headings[$i], 'field' => $fields[$i]], range(0, $width - 1)),
            'has_header' => $hasHeader,
            'truncated' => $truncated,
            'rows' => $rows,
            'counts' => $counts,
        ];
    }

    /**
     * Reads a plain number: "1,25,000", "₹ 1,25,000.00", "$1,250.50", "18%",
     * "1.25 L" (lakh) or "2 Cr" (crore). Returns null for anything else.
     */
    public static function number(?string $raw): ?float
    {
        $value = mb_strtolower(trim((string) $raw));

        if ($value === '') {
            return null;
        }

        $value = (string) preg_replace('/^(rs\.?|inr|usd|eur|gbp|aed|sar|pkr)\s*/u', '', $value);
        $value = (string) preg_replace('/\s*(rs\.?|inr|usd|eur|gbp|aed|sar|pkr|\/-)$/u', '', $value);
        $value = str_replace(['₹', '$', '€', '£', '%', "\u{00a0}"], '', $value);
        $multiplier = 1.0;

        if (preg_match('/^(.*?)\s*(l|lac|lacs|lakh|lakhs|cr|crore|crores)$/u', $value, $match) === 1) {
            $value = $match[1];
            $multiplier = in_array($match[2], ['cr', 'crore', 'crores'], true) ? 10000000.0 : 100000.0;
        }

        $value = str_replace([',', ' '], '', $value);

        if (preg_match('/^-?\d+(\.\d+)?$/', $value) !== 1) {
            return null;
        }

        return round((float) $value * $multiplier, 2);
    }

    /**
     * Reads a quantity and an optional unit: "4", "2 nos", "10 pcs", "two".
     *
     * @return array{0: ?float, 1: ?string}
     */
    public static function quantity(?string $raw): array
    {
        $value = trim((string) $raw);

        if ($value === '') {
            return [null, null];
        }

        if (preg_match('/^([\d.,]+)\s*([a-zA-Z.]{1,12})?$/u', $value, $match) === 1) {
            $number = self::number($match[1]);
            $unit = isset($match[2]) ? rtrim($match[2], '.') : null;

            return [$number, $unit];
        }

        $word = mb_strtolower($value);

        return [isset(self::NUMBER_WORDS[$word]) ? (float) self::NUMBER_WORDS[$word] : null, null];
    }

    /**
     * @return list<list<string|null>>
     */
    private function records(string $content): array
    {
        $content = str_replace(["\r\n", "\r"], "\n", $content);
        $firstLine = strtok($content, "\n") ?: '';
        $delimiter = match (true) {
            str_contains($firstLine, "\t") => "\t",
            substr_count($firstLine, ';') > substr_count($firstLine, ',') => ';',
            default => ',',
        };

        $handle = fopen('php://temp', 'r+');

        if ($handle === false) {
            return [];
        }

        fwrite($handle, $content);
        rewind($handle);
        $records = [];

        // One heading row, MAX_ROWS data rows and one more to know it was cut.
        while (count($records) < self::MAX_ROWS + 2 && ($record = fgetcsv($handle, 0, $delimiter, '"', '')) !== false) {
            $record = array_map(fn ($cell): ?string => $cell === null ? null : (string) $cell, $record);

            if (array_filter($record, fn (?string $cell): bool => $cell !== null && trim($cell) !== '') === []) {
                continue;
            }

            $records[] = $record;
        }

        fclose($handle);

        return $records;
    }

    private function toUtf8(string $content): string
    {
        if (str_starts_with($content, "\xEF\xBB\xBF")) {
            $content = substr($content, 3);
        }

        if (! mb_check_encoding($content, 'UTF-8')) {
            $content = (string) mb_convert_encoding($content, 'UTF-8', 'Windows-1252');
        }

        return $content;
    }

    /**
     * The field of each column when the first record is a heading row (at
     * least two headings recognised), otherwise null.
     *
     * @param  list<string|null>  $first
     * @return list<string|null>|null
     */
    private function guessHeader(array $first, int $width): ?array
    {
        $fields = [];
        $used = [];

        for ($i = 0; $i < $width; $i++) {
            $key = $this->headingKey($first[$i] ?? null);
            $field = null;

            foreach (self::HEADINGS as $candidate => $aliases) {
                if (! isset($used[$candidate]) && in_array($key, $aliases, true)) {
                    $field = $candidate;
                    $used[$candidate] = true;
                    break;
                }
            }

            $fields[] = $field;
        }

        if (count($used) < 2) {
            return null;
        }

        // A file with only a Description column uses it as the item name.
        if (! isset($used['name']) && isset($used['description'])) {
            $fields = array_map(fn (?string $field): ?string => $field === 'description' ? 'name' : $field, $fields);
        }

        return $fields;
    }

    private function headingKey(?string $heading): string
    {
        return trim((string) preg_replace('/[^a-z0-9]+/', ' ', mb_strtolower(trim((string) $heading))));
    }

    /**
     * @return list<string|null>
     */
    private function positional(int $width): array
    {
        return array_map(fn (int $i): ?string => self::POSITIONAL[$i] ?? null, range(0, $width - 1));
    }

    /**
     * @param  list<string|null>  $columns
     * @return list<string|null>
     */
    private function fieldsFrom(array $columns, int $width): array
    {
        $fields = [];
        $used = [];

        for ($i = 0; $i < $width; $i++) {
            $field = $columns[$i] ?? null;
            $valid = is_string($field) && in_array($field, self::FIELDS, true) && ! isset($used[$field]);
            $fields[] = $valid ? $field : null;

            if ($valid) {
                $used[$field] = true;
            }
        }

        return $fields;
    }

    /**
     * @return array{bySku: array<string, Product>, byName: array<string, Product>}
     */
    private function catalog(Department $department): array
    {
        $bySku = [];
        $byName = [];

        Product::query()
            ->where('department_id', $department->id)
            ->where('status', Product::STATUS_ACTIVE)
            ->orderBy('id')
            ->each(function (Product $product) use (&$bySku, &$byName): void {
                if ($product->sku !== null && trim($product->sku) !== '') {
                    $bySku[mb_strtolower(trim($product->sku))] ??= $product;
                }

                $byName[mb_strtolower(trim($product->name))] ??= $product;
            });

        return ['bySku' => $bySku, 'byName' => $byName];
    }

    /**
     * @param  list<string|null>  $record
     * @param  list<string|null>  $fields
     * @param  array{bySku: array<string, Product>, byName: array<string, Product>}  $products
     * @return array{row:int, status:'catalog'|'new'|'attention'|'skipped', reason:?string, label:string, line:?array<string, mixed>}|null
     */
    private function row(array $record, array $fields, int $rowNumber, array $products): ?array
    {
        $cells = [];

        foreach ($fields as $i => $field) {
            if ($field !== null) {
                $cells[$field] = $this->clean($record[$i] ?? null);
            }
        }

        $name = $cells['name'] ?? null;
        $sku = $cells['sku'] ?? null;

        if ($name === null && $sku === null && array_filter($cells) === []) {
            return null;
        }

        $label = $name ?? $sku ?? 'Row '.$rowNumber;
        $attention = fn (string $reason): array => ['row' => $rowNumber, 'status' => 'attention', 'reason' => $reason, 'label' => $label, 'line' => null];

        if ($name !== null && preg_match(self::TOTAL_ROW, $this->headingKey($name)) === 1) {
            return ['row' => $rowNumber, 'status' => 'skipped', 'reason' => 'A total row', 'label' => $label, 'line' => null];
        }

        [$quantity, $quantityUnit] = self::quantity($cells['quantity'] ?? null);

        if (($cells['quantity'] ?? null) === null) {
            return $attention('No quantity');
        }

        if ($quantity === null) {
            return $attention('The quantity "'.$cells['quantity'].'" is not a number');
        }

        if ($quantity < 1 || $quantity > QuotationCalculator::MAX_QUANTITY || floor($quantity) !== $quantity) {
            return $attention('The quantity must be a whole number from 1 to '.number_format(QuotationCalculator::MAX_QUANTITY));
        }

        $discountRaw = $cells['discount_percent'] ?? null;
        $discount = $discountRaw === null ? 0.0 : self::number($discountRaw);

        if ($discount === null || $discount < 0 || $discount > 100) {
            return $attention('The discount "'.$discountRaw.'" is not a percentage from 0 to 100');
        }

        $product = ($sku !== null ? ($products['bySku'][mb_strtolower($sku)] ?? null) : null)
            ?? ($name !== null ? ($products['byName'][mb_strtolower($name)] ?? null) : null);

        if ($product instanceof Product) {
            return $this->catalogRow($product, $rowNumber, (int) $quantity, $discount, $cells['unit_price'] ?? null);
        }

        if ($name === null) {
            return $attention('No item name, and the code matches no catalog product');
        }

        if (mb_strlen($name) > 160) {
            return $attention('The item name is longer than 160 characters');
        }

        $priceRaw = $cells['unit_price'] ?? null;
        $price = self::number($priceRaw);

        if ($priceRaw === null) {
            return $attention('No price');
        }

        if ($price === null || $price <= 0 || $price > QuotationCalculator::MAX_UNIT_PRICE) {
            return $attention('The price "'.$priceRaw.'" is not a number above 0');
        }

        $taxRaw = $cells['tax_rate'] ?? null;
        $tax = $taxRaw === null ? 0.0 : self::number($taxRaw);

        if ($tax === null || $tax < 0 || $tax > 100) {
            return $attention('The tax "'.$taxRaw.'" is not a percentage from 0 to 100');
        }

        $unit = $cells['unit'] ?? $quantityUnit;
        $description = $cells['description'] ?? null;

        return [
            'row' => $rowNumber,
            'status' => 'new',
            'reason' => null,
            'label' => $label,
            'line' => [
                'line_type' => 'custom',
                'name' => $name,
                'description' => $description === null ? null : mb_substr($description, 0, 500),
                'unit' => $unit === null ? null : mb_substr($unit, 0, 40),
                'quantity' => (int) $quantity,
                'unit_price' => $price,
                'tax_rate' => $tax,
                'discount_percent' => $discount,
            ],
        ];
    }

    /**
     * @return array{row:int, status:'catalog', reason:?string, label:string, line:array<string, mixed>}
     */
    private function catalogRow(Product $product, int $rowNumber, int $quantity, float $discount, ?string $filePrice): array
    {
        $cap = min((float) ($product->max_discount_percent ?? QuotationCalculator::MAX_DISCOUNT_PERCENT), QuotationCalculator::MAX_DISCOUNT_PERCENT);
        $catalogPrice = round((float) $product->unit_price, 2);
        $notes = [];
        $filePriceNumber = self::number($filePrice);

        if ($filePriceNumber !== null && abs($filePriceNumber - $catalogPrice) >= 0.01) {
            $notes[] = 'catalog price kept';
        }

        if ($discount > $cap) {
            $notes[] = 'discount limited to '.rtrim(rtrim(number_format($cap, 2), '0'), '.').'%';
            $discount = $cap;
        }

        return [
            'row' => $rowNumber,
            'status' => 'catalog',
            'reason' => $notes === [] ? null : ucfirst(implode('; ', $notes)),
            'label' => $product->name,
            'line' => [
                'line_type' => 'catalog',
                'product_id' => $product->id,
                'name' => $product->name,
                'sku' => $product->sku,
                'unit' => $product->unit,
                'quantity' => $quantity,
                'unit_price' => $catalogPrice,
                'currency' => $product->currency ?: 'USD',
                'tax_rate' => round((float) $product->tax_rate, 2),
                'discount_percent' => $discount,
            ],
        ];
    }

    private function clean(?string $value): ?string
    {
        $value = trim((string) preg_replace('/\s+/u', ' ', (string) $value));

        return $value === '' ? null : $value;
    }
}
