<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * One row of an item's technical specification table. Plain text only.
 *
 * @property int $id
 * @property int $item_id
 * @property string|null $section
 * @property string $name
 * @property string|null $value
 * @property string|null $unit
 * @property string|null $note
 * @property bool $is_key
 * @property bool $is_printed
 * @property int $sort_order
 */
#[Fillable(['item_id', 'section', 'name', 'value', 'unit', 'note', 'is_key', 'is_printed', 'sort_order'])]
class ItemSpecRow extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['is_key' => 'boolean', 'is_printed' => 'boolean'];
    }
}
