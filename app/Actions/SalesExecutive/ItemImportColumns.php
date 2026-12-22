<?php

namespace App\Actions\SalesExecutive;

/**
 * What each column of an Items sheet means, so any reasonable CSV or Excel
 * file can be imported:
 *
 * - The heading row is found among the opening rows (a title or a note above
 *   the table is skipped).
 * - Headings are matched loosely: case, spaces, punctuation, a currency or
 *   "%" ("Price (INR)", "GST %") and an "Item"/"Product" prefix do not matter.
 * - A column with a heading nobody knows is kept as a spec of each item
 *   ("Warranty" => spec Warranty), a serial-number column is ignored.
 * - The person can change any of it in the preview ($overrides).
 *
 * The heading row is then rewritten with one standard heading per column, so
 * the rest of the importer reads every file the same way.
 *
 * @phpstan-type Records list<array{row: int, cells: list<string|null>}>
 * @phpstan-type Column array{index: int, heading: string, field: string, example: ?string}
 */
final class ItemImportColumns
{
    /** Keep a column as a spec named after its heading. */
    public const SPEC = 'spec';

    /** Leave a column out. */
    public const IGNORE = '';

    /** How many opening rows may sit above the heading row. */
    public const HEADER_ROWS = 10;

    public const MAX_COLUMNS = 60;

