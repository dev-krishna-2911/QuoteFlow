<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property int $spec_template_id
 * @property string|null $section
 * @property string $name
 * @property string|null $unit
 * @property bool $is_key
 * @property int $sort_order
 */
#[Fillable(['spec_template_id', 'section', 'name', 'unit', 'is_key', 'sort_order'])]
class SpecTemplateRow extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['is_key' => 'boolean'];
    }
}
