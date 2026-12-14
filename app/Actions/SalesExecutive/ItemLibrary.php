<?php

namespace App\Actions\SalesExecutive;

use App\Models\Department;
use App\Models\Item;
use App\Models\ItemSpecRow;
use App\Models\ItemSubProduct;
use App\Models\Product;
use App\Models\QuotationImage;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * The single gate for saving library items (P7.3 save rules), shared by the
 * editor and the Excel import. Everything is plain text; prices are only
 * defaults: the quotation server still recomputes every line.
 *
 * @phpstan-type SpecRowData array{section: ?string, name: string, value: ?string, unit: ?string, options: ?list<string>, option_prices: ?list<float>, option_min_prices: ?list<float>, option_max_prices: ?list<float>, follows: ?string, note: ?string, is_key: bool, is_printed: bool}
 * @phpstan-type SubProductData array{child_item_id: ?int, product_id: ?int, name: string, role: string, label: string, quantity: int, follows_main: bool, default_on: bool, price: float, tax_rate: float, unit: ?string, note: ?string}
 * @phpstan-type ItemData array{attributes: array<string, mixed>, spec_rows: list<SpecRowData>, sub_products: list<SubProductData>}
 */
class ItemLibrary
{
    /**
     * Built-in kinds for "What are you adding?" (P7.2). Each loads spec rows.
     *
     * @var array<string, array{name: string, category: string, item_type: string, unit: string, rows: list<array{0: string, 1: string, 2: string, 3?: bool}>}>
     */
    public const KINDS = [
        'general' => ['name' => 'General product', 'category' => 'General', 'item_type' => 'product', 'unit' => 'nos', 'rows' => [
            ['General', 'Brand', '', true], ['General', 'Model', '', true], ['General', 'Colour', ''], ['General', 'Material', ''],
            ['General', 'Dimensions', 'mm'], ['General', 'Weight', 'kg'], ['General', 'Warranty', 'months'],
        ]],
        'bottle' => ['name' => 'Bottle or container', 'category' => 'Bottles and containers', 'item_type' => 'product', 'unit' => 'nos', 'rows' => [
            ['Container', 'Capacity', 'ml', true], ['Container', 'Material', '', true], ['Container', 'Neck size', 'mm'],
            ['Container', 'Colour', ''], ['Container', 'Weight', 'g'], ['Container', 'Cap type', ''],
        ]],
        'laptop' => ['name' => 'Laptop or computer', 'category' => 'Computers', 'item_type' => 'product', 'unit' => 'nos', 'rows' => [
            ['Computer', 'Processor', '', true], ['Computer', 'RAM', 'GB', true], ['Computer', 'Storage', 'GB', true],
            ['Computer', 'Display', 'inch', true], ['Computer', 'Operating system', ''], ['Computer', 'Warranty', 'years'],
        ]],
        'service' => ['name' => 'Service', 'category' => 'Services', 'item_type' => 'service', 'unit' => 'job', 'rows' => [
            ['Service', 'Scope', ''], ['Service', 'Duration', 'days'], ['Service', 'Visits included', ''], ['Service', 'Response time', 'hours'],
        ]],
    ];

    /**
     * Starter templates a department may add with one click (P7.4).
     *
     * @var list<array{name: string, category: string, rows: list<array{0: string, 1: string, 2: string, 3?: bool}>}>
     */
    public const STARTER_TEMPLATES = [
        ['name' => 'Laser cutting machine', 'category' => 'Laser cutting machine', 'rows' => [
            ['Laser source', 'Laser power', 'kW', true], ['Laser source', 'Laser source make', '', true], ['Laser source', 'Wavelength', 'nm'],
            ['Machine', 'Working area', 'mm', true], ['Machine', 'Max cutting thickness (MS)', 'mm', true], ['Machine', 'Max cutting thickness (SS)', 'mm'],
            ['Machine', 'Positioning accuracy', 'mm'], ['Machine', 'Max speed', 'm/min'], ['Machine', 'Machine weight', 'kg'],
            ['Electrical', 'Power supply', ''], ['Electrical', 'Total power', 'kW'], ['Software', 'CNC controller', ''],
        ]],
        ['name' => 'Laser welding machine', 'category' => 'Laser welding machine', 'rows' => [
            ['Laser source', 'Laser power', 'kW', true], ['Laser source', 'Laser source make', '', true], ['Welding', 'Welding thickness (MS)', 'mm', true],
            ['Welding', 'Wire feeder', ''], ['Welding', 'Cooling', '', true], ['Electrical', 'Power supply', ''], ['Machine', 'Machine weight', 'kg'],
        ]],
        ['name' => 'Accessory', 'category' => 'Accessory', 'rows' => [
            ['General', 'Compatible with', '', true], ['General', 'Material', ''], ['General', 'Size', 'mm'],
        ]],
    ];

