<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $spec_field_id
 * @property string $value
 * @property string|null $keywords
 * @property Carbon|null $archived_at
 */
#[Fillable(['spec_field_id', 'value', 'keywords', 'archived_at'])]
class SpecFieldValue extends Model
{
    protected function casts(): array
    {
        return ['archived_at' => 'datetime'];
    }
}
