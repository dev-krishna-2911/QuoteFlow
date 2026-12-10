<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A spec parameter shared by the department (P7.6, D4), with its values and
 * keywords ("ms" finds Mild steel).
 *
 * @property int $id
 * @property int $department_id
 * @property string $name
 * @property string $type
 * @property string|null $unit
 * @property string|null $keywords
 * @property Carbon|null $archived_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['department_id', 'name', 'type', 'unit', 'keywords', 'archived_at'])]
class SpecField extends Model
{
    public const TYPES = ['text', 'number'];

    public const MAX_FIELDS = 300;

    public const MAX_VALUES = 300;

    protected function casts(): array
    {
        return ['archived_at' => 'datetime'];
    }

    /** @return HasMany<SpecFieldValue, $this> */
    public function values(): HasMany
    {
        return $this->hasMany(SpecFieldValue::class)->orderBy('value');
    }
}