    /**
     * Every field a column can be, by group: label, the standard heading the
     * importer reads, and the headings recognised for it (normalised).
     *
     * @var array<string, array{group: string, label: string, heading: string, aliases: list<string>}>
     */
    public const FIELDS = [
        'name' => ['group' => 'Item', 'label' => 'Item name', 'heading' => 'Item name', 'aliases' => ['item name', 'name', 'item', 'product', 'product name', 'item title', 'product title', 'title', 'particulars', 'material', 'material name', 'machine', 'machine name', 'model name']],
        'code' => ['group' => 'Item', 'label' => 'Model / code', 'heading' => 'Model code', 'aliases' => ['model code', 'model', 'code', 'item code', 'sku', 'part no', 'part number', 'model no', 'model number', 'product code', 'article', 'article no', 'catalog no', 'catalogue no', 'item no', 'part code', 'sku code', 'reference', 'ref']],
        'category' => ['group' => 'Item', 'label' => 'Category', 'heading' => 'Category', 'aliases' => ['category', 'item category', 'product category', 'sub category']],
        'item_type' => ['group' => 'Item', 'label' => 'Item type', 'heading' => 'Item type', 'aliases' => ['item type', 'type', 'product type']],
        'brand' => ['group' => 'Item', 'label' => 'Brand', 'heading' => 'Brand', 'aliases' => ['brand', 'brand name', 'make', 'manufacturer', 'oem']],
        'unit' => ['group' => 'Item', 'label' => 'Unit', 'heading' => 'Unit', 'aliases' => ['unit', 'uom', 'unit of measure', 'units', 'measure']],
        'price' => ['group' => 'Item', 'label' => 'Price', 'heading' => 'Price', 'aliases' => ['price', 'rate', 'unit price', 'basic price', 'cost', 'mrp', 'selling price', 'sale price', 'list price', 'unit rate', 'price per unit', 'rate per unit', 'basic rate', 'net price', 'amount']],
        'min_price' => ['group' => 'Item', 'label' => 'Lowest price', 'heading' => 'Min price', 'aliases' => ['min price', 'minimum price', 'lowest price', 'price from', 'min rate', 'floor price']],
        'max_price' => ['group' => 'Item', 'label' => 'Highest price', 'heading' => 'Max price', 'aliases' => ['max price', 'maximum price', 'highest price', 'price to', 'max rate']],
        'tax_rate' => ['group' => 'Item', 'label' => 'GST %', 'heading' => 'GST', 'aliases' => ['gst', 'gst rate', 'tax', 'tax rate', 'igst', 'vat', 'gst percentage', 'tax percentage']],
        'hsn' => ['group' => 'Item', 'label' => 'HSN / SAC', 'heading' => 'HSN', 'aliases' => ['hsn sac', 'hsn', 'sac', 'hsn code', 'sac code', 'hsn sac code']],
        'description' => ['group' => 'Item', 'label' => 'Description', 'heading' => 'Description', 'aliases' => ['description', 'details', 'desc', 'item description', 'product description', 'about']],
        'keywords' => ['group' => 'Item', 'label' => 'Keywords', 'heading' => 'Keywords', 'aliases' => ['keywords', 'search words', 'tags', 'search keywords']],
        'fixed_price' => ['group' => 'Item', 'label' => 'Fixed price', 'heading' => 'Fixed price', 'aliases' => ['fixed price', 'fixed']],
        'max_discount_percent' => ['group' => 'Item', 'label' => 'Max discount %', 'heading' => 'Max discount', 'aliases' => ['max discount', 'maximum discount', 'max disc', 'discount limit']],
        'image' => ['group' => 'Item', 'label' => 'Picture file', 'heading' => 'Image', 'aliases' => ['image', 'picture', 'photo', 'image file', 'picture file', 'image name', 'photo file']],

        'spec_section' => ['group' => 'Spec row', 'label' => 'Spec section', 'heading' => 'Section', 'aliases' => ['section', 'spec section']],
        'spec_name' => ['group' => 'Spec row', 'label' => 'Spec parameter', 'heading' => 'Parameter', 'aliases' => ['parameter', 'spec', 'specification', 'spec name']],
        'spec_value' => ['group' => 'Spec row', 'label' => 'Spec value', 'heading' => 'Value', 'aliases' => ['value', 'spec value']],
        'spec_unit' => ['group' => 'Spec row', 'label' => 'Spec unit', 'heading' => 'Spec unit', 'aliases' => ['spec unit', 'parameter unit']],
        'spec_options' => ['group' => 'Spec row', 'label' => 'Spec choices', 'heading' => 'Options', 'aliases' => ['options', 'choices']],
        'spec_option_prices' => ['group' => 'Spec row', 'label' => 'Price of each choice', 'heading' => 'Option prices', 'aliases' => ['option prices', 'option price', 'price by option', 'prices by option']],
        'spec_option_min_prices' => ['group' => 'Spec row', 'label' => 'Lowest price of each choice', 'heading' => 'Option min prices', 'aliases' => ['option min prices', 'option min price', 'option lowest prices']],
        'spec_option_max_prices' => ['group' => 'Spec row', 'label' => 'Highest price of each choice', 'heading' => 'Option max prices', 'aliases' => ['option max prices', 'option max price', 'option highest prices']],
        'spec_follows' => ['group' => 'Spec row', 'label' => 'Spec follows', 'heading' => 'Follows', 'aliases' => ['follows', 'linked to', 'follows spec']],
        'spec_note' => ['group' => 'Spec row', 'label' => 'Spec note', 'heading' => 'Spec note', 'aliases' => ['spec note', 'note', 'notes', 'remarks']],
        'spec_key' => ['group' => 'Spec row', 'label' => 'Key spec (Yes/No)', 'heading' => 'Key', 'aliases' => ['key', 'key spec']],
        'spec_print' => ['group' => 'Spec row', 'label' => 'Print spec (Yes/No)', 'heading' => 'Print', 'aliases' => ['print', 'printed', 'show on quotation']],

        'sub_of' => ['group' => 'Sub-product', 'label' => 'Sub-product of (main code)', 'heading' => 'Sub-product of', 'aliases' => ['sub product of', 'subproduct of', 'sub item of', 'part of', 'belongs to', 'parent', 'parent code', 'parent item', 'main code', 'main item', 'main product', 'included in', 'accessory of', 'optional for']],
        'sub_role' => ['group' => 'Sub-product', 'label' => 'Included or optional', 'heading' => 'Sub role', 'aliases' => ['sub role', 'role', 'included or optional', 'included optional', 'inclusion']],
        'sub_qty' => ['group' => 'Sub-product', 'label' => 'Qty per main item', 'heading' => 'Sub qty', 'aliases' => ['sub qty', 'sub quantity', 'qty per main', 'qty per main item']],
        'sub_default_on' => ['group' => 'Sub-product', 'label' => 'Ticked by default', 'heading' => 'Sub default on', 'aliases' => ['sub default on', 'default on', 'ticked', 'selected by default']],
        'sub_label' => ['group' => 'Sub-product', 'label' => 'Sub-product label', 'heading' => 'Sub label', 'aliases' => ['sub label', 'label', 'kind']],
        'sub_per_main' => ['group' => 'Sub-product', 'label' => 'Qty grows with main item', 'heading' => 'Sub per main item', 'aliases' => ['sub per main item', 'per main item', 'per main', 'follows main']],
        'sub_note' => ['group' => 'Sub-product', 'label' => 'Sub-product note', 'heading' => 'Sub note', 'aliases' => ['sub note', 'sub notes']],
    ];

