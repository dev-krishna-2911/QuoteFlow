<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Something that comes with an item (A4): Included (no price, never in the
 * total) or Optional (its own price, ticked to add). One level only (A9).
 *
 * @property int $id
 * @property int $item_id
 * @property int|null $child_item_id
 * @property int|null $product_id
 * @property string $name
 * @property string $role
 * @property string $label
 * @property int $quantity
 * @property bool $follows_main
 * @property bool $default_on
 * @property string $price
 * @property string $tax_rate
 * @property string|null $unit
 * @property string|null $note
 * @property int $sort_order
 */
#[Fillable([
    'item_id', 'child_item_id', 'product_id', 'name', 'role', 'label', 'quantity',
    'follows_main', 'default_on', 'price', 'tax_rate', 'unit', 'note', 'sort_order',
])]
class ItemSubProduct extends Model
{
    public const ROLE_INCLUDED = 'included';

    public const ROLE_OPTIONAL = 'optional';

    /** @var array<string, string> */
    public const LABELS = [
        'accessory' => 'Accessory',
        'spare_part' => 'Spare part',
        'consumable' => 'Consumable',
        'service' => 'Service',
    ];

    public $timestamps = false;

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'follows_main' => 'boolean',
            'default_on' => 'boolean',
            'price' => 'decimal:2',
            'tax_rate' => 'decimal:2',
        ];
    }

    /** @return BelongsTo<Item, $this> */
    public function childItem(): BelongsTo
    {
        return $this->belongsTo(Item::class, 'child_item_id');
    }

    /** @return BelongsTo<Product, $this> */
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
