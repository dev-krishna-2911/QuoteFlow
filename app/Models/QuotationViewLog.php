<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Append-only record of public secure-link quotation views and PDF downloads.
 *
 * @property int $id
 * @property int $quotation_id
 * @property int|null $quotation_link_id
 * @property int $department_id
 * @property string $action
 * @property string|null $ip_address
 * @property string|null $user_agent
 * @property Carbon|null $created_at
 */
#[Fillable([
    'quotation_id', 'quotation_link_id', 'department_id', 'action',
    'ip_address', 'user_agent', 'created_at',
])]
class QuotationViewLog extends Model
{
    public const ACTION_VIEWED = 'viewed';

    public const ACTION_PDF_VIEWED = 'pdf_viewed';

    public const ACTION_PDF_DOWNLOADED = 'pdf_downloaded';

    public const UPDATED_AT = null;

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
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
     * @return BelongsTo<QuotationLink, $this>
     */
    public function link(): BelongsTo
    {
        return $this->belongsTo(QuotationLink::class, 'quotation_link_id');
    }
}
