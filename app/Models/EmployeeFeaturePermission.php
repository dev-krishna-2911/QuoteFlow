<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Per-employee feature override. Sits on top of department entitlements.
 * Department-disabled always wins; this only narrows an employee further.
 *
 * @property int $id
 * @property int $user_id
 * @property int|null $department_id
 * @property string $feature_key
 * @property bool $enabled
 * @property int|null $changed_by
 * @property Carbon|null $changed_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['user_id', 'department_id', 'feature_key', 'enabled', 'changed_by', 'changed_at'])]
class EmployeeFeaturePermission extends Model
{
    protected function casts(): array
    {
        return [
            'enabled' => 'boolean',
            'changed_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return BelongsTo<Department, $this>
     */
    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }
}
