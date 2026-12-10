<?php

namespace App\Actions\SalesExecutive;

use App\Models\Customer;
use App\Models\Department;
use App\Models\Item;
use App\Models\Product;

/**
 * Reads quotation lines from a CSV/TSV file, rows pasted from a
 * spreadsheet, or the rows of an Excel sheet (read by App\Support\XlsxReader),
 * and says what each row would become. It adds nothing and
 * saves nothing: the form turns chosen rows into lines, and the server
 * recomputes every amount when the quotation is saved, as for typed lines.
 *
 * - Columns are guessed from the headings ("Qty", "Rate", "GST %"...), or
 *   taken from $columns when the user has changed them.
 * - A row that matches an active catalog product (SKU first, then exact
 *   name) keeps the catalog price, tax and discount limit.
 * - Then a saved item in Items (code first, then exact name) becomes an
 *   Items line; the form loads it from the library.
 * - Other rows become custom lines with the file's price, unit and tax.
 * - Customer columns (name, company, phone, email) give the customer from
 *   the file, matched to a saved customer by phone, then email, then company.
 * - Total rows ("Total", "GST", "Grand total") and empty rows are skipped.
 * - Numbers such as "1,25,000", "₹ 1,25,000.00" and "1.25 L" are read;
 *   text is never guessed into a number.
 */
final class QuotationLineImporter
{
    public const MAX_BYTES = 1048576;

    public const MAX_ROWS = 500;

    public const MAX_COLUMNS = 30;

    /** How many opening rows are looked at, and offered, for the column names. */
    public const HEADER_ROWS = 10;

    /** Fields a column can be read as, in the order of the sample file. */
    public const FIELDS = [
        'name', 'sku', 'description', 'quantity', 'unit', 'unit_price', 'discount_percent', 'tax_rate', 'picture',
        'customer_name', 'customer_company', 'customer_phone', 'customer_email',
    ];

