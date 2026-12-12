<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * A department's own product or service in the Items library (P7), with a
 * spec table and sub-products. Quotations copy what they use; changing an
 * item never changes a saved quotation (A10).
 *
 * @property int $id
 * @property int $department_id
 * @property string $name
 * @property string|null $code
 * @property string|null $category
 * @property string $item_type
 * @property string|null $unit
 * @property string $price
 * @property string $tax_rate
 * @property string|null $hsn
 * @property string|null $description
 * @property string|null $keywords
 * @property bool $fixed_price
 * @property string|null $max_discount_percent
 * @property int|null $image_id
 * @property list<int>|null $datasheet
 * @property int $version
 * @property int|null $family_id
 * @property int|null $created_by
 * @property int|null $updated_by
 * @property Carbon|null $archived_at
 * @property Carbon|null $deleted_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'department_id', 'name', 'code', 'category', 'item_type', 'unit', 'price', 'tax_rate',
    'hsn', 'description', 'keywords', 'fixed_price', 'max_discount_percent', 'image_id',
    'datasheet', 'version', 'family_id', 'created_by', 'updated_by', 'archived_at',
])]
class Item extends Model
{
    use SoftDeletes;

    /** @var array<string, string> */
    public const TYPES = [
        'product' => 'Product',
        'accessory' => 'Accessory',
        'spare_part' => 'Spare part',
        'consumable' => 'Consumable',
        'service' => 'Service',
    ];

    public const MAX_SPEC_ROWS = 150;

    public const MAX_SPEC_OPTIONS = 30;

    public const MAX_SUB_PRODUCTS = 50;

    public const MAX_KEY_SPECS = 4;

    public const MAX_DATASHEET_PAGES = 4;

    /** Discount cap on a fixed-price item, as on catalog products. */
    public const MAX_FIXED_DISCOUNT = 25;

    public const MAX_ITEMS = 2000;

    protected function casts(): array
    {
        return [
            'price' => 'decimal:2',
            'tax_rate' => 'decimal:2',
            'max_discount_percent' => 'decimal:2',
            'fixed_price' => 'boolean',
            'datasheet' => 'array',
            'archived_at' => 'datetime',
        ];
    }

    /** @return HasMany<ItemSpecRow, $this> */
    public function specRows(): HasMany
    {
        return $this->hasMany(ItemSpecRow::class)->orderBy('sort_order')->orderBy('id');
    }

    /** @return HasMany<ItemSubProduct, $this> */
    public function subProducts(): HasMany
    {
        return $this->hasMany(ItemSubProduct::class)->orderBy('sort_order')->orderBy('id');
    }

    /**
     * Rows of other items that list this item as a sub-product.
     *
     * @return HasMany<ItemSubProduct, $this>
     */
    public function parentRows(): HasMany
    {
        return $this->hasMany(ItemSubProduct::class, 'child_item_id');
    }

    /** @return BelongsTo<QuotationImage, $this> */
    public function image(): BelongsTo
    {
        return $this->belongsTo(QuotationImage::class, 'image_id');
    }

    /** @return BelongsTo<User, $this> */
    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }

    /**
     * @param  Builder<Item>  $query
     * @return Builder<Item>
     */
    public function scopeActive(Builder $query): Builder
    {
        return $query->whereNull('archived_at');
    }

    /**
     * The unit price for the choices on a line: the item's own price plus the
     * price of each choice picked (a spec row of the line is matched to the
     * item's by name, its value to a choice by text).
     *
     * @param  list<array<string, mixed>>  $lineRows
     */
    public function priceFor(array $lineRows): float
    {
        $picked = [];
        foreach ($lineRows as $row) {
            $picked[mb_strtolower(trim((string) ($row['name'] ?? '')))] = mb_strtolower(trim((string) ($row['value'] ?? '')));
        }

        $total = (float) $this->price;
        foreach ($this->specRows as $row) {
            $prices = $row->option_prices;
            $value = $picked[mb_strtolower(trim($row->name))] ?? null;
            if (! is_array($prices) || $value === null) {
                continue;
            }
            foreach ($row->options ?? [] as $position => $option) {
                if (mb_strtolower(trim($option)) === $value) {
                    $total += (float) ($prices[$position] ?? 0);

                    break;
                }
            }
        }

        return round($total, 2);
    }

    /** The lowest price the item can reach with its priced choices; null when no choice is priced. */
    public function startingPrice(): ?float
    {
        if (! $this->hasOptionPrices()) {
            return null;
        }

        $total = (float) $this->price;
        foreach ($this->specRows as $row) {
            $prices = $row->pricedChoices();
            if ($prices !== null) {
                $total += (float) min($prices);
            }
        }

        return round($total, 2);
    }

    /** True when any spec of the item carries prices for its choices. */
    public function hasOptionPrices(): bool
    {
        return $this->specRows->contains(fn (ItemSpecRow $row): bool => $row->pricedChoices() !== null);
    }

    /** "6 kW · Raycus · 1500 x 3000 mm": the key specs that have a value. */
    public function keySpecs(): string
    {
        return $this->specRows
            ->filter(fn (ItemSpecRow $row): bool => $row->is_key && trim((string) $row->value) !== '')
            ->map(fn (ItemSpecRow $row): string => trim($row->value.' '.($row->unit ?? '')))
            ->implode(' · ');
    }
}
