<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * A named annexure kept by a department for reuse. A quotation copies the page
 * ids, so changing the library never changes a quotation already made.
 *
 * @property int $id
 * @property int $department_id
 * @property string $name
 * @property list<int> $pages
 * @property int|null $created_by
 */
class Annexure extends Model
{
    public const MAX_PER_DEPARTMENT = 200;

    protected $fillable = ['department_id', 'name', 'pages', 'created_by'];

    protected function casts(): array
    {
        return ['pages' => 'array'];
    }

    /**
     * Of the ids sent, the page pictures that belong to this department, in order.
     *
     * @return list<int>
     */
    public static function ownPages(mixed $ids, int $departmentId): array
    {
        $ids = array_values(array_unique(array_map('intval', is_array($ids) ? $ids : [])));
        $own = QuotationImage::query()
            ->where('department_id', $departmentId)
            ->where('purpose', QuotationImage::PURPOSE_DESIGN_PAGE)
            ->whereIn('id', $ids)
            ->pluck('id')
            ->all();

        return array_values(array_filter($ids, fn (int $id): bool => in_array($id, $own, true)));
    }
}