    /**
     * Validate and normalise one item. Throws a ValidationException with
     * field keys the editor shows next to the box.
     *
     * @param  array<string, mixed>  $input
     * @return ItemData
     */
    public function normalize(array $input, Department $department, ?Item $existing, bool $canFixPrice): array
    {
        $errors = [];
        $text = fn (string $key, int $max): ?string => $this->text($input[$key] ?? null, $max);

        $name = $text('name', 150);
        if ($name === null) {
            $errors['name'] = 'Enter the item name.';
        }

        $code = $text('code', 60);
        $type = is_string($input['item_type'] ?? null) && isset(Item::TYPES[$input['item_type']]) ? $input['item_type'] : 'product';
        $price = $this->number($input['price'] ?? 0, 0, 99999999.99);
        $tax = $this->number($input['tax_rate'] ?? 0, 0, 100);
        if ($price === null) {
            $errors['price'] = 'The price must be a number from 0 to 99,999,999.99.';
        }
        if ($tax === null) {
            $errors['tax_rate'] = 'GST must be a number from 0 to 100.';
        }

        // The range a salesman may charge; empty means the price itself.
        $bounds = [];
        foreach (['min_price', 'max_price'] as $key) {
            $given = $input[$key] ?? null;
            $bounds[$key] = $given === null || $given === '' ? null : $this->number($given, 0, 99999999.99);
            if ($bounds[$key] === null && $given !== null && $given !== '') {
                $errors[$key] = 'The price must be a number from 0 to 99,999,999.99.';
            }
        }
        if ($price !== null && $bounds['min_price'] !== null && $bounds['min_price'] > $price) {
            $errors['min_price'] = 'The lowest price cannot be above the price.';
        }
        if ($price !== null && $bounds['max_price'] !== null && $bounds['max_price'] < $price) {
            $errors['max_price'] = 'The highest price cannot be below the price.';
        }

        $fixed = filter_var($input['fixed_price'] ?? false, FILTER_VALIDATE_BOOLEAN);
        $maxDiscount = $fixed ? $this->number($input['max_discount_percent'] ?? 0, 0, Item::MAX_FIXED_DISCOUNT) : null;
        if ($fixed && $maxDiscount === null) {
            $errors['max_discount_percent'] = 'The maximum discount must be from 0 to '.Item::MAX_FIXED_DISCOUNT.'%.';
        }

        // A7: only an approver may make a fixed-price item or change one's price.
        $wasFixed = $existing instanceof Item && $existing->fixed_price;
        $fixedChanged = $fixed !== $wasFixed
            || ($fixed && $existing instanceof Item && ((float) $existing->price !== (float) $price || (float) $existing->max_discount_percent !== (float) $maxDiscount));
        if (($fixed || $wasFixed) && $fixedChanged && ! $canFixPrice) {
            $errors['fixed_price'] = 'Only an approver can set or change a fixed-price item.';
        }

        if ($name !== null) {
            $clash = $this->activeItems($department, $existing)->whereRaw('lower(name) = ?', [mb_strtolower($name)])->exists();
            if ($clash) {
                $errors['name'] = 'Another item already has this name.';
            }
        }
        if ($code !== null) {
            $clash = $this->activeItems($department, $existing)->whereRaw('lower(code) = ?', [mb_strtolower($code)])->exists();
            if ($clash) {
                $errors['code'] = 'Another item already has this model / code.';
            }
        }

        $imageId = $this->imageId($input['image_id'] ?? null, $department, QuotationImage::PURPOSE_PHOTO, $errors, 'image_id');
        $datasheet = [];
        foreach (array_slice(is_array($input['datasheet'] ?? null) ? $input['datasheet'] : [], 0, Item::MAX_DATASHEET_PAGES + 1) as $page) {
            $id = $this->imageId($page, $department, QuotationImage::PURPOSE_DESIGN_PAGE, $errors, 'datasheet');
            if ($id !== null) {
                $datasheet[] = $id;
            }
        }
        if (count($datasheet) > Item::MAX_DATASHEET_PAGES) {
            $errors['datasheet'] = 'A datasheet keeps at most '.Item::MAX_DATASHEET_PAGES.' pages.';
        }

        $specRows = $this->specRows($input['spec_rows'] ?? [], $errors);
        $subProducts = $this->subProducts($input['sub_products'] ?? [], $department, $existing, $errors);

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return [
            'attributes' => [
                'name' => $name,
                'code' => $code,
                'category' => $text('category', 80),
                'brand' => $text('brand', 80),
                'item_type' => $type,
                'unit' => $text('unit', 20),
                'price' => $price,
                'min_price' => $bounds['min_price'],
                'max_price' => $bounds['max_price'],
                'tax_rate' => $tax,
                'hsn' => $text('hsn', 20),
                'description' => $this->text($input['description'] ?? null, 2000, multiline: true),
                'keywords' => $text('keywords', 500),
                'fixed_price' => $fixed,
                'max_discount_percent' => $maxDiscount,
                'image_id' => $imageId,
                'datasheet' => $datasheet === [] ? null : array_values(array_unique($datasheet)),
            ],
            'spec_rows' => $specRows,
            'sub_products' => $subProducts,
        ];
    }

