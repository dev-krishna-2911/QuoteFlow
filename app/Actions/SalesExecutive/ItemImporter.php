<?php

namespace App\Actions\SalesExecutive;

use App\Models\Department;
use App\Models\Item;
use App\Models\ItemSubProduct;
use App\Models\Product;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Import items from Excel (P7.7, add item.md 8.8): an Items sheet, and
 * optionally Specs and Sub-products sheets. A CSV is read as Items only,
 * unless it uses the one-file layout: an Items sheet that also has a
 * "Parameter" column is read as one row per specification, with the item's
 * own columns filled on its first row only (see flatten()).
 *
 * Pictures: an "Image" column names a picture file chosen together with the
 * file. A spec can offer choices ("Options", split by |) and can "Follow"
 * another spec's choice (one value per choice, in the same order).
 *
 * - plan() reads and checks everything and saves nothing (the preview).
 * - import() runs the same plan and saves the rows without problems.
 *
 * Every item goes through ItemLibrary::normalize(), the editor's own save
 * rules, so an import can never store what the editor would refuse.
 *
 * - Existing items (same code, else same name) are skipped or updated. An
 *   update keeps what the file does not mention: the photo, the datasheet,
 *   and the specs or sub-products when the file has none for it.
 * - Sub-products are matched to an item in the same file, then a saved
 *   item, then a catalog product (SKU or name), else kept as a typed name.
 * - An item inside itself, or two items inside each other, is refused.
 *
 * Any layout (ItemImportColumns): the heading row may sit below a title, the
 * headings are matched loosely, a column nobody knows becomes a spec of each
 * item, and the person can change what any column means in the preview.
 * An Items sheet (or a CSV) can also carry sub-products on the item's own
 * line: "Sub-product of" names the main item(s), split by |. Those links are
 * added to what the main item already has (matched by the sub-product), and
 * a main item that is saved but not in the file is updated in Update mode.
 *
 * @phpstan-type Records list<array{row: int, cells: list<string|null>}>
 * @phpstan-type PlanRow array{row: int, name: string, code: ?string, status: 'new'|'update'|'skip'|'error', reasons: list<string>, specs: int, subs: int}
 */
final class ItemImporter
{
    public const MAX_ITEM_ROWS = 300;

    public const MAX_DETAIL_ROWS = 5000;

    public const MODE_SKIP = 'skip';

    public const MODE_UPDATE = 'update';

    public const NEEDS_NAME = 'No column holds the item name. In "Match the columns", choose "Item name" for the right column.';

    /** Normalised headings (lower case, letters and digits only) per field. */
    private const ITEM_HEADINGS = [
        'name' => ['item name', 'name', 'item', 'product', 'product name'],
        'code' => ['model code', 'model', 'code', 'item code', 'sku', 'part no', 'part number', 'model no'],
        'category' => ['category', 'item category'],
        'item_type' => ['item type', 'type'],
        'brand' => ['brand', 'brand name', 'make'],
        'unit' => ['unit', 'uom', 'unit of measure'],
        'price' => ['price', 'rate', 'unit price', 'basic price'],
        'min_price' => ['min price', 'minimum price', 'lowest price', 'price from'],
        'max_price' => ['max price', 'maximum price', 'highest price', 'price to'],
        'tax_rate' => ['gst', 'gst rate', 'tax', 'tax rate', 'igst'],
        'hsn' => ['hsn sac', 'hsn', 'sac', 'hsn code'],
        'description' => ['description', 'details'],
        'keywords' => ['keywords', 'search words', 'tags'],
        'fixed_price' => ['fixed price', 'fixed'],
        'max_discount_percent' => ['max discount', 'maximum discount', 'max disc'],
        'image' => ['image', 'picture', 'photo', 'image file', 'picture file', 'image name'],
    ];

    /** Headings that only a specification column can have (the one-file layout). */
    private const FLAT_SPEC_HEADINGS = [
        'section' => ['section'],
        'name' => ['parameter', 'spec', 'specification', 'spec name'],
        'value' => ['value'],
        'unit' => ['spec unit', 'parameter unit'],
        'options' => ['options', 'choices'],
        'option_prices' => ['option prices', 'option price', 'price by option', 'prices by option'],
        'option_min_prices' => ['option min prices', 'option min price', 'option lowest prices'],
        'option_max_prices' => ['option max prices', 'option max price', 'option highest prices'],
        'follows' => ['follows', 'linked to', 'follows spec'],
        'note' => ['spec note', 'note', 'notes', 'remarks'],
        'is_key' => ['key', 'key spec'],
        'is_printed' => ['print', 'printed', 'show on quotation'],
    ];

    private const SPEC_HEADINGS = [
        'item' => ['item code', 'code', 'model code', 'model', 'item', 'item name'],
        'section' => ['section', 'group'],
        'name' => ['parameter', 'spec', 'specification', 'name'],
        'value' => ['value'],
        'unit' => ['unit', 'spec unit'],
        'note' => ['note', 'notes', 'remarks'],
        'is_key' => ['key', 'key spec'],
        'is_printed' => ['print', 'printed', 'show on quotation'],
        'options' => ['options', 'choices'],
        'option_prices' => ['option prices', 'option price', 'price by option', 'prices by option'],
        'follows' => ['follows', 'linked to', 'follows spec'],
        'option_min_prices' => ['option min prices', 'option min price', 'option lowest prices'],
        'option_max_prices' => ['option max prices', 'option max price', 'option highest prices'],
    ];

