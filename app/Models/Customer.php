<?php

namespace App\Models;

use App\Support\IndianStates;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Department-scoped customer. Never global.
 *
 * @property int $id
 * @property int $department_id
 * @property string $name
 * @property string|null $email
 * @property string|null $phone
 * @property string|null $company
 * @property string|null $contact_person
 * @property string|null $billing_address
 * @property string|null $tax_number
 * @property string|null $country
 * @property string|null $state
 * @property string|null $city
 * @property string|null $postal_code
 * @property string|null $notes
 * @property Carbon|null $archived_at
 * @property int|null $created_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'department_id', 'name', 'email', 'phone', 'company', 'contact_person',
    'billing_address', 'tax_number', 'country', 'state', 'city', 'postal_code',
    'notes', 'created_by',
])]
class Customer extends Model
{
    /**
     * An Indian state is kept in its standard spelling ("gujrat", "GJ" and
     * "24" become "Gujarat"), whichever form or import saved it, so the GST
     * split can compare states. A state abroad is kept as typed.
     */
    protected static function booted(): void
    {
        static::saving(function (Customer $customer): void {
            if ($customer->isDirty(['state', 'country']) && IndianStates::isIndia($customer->country)) {
                $customer->state = IndianStates::normalize($customer->state);
            }
        });
    }

    protected function casts(): array
    {
        return [
            'archived_at' => 'datetime',
        ];
    }

    public function isArchived(): bool
    {
        return $this->archived_at !== null;
    }

    /**
     * Only customers that are not archived (P6): archived ones are hidden
     * from search and from the phone match.
     *
     * @param  Builder<self>  $query
     */
    #[Scope]
    protected function active(Builder $query): void
    {
        $query->whereNull('archived_at');
    }

    /**
     * @return BelongsTo<Department, $this>
     */
    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    /**
     * @return HasMany<Quotation, $this>
     */
    public function quotations(): HasMany
    {
        return $this->hasMany(Quotation::class);
    }

    /**
     * D11: the department's saved customer with the same phone digits (7 or
     * more; spaces, dashes, brackets and + ignored), so no duplicate is made.
     */
    public static function withSamePhone(int $departmentId, ?string $phone, ?int $exceptId = null): ?self
    {
        $digits = self::phoneDigits((string) $phone);
        if (strlen($digits) < 7) {
            return null;
        }

        return self::query()
            ->where('department_id', $departmentId)
            ->whereNull('archived_at')
            ->when($exceptId !== null, fn (Builder $query) => $query->whereKeyNot($exceptId))
            ->whereNotNull('phone')
            ->orderBy('id')
            ->lazy(200)
            ->first(fn (self $customer): bool => self::phoneDigits((string) $customer->phone) === $digits);
    }

    public static function phoneDigits(string $phone): string
    {
        return (string) preg_replace('/\D+/', '', $phone);
    }
}