    /** A plain "Qty" means the sub-product quantity only next to a "Sub-product of" column. */
    private const SUB_QTY_WHEN_SUB = ['qty', 'quantity', 'nos'];

    /** Headings of a serial-number column, left out. */
    private const SERIAL = ['', 's no', 'sr no', 'sl no', 'sno', 'srno', 'slno', 'serial', 'serial no', 'serial number', 'no', 'id', 'sr', 'index', 'row', 'line'];

    /** Trailing words that do not change what a heading means: "Price (INR)", "GST %". */
    private const NOISE = ['inr', 'usd', 'rs', 'eur', 'gbp', 'aed', 'sar', 'in', 'percent', 'pct', 'rupees'];

    /**
     * Finds the heading row, decides every column, and rewrites the heading
     * row with the standard headings. Rows above the heading row are dropped.
     *
     * @param  Records  $records  The Items sheet.
     * @param  list<string>|null  $overrides  One field (or SPEC / IGNORE) per column, chosen in the preview.
     * @return array{records: Records, columns: list<Column>, header_row: int}
     */
    public function prepare(array $records, ?array $overrides = null): array
    {
        if ($records === []) {
            return ['records' => [], 'columns' => [], 'header_row' => 0];
        }

        // The first opening row that names an item column; else the first row.
        $headerIndex = 0;
        foreach (array_slice($records, 0, self::HEADER_ROWS) as $index => $record) {
            if (in_array('name', $this->detect($record['cells']), true)) {
                $headerIndex = $index;
                break;
            }
        }

        $records = array_slice($records, $headerIndex);
        $head = $records[0]['cells'];
        $width = 0;
        foreach ($records as $record) {
            $width = max($width, count($record['cells']));
        }
        $width = min(self::MAX_COLUMNS, $width);
        $fields = $this->detect(array_pad(array_slice($head, 0, $width), $width, null));

        if ($overrides !== null && count($overrides) === $width) {
            $fields = $this->apply($fields, $overrides);
        }

        $columns = [];
        $standard = [];
        foreach ($fields as $index => $field) {
            $heading = trim((string) ($head[$index] ?? ''));
            $columns[] = [
                'index' => $index,
                'heading' => $heading,
                'field' => $field,
                'example' => $this->example($records, $index),
            ];
            $standard[] = isset(self::FIELDS[$field]) ? self::FIELDS[$field]['heading'] : null;
        }

        $records[0] = ['row' => $records[0]['row'], 'cells' => $standard];

        return ['records' => $records, 'columns' => $columns, 'header_row' => $records[0]['row']];
    }

    /**
     * The choices for the preview's "Use it as" menu.
     *
     * @return list<array{value: string, label: string, group: string}>
     */
    public static function choices(): array
    {
        $choices = [
            ['value' => self::SPEC, 'label' => 'Keep as a spec (named after the column)', 'group' => 'Other'],
            ['value' => self::IGNORE, 'label' => 'Leave out', 'group' => 'Other'],
        ];

        foreach (self::FIELDS as $field => $meta) {
            $choices[] = ['value' => $field, 'label' => $meta['label'], 'group' => $meta['group']];
        }

        return $choices;
    }