    private const SUB_HEADINGS = [
        'main' => ['main code', 'main item', 'main', 'item code', 'parent code'],
        'ref' => ['sub code or name', 'sub code', 'sub item', 'sub product', 'sub name', 'sub', 'name'],
        'role' => ['role', 'type'],
        'label' => ['label', 'kind'],
        'quantity' => ['qty', 'quantity'],
        'follows_main' => ['per main item', 'per main', 'follows main'],
        'price' => ['price', 'rate'],
        'tax_rate' => ['gst', 'gst rate', 'tax'],
        'default_on' => ['default on', 'default', 'ticked'],
        'note' => ['note', 'notes'],
    ];

    /** Sheet names per part, normalised. */
    private const SHEET_NAMES = [
        'items' => ['items', 'item', 'products', 'item list'],
        'specs' => ['specs', 'spec', 'specifications', 'spec rows'],
        'subs' => ['sub products', 'subproducts', 'sub items', 'included and optional', 'supply'],
    ];

    /** The section of a spec that came from a column of its own ("Warranty"). */
    public const COLUMN_SPEC_SECTION = 'Other details';

    public function __construct(
        private readonly ItemLibrary $library,
        private readonly ItemImportColumns $columns = new ItemImportColumns,
    ) {}

    /**
     * Which sheet is which, by sheet name; without an Items sheet, the first
     * visible sheet is the Items sheet.
     *
     * @param  list<array{index: int, name: string, hidden: bool}>  $sheets
     * @return array{items: int, specs: ?int, subs: ?int}
     */
    public static function sheetRoles(array $sheets, int $firstVisible): array
    {
        $found = ['items' => null, 'specs' => null, 'subs' => null];

        foreach ($sheets as $sheet) {
            $key = self::key($sheet['name']);
            foreach (self::SHEET_NAMES as $role => $names) {
                if ($found[$role] === null && in_array($key, $names, true)) {
                    $found[$role] = $sheet['index'];
                }
            }
        }

        return ['items' => $found['items'] ?? $firstVisible, 'specs' => $found['specs'], 'subs' => $found['subs']];
    }

    /**
     * @param  array{items: Records, specs: Records, subs: Records}  $records
     * @param  array<string, UploadedFile>  $pictures  Chosen picture files by lower-case file name.
     * @param  list<string>|null  $columns  What each Items column is, as chosen in the preview.
     * @return array{rows: list<array<string, mixed>>, problems: list<string>, counts: array{new: int, update: int, skip: int, error: int}, truncated: bool, columns: list<array{index: int, heading: string, field: string, example: ?string}>, header_row: int, needs_name: bool}
     */
    public function plan(Department $department, array $records, string $mode, bool $canFixPrice, array $pictures = [], ?array $columns = null): array
    {
        $plan = $this->build($department, $records, $mode, $canFixPrice, $pictures, $columns);

        return [
            'rows' => array_values(array_map(fn (ItemImportEntry $entry): array => $entry->toArray(), $plan['entries'])),
            'problems' => $plan['problems'],
            'counts' => $plan['counts'],
            'truncated' => $plan['truncated'],
            'columns' => $plan['columns'],
            'header_row' => $plan['header_row'],
            'needs_name' => $plan['needs_name'],
        ];
    }

