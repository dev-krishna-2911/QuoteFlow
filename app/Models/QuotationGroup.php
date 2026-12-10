<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A printed heading over several priced quotation lines. A group only
 * organises lines; it never changes the quotation total.
 *
 * @property int $id
 * @property int $quotation_id
 * @property string $name
 * @property int $sort_order
 * @property int|null $image_id
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['quotation_id', 'name', 'sort_order', 'image_id'])]
class QuotationGroup extends Model
{
    public const MAX_GROUPS = 20;

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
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
     * @return BelongsTo<QuotationImage, $this>
     */
    public function image(): BelongsTo
    {
        return $this->belongsTo(QuotationImage::class, 'image_id');
    }

    /**
     * @return HasMany<QuotationItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(QuotationItem::class, 'group_id');
    }
}
