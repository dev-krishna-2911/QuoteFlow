<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * The parameters a category always has, without values (P7.4). Editing a
 * template never changes existing items.
 *
 * @property int $id
 * @property int $department_id
 * @property string $name
 * @property string|null $category
 * @property int|null $created_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['department_id', 'name', 'category', 'created_by'])]
class SpecTemplate extends Model
{
    public const MAX_TEMPLATES = 100;

    /** @return HasMany<SpecTemplateRow, $this> */
    public function rows(): HasMany
    {
        return $this->hasMany(SpecTemplateRow::class)->orderBy('sort_order')->orderBy('id');
    }
}