    /**
     * Saves every row without problems, in one transaction.
     *
     * @param  array{items: Records, specs: Records, subs: Records}  $records
     * @param  array<string, UploadedFile>  $pictures  Chosen picture files by lower-case file name.
     * @param  list<string>|null  $columns  What each Items column is, as chosen in the preview.
     * @return array{created: list<Item>, updated: list<Item>, skipped: int, errors: int}
     */
    public function import(Department $department, User $user, array $records, string $mode, bool $canFixPrice, array $pictures = [], ?array $columns = null): array
    {
        $plan = $this->build($department, $records, $mode, $canFixPrice, $pictures, $columns);

        if ($plan['needs_name']) {
            throw ValidationException::withMessages(['file' => self::NEEDS_NAME]);
        }
        $store = app(QuotationImageStore::class);
        /** @var array<string, int> $stored one stored picture per file name */
        $stored = [];

        return DB::transaction(function () use ($plan, $department, $user, $canFixPrice, $pictures, $store, &$stored): array {
            $saving = array_filter($plan['entries'], fn (ItemImportEntry $entry): bool => in_array($entry->status, ['new', 'update'], true));
            $created = [];
            $updated = [];
            /** @var array<string, Item> $savedByKey */
            $savedByKey = [];

            // Rows of this file that are already saved items (updated, skipped
            // or with problems) are linked as sub-products by their own id.
            foreach ($plan['entries'] as $entry) {
                if ($entry->existing instanceof Item) {
                    $savedByKey[$entry->key] = $entry->existing;
                }
            }

            if (Item::query()->where('department_id', $department->id)->count() + $plan['counts']['new'] > Item::MAX_ITEMS) {
                throw ValidationException::withMessages(['file' => 'Your department can keep at most '.Item::MAX_ITEMS.' items.']);
            }

            // A chosen picture is stored once and set on the item(s) naming it.
            foreach ($saving as $entry) {
                if ($entry->imageName === null) {
                    continue;
                }

                $file = self::picture($pictures, $entry->imageName);
                if ($file instanceof UploadedFile) {
                    $stored[mb_strtolower($entry->imageName)] ??= $store->store($file, $department, $user)->id;
                    $entry->input['image_id'] = $stored[mb_strtolower($entry->imageName)];
                }
            }

            // Pass 1: every new item, without sub-products that are other new
            // items of this file (they have no id yet).
            foreach ($saving as $entry) {
                if ($entry->status !== 'new') {
                    continue;
                }
                $input = [...$entry->input, 'sub_products' => $this->resolvedSubs($entry->subs, $savedByKey, skipPending: true)];
                $item = $this->library->save($department, $user, $this->library->normalize($input, $department, null, $canFixPrice), null);
                $savedByKey[$entry->key] = $item;
                $created[] = $item;
            }

            // Pass 2: updates, and new items whose sub-products are new items.
            foreach ($saving as $entry) {
                $isNew = $entry->status === 'new';

                if ($isNew && ! $this->hasFileChild($entry->subs)) {
                    continue;
                }

                $existing = $isNew ? ($savedByKey[$entry->key] ?? null) : $entry->existing;
                if (! $existing instanceof Item) {
                    continue;
                }
                $input = [...$entry->input, 'sub_products' => $this->resolvedSubs($entry->subs, $savedByKey, skipPending: false)];
                $item = $this->library->save($department, $user, $this->library->normalize($input, $department, $existing, $canFixPrice), $existing);

                if ($isNew) {
                    // Created by this same import: still its first version.
                    $item->forceFill(['version' => 1])->save();
                } else {
                    $updated[] = $item;
                    $savedByKey[$entry->key] = $item;
                }
            }

            return [
                'created' => $created,
                'updated' => $updated,
                'skipped' => $plan['counts']['skip'],
                'errors' => $plan['counts']['error'],
            ];
        });
    }

