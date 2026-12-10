<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * One entry on a lead's timeline: a call, email or note typed by a salesman,
 * or a status, quotation or follow-up event recorded by the app.
 *
 * @property int $id
 * @property int $lead_id
 * @property string $type
 * @property string $body
 * @property int|null $created_by
 * @property Carbon|null $created_at
 */
#[Fillable(['lead_id', 'type', 'body', 'created_by', 'created_at'])]
class LeadActivity extends Model
{
    public const UPDATED_AT = null;

    /** Typed by a salesman. */
    public const TYPED = ['call' => 'Call', 'email' => 'Email', 'note' => 'Note'];

    public const TYPES = ['call', 'email', 'note', 'status', 'quotation', 'follow_up'];

    /** @return BelongsTo<User, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
