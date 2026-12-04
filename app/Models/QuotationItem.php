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
    'quotation_id', 'product_id', 'name', 'sku', 'description', 'specifications',
    'currency', 'unit', 'unit_price', 'quantity', 'discount_percent', 'tax_rate',
    'line_subtotal', 'line_discount', 'line_tax', 'line_total',
])]
class QuotationItem extends Model
{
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
}
