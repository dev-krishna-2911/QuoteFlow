<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * A picture for a quotation line or group, re-saved by the server as PNG on
 * the private disk. Pictures are never edited; lines point at them by id.
 *
 * @property int $id
 * @property int $department_id
 * @property string $purpose
 * @property int|null $uploaded_by
 * @property string $path
 * @property int $width
 * @property int $height
 * @property int $size
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['department_id', 'purpose', 'uploaded_by', 'path', 'width', 'height', 'size'])]
class QuotationImage extends Model
{
    /** Largest upload accepted, in kilobytes. */
    public const MAX_KILOBYTES = 5120;

    /** Longest side after the server shrinks a picture. */
    public const MAX_SIDE = 800;

    /** Largest source picture the server will decode (guards memory). */
    public const MAX_SOURCE_SIDE = 8000;

    public const DISK = 'local';

    /** A photo on a line or group. */
    public const PURPOSE_PHOTO = 'photo';

    /** A page of a layout's own letterhead design (larger, A4 at 150 dpi). */
    public const PURPOSE_DESIGN_PAGE = 'design_page';

    public const PURPOSES = [self::PURPOSE_PHOTO, self::PURPOSE_DESIGN_PAGE];

    /** Longest side of a stored design page: A4 height at 150 dpi. */
    public const DESIGN_MAX_SIDE = 1754;

    /** Largest design page upload, in kilobytes. */
    public const DESIGN_MAX_KILOBYTES = 10240;

    public static function maxSide(string $purpose): int
    {
        return $purpose === self::PURPOSE_DESIGN_PAGE ? self::DESIGN_MAX_SIDE : self::MAX_SIDE;
    }

    protected function casts(): array
    {
        return [
            'width' => 'integer',
            'height' => 'integer',
            'size' => 'integer',
        ];
    }

    /** @return BelongsTo<Department, $this> */
    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }
}