    /**
     * @param  array{items: Records, specs: Records, subs: Records}  $records
     * @param  array<string, UploadedFile>  $pictures
     * @param  list<string>|null  $overrides
     * @return array{entries: array<string, ItemImportEntry>, problems: list<string>, counts: array{new: int, update: int, skip: int, error: int}, truncated: bool, columns: list<array{index: int, heading: string, field: string, example: ?string}>, header_row: int, needs_name: bool}
     */
    private function build(Department $department, array $records, string $mode, bool $canFixPrice, array $pictures = [], ?array $overrides = null): array
    {
        $problems = [];
        $prepared = $this->columns->prepare($records['items'], $overrides);
        $records['items'] = $prepared['records'];
        $layout = ['columns' => $prepared['columns'], 'header_row' => $prepared['header_row']];

        if (! in_array('name', array_column($prepared['columns'], 'field'), true)) {
            // The preview still shows the columns, so the right one can be chosen.
            return ['entries' => [], 'problems' => [self::NEEDS_NAME], 'counts' => ['new' => 0, 'update' => 0, 'skip' => 0, 'error' => 0], 'truncated' => false, ...$layout, 'needs_name' => true];
        }

        // Read before flatten(), which keeps only the item and spec columns.
        [$columnSubs, $columnSpecs] = $this->fromColumns($records['items'], $prepared['columns']);
        $records = $this->flatten($records) ?? $records;
        [, $itemRows] = $this->table($records['items'], self::ITEM_HEADINGS);

        $truncated = count($itemRows) > self::MAX_ITEM_ROWS;
        $itemRows = array_slice($itemRows, 0, self::MAX_ITEM_ROWS);

        /** @var array<string, ItemImportEntry> $entries */
        $entries = [];
        /** @var array<string, string> $fileKeys "code:x" / "name:x" => entry key */
        $fileKeys = [];
        $existingItems = Item::query()->where('department_id', $department->id)->active()->with(['specRows', 'subProducts.childItem'])->orderBy('id')->get();

        foreach ($itemRows as $record) {
            $cells = $record['cells'];
            $name = $cells['name'] ?? null;
            $code = $cells['code'] ?? null;
            $reasons = [];

            if ($name === null) {
                if (array_filter($cells) === []) {
                    continue;
                }
                $reasons[] = 'No item name';
            }

            $key = 'row'.$record['row'];
            $byCode = $code === null ? null : 'code:'.mb_strtolower($code);
            $byName = $name === null ? null : 'name:'.mb_strtolower($name);

            if (($byCode !== null && isset($fileKeys[$byCode])) || ($byName !== null && isset($fileKeys[$byName]))) {
                $reasons[] = 'This item is in the file twice';
            }
            if ($byCode !== null) {
                $fileKeys[$byCode] ??= $key;
            }
            if ($byName !== null) {
                $fileKeys[$byName] ??= $key;
            }

            $existing = ($code !== null ? $existingItems->first(fn (Item $item): bool => $item->code !== null && mb_strtolower($item->code) === mb_strtolower($code)) : null)
                ?? ($name !== null ? $existingItems->first(fn (Item $item): bool => mb_strtolower($item->name) === mb_strtolower($name)) : null);

            [$input, $numberProblems] = $this->itemInput($cells, $existing);

            $entry = new ItemImportEntry($key, $record['row'], $name ?? '(no name)', $code, $input, $existing);
            $entry->imageName = $cells['image'] ?? null;
            if ($entry->imageName !== null && self::picture($pictures, $entry->imageName) === null) {
                $problems[] = 'Row '.$record['row'].': the picture "'.$entry->imageName.'" was not chosen, so "'.($name ?? '(no name)').'" imports without it.';
            }
            $entry->reasons = [...$reasons, ...$numberProblems];
            $entry->status = $existing === null ? 'new' : ($mode === self::MODE_UPDATE ? 'update' : 'skip');
            $entries[$key] = $entry;
        }

        $find = function (?string $ref) use ($fileKeys, $entries): ?ItemImportEntry {
            if ($ref === null) {
                return null;
            }
            $ref = mb_strtolower($ref);
            $key = $fileKeys['code:'.$ref] ?? $fileKeys['name:'.$ref] ?? null;

            return $key === null ? null : ($entries[$key] ?? null);
        };

        // Specs: rows for items of this file only.
        [$specFields, $specRows] = $this->table($records['specs'], self::SPEC_HEADINGS);
        if ($specFields !== null) {
            foreach (array_slice($specRows, 0, self::MAX_DETAIL_ROWS) as $record) {
                $cells = $record['cells'];
                if (array_filter($cells) === []) {
                    continue;
                }
                $owner = $find($cells['item'] ?? null);
                if ($owner === null) {
                    $problems[] = 'Specs row '.$record['row'].': no item "'.($cells['item'] ?? '').'" in the Items sheet.';

                    continue;
                }
                $rows = $owner->hasSpecs && is_array($owner->input['spec_rows'] ?? null) ? $owner->input['spec_rows'] : [];
                $rows[] = [
                    'section' => $cells['section'] ?? null,
                    'name' => $cells['name'] ?? null,
                    'value' => $cells['value'] ?? null,
                    'unit' => $cells['unit'] ?? null,
                    'options' => $cells['options'] ?? null,
                    'follows' => $cells['follows'] ?? null,
                    'option_prices' => $cells['option_prices'] ?? null,
                    'option_min_prices' => $cells['option_min_prices'] ?? null,
                    'option_max_prices' => $cells['option_max_prices'] ?? null,
                    'note' => $cells['note'] ?? null,
                    'is_key' => self::yes($cells['is_key'] ?? null, false),
                    'is_printed' => self::yes($cells['is_printed'] ?? null, true),
                ];
                $owner->input['spec_rows'] = $rows;
                $owner->hasSpecs = true;
                $owner->specCount++;
            }
        }

        // Columns kept as specs ("Warranty"): added to the item's specs, or
        // replacing the value of a spec with the same name.
        foreach ($columnSpecs as $key => $values) {
            $owner = $entries[$key] ?? null;
            if ($owner === null) {
                continue;
            }
            $rows = is_array($owner->input['spec_rows'] ?? null) ? array_values($owner->input['spec_rows']) : [];
            foreach ($values as $name => $value) {
                $at = null;
                foreach ($rows as $index => $row) {
                    if (is_array($row) && mb_strtolower(trim((string) ($row['name'] ?? ''))) === mb_strtolower($name)) {
                        $at = $index;
                        break;
                    }
                }
                if ($at !== null && is_array($rows[$at])) {
                    $rows[$at] = [...$rows[$at], 'value' => $value];
                } else {
                    $rows[] = ['section' => self::COLUMN_SPEC_SECTION, 'name' => $name, 'value' => $value, 'unit' => null, 'options' => null, 'follows' => null, 'option_prices' => null, 'option_min_prices' => null, 'option_max_prices' => null, 'note' => null, 'is_key' => false, 'is_printed' => true];
                }
                $owner->specCount++;
            }
            $owner->input['spec_rows'] = $rows;
            $owner->hasSpecs = true;
        }

        // Sub-products: an item of this file, a saved item, a catalog product, or a typed name.
        [$subFields, $subRows] = $this->table($records['subs'], self::SUB_HEADINGS);
        $products = Product::query()->where('department_id', $department->id)->where('status', Product::STATUS_ACTIVE)->orderBy('id')->get();
        /** @var array<string, list<string>> $edges */
        $edges = [];

        if ($subFields !== null) {
            foreach (array_slice($subRows, 0, self::MAX_DETAIL_ROWS) as $record) {
                $cells = $record['cells'];
                if (array_filter($cells) === []) {
                    continue;
                }
                $owner = $find($cells['main'] ?? null);
                $ref = $cells['ref'] ?? null;
                if ($owner === null) {
                    $problems[] = 'Sub-products row '.$record['row'].': no main item "'.($cells['main'] ?? '').'" in the Items sheet.';

                    continue;
                }
                if ($ref === null) {
                    $owner->reasons[] = 'Sub-products row '.$record['row'].': no sub code or name';

                    continue;
                }

                $sub = [
                    'role' => self::role($cells['role'] ?? null),
                    'label' => self::label($cells['label'] ?? null),
                    'follows_main' => self::yes($cells['follows_main'] ?? null, true),
                    'default_on' => self::yes($cells['default_on'] ?? null, false),
                    'note' => $cells['note'] ?? null,
                    'name' => $ref,
                ];

                foreach (['quantity' => ['quantity', 1], 'price' => ['price', 0], 'tax_rate' => ['GST', 0]] as $field => [$label, $default]) {
                    $raw = $cells[$field] ?? null;
                    $number = $raw === null ? $default : QuotationLineImporter::number($raw);
                    if ($number === null) {
                        $owner->reasons[] = 'Sub-products row '.$record['row'].': the '.$label.' "'.$raw.'" is not a number';
                    }
                    $sub[$field] = $number ?? $default;
                }

                $lower = mb_strtolower($ref);
                $child = $find($ref);
                $savedChild = $child === null ? $existingItems->first(fn (Item $item): bool => ($item->code !== null && mb_strtolower($item->code) === $lower) || mb_strtolower($item->name) === $lower) : null;
                $product = $child === null && $savedChild === null ? $products->first(fn (Product $p): bool => ($p->sku !== null && mb_strtolower($p->sku) === $lower) || mb_strtolower($p->name) === $lower) : null;

                if ($child !== null) {
                    if ($child === $owner) {
                        $owner->reasons[] = 'An item cannot be inside itself';

                        continue;
                    }
                    $sub['file_child'] = $child->key;
                    $edges[$owner->key][] = $child->key;
                } elseif ($savedChild instanceof Item) {
                    $sub['child_item_id'] = $savedChild->id;
                } elseif ($product instanceof Product) {
                    $sub['product_id'] = $product->id;
                }

                $owner->subs[] = $sub;
                $owner->hasSubs = true;
                $owner->subsFromSheet = true;
            }
        }

        // Sub-products named on the item's own line ("Sub-product of").
        /** @var array<string, true> $savedParentNotes */
        $savedParentNotes = [];
        foreach ($columnSubs as $link) {
            $child = $entries[$link['child']] ?? null;
            if ($child === null) {
                continue;
            }

            $owner = $find($link['parent']);
            if ($owner === null) {
                $lower = mb_strtolower($link['parent']);
                $saved = $existingItems->first(fn (Item $item): bool => $item->code !== null && mb_strtolower($item->code) === $lower)
                    ?? $existingItems->first(fn (Item $item): bool => mb_strtolower($item->name) === $lower);

                if (! $saved instanceof Item) {
                    $child->reasons[] = 'Sub-product of "'.$link['parent'].'": no item with this code or name, in the file or saved';

                    continue;
                }

                // A saved main item that is not in the file: updated with the new link.
                $key = 'saved'.$saved->id;
                if (! isset($entries[$key])) {
                    $entries[$key] = new ItemImportEntry($key, $link['row'], $saved->name, $saved->code, $this->itemInput([], $saved)[0], $saved);
                    $entries[$key]->status = $mode === self::MODE_UPDATE ? 'update' : 'skip';
                    $entries[$key]->onlyLinks = true;
                }
                $owner = $entries[$key];

                if ($mode !== self::MODE_UPDATE && ! isset($savedParentNotes[$key])) {
                    $savedParentNotes[$key] = true;
                    $problems[] = '"'.$saved->name.'" is already saved, so its new sub-products are not added. Choose "Update it from the file" to add them.';
                }
            }

            if ($owner === $child) {
                $child->reasons[] = 'An item cannot be a sub-product of itself';

                continue;
            }

            $quantity = $link['qty'] === null ? 1.0 : QuotationLineImporter::number($link['qty']);
            if ($quantity === null) {
                $child->reasons[] = 'The sub-product quantity "'.$link['qty'].'" is not a number';
            }

            $owner->subs[] = [
                'role' => self::role($link['role']),
                'label' => $link['label'] !== null ? self::label($link['label']) : self::labelForType($child->input['item_type'] ?? null),
                'follows_main' => self::yes($link['per_main'], true),
                'default_on' => self::yes($link['default_on'], false),
                'note' => $link['note'],
                'name' => $child->name,
                'quantity' => $quantity ?? 1,
                // An optional extra is offered at the sub-product's own price.
                'price' => QuotationLineImporter::number($link['price']) ?? 0,
                'tax_rate' => QuotationLineImporter::number($link['gst']) ?? 0,
                'file_child' => $child->key,
            ];
            $owner->hasSubs = true;
            $child->partOf[] = $owner->code ?? $owner->name;
            $edges[$owner->key][] = $child->key;
        }

        // Two (or more) items of the file inside each other.
        foreach ($this->cycles($edges) as [$first, $second]) {
            $message = '"'.$entries[$first]->name.'" and "'.$entries[$second]->name.'" contain each other';
            $entries[$first]->reasons[] = $message;
            $entries[$second]->reasons[] = $message;
        }

        foreach ($entries as $entry) {
            // Updates keep their sub-products when the file has none for them;
            // links from "Sub-product of" columns are added to what is kept.
            if ($entry->existing instanceof Item && (! $entry->hasSubs || ! $entry->subsFromSheet)) {
                $kept = $entry->input['sub_products'] ?? [];
                $kept = is_array($kept) ? array_values(array_filter($kept, 'is_array')) : [];
                $entry->subs = $entry->hasSubs ? $this->mergeSubs($kept, $entry->subs, $entries) : $kept;
            }

            if ($entry->reasons !== []) {
                $entry->status = 'error';

                continue;
            }
            if ($entry->status === 'skip') {
                continue;
            }

            // The editor's own save rules.
            $input = [...$entry->input, 'sub_products' => $this->previewSubs($entry->subs)];
            try {
                $this->library->normalize($input, $department, $entry->status === 'update' ? $entry->existing : null, $canFixPrice);
            } catch (ValidationException $invalid) {
                $entry->status = 'error';
                $entry->reasons = array_values(array_unique(array_merge(...array_values($invalid->errors()))));
            }
        }

        $counts = ['new' => 0, 'update' => 0, 'skip' => 0, 'error' => 0];
        foreach ($entries as $entry) {
            $counts[$entry->status]++;
        }

        return ['entries' => $entries, 'problems' => array_slice($problems, 0, 50), 'counts' => $counts, 'truncated' => $truncated, ...$layout, 'needs_name' => false];
    }

