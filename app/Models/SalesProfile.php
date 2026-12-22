<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * A salesman's quotation profile (P5). Never the login account: changing it
 * does not change the user's name or email, and quotations already made keep
 * their own copy.
 *
 * @property int $id
 * @property int $user_id
 * @property int $department_id
 * @property string|null $display_name
 * @property string|null $designation
 * @property string|null $contact_email
 * @property string|null $phone
 * @property string|null $company_name
 * @property string|null $company_address
 * @property string|null $company_gst
 * @property string|null $company_state GST state code, e.g. "24"
 * @property string|null $industry
 * @property int|null $signature_image_id
 * @property int|null $logo_image_id
 * @property string|null $default_payment_terms
 * @property string|null $default_delivery_terms
 * @property string|null $default_warranty_terms
 * @property int|null $default_validity_days
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'user_id', 'department_id', 'display_name', 'designation', 'contact_email', 'phone',
    'company_name', 'company_address', 'company_gst', 'company_state', 'industry', 'signature_image_id', 'logo_image_id',
    'default_payment_terms', 'default_delivery_terms', 'default_warranty_terms', 'default_validity_days',
])]
class SalesProfile extends Model
{
    /** The fields counted on the summary card ("n of 9 filled"). */
    public const SUMMARY_FIELDS = [
        'display_name' => 'Your name',
        'contact_email' => 'Email',
        'phone' => 'Phone',
        'designation' => 'Designation',
        'company_name' => 'Company name',
        'company_address' => 'Company address',
        'company_gst' => 'GST number',
        'industry' => 'Industry',
    ];

    protected function casts(): array
    {
        return [
            'default_validity_days' => 'integer',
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
     * The saved profile, or an unsaved one filled from the login account.
     * The company fields start empty: left empty, they print the
     * department's company details (set by its admin), so a later change
     * there reaches this salesman too.
     *
     * @param  array{name:string, email:string, phone:string, address:string}  $company
     */
    public static function forMember(User $user, Department $department, array $company): self
    {
        return self::query()->where('user_id', $user->id)->where('department_id', $department->id)->first()
            ?? new self([
                'user_id' => $user->id,
                'department_id' => $department->id,
                'display_name' => $user->name,
                'contact_email' => $user->email,
            ]);
    }

    /**
     * Terms a new quotation starts with; empty when none are saved.
     *
     * @return array{payment_terms:string, delivery_terms:string, warranty_terms:string, validity_days:int|null}
     */
    public function defaultTerms(): array
    {
        return [
            'payment_terms' => (string) $this->default_payment_terms,
            'delivery_terms' => (string) $this->default_delivery_terms,
            'warranty_terms' => (string) $this->default_warranty_terms,
            'validity_days' => $this->default_validity_days,
        ];
    }

    /**
     * What a new quotation copies (its "From" part), or null while the
     * profile has never been saved, so the company settings print as before.
     *
     * @return array<string, mixed>|null
     */
    public function snapshot(): ?array
    {
        if (! $this->exists) {
            return null;
        }

        return $this->only([
            'display_name', 'designation', 'contact_email', 'phone', 'company_name',
            'company_address', 'company_gst', 'company_state', 'industry', 'signature_image_id', 'logo_image_id',
        ]);
    }

    /**
     * Labels of the summary fields still empty, plus "Default terms".
     *
     * A blank company field that the department fills in is not missing.
     *
     * @param  array<string, string>  $inherited  the department's company details
     * @return list<string>
     */
    public function missing(array $inherited = []): array
    {
        $missing = [];
        foreach (self::SUMMARY_FIELDS as $field => $label) {
            if (trim((string) $this->getAttribute($field)) === '' && trim($inherited[$field] ?? '') === '') {
                $missing[] = $label;
            }
        }

        if (trim($this->default_payment_terms.$this->default_delivery_terms.$this->default_warranty_terms) === '' && $this->default_validity_days === null) {
            $missing[] = 'Default terms';
        }

        return $missing;
    }
}
