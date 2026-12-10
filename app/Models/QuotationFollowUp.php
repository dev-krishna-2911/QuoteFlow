<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Follow-up entry for a quotation.
 *
 * @property int $id
 * @property int $quotation_id
 * @property int $department_id
 * @property int|null $user_id
 * @property string $note
 * @property string $type
 * @property Carbon $follow_up_at
 * @property string $status
 * @property Carbon|null $completed_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['quotation_id', 'department_id', 'user_id', 'note', 'type', 'follow_up_at', 'status', 'completed_at'])]
class QuotationFollowUp extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_COMPLETED = 'completed';

    /** The kind of contact planned (the brief: type, date and time). */
    public const TYPES = ['call' => 'Call', 'email' => 'Email', 'meeting' => 'Meeting', 'visit' => 'Visit'];

    protected function casts(): array
    {
        return [
            'follow_up_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Quotation, $this>
     */
    public function quotation(): BelongsTo
    {
        return $this->belongsTo(Quotation::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
