<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Append-only audit record. Never updated through application interfaces;
 * deletion is allowed only through the explicit, password-verified Super Admin
 * flow, which writes its own `audit_log.permanently_deleted` event first.
 *
 * @property int $id
 * @property int|null $actor_id
 * @property string|null $actor_label
 * @property string $action
 * @property string|null $target_type
 * @property int|null $target_id
 * @property int|null $department_id
 * @property string $result
 * @property array<string, mixed>|null $metadata
 * @property string|null $ip_address
 * @property Carbon|null $created_at
 */
#[Fillable([
    'actor_id',
    'actor_label',
    'action',
    'target_type',
    'target_id',
    'department_id',
    'result',
    'metadata',
    'ip_address',
    'created_at',
])]
class AuditLog extends Model
{
    public const UPDATED_AT = null;

    public const RESULT_SUCCESS = 'success';

    public const RESULT_FAILURE = 'failure';

    protected function casts(): array
    {
        return [
            'metadata' => 'array',
            'created_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }

    /**
     * @return BelongsTo<Department, $this>
     */
    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }
}