    /**
     * What the Items sheet says beyond the item's own fields, from each line
     * that has an item name: sub-product links ("Sub-product of") and the
     * values of columns kept as specs.
     *
     * @param  Records  $records  The prepared Items sheet (standard headings).
     * @param  list<array{index: int, heading: string, field: string, example: ?string}>  $columns
     * @return array{0: list<array{row: int, child: string, parent: string, role: ?string, qty: ?string, default_on: ?string, label: ?string, per_main: ?string, note: ?string, price: ?string, gst: ?string}>, 1: array<string, array<string, string>>}
     */
    private function fromColumns(array $records, array $columns): array
    {
        $at = [];
        $specColumns = [];
        foreach ($columns as $column) {
            if ($column['field'] === ItemImportColumns::SPEC) {
                $heading = trim((string) preg_replace('/\s+/u', ' ', $column['heading']));
                if ($heading !== '') {
                    $specColumns[$column['index']] = mb_substr($heading, 0, 120);
                }
            } elseif ($column['field'] !== ItemImportColumns::IGNORE) {
                $at[$column['field']] ??= $column['index'];
            }
        }

        $links = [];
        $specs = [];
        foreach (array_slice($records, 1) as $record) {
            $cell = function (?int $index) use ($record): ?string {
                if ($index === null) {
                    return null;
                }
                $value = trim((string) preg_replace('/[ \t]+/u', ' ', (string) ($record['cells'][$index] ?? '')));

                return $value === '' ? null : $value;
            };

            if ($cell($at['name'] ?? null) === null) {
                continue;
            }
            $key = 'row'.$record['row'];

            foreach ($specColumns as $index => $heading) {
                $value = $cell($index);
                if ($value !== null) {
                    $specs[$key][$heading] = $value;
                }
            }

            $parents = preg_split('/\s*[|;]\s*/u', (string) $cell($at['sub_of'] ?? null)) ?: [];
            foreach (array_unique(array_filter($parents, fn (string $parent): bool => trim($parent) !== '')) as $parent) {
                $links[] = [
                    'row' => $record['row'],
                    'child' => $key,
                    'parent' => trim($parent),
                    'role' => $cell($at['sub_role'] ?? null),
                    'qty' => $cell($at['sub_qty'] ?? null),
                    'default_on' => $cell($at['sub_default_on'] ?? null),
                    'label' => $cell($at['sub_label'] ?? null),
                    'per_main' => $cell($at['sub_per_main'] ?? null),
                    'note' => $cell($at['sub_note'] ?? null),
                    'price' => $cell($at['price'] ?? null),
                    'gst' => $cell($at['tax_rate'] ?? null),
                ];
            }
        }

        return [$links, $specs];
    }

