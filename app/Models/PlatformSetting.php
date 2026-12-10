<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Non-secret platform setting. Credentials/secrets are never stored here.
 *
 * @property int $id
 * @property string $key
 * @property string|null $value
 */
#[Fillable(['key', 'value'])]
class PlatformSetting extends Model
{
    /**
     * Read a setting value with a fallback (defaults to config value).
     */
    public static function get(string $key, ?string $default = null): ?string
    {
        $value = self::query()->where('key', $key)->value('value');

        return $value === null ? $default : (string) $value;
    }

    public static function set(string $key, ?string $value): void
    {
        self::query()->updateOrCreate(['key' => $key], ['value' => $value]);
    }
}