    /** @return list<string> every value a column may be set to */
    public static function allowed(): array
    {
        return [self::SPEC, self::IGNORE, ...array_keys(self::FIELDS)];
    }

    /**
     * One field per heading. A field is given to its first column only; a
     * second "Price" column is kept as a spec rather than lost.
     *
     * @param  list<string|null>  $head
     * @return list<string>
     */
    private function detect(array $head): array
    {
        $keys = array_map(fn (?string $heading): string => self::key($heading), $head);
        $hasSub = false;
        foreach ($keys as $key) {
            if ($this->match($key) === 'sub_of') {
                $hasSub = true;
            }
        }

        $used = [];
        $fields = [];
        foreach ($keys as $key) {
            $field = $this->match($key);
            if ($field === null && $hasSub && in_array($key, self::SUB_QTY_WHEN_SUB, true)) {
                $field = 'sub_qty';
            }

            if ($field !== null && ! isset($used[$field])) {
                $used[$field] = true;
                $fields[] = $field;
            } elseif (in_array($key, self::SERIAL, true)) {
                $fields[] = self::IGNORE;
            } else {
                $fields[] = self::SPEC;
            }
        }

        // Spec-row columns mean something only next to a "Parameter" column,
        // sub-product columns only next to "Sub-product of": otherwise a
        // "Notes" or "Role" column is kept as a spec instead of being lost.
        foreach (['spec_' => 'spec_name', 'sub_' => 'sub_of'] as $prefix => $anchor) {
            if (! in_array($anchor, $fields, true)) {
                $fields = array_map(fn (string $field): string => str_starts_with($field, $prefix) ? self::SPEC : $field, $fields);
            }
        }

        return $fields;
    }

    /**
     * The chosen fields, each used once: a later column choosing a field
     * already taken is left out.
     *
     * @param  list<string>  $detected
     * @param  list<string>  $overrides
     * @return list<string>
     */
    private function apply(array $detected, array $overrides): array
    {
        $allowed = self::allowed();
        $used = [];
        $fields = [];

        foreach ($detected as $index => $field) {
            $chosen = $overrides[$index] ?? $field;
            $chosen = in_array($chosen, $allowed, true) ? $chosen : $field;

            if (isset(self::FIELDS[$chosen])) {
                if (isset($used[$chosen])) {
                    $chosen = self::IGNORE;
                } else {
                    $used[$chosen] = true;
                }
            }
            $fields[] = $chosen;
        }

        return $fields;
    }

    private function match(string $key): ?string
    {
        if ($key === '') {
            return null;
        }

        $candidates = [$key];
        $words = explode(' ', $key);
        while (count($words) > 1 && in_array(end($words), self::NOISE, true)) {
            array_pop($words);
            $candidates[] = implode(' ', $words);
        }
        $stripped = end($candidates);
        foreach (['item ', 'product '] as $prefix) {
            if (str_starts_with($stripped, $prefix)) {
                $candidates[] = substr($stripped, strlen($prefix));
            }
        }

        foreach ($candidates as $candidate) {
            foreach (self::FIELDS as $field => $meta) {
                if (in_array($candidate, $meta['aliases'], true)) {
                    return $field;
                }
            }
        }

        return null;
    }

    /** @param  Records  $records */
    private function example(array $records, int $index): ?string
    {
        foreach (array_slice($records, 1, 50) as $record) {
            $value = trim((string) ($record['cells'][$index] ?? ''));
            if ($value !== '') {
                return mb_substr($value, 0, 60);
            }
        }

        return null;
    }

    public static function key(?string $text): string
    {
        return trim((string) preg_replace('/[^a-z0-9]+/', ' ', mb_strtolower(trim((string) $text))));
    }
}
