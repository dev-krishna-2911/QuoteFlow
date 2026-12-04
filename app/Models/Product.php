<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Department-scoped product/service. Sales Executives read only.
 *
 * @property int $id
 * @property int $department_id
 * @property string $name
 * @property string|null $sku
 * @property string|null $description
 * @property string|null $category
 * @property string|null $specifications
 * @property string $unit_price
 * @property string $currency
 * @property string|null $unit
 * @property string $tax_rate
 * @property string $max_discount_percent
 * @property string $status
 * @property int|null $created_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'department_id', 'name', 'sku', 'description', 'category', 'specifications',
    'unit_price', 'currency', 'unit', 'tax_rate', 'max_discount_percent', 'status',
    'created_by',
])]
class Product extends Model
{
    public const STATUS_ACTIVE = 'active';

    public const STATUS_INACTIVE = 'inactive';

    protected function casts(): array
    {
        return [
            'unit_price' => 'decimal:2',
            'tax_rate' => 'decimal:2',
            'max_discount_percent' => 'decimal:2',
        ];
    }

    public function isActive(): bool
    {
        return $this->status === self::STATUS_ACTIVE;
    }

    /**
     * @return BelongsTo<Department, $this>
     */
    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }
}
