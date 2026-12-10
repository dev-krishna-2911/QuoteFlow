<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A saved customer requirement (P9), visible to the whole department.
 * Its status follows its latest quotation (see LeadStatus); Follow-up, Won
 * and Lost are also set by hand.
 *
 * @property int $id
 * @property int $department_id
 * @property int $customer_id
 * @property int|null $created_by
 * @property int|null $assigned_to
 * @property string $requirement
 * @property string $source
 * @property string $status
 * @property string $priority
 * @property string|null $lost_reason
 * @property Carbon|null $next_follow_up_at
 * @property string|null $follow_up_note
 * @property Carbon|null $closed_at
 * @property Carbon|null $archived_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'department_id', 'customer_id', 'created_by', 'assigned_to', 'requirement', 'source',
    'status', 'priority', 'lost_reason', 'next_follow_up_at', 'follow_up_note', 'closed_at', 'archived_at',
])]
class Lead extends Model
{
    public const MAX_REQUIREMENT = 4000;

    public const STATUS_NEW = 'new';

    public const STATUS_DRAFT = 'draft';

    public const STATUS_COMPLETE = 'complete';

    public const STATUS_FOLLOW_UP = 'follow_up';

    public const STATUS_WON = 'won';

    public const STATUS_LOST = 'lost';

    public const STATUSES = [
        self::STATUS_NEW => 'New',
        self::STATUS_DRAFT => 'Draft',
        self::STATUS_COMPLETE => 'Complete',
        self::STATUS_FOLLOW_UP => 'Follow-up',
        self::STATUS_WON => 'Won',
        self::STATUS_LOST => 'Lost',
    ];

    public const SOURCES = [
        'phone' => 'Phone',
        'whatsapp' => 'WhatsApp',
        'email' => 'Email',
        'walk_in' => 'Walk-in',
        'website' => 'Website',
    ];

    public const PRIORITIES = [
        'low' => 'Low',
        'normal' => 'Normal',
        'high' => 'High',
    ];

    protected function casts(): array
    {
        return [
            'next_follow_up_at' => 'date',
            'closed_at' => 'datetime',
            'archived_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Customer, $this> */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    /** @return BelongsTo<User, $this> */
    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** @return HasMany<LeadActivity, $this> */
    public function activities(): HasMany
    {
        return $this->hasMany(LeadActivity::class);
    }

    /** @return HasMany<Quotation, $this> */
    public function quotations(): HasMany
    {
        return $this->hasMany(Quotation::class);
    }

    /** Won and Lost are closed: the status no longer follows the quotations. */
    public function isClosed(): bool
    {
        return in_array($this->status, [self::STATUS_WON, self::STATUS_LOST], true);
    }
}