    /** Fields that describe the customer, not a line. */
    private const CUSTOMER_FIELDS = ['customer_name', 'customer_company', 'customer_phone', 'customer_email'];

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
        'picture' => ['image', 'images', 'photo', 'photos', 'picture', 'pictures', 'image file', 'photo file', 'image name'],
        'customer_name' => ['customer', 'customer name', 'contact person', 'contact name', 'client', 'client name', 'buyer'],
        'customer_company' => ['company', 'company name', 'firm', 'firm name', 'organisation', 'organization', 'customer company'],
        'customer_phone' => ['phone', 'mobile', 'mobile no', 'phone no', 'phone number', 'contact no', 'contact number', 'whatsapp', 'tel', 'telephone'],
        'customer_email' => ['email', 'e mail', 'email id', 'mail', 'email address'],
    ];

    private const TOTAL_ROW = '/^(sub ?total|total|grand total|net total|total amount|gst|igst|cgst|sgst|tax|vat|round ?off)$/';

    private const NUMBER_WORDS = [
        'one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'seven' => 7,
        'eight' => 8, 'nine' => 9, 'ten' => 10, 'eleven' => 11, 'twelve' => 12, 'fifteen' => 15,
        'twenty' => 20, 'dozen' => 12,
    ];

    /**
     * @param  list<string|null>|null  $columns  The field for each column (null = ignore), or null to guess.
     * @param  bool|null  $header  Whether the first row holds the column names; null to guess.
     * @param  int|null  $headerRow  Which non-empty row (from 1) holds the column names, 0 for none; null to use $header.
     * @return array{
     *     columns: list<array{index:int, heading:?string, field:?string, example:?string}>,
     *     has_header: bool,
     *     header_row: int,
     *     header_choices: list<array{index:int, row:int, preview:string}>,
     *     truncated: bool,
     *     rows: list<array{row:int, status:'catalog'|'item'|'new'|'attention'|'skipped', reason:?string, label:string, line:?array<string, mixed>, picture_name:?string}>,
     *     counts: array{catalog:int, item:int, new:int, attention:int, skipped:int},
     *     customer: array{name:?string, company:?string, phone:?string, email:?string, saved:?array{id:int, name:string, company:?string}}|null
     * }
     */
    public function parse(string $content, Department $department, ?array $columns = null, ?bool $header = null, ?int $headerRow = null): array
    {
        return $this->parseRecords($this->textRecords($content), $department, $columns, $header, $headerRow);
    }

    /**
     * The non-empty rows of CSV/TSV text (UTF-8 or Windows-1252), each with
     * its line number. Also used by the Items import for a CSV file.
     *
     * @return list<array{row: int, cells: list<string|null>}>
     */
    public function textRecords(string $content): array
    {
        $records = [];
        foreach ($this->records($this->toUtf8($content)) as $index => $cells) {
            $records[] = ['row' => $index + 1, 'cells' => $cells];
        }

        return $records;
    }

    /**
     * The same reading for rows that come with their own row numbers, such
     * as an Excel sheet's.
     *
     * @param  list<array{row: int, cells: list<string|null>}>  $records
     * @param  list<string|null>|null  $columns
     * @param  bool|null  $header  Whether the first row holds the column names; null to guess.
     * @param  int|null  $headerRow  Which non-empty row (from 1) holds the column names, 0 for none; null to use $header.
     * @return array{
     *     columns: list<array{index:int, heading:?string, field:?string, example:?string}>,
     *     has_header: bool,
     *     header_row: int,
     *     header_choices: list<array{index:int, row:int, preview:string}>,
     *     truncated: bool,
     *     rows: list<array{row:int, status:'catalog'|'item'|'new'|'attention'|'skipped', reason:?string, label:string, line:?array<string, mixed>, picture_name:?string}>,
     *     counts: array{catalog:int, item:int, new:int, attention:int, skipped:int},
     *     customer: array{name:?string, company:?string, phone:?string, email:?string, saved:?array{id:int, name:string, company:?string}}|null
     * }
     */
    public function parseRecords(array $records, Department $department, ?array $columns = null, ?bool $header = null, ?int $headerRow = null): array
    {
        $truncated = false;
        $counts = ['catalog' => 0, 'item' => 0, 'new' => 0, 'attention' => 0, 'skipped' => 0];

        if ($records === []) {
            return ['columns' => [], 'has_header' => false, 'header_row' => 0, 'header_choices' => [], 'truncated' => false, 'rows' => [], 'counts' => $counts, 'customer' => null];
        }

        $width = max(1, min(self::MAX_COLUMNS, max(array_map(fn (array $record): int => count($record['cells']), $records))));

        // Which row holds the column names: picked by hand, the "first row"
        // tick, or guessed from the opening rows (a title or a note above the
        // table is common). Rows above it are not items.
        if ($headerRow !== null) {
            $headerIndex = $headerRow > 0 && $headerRow <= min(count($records), self::HEADER_ROWS) ? $headerRow - 1 : null;
        } elseif ($header !== null) {
            $headerIndex = $header ? 0 : null;
        } else {
            $headerIndex = $this->headerIndex($records);
        }

        $hasHeader = $headerIndex !== null;
        $first = $headerIndex !== null ? $records[$headerIndex]['cells'] : [];
        $guessed = $hasHeader ? $this->guessHeader($first, $width) : null;
        $headings = $hasHeader ? array_map(fn (int $i): ?string => $this->clean($first[$i] ?? null), range(0, $width - 1)) : array_fill(0, $width, null);
        $fields = $columns !== null
            ? $this->fieldsFrom($columns, $width)
            : ($guessed ?? $this->positional($width));
        $dataRows = $headerIndex !== null ? array_slice($records, $headerIndex + 1) : $records;

        if (count($dataRows) > self::MAX_ROWS) {
            $dataRows = array_slice($dataRows, 0, self::MAX_ROWS);
            $truncated = true;
        }

        $library = ['catalog' => $this->catalog($department), 'items' => $this->savedItems($department)];
        $rows = [];
        $customer = ['name' => null, 'company' => null, 'phone' => null, 'email' => null];

        foreach ($dataRows as $record) {
            foreach ($fields as $i => $field) {
                if ($field !== null && in_array($field, self::CUSTOMER_FIELDS, true)) {
                    $key = substr($field, 9);
                    $customer[$key] ??= $this->clean($record['cells'][$i] ?? null);
                }
            }

            $row = $this->row($record['cells'], $fields, $record['row'], $library);

            if ($row === null) {
                continue;
            }

            $counts[$row['status']]++;
            $rows[] = $row;
        }

        return [
            'columns' => array_map(fn (int $i): array => [
                'index' => $i,
                'heading' => $headings[$i],
                'field' => $fields[$i],
                'example' => $this->example($dataRows, $i),
            ], range(0, $width - 1)),
            'has_header' => $hasHeader,
            'header_row' => $headerIndex !== null ? $headerIndex + 1 : 0,
            'header_choices' => $this->headerChoices($records),
            'truncated' => $truncated,
            'rows' => $rows,
            'counts' => $counts,
            'customer' => $this->fileCustomer($customer, $department),
        ];
    }

    /**
     * The customer from the file's customer columns, with the saved customer
     * it matches: same phone first, then email, then company name.
     *
     * @param  array{name: ?string, company: ?string, phone: ?string, email: ?string}  $typed
     * @return array{name:?string, company:?string, phone:?string, email:?string, saved:?array{id:int, name:string, company:?string}}|null
     */
    private function fileCustomer(array $typed, Department $department): ?array
    {
        $typed = array_map(fn (?string $value): ?string => $value === null ? null : mb_substr($value, 0, 190), $typed);

        if (array_filter($typed) === []) {
            return null;
        }

        $active = fn () => Customer::query()->where('department_id', $department->id)->whereNull('archived_at');
        $saved = Customer::withSamePhone($department->id, $typed['phone'])
            ?? ($typed['email'] !== null ? $active()->whereRaw('lower(email) = ?', [mb_strtolower($typed['email'])])->orderBy('id')->first() : null)
            ?? ($typed['company'] !== null ? $active()->whereRaw('lower(company) = ?', [mb_strtolower($typed['company'])])->orderBy('id')->first() : null);

        return [
            ...$typed,
            'saved' => $saved instanceof Customer ? ['id' => $saved->id, 'name' => $saved->name, 'company' => $saved->company] : null,
        ];
    }

    /**
     * Active saved items by lower-case code and name.
     *
     * @return array{byCode: array<string, Item>, byName: array<string, Item>}
     */
    private function savedItems(Department $department): array
    {
        $byCode = [];
        $byName = [];

        Item::query()
            ->where('department_id', $department->id)
            ->active()
            ->orderBy('id')
            ->each(function (Item $item) use (&$byCode, &$byName): void {
                if ($item->code !== null && trim($item->code) !== '') {
                    $byCode[mb_strtolower(trim($item->code))] ??= $item;
                }

                $byName[mb_strtolower(trim($item->name))] ??= $item;
            });

        return ['byCode' => $byCode, 'byName' => $byName];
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
        // The separator is read from the opening lines, not only the first:
        // a title line above the table has none.
        $opening = implode("\n", array_slice(explode("\n", $content, self::HEADER_ROWS + 1), 0, self::HEADER_ROWS));
        $delimiter = match (true) {
            str_contains($opening, "\t") => "\t",
            substr_count($opening, ';') > substr_count($opening, ',') => ';',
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
     * The first of the opening rows that reads as column names, or null.
     *
     * @param  list<array{row: int, cells: list<string|null>}>  $records
     */
    public function headerIndex(array $records): ?int
    {
        foreach (array_slice($records, 0, self::HEADER_ROWS) as $index => $record) {
            $width = max(1, min(self::MAX_COLUMNS, count($record['cells'])));

            if ($this->guessHeader($record['cells'], $width) !== null) {
                return $index;
            }
        }

        return null;
    }

    /**
     * The opening rows, offered as "Column names are in" choices.
     *
     * @param  list<array{row: int, cells: list<string|null>}>  $records
     * @return list<array{index:int, row:int, preview:string}>
     */
    private function headerChoices(array $records): array
    {
        $choices = [];

        foreach (array_slice($records, 0, self::HEADER_ROWS) as $index => $record) {
            $cells = array_values(array_filter(
                array_map(fn (?string $cell): ?string => $this->clean($cell), $record['cells']),
                fn (?string $cell): bool => $cell !== null,
            ));
            $preview = implode(' · ', array_slice($cells, 0, 4));
            $choices[] = [
                'index' => $index + 1,
                'row' => $record['row'],
                'preview' => mb_strlen($preview) > 70 ? mb_substr($preview, 0, 69).'…' : $preview,
            ];
        }

        return $choices;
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
     * @param  array{catalog: array{bySku: array<string, Product>, byName: array<string, Product>}, items: array{byCode: array<string, Item>, byName: array<string, Item>}}  $library
     * @return array{row:int, status:'catalog'|'item'|'new'|'attention'|'skipped', reason:?string, label:string, line:?array<string, mixed>, picture_name:?string}|null
     */
    private function row(array $record, array $fields, int $rowNumber, array $library): ?array
    {
        $cells = [];

        foreach ($fields as $i => $field) {
            if ($field !== null && ! in_array($field, self::CUSTOMER_FIELDS, true)) {
                $cells[$field] = $this->clean($record[$i] ?? null);
            }
        }

        $name = $cells['name'] ?? null;
        $sku = $cells['sku'] ?? null;
        $picture = $cells['picture'] ?? null;
        unset($cells['picture']);

        // Only customer details (or nothing) on this row: no line to make.
        if ($name === null && $sku === null && array_filter($cells) === []) {
            return null;
        }

        $label = $name ?? $sku ?? 'Row '.$rowNumber;
        // Only a file name is kept, matched to the pictures added in the dialog.
        $pictureName = $picture === null ? null : mb_substr(basename(str_replace('\\', '/', $picture)), 0, 200);
        $attention = fn (string $reason): array => ['row' => $rowNumber, 'status' => 'attention', 'reason' => $reason, 'label' => $label, 'line' => null, 'picture_name' => $pictureName];

        if ($name !== null && preg_match(self::TOTAL_ROW, $this->headingKey($name)) === 1) {
            return ['row' => $rowNumber, 'status' => 'skipped', 'reason' => 'A total row', 'label' => $label, 'line' => null, 'picture_name' => null];
        }

        return $this->lineRow($cells, $name, $sku, $label, $rowNumber, $library, $attention) + ['picture_name' => $pictureName];
    }

    /**
     * @param  array<string, string|null>  $cells
     * @param  array{catalog: array{bySku: array<string, Product>, byName: array<string, Product>}, items: array{byCode: array<string, Item>, byName: array<string, Item>}}  $library
     * @param  \Closure(string): array{row:int, status:'attention', reason:string, label:string, line:null, picture_name:?string}  $attention
     * @return array{row:int, status:'catalog'|'item'|'new'|'attention', reason:?string, label:string, line:?array<string, mixed>}
     */
    private function lineRow(array $cells, ?string $name, ?string $sku, string $label, int $rowNumber, array $library, \Closure $attention): array
    {
        $products = $library['catalog'];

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

        $item = ($sku !== null ? ($library['items']['byCode'][mb_strtolower($sku)] ?? null) : null)
            ?? ($name !== null ? ($library['items']['byName'][mb_strtolower($name)] ?? null) : null);

        if ($item instanceof Item) {
            return $this->itemRow($item, $rowNumber, (int) $quantity, $discount, $cells['unit_price'] ?? null);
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

    /**
     * A saved item: the form loads it from Items with its specs and supply.
     * Its own price is kept; a fixed-price item keeps its discount limit.
     *
     * @return array{row:int, status:'item', reason:?string, label:string, line:array<string, mixed>}
     */
    private function itemRow(Item $item, int $rowNumber, int $quantity, float $discount, ?string $filePrice): array
    {
        $notes = [];
        $price = round((float) $item->price, 2);
        $filePriceNumber = self::number($filePrice);

        if ($filePriceNumber !== null && $price > 0 && abs($filePriceNumber - $price) >= 0.01) {
            $notes[] = 'saved item price kept';
        }

        $cap = $item->fixed_price ? (float) $item->max_discount_percent : 100.0;
        if ($discount > $cap) {
            $notes[] = 'discount limited to '.rtrim(rtrim(number_format($cap, 2), '0'), '.').'%';
            $discount = $cap;
        }

        return [
            'row' => $rowNumber,
            'status' => 'item',
            'reason' => $notes === [] ? null : ucfirst(implode('; ', $notes)),
            'label' => $item->name,
            'line' => [
                'line_type' => 'item',
                'item_id' => $item->id,
                'name' => $item->name,
                'sku' => $item->code,
                'unit' => $item->unit,
                'quantity' => $quantity,
                'unit_price' => $price,
                'tax_rate' => round((float) $item->tax_rate, 2),
                'discount_percent' => $discount,
            ],
        ];
    }

    /**
     * The first filled cell of a column, shown next to it ("Example").
     *
     * @param  list<array{row: int, cells: list<string|null>}>  $records
     */
    private function example(array $records, int $column): ?string
    {
        foreach (array_slice($records, 0, 20) as $record) {
            $value = $this->clean($record['cells'][$column] ?? null);
            if ($value !== null) {
                return mb_substr($value, 0, 60);
            }
        }

        return null;
    }

    private function clean(?string $value): ?string
    {
        $value = trim((string) preg_replace('/\s+/u', ' ', (string) $value));

        return $value === '' ? null : $value;
    }
}