    /**
     * The saved sub-products with the file's links added: a link to a
     * sub-product the item already has replaces it, so importing twice
     * never doubles it.
     *
     * @param  list<array<string, mixed>>  $kept
     * @param  list<array<string, mixed>>  $added
     * @param  array<string, ItemImportEntry>  $entries
     * @return list<array<string, mixed>>
     */
    private function mergeSubs(array $kept, array $added, array $entries): array
    {
        $identity = function (array $sub) use ($entries): string {
            $file = $sub['file_child'] ?? null;
            if (is_string($file)) {
                $existing = $entries[$file]->existing ?? null;

                return $existing instanceof Item ? 'item:'.$existing->id : 'file:'.$file;
            }
            if (is_numeric($sub['child_item_id'] ?? null)) {
                return 'item:'.(int) $sub['child_item_id'];
            }
            if (is_numeric($sub['product_id'] ?? null)) {
                return 'product:'.(int) $sub['product_id'];
            }

            return 'name:'.mb_strtolower(trim((string) ($sub['name'] ?? '')));
        };

        $merged = [];
        foreach ([...$kept, ...$added] as $sub) {
            $merged[$identity($sub)] = $sub;
        }

        return array_values($merged);
    }

    /**
     * The editor's input for one Items row. An existing item starts from its
     * own values, so what the file leaves out stays as it is.
     *
     * @param  array<string, string|null>  $cells
     * @return array{0: array<string, mixed>, 1: list<string>}
     */
    private function itemInput(array $cells, ?Item $existing): array
    {
        $problems = [];
        $input = [];

        if ($existing instanceof Item) {
            $payload = $this->library->payload($existing);
            $input = [
                ...$payload,
                'datasheet' => array_map(fn (array $page): int => $page['id'], $payload['datasheet']),
            ];
        }

        foreach (['name', 'code', 'category', 'brand', 'unit', 'hsn', 'description', 'keywords'] as $field) {
            if (array_key_exists($field, $cells) && ($cells[$field] !== null || $existing === null)) {
                $input[$field] = $cells[$field];
            }
        }

        if (($cells['item_type'] ?? null) !== null) {
            $type = self::itemType($cells['item_type']);
            if ($type === null) {
                $problems[] = 'Unknown item type "'.$cells['item_type'].'"';
            } else {
                $input['item_type'] = $type;
            }
        }

        foreach (['price' => 'price', 'min_price' => 'lowest price', 'max_price' => 'highest price', 'tax_rate' => 'GST', 'max_discount_percent' => 'maximum discount'] as $field => $label) {
            if (($cells[$field] ?? null) !== null) {
                $number = QuotationLineImporter::number($cells[$field]);
                if ($number === null) {
                    $problems[] = 'The '.$label.' "'.$cells[$field].'" is not a number';
                } else {
                    $input[$field] = $number;
                }
            }
        }

        if (($cells['fixed_price'] ?? null) !== null) {
            $input['fixed_price'] = self::yes($cells['fixed_price'], false);
        }

        return [$input, $problems];
    }

