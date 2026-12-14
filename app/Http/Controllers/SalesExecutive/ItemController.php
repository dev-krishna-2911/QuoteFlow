<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\ItemLibrary;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\Item;
use App\Models\ItemSpecRow;
use App\Models\ItemSubProduct;
use App\Models\Product;
use App\Models\QuotationItem;
use App\Models\SpecField;
use App\Models\SpecFieldValue;
use App\Models\SpecTemplate;
use App\Models\SpecTemplateRow;
use App\Support\Feature;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Manage Quotations → Items (P7). Items belong to the department (D4): anyone
 * who may create quotations may add and change them; only approvers may set
 * or change a fixed price (A7). Every change is audited.
 */
class ItemController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
        private readonly ItemLibrary $library,
    ) {}

    public function index(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::PRODUCTS_VIEW);
        $department = $this->context->department($request);

        $search = mb_substr($request->string('search')->toString(), 0, 200);
        $category = $request->string('category')->toString();
        $type = $request->string('type')->toString();
        $brand = mb_strtolower(trim(mb_substr($request->string('brand')->toString(), 0, 80)));
        $brands = $this->brands($department);
        $archived = $request->boolean('archived');
        $incomplete = $request->boolean('incomplete');
        $parsed = $this->library->parseSearch($search);

        $query = Item::query()
            ->where('department_id', $department->id)
            ->when($archived, fn (Builder $q) => $q->whereNotNull('archived_at'), fn (Builder $q) => $q->whereNull('archived_at'))
            ->when($category !== '', fn (Builder $q) => $q->where('category', $category))
            ->when(isset(Item::TYPES[$type]), fn (Builder $q) => $q->where('item_type', $type))
            ->with(['specRows', 'subProducts'])
            ->withCount('parentRows')
            ->orderBy('name');
        $this->library->applyWords($query, $parsed['words']);

        $items = $query->limit(Item::MAX_ITEMS)->get()
            ->filter(fn (Item $item): bool => $this->library->matchesSpecs($item, $parsed['filters']))
            ->filter(fn (Item $item): bool => $brand === '' || $item->hasBrand($brand))
            ->map(fn (Item $item): array => $this->row($item))
            ->filter(fn (array $row): bool => ! $incomplete || $row['incomplete'])
            ->values();

        return Inertia::render('sales-executive/items/index', [
            'items' => $items->all(),
            'total' => Item::query()->where('department_id', $department->id)->whereNull('archived_at')->count(),
            'templatesCount' => SpecTemplate::query()->where('department_id', $department->id)->count(),
            'categories' => $this->categories($department),
            'categoryCounts' => Item::query()->where('department_id', $department->id)->whereNotNull('category')->selectRaw('category, count(*) as total')->groupBy('category')->pluck('total', 'category')->map(fn ($total): int => (int) $total)->all(),
            'brands' => $brands,
            'types' => Item::TYPES,
            // The brand as it is spelled in the list, so the box shows it.
            'filters' => ['search' => $search, 'category' => $category, 'brand' => collect($brands)->first(fn (string $name): bool => mb_strtolower($name) === $brand) ?? '', 'type' => $type, 'archived' => $archived, 'incomplete' => $incomplete],
            'specFilters' => array_column($parsed['filters'], 'label'),
            'abilities' => [
                'manage' => $this->canManage($request),
                'import' => $this->canManage($request) && $this->context->featureEnabled($request, Feature::CSV_IMPORT),
                'quote' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION),
            ],
        ]);
    }

    public function create(Request $request): Response
    {
        $this->authorizeManage($request);
        $source = $this->variantSource($request, $this->context->department($request));

        return $this->editor($request, null, $source);
    }

    public function edit(Request $request, Item $item): Response
    {
        $this->authorizeManage($request);
        $this->ensureDepartment($request, $item);

        return $this->editor($request, $item);
    }

    public function store(Request $request): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->context->department($request);
        $user = $this->context->user($request);

        if (Item::query()->where('department_id', $department->id)->count() >= Item::MAX_ITEMS) {
            throw ValidationException::withMessages(['name' => 'Your department has '.Item::MAX_ITEMS.' items, the most allowed.']);
        }

        $data = $this->library->normalize($request->all(), $department, null, $this->canFixPrice($request));
        $source = $this->variantSource($request, $department);
        $item = $this->library->save($department, $user, $data, null, $source === null ? null : ($source->family_id ?? $source->id));
        if ($source !== null && $source->family_id === null) {
            $source->forceFill(['family_id' => $source->id])->save();
        }

        $this->audit($request, $source === null ? 'item.created' : 'item.variant_created', $item, ['source_item_id' => $source?->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => $source === null ? 'Item saved.' : 'Variant saved.']);

        return $request->boolean('add_another')
            ? to_route('sales-executive.items.create', array_filter(['category' => $item->category, 'type' => $item->item_type]))
            : to_route('sales-executive.items.edit', $item);
    }

    /**
     * "Save to Items for reuse" on a typed quotation line (P3.7): a plain
     * item from the line's name, unit, price, GST and description. Only those
     * fields are taken; the usual save rules apply. Returns the item so the
     * line can become an Items line.
     */
    public function storeFromLine(Request $request): JsonResponse
    {
        $this->authorizeManage($request);
        $department = $this->context->department($request);

        if (Item::query()->where('department_id', $department->id)->count() >= Item::MAX_ITEMS) {
            throw ValidationException::withMessages(['name' => 'Your department has '.Item::MAX_ITEMS.' items, the most allowed.']);
        }

        $input = $request->only(['name', 'unit', 'price', 'tax_rate', 'description', 'code']);
        $data = $this->library->normalize($input, $department, null, false);
        $item = $this->library->save($department, $this->context->user($request), $data, null);

        $this->audit($request, 'item.created', $item, ['from_quotation_line' => true]);

        return response()->json([
            'message' => '"'.$item->name.'" was saved to Items.',
            'item' => $this->library->payload($item),
        ], 201);
    }

    public function update(Request $request, Item $item): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->ensureDepartment($request, $item);
        $version = $item->version;

        $data = $this->library->normalize($request->all(), $department, $item, $this->canFixPrice($request));
        $item = $this->library->save($department, $this->context->user($request), $data, $item);

        $this->audit($request, 'item.updated', $item, ['version' => $item->version]);
        Inertia::flash('toast', ['type' => 'success', 'message' => $item->version > $version
            ? 'Saved as version '.$item->version.'. Quotations already made keep their copy.'
            : 'No changes to save.']);

        return to_route('sales-executive.items.edit', $item);
    }

    public function archive(Request $request, Item $item): RedirectResponse
    {
        $this->authorizeManage($request);
        $this->ensureDepartment($request, $item);
        $item->forceFill(['archived_at' => now()])->save();
        $this->audit($request, 'item.archived', $item);
        Inertia::flash('toast', ['type' => 'success', 'message' => '"'.$item->name.'" archived. It is hidden from search; old quotations keep it.']);

        return back();
    }

    public function restore(Request $request, Item $item): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->ensureDepartment($request, $item);
        $this->assertNoClash($department, $item);
        $item->forceFill(['archived_at' => null])->save();
        $this->audit($request, 'item.restored', $item);
        Inertia::flash('toast', ['type' => 'success', 'message' => '"'.$item->name.'" restored.']);

        return back();
    }

    /**
     * Delete one or more items the list shows (P7.1). Quotations keep their
     * copy; where an item was another item's sub-product, that row keeps its
     * name and price and reads as a typed line. Undo brings them back.
     */
    public function destroy(Request $request): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->context->department($request);

        $ids = $request->validate([
            'ids' => ['required', 'array', 'max:'.Item::MAX_ITEMS],
            'ids.*' => ['integer'],
        ])['ids'];

        $items = Item::query()->where('department_id', $department->id)->whereKey($ids)->get(['id', 'name', 'department_id']);
        if ($items->isEmpty()) {
            abort(404);
        }

        DB::transaction(function () use ($items): void {
            Item::query()->whereKey($items->modelKeys())->update(['deleted_at' => now()]);
        });

        $this->audit($request, 'item.deleted', null, ['item_ids' => $items->modelKeys(), 'count' => $items->count()]);

        Inertia::flash('toast', ['type' => 'success', 'message' => $items->count() === 1
            ? '"'.$items->first()->name.'" deleted.'
            : $items->count().' items deleted.']);
        Inertia::flash('items_deleted', $items->modelKeys());

        return back();
    }

    /**
     * Delete a whole category: every item in it, archived ones too. Deleting
     * this much at once asks for the user's own password. Items are only
     * marked deleted, so Undo brings them all back; spec templates that use
     * the category name are left alone.
     */
    public function destroyCategory(Request $request): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->context->department($request);

        $validated = $request->validate([
            'category' => ['required', 'string', 'max:80'],
            'password' => ['required', 'string', 'current_password'],
        ], [
            'password.required' => 'Enter your password to delete a category.',
            'password.current_password' => 'That password is not correct.',
        ]);

        $items = Item::query()
            ->where('department_id', $department->id)
            ->where('category', $validated['category'])
            ->get(['id', 'name', 'department_id']);

        if ($items->isEmpty()) {
            throw ValidationException::withMessages(['category' => 'There are no items in this category.']);
        }

        DB::transaction(function () use ($items): void {
            Item::query()->whereKey($items->modelKeys())->update(['deleted_at' => now()]);
        });

        $this->audit($request, 'item.category_deleted', null, [
            'category' => $validated['category'],
            'item_ids' => $items->modelKeys(),
            'count' => $items->count(),
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Category "'.$validated['category'].'" deleted with its '.$items->count().' item'.($items->count() === 1 ? '' : 's').'.']);
        Inertia::flash('items_deleted', $items->modelKeys());

        return to_route('sales-executive.items.index');
    }

    public function undoDelete(Request $request): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->context->department($request);

        $ids = $request->validate([
            'ids' => ['required', 'array', 'max:'.Item::MAX_ITEMS],
            'ids.*' => ['integer'],
        ])['ids'];

        $items = Item::onlyTrashed()->where('department_id', $department->id)->whereKey($ids)->get();
        foreach ($items as $item) {
            // Another active item may have taken the name while it was deleted.
            $archive = $item->archived_at === null && $this->clashes($department, $item);
            $item->forceFill([
                'deleted_at' => null,
                'archived_at' => $archive ? now() : $item->archived_at,
            ])->save();
        }

        $this->audit($request, 'item.restored', null, ['item_ids' => $items->modelKeys()]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Brought back '.$items->count().' item(s).']);

        return back();
    }

    /**
     * Items and catalog products for the sub-product box and the quotation
     * line search. Spec filters leave catalog products out (they have none).
     */
    public function search(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::PRODUCTS_VIEW);
        $department = $this->context->department($request);
        $search = mb_substr($request->string('q')->toString(), 0, 200);
        $parsed = $this->library->parseSearch($search);
        $category = mb_substr($request->string('category')->toString(), 0, 80);
        $limit = min(100, max(1, $request->integer('limit', 20)));
        $type = $request->string('type')->toString();
        $brand = mb_strtolower(trim(mb_substr($request->string('brand')->toString(), 0, 80)));

        $query = Item::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->when($category !== '', fn (Builder $q) => $q->where('category', $category))
            ->when(isset(Item::TYPES[$type]), fn (Builder $q) => $q->where('item_type', $type))
            ->with(['specRows', 'subProducts', 'image'])
            ->orderBy('name');
        $this->library->applyWords($query, $parsed['words']);

        $items = $query->limit($brand === '' ? 300 : Item::MAX_ITEMS)->get()
            ->filter(fn (Item $item): bool => $this->library->matchesSpecs($item, $parsed['filters']))
            ->filter(fn (Item $item): bool => $brand === '' || $item->hasBrand($brand))
            ->take($limit)
            ->map(fn (Item $item): array => [
                ...$this->row($item),
                'source' => 'item',
            ])->values()->all();

        $products = [];
        if ($parsed['filters'] === [] && $search !== '') {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $search).'%';
            $products = Product::query()
                ->where('department_id', $department->id)
                ->where('status', Product::STATUS_ACTIVE)
                ->where(fn (Builder $q) => $q->where('name', 'like', $like)->orWhere('sku', 'like', $like))
                ->orderBy('name')
                ->limit(10)
                ->get()
                ->map(fn (Product $product): array => [
                    'id' => $product->id,
                    'source' => 'product',
                    'name' => $product->name,
                    'code' => $product->sku,
                    'price' => round((float) $product->unit_price, 2),
                    'tax_rate' => round((float) $product->tax_rate, 2),
                    'unit' => $product->unit ?? null,
                ])->all();
        }

        // The groups (item categories) with how many items each holds, for the quotation's group list.
        // Only the types that were actually added are offered to choose from.
        $facets = $request->boolean('groups')
            ? Item::query()
                ->where('department_id', $department->id)
                ->whereNull('archived_at')
                ->selectRaw('category, item_type, count(*) as total')
                ->groupBy('category', 'item_type')
                ->orderBy('category')
                ->toBase()
                ->get()
            : collect();
        $groups = $facets->whereNotNull('category')
            ->groupBy('category')
            ->map(fn (Collection $rows, int|string $name): array => [
                'name' => (string) $name,
                'count' => (int) $rows->sum('total'),
                'types' => $rows->pluck('item_type')->values()->all(),
            ])->values()->all();

        // The brands to find by, one spelling of each.
        $brands = $request->boolean('groups') ? $this->brands($department) : [];

        return response()->json([
            'items' => $items,
            'brands' => $brands,
            'products' => $products,
            'filters' => array_column($parsed['filters'], 'label'),
            'groups' => $groups,
            'types' => $facets->pluck('item_type')->unique()->values()->all(),
        ]);
    }

    public function json(Request $request, Item $item): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::PRODUCTS_VIEW);
        $this->ensureDepartment($request, $item);

        return response()->json($this->library->payload($item));
    }

    /**
     * The brands of the department's items, one spelling of each.
     *
     * @return list<string>
     */
    private function brands(Department $department): array
    {
        return array_values(Item::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->with('specRows')
            ->get()
            ->flatMap(fn (Item $item): array => $item->brands())
            ->filter()
            ->unique(fn (string $name): string => mb_strtolower($name))
            ->sort(SORT_NATURAL | SORT_FLAG_CASE)
            ->all());
    }

    /**
     * The shape of the items already in a category: the spec fields at least
     * half of them have (no values), and their usual type, unit and brand.
     *
     * @return array{count: int, item_type: ?string, unit: ?string, brand: ?string, rows: list<array{section: string, name: string, unit: string, is_key: bool, is_printed: bool}>}|null
     */
    private function categoryFormat(Department $department, string $category): ?array
    {
        if ($category === '') {
            return null;
        }

        $items = Item::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->where('category', $category)
            ->with('specRows')
            ->orderBy('id')
            ->get();
        if ($items->isEmpty()) {
            return null;
        }

        $fields = [];
        // The fullest item first, so its order of fields is the one kept.
        foreach ($items->sortByDesc(fn (Item $item): int => $item->specRows->count()) as $item) {
            $section = '';
            $seen = [];
            foreach ($item->specRows as $row) {
                $section = trim((string) $row->section) ?: $section;
                $key = mb_strtolower(trim($row->name));
                if (isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;
                $fields[$key] ??= ['section' => $section, 'name' => $row->name, 'units' => [], 'count' => 0, 'key' => 0, 'printed' => 0];
                $fields[$key]['count']++;
                $fields[$key]['units'][] = (string) $row->unit;
                $fields[$key]['key'] += $row->is_key ? 1 : 0;
                $fields[$key]['printed'] += $row->is_printed ? 1 : 0;
            }
        }

        // The most common value; null when there is none.
        $usual = function (array $values): ?string {
            $value = collect($values)->filter()->countBy()->sortDesc()->keys()->first();

            // A numeric unit comes back as an int array key.
            return $value === null ? null : (string) $value;
        };
        $half = $items->count() / 2;
        $rows = [];
        $keys = 0;
        foreach ($fields as $field) {
            if ($field['count'] < $half) {
                continue;
            }
            $isKey = $keys < Item::MAX_KEY_SPECS && $field['count'] < $field['key'] * 2;
            $keys += $isKey ? 1 : 0;
            $rows[] = [
                'section' => $field['section'],
                'name' => $field['name'],
                'unit' => (string) $usual($field['units']),
                'is_key' => $isKey,
                'is_printed' => $field['count'] <= $field['printed'] * 2,
            ];
        }

        // Fields of one section sit together.
        $order = array_flip(array_values(array_unique(array_column($rows, 'section'))));
        usort($rows, fn (array $a, array $b): int => $order[$a['section']] <=> $order[$b['section']]);

        $brands = $items->flatMap(fn (Item $item): array => $item->brands())->unique();

        return [
            'count' => $items->count(),
            'item_type' => $usual($items->pluck('item_type')->all()),
            'unit' => $usual($items->pluck('unit')->all()),
            'brand' => $brands->count() === 1 ? (string) $brands->first() : null,
            'rows' => $rows,
        ];
    }

    private function editor(Request $request, ?Item $item, ?Item $variantOf = null): Response
    {
        $department = $this->context->department($request);

        return Inertia::render('sales-executive/items/edit', [
            'item' => $item === null ? null : $this->library->payload($item),
            'variantOf' => $variantOf === null ? null : $this->library->payload($variantOf),
            // Quotations in this department with a line from this item (8.11).
            'usedIn' => $item === null ? 0 : QuotationItem::query()
                ->where('item_id', $item->id)
                ->whereHas('quotation', fn (Builder $q) => $q->where('department_id', $department->id))
                ->distinct()
                ->count('quotation_id'),
            'kinds' => collect(ItemLibrary::KINDS)->map(fn (array $kind, string $key): array => [
                'key' => $key,
                'name' => $kind['name'],
                'category' => $kind['category'],
                'item_type' => $kind['item_type'],
                'unit' => $kind['unit'],
                'rows' => array_map(fn (array $row): array => ['section' => $row[0], 'name' => $row[1], 'unit' => $row[2], 'is_key' => $row[3] ?? false], $kind['rows']),
            ])->values()->all(),
            'templates' => SpecTemplate::query()
                ->where('department_id', $department->id)
                ->with('rows')
                ->orderBy('name')
                ->get()
                ->map(fn (SpecTemplate $template): array => [
                    'id' => $template->id,
                    'name' => $template->name,
                    'category' => $template->category,
                    'rows' => $template->rows->map(fn (SpecTemplateRow $row): array => $row->only(['section', 'name', 'unit', 'is_key']))->all(),
                ])->all(),
            'fields' => SpecField::query()
                ->where('department_id', $department->id)
                ->whereNull('archived_at')
                ->with(['values' => fn ($q) => $q->whereNull('archived_at')])
                ->orderBy('name')
                ->get()
                ->map(fn (SpecField $field): array => [
                    'name' => $field->name,
                    'unit' => $field->unit,
                    'keywords' => $field->keywords,
                    'values' => $field->values->map(fn (SpecFieldValue $value): string => $value->value)->all(),
                ])->all(),
            'categories' => $this->categories($department),
            'types' => Item::TYPES,
            'labels' => ItemSubProduct::LABELS,
            // A new item in a category starts with the fields its items use.
            'categoryFormat' => $item === null && $variantOf === null
                ? $this->categoryFormat($department, $request->string('category')->toString())
                : null,
            'defaults' => [
                'category' => $request->string('category')->toString(),
                'type' => $request->string('type')->toString(),
            ],
            'abilities' => ['fixPrice' => $this->canFixPrice($request)],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function row(Item $item): array
    {
        $filled = $item->specRows->filter(fn (ItemSpecRow $row): bool => trim((string) $row->value) !== '')->count();
        $rows = $item->specRows->count();
        $included = $item->subProducts->where('role', ItemSubProduct::ROLE_INCLUDED)->count();

        return [
            'id' => $item->id,
            'name' => $item->name,
            'code' => $item->code,
            'category' => $item->category,
            'brand' => implode(' / ', $item->brands()) ?: null,
            'item_type' => $item->item_type,
            'type_label' => Item::TYPES[$item->item_type] ?? $item->item_type,
            'unit' => $item->unit,
            'price' => round((float) $item->price, 2),
            'tax_rate' => round((float) $item->tax_rate, 2),
            'fixed_price' => $item->fixed_price,
            'variant' => $item->family_id !== null && $item->family_id !== $item->id,
            'image_url' => $item->image_id === null ? null : route('sales-executive.quotation-images.show', $item->image_id),
            'key_specs' => $item->keySpecs(),
            'price_from' => $item->startingPrice(),
            'price_bounds' => $item->priceBounds(),
            'brand_choice' => $item->brandChoice(),
            'specs_filled' => $filled,
            'specs_total' => $rows,
            'included' => $included,
            'optional' => $item->subProducts->count() - $included,
            'version' => $item->version,
            'archived' => $item->archived_at !== null,
            'incomplete' => $filled < $rows || $item->image_id === null || (float) $item->price === 0.0,
            'in_items' => (int) ($item->getAttribute('parent_rows_count') ?? 0),
        ];
    }

    /**
     * @return list<string>
     */
    private function categories(Department $department): array
    {
        $fromItems = Item::query()->where('department_id', $department->id)->whereNotNull('category')->distinct()->pluck('category')->all();
        $fromTemplates = SpecTemplate::query()->where('department_id', $department->id)->whereNotNull('category')->distinct()->pluck('category')->all();
        $all = array_values(array_unique(array_filter([...$fromItems, ...$fromTemplates], 'is_string')));
        sort($all, SORT_NATURAL | SORT_FLAG_CASE);

        return $all;
    }

    private function variantSource(Request $request, Department $department): ?Item
    {
        $id = $request->integer('variant_of');
        if ($id <= 0) {
            return null;
        }

        $source = Item::query()->where('department_id', $department->id)->find($id);

        return $source instanceof Item ? $source : abort(404);
    }

    private function assertNoClash(Department $department, Item $item): void
    {
        if ($this->clashes($department, $item)) {
            throw ValidationException::withMessages(['item' => 'An active item already has this name or model. Rename it first.']);
        }
    }

    private function clashes(Department $department, Item $item): bool
    {
        return Item::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->whereKeyNot($item->id)
            ->where(function (Builder $query) use ($item): void {
                $query->whereRaw('lower(name) = ?', [mb_strtolower($item->name)]);
                if ($item->code !== null) {
                    $query->orWhereRaw('lower(code) = ?', [mb_strtolower($item->code)]);
                }
            })
            ->exists();
    }

    private function canManage(Request $request): bool
    {
        return $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
    }

    private function authorizeManage(Request $request): void
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
    }

    private function canFixPrice(Request $request): bool
    {
        return $this->context->canApprove($this->context->user($request), $this->context->department($request));
    }

    private function ensureDepartment(Request $request, Item $item): Department
    {
        $department = $this->context->department($request);
        if ($item->department_id !== $department->id) {
            abort(404);
        }

        return $department;
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    private function audit(Request $request, string $action, ?Item $item, array $metadata = []): void
    {
        $user = $this->context->user($request);

        app(RecordAuditLog::class)(
            $action,
            $user,
            $item instanceof Item ? 'item' : null,
            $item?->id,
            $this->context->department($request)->id,
            AuditLog::RESULT_SUCCESS,
            [...$metadata, ...($item instanceof Item ? ['name' => $item->name, 'version' => $item->version] : [])],
            $request->ip(),
        );
    }
}