    /**
     * Create or update an item with its rows. An existing item gets a new
     * version only when something actually changed.
     *
     * @param  ItemData  $data
     */
    public function save(Department $department, User $user, array $data, ?Item $existing, ?int $familyId = null): Item
    {
        return DB::transaction(function () use ($department, $user, $data, $existing, $familyId): Item {
            if ($existing instanceof Item) {
                $before = $this->signature($existing->loadMissing(['specRows', 'subProducts']));
                $existing->forceFill([...$data['attributes'], 'updated_by' => $user->id])->save();
                $item = $existing;
            } else {
                $item = Item::create([
                    ...$data['attributes'],
                    'department_id' => $department->id,
                    'version' => 1,
                    'family_id' => $familyId,
                    'created_by' => $user->id,
                    'updated_by' => $user->id,
                ]);
                $before = null;
            }

            $item->specRows()->delete();
            foreach ($data['spec_rows'] as $index => $row) {
                $item->specRows()->create([...$row, 'sort_order' => $index]);
            }

            $item->subProducts()->delete();
            foreach ($data['sub_products'] as $index => $sub) {
                $item->subProducts()->create([...$sub, 'sort_order' => $index]);
            }

            $item->unsetRelation('specRows')->unsetRelation('subProducts')->load(['specRows', 'subProducts']);

            if ($before !== null && $before !== $this->signature($item)) {
                $item->forceFill(['version' => $item->version + 1])->save();
            }

            return $item;
        });
    }

    /**
     * Find by spec (P7.5): `power >= 5 kw`, `10 mm`, `material ms`, plus words.
     * Returns the spec filters found and the leftover words.
     *
     * @return array{filters: list<array{param: ?string, op: string, number: ?float, unit: ?string, text: ?string, label: string}>, words: list<string>}
     */
    public function parseSearch(string $query): array
    {
        $query = mb_strtolower(trim($query));
        $filters = [];

        // param >= 5 kw
        $query = (string) preg_replace_callback(
            '/([a-z][a-z \/()]*?)\s*(>=|<=|>|<|=)\s*(\d+(?:\.\d+)?)\s*([a-z%]+)?/u',
            function (array $m) use (&$filters): string {
                $filters[] = ['param' => trim($m[1]), 'op' => $m[2], 'number' => (float) $m[3], 'unit' => ($m[4] ?? '') === '' ? null : $m[4], 'text' => null, 'label' => trim($m[0])];

                return ' ';
            },
            $query,
        );

        // 10 mm (a number with a unit)
        $query = (string) preg_replace_callback(
            '/\b(\d+(?:\.\d+)?)\s*(kw|w|mm|cm|m|kg|g|gb|tb|ml|l|v|kva|nm|inch|hp|bar|m\/min)\b/u',
            function (array $m) use (&$filters): string {
                $filters[] = ['param' => null, 'op' => 'unit', 'number' => (float) $m[1], 'unit' => $m[2], 'text' => null, 'label' => trim($m[0])];

                return ' ';
            },
            $query,
        );

        $words = array_values(array_filter(preg_split('/\s+/u', trim($query)) ?: [], fn (string $word): bool => $word !== ''));

        return ['filters' => $filters, 'words' => $words];
    }