    /**
     * The one-file layout: an Items sheet that also has a "Parameter" column
     * holds one row per specification. The item's own columns are filled on
     * its first row; rows with no item name belong to the item above. Returns
     * Items and Specs records in the two-sheet shape, or null for a normal sheet.
     *
     * @param  array{items: Records, specs: Records, subs: Records}  $records
     * @return array{items: Records, specs: Records, subs: Records}|null
     */
    private function flatten(array $records): ?array
    {
        $head = $records['items'][0]['cells'] ?? null;
        if ($head === null) {
            return null;
        }

        // Which column is which: specification headings first, then item headings.
        $specAt = [];
        $itemAt = [];
        foreach ($head as $index => $heading) {
            $key = self::key($heading);
            foreach (self::FLAT_SPEC_HEADINGS as $field => $aliases) {
                if (! isset($specAt[$field]) && in_array($key, $aliases, true)) {
                    $specAt[$field] = $index;

                    continue 2;
                }
            }
            foreach (self::ITEM_HEADINGS as $field => $aliases) {
                if (! isset($itemAt[$field]) && in_array($key, $aliases, true)) {
                    $itemAt[$field] = $index;

                    continue 2;
                }
            }
        }

        if (! isset($specAt['name'], $itemAt['name'])) {
            return null;
        }

        $itemColumns = array_values($itemAt);
        $items = [['row' => $records['items'][0]['row'], 'cells' => array_map(fn (int $i): ?string => $head[$i], $itemColumns)]];
        $specs = [['row' => $records['items'][0]['row'], 'cells' => ['Item code', 'Section', 'Parameter', 'Value', 'Unit', 'Note', 'Key', 'Print', 'Options', 'Follows', 'Option prices', 'Option min prices', 'Option max prices']]];
        $current = null;

        foreach (array_slice($records['items'], 1) as $record) {
            $cells = $record['cells'];
            $at = fn (array $columns, string $field): ?string => isset($columns[$field]) ? trim((string) ($cells[$columns[$field]] ?? '')) : null;

            $name = $at($itemAt, 'name');
            if ($name !== null && $name !== '') {
                $code = $at($itemAt, 'code');
                $current = $code !== null && $code !== '' ? $code : $name;
                $items[] = ['row' => $record['row'], 'cells' => array_map(fn (int $i): ?string => $cells[$i] ?? null, $itemColumns)];
            }

            $parameter = $at($specAt, 'name');
            if ($current === null || $parameter === null || $parameter === '') {
                continue;
            }

            $specs[] = ['row' => $record['row'], 'cells' => [
                $current,
                $at($specAt, 'section'),
                $parameter,
                $at($specAt, 'value'),
                $at($specAt, 'unit'),
                $at($specAt, 'note'),
                $at($specAt, 'is_key'),
                $at($specAt, 'is_printed'),
                $at($specAt, 'options'),
                $at($specAt, 'follows'),
                $at($specAt, 'option_prices'),
                $at($specAt, 'option_min_prices'),
                $at($specAt, 'option_max_prices'),
            ]];
        }

        return ['items' => $items, 'specs' => $specs, 'subs' => $records['subs']];
    }

