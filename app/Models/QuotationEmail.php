<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * One email about a quotation (D-M). Written before the queued job runs;
 * the job sets the status to sent or failed.
 *
 * @property int $id
 * @property int $department_id
 * @property int $quotation_id
 * @property string $kind
 * @property string $to_email
 * @property string|null $to_name
 * @property string $subject
 * @property string|null $message
 * @property string $attachment
 * @property int|null $link_id
 * @property string $status
 * @property string|null $error
 * @property int|null $sent_by
 * @property Carbon|null $sent_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'department_id', 'quotation_id', 'kind', 'to_email', 'to_name', 'subject',
    'message', 'attachment', 'link_id', 'status', 'error', 'sent_by', 'sent_at',
])]
class QuotationEmail extends Model
{
    public const KIND_APPROVAL_REQUEST = 'approval_request';

    /** A copy of an approval request to someone who is not an approver. */
    public const KIND_APPROVAL_COPY = 'approval_copy';

    public const KIND_APPROVED = 'approved';

    public const KIND_RETURNED = 'returned';

    public const KIND_CUSTOMER = 'customer';

    /** @var array<string, string> */
    public const KIND_LABELS = [
        self::KIND_APPROVAL_REQUEST => 'Approval request',
        self::KIND_APPROVAL_COPY => 'Approval request (copy)',
        self::KIND_APPROVED => 'Approved notice',
        self::KIND_RETURNED => 'Returned notice',
        self::KIND_CUSTOMER => 'To the customer',
    ];

    public const ATTACH_NONE = 'none';

    public const ATTACH_PDF = 'pdf';

    public const ATTACH_LINK = 'link';

    public const STATUS_QUEUED = 'queued';

    public const STATUS_SENT = 'sent';

    public const STATUS_FAILED = 'failed';

    /** Longest message a person may write into an email. */
    public const MAX_MESSAGE = 2000;

    protected function casts(): array
    {
        return [
            'sent_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Quotation, $this> */
    public function quotation(): BelongsTo
    {
        return $this->belongsTo(Quotation::class);
    }

    /** @return BelongsTo<User, $this> */
    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by');
    }
}