    /**
     * Whether an item's spec rows pass every parsed filter.
     *
     * @param  list<array{param: ?string, op: string, number: ?float, unit: ?string, text: ?string, label: string}>  $filters
     */
    public function matchesSpecs(Item $item, array $filters): bool
    {
        foreach ($filters as $filter) {
            $hit = false;
            foreach ($item->specRows as $row) {
                // A spec with choices passes when any one choice does.
                foreach ($row->options ?? [(string) $row->value] as $candidate) {
                    if ($this->rowPasses($row, (string) $candidate, $filter)) {
                        $hit = true;
                        break 2;
                    }
                }
            }

            if (! $hit) {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  array{param: ?string, op: string, number: ?float, unit: ?string, text: ?string, label: string}  $filter
     */
    private function rowPasses(ItemSpecRow $row, string $candidate, array $filter): bool
    {
        $value = $this->leadingNumber($candidate);
        $unit = mb_strtolower(trim((string) $row->unit));
        $name = mb_strtolower($row->name);

        if ($value === null) {
            return false;
        }

        if ($filter['op'] === 'unit') {
            if ($unit !== $filter['unit']) {
                return false;
            }

            // "Max …" fields mean "at least".
            return str_starts_with($name, 'max') ? $value >= $filter['number'] : abs($value - (float) $filter['number']) < 0.0001;
        }

        if ($filter['param'] === null || ! str_contains($name, $filter['param'])) {
            return false;
        }
        if ($filter['unit'] !== null && $unit !== '' && $unit !== $filter['unit']) {
            return false;
        }

        $n = (float) $filter['number'];

        return match ($filter['op']) {
            '>=' => $value >= $n,
            '<=' => $value <= $n,
            '>' => $value > $n,
            '<' => $value < $n,
            default => abs($value - $n) < 0.0001,
        };
    }

    /**
     * Words match the name, code, category, keywords, description, or a spec
     * row ("material ms" matches a Material row whose value starts with ms).
     *
     * @param  Builder<Item>  $query
     * @param  list<string>  $words
     */
    public function applyWords(Builder $query, array $words): void
    {
        foreach ($words as $word) {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $word).'%';
            $query->where(function (Builder $inner) use ($like): void {
                $inner->where('name', 'like', $like)
                    ->orWhere('code', 'like', $like)
                    ->orWhere('category', 'like', $like)
                    ->orWhere('brand', 'like', $like)
                    ->orWhere('keywords', 'like', $like)
                    ->orWhere('description', 'like', $like)
                    ->orWhereHas('specRows', fn (Builder $rows) => $rows->where('value', 'like', $like)->orWhere('name', 'like', $like)->orWhere('options', 'like', $like));
            });
        }
    }

    /** @return Builder<Item> */
    private function activeItems(Department $department, ?Item $existing): Builder
    {
        return Item::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->when($existing instanceof Item, fn (Builder $query) => $query->whereKeyNot($existing?->id));
    }

    /**
     * @param  array<string, string>  $errors
     * @return list<SpecRowData>
     */
    private function specRows(mixed $rows, array &$errors): array
    {
        $rows = is_array($rows) ? array_values($rows) : [];
        if (count($rows) > Item::MAX_SPEC_ROWS + 20) {
            $errors['spec_rows'] = 'An item has at most '.Item::MAX_SPEC_ROWS.' spec rows.';

            return [];
        }

        $out = [];
        $seen = [];
        $section = null;
        $keys = 0;
        foreach ($rows as $index => $row) {
            if (! is_array($row)) {
                continue;
            }
            $rowSection = $this->text($row['section'] ?? null, 80);
            $name = $this->text($row['name'] ?? null, 120);
            $value = $this->text($row['value'] ?? null, 255);
            $unit = $this->text($row['unit'] ?? null, 30);
            $note = $this->text($row['note'] ?? null, 255);
            $options = $this->options($row['options'] ?? null);
            $follows = $this->text($row['follows'] ?? null, 120);
            $prices = $this->optionPrices($row['option_prices'] ?? null, $options);
            if ($prices === false) {
                $errors['spec_rows.'.$index] = 'Row '.($index + 1).': give one price for each choice (a number, 0 or more), in the same order.';
                $prices = null;
            }

            $range = ['option_min_prices' => null, 'option_max_prices' => null];
            foreach (['option_min_prices' => -1, 'option_max_prices' => 1] as $key => $side) {
                $list = $this->optionPrices($row[$key] ?? null, $options, keepZero: true);
                $wrong = $list === false;
                if (is_array($list)) {
                    foreach ($list as $position => $amount) {
                        $wrong = $wrong || $prices === null || ($amount - $prices[$position]) * $side < 0;
                    }
                }
                if ($wrong) {
                    $errors['spec_rows.'.$index] = 'Row '.($index + 1).': give one lowest and highest price for each choice, around the price of that choice.';
                    $list = null;
                }
                $range[$key] = $list ?: null;
            }

            if ($rowSection === null && $name === null && $value === null && $unit === null && $note === null && $options === null) {
                continue;
            }
            $section = $rowSection ?? $section;

            if ($name === null) {
                $errors['spec_rows.'.$index] = 'Row '.($index + 1).': enter the parameter for this value.';

                continue;
            }

            $id = mb_strtolower(($section ?? '').'|'.$name);
            if (isset($seen[$id])) {
                $errors['spec_rows.'.$index] = 'Row '.($index + 1).': "'.$name.'" is already in this section.';
            }
            $seen[$id] = true;

            $isKey = filter_var($row['is_key'] ?? false, FILTER_VALIDATE_BOOLEAN);
            $keys += $isKey ? 1 : 0;

            $out[] = [
                'section' => $rowSection,
                'name' => $name,
                'value' => $value,
                'unit' => $unit,
                'options' => $options,
                'option_prices' => $prices,
                ...$range,
                'follows' => $options === null ? null : $follows,
                'note' => $note,
                'is_key' => $isKey,
                'is_printed' => filter_var($row['is_printed'] ?? true, FILTER_VALIDATE_BOOLEAN),
            ];
        }

        // "Follows" must name another spec of this item that has choices, with
        // as many values as it has choices; anything else is dropped.
        $drivers = [];
        foreach ($out as $row) {
            if ($row['options'] !== null && $row['follows'] === null) {
                $drivers[mb_strtolower($row['name'])] = count($row['options']);
            }
        }
        foreach ($out as $i => $row) {
            if ($row['follows'] !== null) {
                $driver = mb_strtolower($row['follows']);
                if (! isset($drivers[$driver]) || $drivers[$driver] !== count($row['options'] ?? []) || $driver === mb_strtolower($row['name'])) {
                    $out[$i]['follows'] = null;
                }
            }
        }

        if (count($out) > Item::MAX_SPEC_ROWS) {
            $errors['spec_rows'] = 'An item has at most '.Item::MAX_SPEC_ROWS.' spec rows.';
        }
        if ($keys > Item::MAX_KEY_SPECS) {
            $errors['spec_rows'] = 'Mark at most '.Item::MAX_KEY_SPECS.' key specs.';
        }

        return $out;
    }

    /**
     * @param  array<string, string>  $errors
     * @return list<SubProductData>
     */
    private function subProducts(mixed $rows, Department $department, ?Item $existing, array &$errors): array
    {
        $rows = is_array($rows) ? array_values($rows) : [];
        if (count($rows) > Item::MAX_SUB_PRODUCTS) {
            $errors['sub_products'] = 'An item has at most '.Item::MAX_SUB_PRODUCTS.' sub-products.';

            return [];
        }

        $out = [];
        foreach ($rows as $index => $row) {
            if (! is_array($row)) {
                continue;
            }
            $label = 'Sub-product '.($index + 1).': ';
            $childId = filter_var($row['child_item_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: null;
            $productId = filter_var($row['product_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: null;
            $name = $this->text($row['name'] ?? null, 150);
            $price = $this->number($row['price'] ?? 0, 0, 99999999.99);
            $tax = $this->number($row['tax_rate'] ?? 0, 0, 100);
            $unit = $this->text($row['unit'] ?? null, 20);

            if ($childId !== null) {
                if ($existing instanceof Item && $childId === $existing->id) {
                    $errors['sub_products.'.$index] = $label.'an item cannot contain itself.';

                    continue;
                }
                $child = Item::query()->where('department_id', $department->id)->with('subProducts')->find($childId);
                if (! $child instanceof Item) {
                    $errors['sub_products.'.$index] = $label.'choose an item from your department.';

                    continue;
                }
                if ($existing instanceof Item && $child->subProducts->contains('child_item_id', $existing->id)) {
                    $errors['sub_products.'.$index] = $label.'"'.$child->name.'" already contains this item, so it cannot be inside it.';

                    continue;
                }
                $name ??= $child->name;
                $unit ??= $child->unit;
                $productId = null;
            } elseif ($productId !== null) {
                $product = Product::query()->where('department_id', $department->id)->find($productId);
                if (! $product instanceof Product) {
                    $errors['sub_products.'.$index] = $label.'choose a product from your department.';

                    continue;
                }
                $name ??= $product->name;
            }

            if ($name === null) {
                $errors['sub_products.'.$index] = $label.'enter a name.';

                continue;
            }
            if ($price === null || $tax === null) {
                $errors['sub_products.'.$index] = $label.'price and GST must be numbers.';

                continue;
            }
            $quantity = filter_var($row['quantity'] ?? 1, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 100000]]);
            if ($quantity === false) {
                $errors['sub_products.'.$index] = $label.'the quantity must be a whole number from 1 to 100,000.';

                continue;
            }

            $role = ($row['role'] ?? '') === ItemSubProduct::ROLE_OPTIONAL ? ItemSubProduct::ROLE_OPTIONAL : ItemSubProduct::ROLE_INCLUDED;
            $optional = $role === ItemSubProduct::ROLE_OPTIONAL;

            $out[] = [
                'child_item_id' => $childId,
                'product_id' => $productId,
                'name' => $name,
                'role' => $role,
                'label' => is_string($row['label'] ?? null) && isset(ItemSubProduct::LABELS[$row['label']]) ? $row['label'] : 'accessory',
                'quantity' => $quantity,
                'follows_main' => filter_var($row['follows_main'] ?? true, FILTER_VALIDATE_BOOLEAN),
                // Included supply has no price and is never in the total (A4).
                'default_on' => $optional && filter_var($row['default_on'] ?? false, FILTER_VALIDATE_BOOLEAN),
                'price' => $optional ? $price : 0.0,
                'tax_rate' => $optional ? $tax : 0.0,
                'unit' => $unit,
                'note' => $this->text($row['note'] ?? null, 255),
            ];
        }

        return $out;
    }

    /**
     * @param  array<string, string>  $errors
     */
    private function imageId(mixed $value, Department $department, string $purpose, array &$errors, string $key): ?int
    {
        $id = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($id === false) {
            return null;
        }

        $ok = QuotationImage::query()
            ->whereKey($id)
            ->where('department_id', $department->id)
            ->where('purpose', $purpose)
            ->exists();

        if (! $ok) {
            $errors[$key] = 'That picture is not available. Upload it again.';

            return null;
        }

        return $id;
    }

    /**
     * One price per choice, in the same order. Null when none are given;
     * false when they are not numbers or do not match the choices.
     *
     * @param  list<string>|null  $options
     * @return list<float>|false|null
     */
    private function optionPrices(mixed $value, ?array $options, bool $keepZero = false): array|false|null
    {
        if (is_string($value)) {
            $value = explode('|', $value);
        }
        if (! is_array($value)) {
            return null;
        }
        $value = array_values(array_filter($value, fn ($price): bool => $price !== null && trim((string) (is_scalar($price) ? $price : '')) !== ''));
        if ($value === [] || $options === null) {
            return null;
        }

        $out = [];
        foreach ($value as $price) {
            $number = is_scalar($price) ? str_replace([',', ' '], '', (string) $price) : '';
            if (! is_numeric($number) || (float) $number < 0 || (float) $number > 100000000) {
                return false;
            }
            $out[] = round((float) $number, 2);
        }

        if (count($out) !== count($options)) {
            return false;
        }

        // Prices that are all 0 price nothing: the spec is not a price factor.
        return $keepZero || max($out) > 0 ? $out : null;
    }

    /**
     * The choices of a spec: a list, or text with the choices split by "|".
     * Fewer than two choices is no choice at all.
     *
     * @return list<string>|null
     */
    private function options(mixed $value): ?array
    {
        if (is_string($value)) {
            $value = explode('|', $value);
        }
        if (! is_array($value)) {
            return null;
        }

        $out = [];
        foreach ($value as $option) {
            $text = is_scalar($option) ? $this->text($option, 120) : null;
            if ($text !== null) {
                $out[] = $text;
            }
        }

        // Positions matter for "follows", so equal choices are kept.
        $out = array_slice($out, 0, Item::MAX_SPEC_OPTIONS);

        return count($out) >= 2 ? $out : null;
    }

    private function text(mixed $value, int $max, bool $multiline = false): ?string
    {
        if (! is_scalar($value)) {
            return null;
        }

        $text = (string) $value;
        $text = $multiline
            ? (string) preg_replace('/[^\P{C}\n\t]/u', '', str_replace("\r\n", "\n", $text))
            : (string) preg_replace('/\p{C}+/u', ' ', $text);
        $text = trim($text);

        return $text === '' ? null : mb_substr($text, 0, $max);
    }

    private function number(mixed $value, float $min, float $max): ?float
    {
        if ($value === null || $value === '') {
            return $min;
        }
        if (! is_numeric($value)) {
            return null;
        }
        $number = round((float) $value, 2);

        return $number < $min || $number > $max ? null : $number;
    }

    private function leadingNumber(string $value): ?float
    {
        return preg_match('/-?\d+(?:\.\d+)?/', str_replace(',', '', $value), $m) === 1 ? (float) $m[0] : null;
    }

    private function signature(Item $item): string
    {
        return md5((string) json_encode([
            $item->only(['name', 'code', 'category', 'brand', 'item_type', 'unit', 'price', 'min_price', 'max_price', 'tax_rate', 'hsn', 'description', 'keywords', 'fixed_price', 'max_discount_percent', 'image_id', 'datasheet']),
            $item->specRows->map(fn (ItemSpecRow $row) => $row->only(['section', 'name', 'value', 'unit', 'options', 'option_prices', 'option_min_prices', 'option_max_prices', 'follows', 'note', 'is_key', 'is_printed']))->all(),
            $item->subProducts->map(fn (ItemSubProduct $sub) => $sub->only(['child_item_id', 'product_id', 'name', 'role', 'label', 'quantity', 'follows_main', 'default_on', 'price', 'tax_rate', 'unit', 'note']))->all(),
        ]));
    }

    /**
     * The full item for the editor, the line picker and "Use" on a
     * quotation. A deleted child item reads as a typed line.
     *
     * @return array<string, mixed>
     */
    public function payload(Item $item): array
    {
        $item->loadMissing(['specRows', 'subProducts.childItem.specRows', 'updater:id,name']);

        return [
            ...$item->only(['id', 'name', 'code', 'category', 'brand', 'item_type', 'unit', 'hsn', 'description', 'keywords', 'fixed_price', 'image_id', 'version']),
            'price' => round((float) $item->price, 2),
            'min_price' => $item->min_price === null ? null : (float) $item->min_price,
            'max_price' => $item->max_price === null ? null : (float) $item->max_price,
            'price_bounds' => $item->priceBounds(),
            'tax_rate' => round((float) $item->tax_rate, 2),
            'max_discount_percent' => $item->max_discount_percent === null ? null : round((float) $item->max_discount_percent, 2),
            'image_url' => $item->image_id === null ? null : route('sales-executive.quotation-images.show', $item->image_id),
            'datasheet' => array_map(fn (int $id): array => ['id' => $id, 'url' => route('sales-executive.quotation-images.show', $id)], $item->datasheet ?? []),
            'archived' => $item->archived_at !== null,
            'updated_by' => $item->updater?->name,
            'updated_at' => $item->updated_at?->toIso8601String(),
            'key_specs' => $item->keySpecs(),
            'spec_rows' => $item->specRows->map(fn (ItemSpecRow $row): array => $row->only(['section', 'name', 'value', 'unit', 'options', 'option_prices', 'option_min_prices', 'option_max_prices', 'follows', 'note', 'is_key', 'is_printed']))->all(),
            'sub_products' => $item->subProducts->map(fn (ItemSubProduct $sub): array => [
                ...$sub->only(['child_item_id', 'product_id', 'name', 'role', 'label', 'quantity', 'follows_main', 'default_on', 'unit', 'note']),
                // A deleted child item reads as a typed line with its stored name and price.
                'child_item_id' => $sub->childItem === null ? null : $sub->child_item_id,
                'price' => round((float) $sub->price, 2),
                'tax_rate' => round((float) $sub->tax_rate, 2),
                'price_bounds' => $sub->childItem?->priceBounds(),
                'brand_choice' => $sub->childItem?->brandChoice(),
                'image_url' => $sub->childItem?->image_id === null ? null : route('sales-executive.quotation-images.show', $sub->childItem->image_id),
            ])->all(),
        ];
    }
}