    /**
     * A sheet as rows of field => text, after its heading row.
     *
     * @param  Records  $records
     * @param  array<string, list<string>>  $headings
     * @return array{0: list<string|null>|null, 1: list<array{row: int, cells: array<string, string|null>}>}
     */
    private function table(array $records, array $headings): array
    {
        if ($records === []) {
            return [null, []];
        }

        $fields = [];
        $used = [];
        foreach ($records[0]['cells'] as $heading) {
            $key = self::key($heading);
            $field = null;
            foreach ($headings as $candidate => $aliases) {
                if (! isset($used[$candidate]) && in_array($key, $aliases, true)) {
                    $field = $candidate;
                    $used[$candidate] = true;
                    break;
                }
            }
            $fields[] = $field;
        }

        if ($used === []) {
            return [null, []];
        }

        $rows = [];
        foreach (array_slice($records, 1) as $record) {
            $cells = array_fill_keys(array_keys($headings), null);
            foreach ($fields as $i => $field) {
                if ($field !== null) {
                    $value = trim((string) preg_replace('/[ \t]+/u', ' ', (string) ($record['cells'][$i] ?? '')));
                    $cells[$field] = $value === '' ? null : $value;
                }
            }
            $rows[] = ['row' => $record['row'], 'cells' => $cells];
        }

        return [$fields, $rows];
    }

    /**
     * Sub-products for the preview check: items of this file count as typed names.
     *
     * @param  list<array<string, mixed>>  $subs
     * @return list<array<string, mixed>>
     */
    private function previewSubs(array $subs): array
    {
        return array_map(function (array $sub): array {
            unset($sub['file_child']);

            return $sub;
        }, $subs);
    }

    /**
     * @param  list<array<string, mixed>>  $subs
     * @param  array<string, Item>  $saved
     * @return list<array<string, mixed>>
     */
    private function resolvedSubs(array $subs, array $saved, bool $skipPending): array
    {
        $out = [];
        foreach ($subs as $sub) {
            $child = $sub['file_child'] ?? null;
            unset($sub['file_child']);

            if (is_string($child)) {
                if (isset($saved[$child])) {
                    $sub['child_item_id'] = $saved[$child]->id;
                } elseif ($skipPending) {
                    continue;
                }
                // A child item that was skipped or had problems stays a typed name.
            }

            $out[] = $sub;
        }

        return $out;
    }

    /**
     * @param  list<array<string, mixed>>  $subs
     */
    private function hasFileChild(array $subs): bool
    {
        foreach ($subs as $sub) {
            if (is_string($sub['file_child'] ?? null)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Pairs of file items that reach each other through their sub-products.
     *
     * @param  array<string, list<string>>  $edges
     * @return list<array{0: string, 1: string}>
     */
    private function cycles(array $edges): array
    {
        $reach = function (string $from, string $to) use ($edges): bool {
            $seen = [];
            $stack = [$from];
            while ($stack !== []) {
                $node = array_pop($stack);
                foreach ($edges[$node] ?? [] as $next) {
                    if ($next === $to) {
                        return true;
                    }
                    if (! isset($seen[$next])) {
                        $seen[$next] = true;
                        $stack[] = $next;
                    }
                }
            }

            return false;
        };

        // Every link whose child leads back to its parent is part of a loop:
        // two items inside each other, or a longer ring.
        $pairs = [];
        foreach ($edges as $from => $children) {
            foreach (array_unique($children) as $to) {
                $pair = strcmp($from, $to) < 0 ? [$from, $to] : [$to, $from];
                if ($reach($to, $from) && ! in_array($pair, $pairs, true)) {
                    $pairs[] = $pair;
                }
            }
        }

        return $pairs;
    }

    /**
     * The chosen picture for a name in the sheet: the same file name, else
     * the same name without its extension (the browser re-saves a JPEG as PNG).
     *
     * @param  array<string, UploadedFile>  $pictures
     */
    private static function picture(array $pictures, string $name): ?UploadedFile
    {
        $name = mb_strtolower(trim($name));

        return $pictures[$name] ?? $pictures[pathinfo($name, PATHINFO_FILENAME)] ?? null;
    }

    private static function key(?string $text): string
    {
        return trim((string) preg_replace('/[^a-z0-9]+/', ' ', mb_strtolower(trim((string) $text))));
    }

    private static function yes(?string $value, bool $default): bool
    {
        if ($value === null) {
            return $default;
        }

        return in_array(self::key($value), ['yes', 'y', 'true', '1', 'x', 'on'], true) || trim($value) === '✓';
    }

    private static function itemType(string $value): ?string
    {
        $key = str_replace(' ', '_', self::key($value));
        foreach (Item::TYPES as $type => $label) {
            if ($key === $type || $key === str_replace(' ', '_', self::key($label))) {
                return $type;
            }
        }

        return null;
    }

    private static function role(?string $value): string
    {
        return in_array(self::key($value), ['optional', 'extra', 'optional extra', 'extras', 'add on', 'addon'], true)
            ? ItemSubProduct::ROLE_OPTIONAL
            : ItemSubProduct::ROLE_INCLUDED;
    }

    /** A linked item's own type as its sub-product label (a product reads as an accessory). */
    private static function labelForType(mixed $type): string
    {
        return is_string($type) && isset(ItemSubProduct::LABELS[$type]) ? $type : 'accessory';
    }

    private static function label(?string $value): string
    {
        $key = str_replace(' ', '_', self::key($value));
        foreach (ItemSubProduct::LABELS as $label => $text) {
            if ($key === $label || $key === str_replace(' ', '_', self::key($text))) {
                return $label;
            }
        }

        return 'accessory';
    }
}
