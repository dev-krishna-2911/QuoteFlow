<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Department-scoped additional charge attached to a quotation.
 *
 * @property int $id
 * @property int $quotation_id
 * @property int $department_id
 * @property string $name
 * @property string|null $description
 * @property string $amount
 * @property string $tax_treatment
 * @property string $tax_rate
 * @property string $line_tax
 * @property int $sort_order
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'quotation_id', 'department_id', 'name', 'description', 'amount',
    'tax_treatment', 'tax_rate', 'line_tax', 'sort_order',
])]
class QuotationAdditionalCharge extends Model
{
    public const TAX_TREATMENT_NON_TAXABLE = 'non_taxable';

    public const TAX_TREATMENT_TAXABLE = 'taxable';

    /** @return list<string> */
    public static function taxTreatments(): array
    {
        return [self::TAX_TREATMENT_NON_TAXABLE, self::TAX_TREATMENT_TAXABLE];
    }

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'tax_rate' => 'decimal:2',
            'line_tax' => 'decimal:2',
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
     * @return BelongsTo<Department, $this>
     */
    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }
}
