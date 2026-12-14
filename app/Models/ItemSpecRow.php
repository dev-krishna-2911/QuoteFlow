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
 * @property list<string>|null $options
 * @property list<float>|null $option_prices
 * @property list<float>|null $option_min_prices
 * @property list<float>|null $option_max_prices
 * @property string|null $follows
 * @property string|null $note
 * @property bool $is_key
 * @property bool $is_printed
 * @property int $sort_order
 */
#[Fillable(['item_id', 'section', 'name', 'value', 'unit', 'options', 'option_prices', 'option_min_prices', 'option_max_prices', 'follows', 'note', 'is_key', 'is_printed', 'sort_order'])]
class ItemSpecRow extends Model
{
    public $timestamps = false;

    /**
     * The price of each choice, or null when the spec is not a price factor
     * (no prices, or none above 0).
     *
     * @return non-empty-list<float>|null
     */
    public function pricedChoices(): ?array
    {
        $prices = $this->option_prices;

        return $prices !== null && $prices !== [] && max($prices) > 0 ? $prices : null;
    }

    protected function casts(): array
    {
        return ['is_key' => 'boolean', 'is_printed' => 'boolean', 'options' => 'array', 'option_prices' => 'array', 'option_min_prices' => 'array', 'option_max_prices' => 'array'];
    }
}
