<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Department-scoped quotation. Totals are always computed on the backend.
 *
 * @property int $id
 * @property int $department_id
 * @property int $customer_id
 * @property string|null $customer_name
 * @property string|null $customer_company
 * @property string|null $customer_contact_person
 * @property string|null $customer_email
 * @property string|null $customer_phone
 * @property string|null $customer_billing_address
 * @property string|null $customer_tax_number
 * @property string|null $customer_country
 * @property string|null $customer_state
 * @property string|null $customer_city
 * @property string|null $customer_postal_code
 * @property int|null $created_by
 * @property int|null $assigned_to
 * @property string $quotation_number
 * @property string|null $title
 * @property string $status
 * @property string $currency
 * @property Carbon $issue_date
 * @property Carbon|null $valid_until
 * @property string $subtotal
 * @property string $discount_total
 * @property string $additional_charges_total
 * @property string $additional_tax_total
 * @property string $tax_total
 * @property string $total
 * @property string|null $notes
 * @property string|null $terms
 * @property string|null $payment_terms
 * @property string|null $delivery_terms
 * @property string|null $warranty_terms
 * @property Carbon|null $approved_at
 * @property Carbon|null $accepted_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'department_id', 'customer_id', 'customer_name', 'customer_company',
    'customer_contact_person', 'customer_email', 'customer_phone',
    'customer_billing_address', 'customer_tax_number', 'customer_country',
    'customer_state', 'customer_city', 'customer_postal_code', 'created_by',
    'assigned_to', 'quotation_number', 'title', 'status', 'currency',
    'issue_date', 'valid_until', 'subtotal', 'discount_total',
    'additional_charges_total', 'additional_tax_total', 'tax_total', 'total',
    'notes', 'terms', 'payment_terms', 'delivery_terms', 'warranty_terms',
    'approved_at', 'accepted_at',
])]
class Quotation extends Model
{
    public const STATUS_DRAFT = 'draft';

    public const STATUS_PENDING_APPROVAL = 'pending_approval';

    public const STATUS_APPROVED = 'approved';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_SENT = 'sent';

    public const STATUS_ACCEPTED = 'accepted';

    /** @var array<string, string> */
    public const STATUS_LABELS = [
        self::STATUS_DRAFT => 'Draft',
        self::STATUS_PENDING_APPROVAL => 'Pending Approval',
        self::STATUS_APPROVED => 'Approved',
        self::STATUS_REJECTED => 'Rejected',
        self::STATUS_SENT => 'Sent to Customer',
        self::STATUS_ACCEPTED => 'Accepted',
    ];

    /** @return list<string> */
    public static function statuses(): array
    {
        return array_keys(self::STATUS_LABELS);
    }

    public static function label(string $status): string
    {
        return self::STATUS_LABELS[$status] ?? $status;
    }

    protected function casts(): array
    {
        return [
            'issue_date' => 'date',
            'valid_until' => 'date',
            'subtotal' => 'decimal:2',
            'discount_total' => 'decimal:2',
            'additional_charges_total' => 'decimal:2',
            'additional_tax_total' => 'decimal:2',
            'tax_total' => 'decimal:2',
            'total' => 'decimal:2',
            'approved_at' => 'datetime',
            'accepted_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Department, $this>
     */
    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    /**
     * @return BelongsTo<Customer, $this>
     */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function assignedExecutive(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    /**
     * @return HasMany<QuotationItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(QuotationItem::class);
    }

    /**
     * @return HasMany<QuotationFollowUp, $this>
     */
    public function followUps(): HasMany
    {
        return $this->hasMany(QuotationFollowUp::class);
    }

    /**
     * @return HasMany<QuotationLink, $this>
     */
    public function links(): HasMany
    {
        return $this->hasMany(QuotationLink::class);
    }

    /**
     * @return HasMany<QuotationAdditionalCharge, $this>
     */
    public function additionalCharges(): HasMany
    {
        return $this->hasMany(QuotationAdditionalCharge::class)->orderBy('sort_order');
    }

    /**
     * @return HasMany<QuotationViewLog, $this>
     */
    public function viewLogs(): HasMany
    {
        return $this->hasMany(QuotationViewLog::class);
    }

    /**
     * @param  Builder<Quotation>  $query
     */
    public function scopeForDepartment(Builder $query, int $departmentId): void
    {
        $query->where('department_id', $departmentId);
    }

    public function isEditable(): bool
    {
        return $this->status === self::STATUS_DRAFT;
    }

    /**
     * Customer values captured when a quotation is created. Stored on the
     * quotation so later customer edits never rewrite historical documents.
     *
     * @return array<string, string|null>
     */
    public static function customerSnapshot(Customer $customer): array
    {
        return [
            'customer_name' => $customer->name,
            'customer_company' => $customer->company,
            'customer_contact_person' => $customer->contact_person,
            'customer_email' => $customer->email,
            'customer_phone' => $customer->phone,
            'customer_billing_address' => $customer->billing_address,
            'customer_tax_number' => $customer->tax_number,
            'customer_country' => $customer->country,
            'customer_state' => $customer->state,
            'customer_city' => $customer->city,
            'customer_postal_code' => $customer->postal_code,
        ];
    }

    /**
     * Snapshot values, falling back to the linked customer for legacy rows
     * created before snapshots were introduced.
     *
     * @return array<string, string|null>
     */
    public function customerDetails(): array
    {
        $customer = $this->customer;

        return [
            'name' => $this->customer_name ?: $customer?->name,
            'company' => $this->customer_company ?: $customer?->company,
            'contact_person' => $this->customer_contact_person ?: $customer?->contact_person,
            'email' => $this->customer_email ?: $customer?->email,
            'phone' => $this->customer_phone ?: $customer?->phone,
            'billing_address' => $this->customer_billing_address ?: $customer?->billing_address,
            'tax_number' => $this->customer_tax_number ?: $customer?->tax_number,
            'country' => $this->customer_country ?: $customer?->country,
            'state' => $this->customer_state ?: $customer?->state,
            'city' => $this->customer_city ?: $customer?->city,
            'postal_code' => $this->customer_postal_code ?: $customer?->postal_code,
        ];
    }
}
