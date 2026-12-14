<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Quotation line snapshot. Product name/price/tax are copied at creation time.
 *
 * @property int $id
 * @property int $quotation_id
 * @property int|null $product_id
 * @property int|null $item_id
 * @property int|null $item_version
 * @property string $line_type
 * @property string $line_role
 * @property int|null $parent_id
 * @property bool $is_chosen
 * @property bool $follows_main
 * @property int|null $per_main
 * @property string|null $sub_label
 * @property string|null $note
 * @property bool $fixed_price
 * @property list<array{section: ?string, name: string, value: ?string, unit: ?string, is_key: bool, is_printed: bool}>|null $spec_rows
 * @property list<array{section: ?string, name: string, value: ?string, unit: ?string}>|null $spec_standard
 * @property int $spec_changes
 * @property string|null $item_category
 * @property bool $attach_datasheet
 * @property bool $hide_image
 * @property list<int>|null $datasheet
 * @property int|null $group_id
 * @property int|null $image_id
 * @property string $name
 * @property string|null $sku
 * @property string|null $description
 * @property string|null $specifications
 * @property string $currency
 * @property string|null $unit
 * @property string $unit_price
 * @property int $quantity
 * @property string $discount_percent
 * @property string $tax_rate
 * @property string $line_subtotal
 * @property string $line_discount
 * @property string $line_tax
 * @property string $line_total
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'quotation_id', 'product_id', 'line_type', 'group_id', 'image_id', 'name', 'sku', 'description', 'specifications',
    'currency', 'unit', 'unit_price', 'quantity', 'discount_percent', 'tax_rate',
    'line_subtotal', 'line_discount', 'line_tax', 'line_total',
    'item_id', 'item_version', 'line_role', 'parent_id', 'is_chosen', 'follows_main', 'per_main', 'sub_label', 'note',
    'fixed_price', 'spec_rows', 'spec_standard', 'spec_changes', 'item_category', 'attach_datasheet', 'datasheet', 'hide_image',
])]
class QuotationItem extends Model
{
    public const TYPE_CATALOG = 'catalog';

    public const TYPE_CUSTOM = 'custom';

    /** A line from the Items library: priced like a custom line unless the item has a fixed price. */
    public const TYPE_ITEM = 'item';

    public const ROLE_MAIN = 'main';

    /** Standard supply under a main item: no price, never in the total. */
    public const ROLE_INCLUDED = 'included';

    /** An extra offered under a main item; only chosen ones count. */
    public const ROLE_OPTIONAL = 'optional';

    protected function casts(): array
    {
        return [
            'unit_price' => 'decimal:2',
            'quantity' => 'integer',
            'discount_percent' => 'decimal:2',
            'tax_rate' => 'decimal:2',
            'line_subtotal' => 'decimal:2',
            'line_discount' => 'decimal:2',
            'line_tax' => 'decimal:2',
            'line_total' => 'decimal:2',
            'item_version' => 'integer',
            'parent_id' => 'integer',
            'is_chosen' => 'boolean',
            'follows_main' => 'boolean',
            'per_main' => 'integer',
            'fixed_price' => 'boolean',
            'spec_rows' => 'array',
            'spec_standard' => 'array',
            'spec_changes' => 'integer',
            'attach_datasheet' => 'boolean',
            'hide_image' => 'boolean',
            'datasheet' => 'array',
        ];
    }

    /**
     * @return BelongsTo<Quotation, $this>
     */
    public function quotation(): BelongsTo
    {
        return $this->belongsTo(Quotation::class);
    }

    /**
     * @return BelongsTo<Product, $this>
     */
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    /**
     * @return BelongsTo<QuotationGroup, $this>
     */
    public function group(): BelongsTo
    {
        return $this->belongsTo(QuotationGroup::class, 'group_id');
    }

    /**
     * @return BelongsTo<QuotationImage, $this>
     */
    public function image(): BelongsTo
    {
        return $this->belongsTo(QuotationImage::class, 'image_id');
    }
}
