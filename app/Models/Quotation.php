<?php

namespace App\Models;

use App\Actions\SalesExecutive\LeadStatus;
use App\Support\HandEdits;
use App\Support\IndianStates;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Department-scoped quotation. Totals are always computed on the backend.
 *
 * @phpstan-import-type LayoutDesign from QuotationLayout
 *
 * @property int $id
 * @property int $department_id
 * @property int|null $customer_id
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
 * @property bool $hide_images
 * @property string|null $gst_split
 * @property bool $show_comparison
 * @property int|null $layout_id
 * @property array<string, mixed>|null $layout_snapshot
 * @property array<string, mixed>|null $profile_snapshot
 * @property bool $signature_on
 * @property string|null $requirement_text
 * @property int|null $lead_id
 * @property Carbon|null $sent_at
 * @property string|null $requirement_source
 * @property array<string, mixed>|null $manual_edits
 * @property Carbon|null $manual_edited_at
 * @property int|null $manual_edited_by
 * @property int|null $approver_id
 * @property int|null $submitted_by
 * @property Carbon|null $submitted_at
 * @property string|null $submit_message
 * @property list<int>|null $annexure
 * @property int|null $approved_by
 * @property int|null $returned_by
 * @property Carbon|null $returned_at
 * @property string|null $return_comment
 * @property int|null $revision_of
 * @property int $revision
 * @property Carbon|null $approved_at
 * @property Carbon|null $accepted_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'department_id', 'customer_id', 'lead_id', 'customer_name', 'customer_company',
    'customer_contact_person', 'customer_email', 'customer_phone',
    'customer_billing_address', 'customer_tax_number', 'customer_country',
    'customer_state', 'customer_city', 'customer_postal_code', 'created_by',
    'assigned_to', 'quotation_number', 'title', 'status', 'currency',
    'issue_date', 'valid_until', 'subtotal', 'discount_total',
    'additional_charges_total', 'additional_tax_total', 'tax_total', 'total',
    'notes', 'terms', 'payment_terms', 'delivery_terms', 'warranty_terms',
    'approved_at', 'accepted_at', 'annexure', 'hide_images', 'gst_split', 'show_comparison', 'layout_id', 'layout_snapshot', 'profile_snapshot', 'signature_on', 'requirement_text', 'requirement_source',
    'revision_of', 'revision',
])]
class Quotation extends Model
{
    /** Where the customer requirement came from (P3.12). */
    public const REQUIREMENT_TYPED = 'typed';

    public const REQUIREMENT_SOURCES = ['typed', 'pasted', 'file', 'lead'];

    /**
     * The date a quotation was first sent, and the lead it was made from
     * following it (P9), whatever path moved it.
     */
    protected static function booted(): void
    {
        static::saving(function (Quotation $quotation): void {
            if ($quotation->isDirty('status') && $quotation->status === self::STATUS_SENT && $quotation->sent_at === null) {
                $quotation->forceFill(['sent_at' => now()]);
            }
        });
        static::saved(function (Quotation $quotation): void {
            if ($quotation->lead_id !== null && ($quotation->wasRecentlyCreated || $quotation->wasChanged(['status', 'lead_id']))) {
                app(LeadStatus::class)->quotationChanged($quotation, $quotation->wasRecentlyCreated || $quotation->wasChanged('lead_id'));
            }
        });
        static::deleted(function (Quotation $quotation): void {
            if ($quotation->lead_id !== null) {
                app(LeadStatus::class)->quotationChanged($quotation, false, true);
            }
        });
    }

    /**
     * Who last typed on the page by hand (E4).
     *
     * @return BelongsTo<User, $this>
     */
    public function manualEditor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'manual_edited_by');
    }

    /** Typed by hand (E4): the typed page replaces the generated one everywhere. */
    public function isHandEdited(): bool
    {
        return is_array($this->manual_edits) && $this->manual_edits !== [];
    }

    public function handEdits(): HandEdits
    {
        return HandEdits::from($this->manual_edits);
    }

    /** @return BelongsTo<Lead, $this> */
    public function lead(): BelongsTo
    {
        return $this->belongsTo(Lead::class);
    }

    /** Validity can be set as a whole number of days from the issue date (1–365). */
    public const MAX_VALIDITY_DAYS = 365;

    /** Profile fields "Edit for this quotation" may change (P3). */
    public const FROM_FIELDS = ['display_name', 'designation', 'contact_email', 'phone', 'company_name', 'company_address', 'company_gst', 'company_state', 'industry'];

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
            'sent_at' => 'datetime',
            'accepted_at' => 'datetime',
            'submitted_at' => 'datetime',
            'returned_at' => 'datetime',
            'revision' => 'integer',
            'annexure' => 'array',
            'hide_images' => 'boolean',
            'show_comparison' => 'boolean',
            'layout_snapshot' => 'array',
            'manual_edits' => 'array',
            'manual_edited_at' => 'datetime',
            'profile_snapshot' => 'array',
            'signature_on' => 'boolean',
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
     * CGST + SGST or IGST for a new quotation: the company's state (From)
     * against the customer's (state, else GSTIN; outside India is IGST).
     * Null when either is not known: the tax then shows as one line.
     *
     * @param  array{name:string, email:string, phone:string, address:string, gst?:string, state?:string}  $company
     */
    public function autoGstSplit(array $company): ?string
    {
        $from = $this->fromDetails($company);

        return IndianStates::split(
            $from['company_state'] !== '' ? $from['company_state'] : null,
            IndianStates::placeOf($this->customer_state, $this->customer_tax_number, $this->customer_country),
        );
    }

    /** CGST + SGST: the same state. */
    public const GST_INTRA = 'intra';

    /** IGST: another state. */
    public const GST_INTER = 'inter';

    /**
     * The tax lines of the totals when the GST is shown split: CGST and SGST
     * (half each, the odd paisa on SGST, so they add up to the tax exactly)
     * or IGST. Empty when the quotation shows one "Tax" line.
     *
     * @return list<array{key: string, label: string, amount: float}>
     */
    public function gstLines(): array
    {
        $tax = round((float) $this->tax_total, 2);
        $summary = $this->gstSummary();
        // The totals add up the same per-line split as the lines and the
        // summary; one Tax amount split in two is only the fallback.
        $fromLines = $summary !== [] && abs(array_sum(array_column($summary, 'tax')) - $tax) < 0.005;
        $cgst = $fromLines ? round(array_sum(array_column($summary, 'cgst')), 2) : self::splitTax($tax)[0];

        return match ($this->gst_split) {
            self::GST_INTRA => [
                ['key' => 't.cgst', 'label' => 'CGST', 'amount' => $cgst],
                ['key' => 't.sgst', 'label' => 'SGST', 'amount' => round($tax - $cgst, 2)],
            ],
            self::GST_INTER => [['key' => 't.igst', 'label' => 'IGST', 'amount' => $tax]],
            default => [],
        };
    }

    /**
     * One tax amount as CGST and SGST: half each, the odd paisa on SGST.
     *
     * @return array{0: float, 1: float}
     */
    public static function splitTax(float $tax): array
    {
        $cgst = round($tax / 2, 2);

        return [$cgst, round($tax - $cgst, 2)];
    }

    /**
     * The GST summary at the end when the GST is shown split: per rate, the
     * taxable value and the tax of every counted line and charge. CGST and
     * SGST are the sums of each line's own split, as the line columns show.
     *
     * @return list<array{rate: float, taxable: float, tax: float, cgst: float, sgst: float}>
     */
    public function gstSummary(): array
    {
        if ($this->gst_split === null) {
            return [];
        }

        $rows = [];
        $add = function (float $rate, float $taxable, float $tax) use (&$rows): void {
            $key = number_format($rate, 2, '.', '');
            [$cgst, $sgst] = self::splitTax($tax);
            $row = $rows[$key] ?? ['rate' => round($rate, 2), 'taxable' => 0.0, 'tax' => 0.0, 'cgst' => 0.0, 'sgst' => 0.0];
            $rows[$key] = [
                'rate' => $row['rate'],
                'taxable' => round($row['taxable'] + $taxable, 2),
                'tax' => round($row['tax'] + $tax, 2),
                'cgst' => round($row['cgst'] + $cgst, 2),
                'sgst' => round($row['sgst'] + $sgst, 2),
            ];
        };

        foreach ($this->items as $line) {
            // Included supply and extras not chosen carry no amount.
            if ((float) $line->line_total === 0.0 && (float) $line->line_tax === 0.0) {
                continue;
            }
            $add((float) $line->tax_rate, (float) $line->line_subtotal - (float) $line->line_discount, (float) $line->line_tax);
        }
        foreach ($this->additionalCharges as $charge) {
            if ((float) $charge->line_tax > 0) {
                $add((float) $charge->tax_rate, (float) $charge->amount, (float) $charge->line_tax);
            }
        }
        ksort($rows, SORT_NUMERIC);

        return array_values($rows);
    }

    /** The tax column's heading and one line's rate, as the GST is shown. */
    public function gstRateText(float $rate): string
    {
        return $this->gst_split === self::GST_INTRA
            ? number_format($rate / 2, 2).'% + '.number_format($rate / 2, 2).'%'
            : number_format($rate, 2).'%';
    }

    public function gstHeading(): string
    {
        return match ($this->gst_split) {
            self::GST_INTRA => 'CGST + SGST',
            self::GST_INTER => 'IGST',
            default => 'Tax',
        };
    }

    /** @return HasMany<QuotationEmail, $this> */
    public function emails(): HasMany
    {
        return $this->hasMany(QuotationEmail::class)->latest('id');
    }

    /** @return BelongsTo<User, $this> */
    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approver_id');
    }

    /** @return BelongsTo<User, $this> */
    public function submitter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'submitted_by');
    }

    /** @return BelongsTo<User, $this> */
    public function approvedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    /** @return BelongsTo<User, $this> */
    public function returnedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'returned_by');
    }

    /** The first version this quotation is a revision of. */
    public function rootId(): int
    {
        return $this->revision_of ?? $this->id;
    }

    /**
     * Every version of this quotation (the original and its revisions), oldest first.
     *
     * @return Collection<int, Quotation>
     */
    public function versions(): Collection
    {
        $root = $this->rootId();

        return self::query()
            ->where('department_id', $this->department_id)
            ->where(fn (Builder $query) => $query->where('id', $root)->orWhere('revision_of', $root))
            ->orderBy('revision')
            ->orderBy('id')
            ->get(['id', 'quotation_number', 'revision', 'revision_of', 'status']);
    }

    /**
     * Whether a stored picture belongs to this quotation: a page of its layout
     * design, or (unless pictures are hidden and $respectHidden) a line or
     * group photo.
     */
    public function usesImage(int $imageId, bool $respectHidden = false): bool
    {
        if (in_array($imageId, QuotationLayout::designPages($this->layoutDesign())['all'], true)) {
            return true;
        }

        // The salesman's signature from the profile copy, while "Print signature" is on.
        if ($this->signatureImageId() === $imageId) {
            return true;
        }

        if ($this->logoImageId() === $imageId) {
            return true;
        }

        // Annexure pages print after the quotation.
        if (in_array($imageId, $this->annexure ?? [], true)) {
            return true;
        }

        // Datasheet pages print after the quotation only when ticked on the line (A14).
        if ($this->items()->where('attach_datasheet', true)->get(['datasheet'])->contains(
            fn (QuotationItem $line): bool => in_array($imageId, $line->datasheet ?? [], true),
        )) {
            return true;
        }

        if ($respectHidden && $this->hide_images) {
            return false;
        }

        return $this->items()->where('image_id', $imageId)->exists()
            || $this->groups()->where('image_id', $imageId)->exists();
    }

    /** How many annexure pages one quotation may carry. */
    public const MAX_ANNEXURE_PAGES = 10;

    /**
     * The signature picture to print, or null (none, or switched off).
     */
    public function signatureImageId(): ?int
    {
        $id = $this->profile_snapshot['signature_image_id'] ?? null;

        return $this->signature_on && is_int($id) ? $id : null;
    }

    /** The salesman's own logo, copied from the profile; null = the company logo. */
    public function logoImageId(): ?int
    {
        $id = $this->profile_snapshot['logo_image_id'] ?? null;

        return is_int($id) ? $id : null;
    }

    /**
     * The "From" part (P5): the profile copy taken when the quotation was
     * made, falling back to the company settings and the assigned salesman.
     *
     * The company's GSTIN and state come from the copy too: a department that
     * later moves state does not change a quotation already made.
     *
     * @param  array{name:string, email:string, phone:string, address:string, gst?:string, state?:string}  $company
     * @return array{company_name:string, company_address:string, company_gst:string, company_state:string, company_state_name:string, name:string, designation:string, email:string, phone:string}
     */
    public function fromDetails(array $company): array
    {
        $profile = $this->profile_snapshot ?? [];
        $text = fn (string $key): string => trim((string) ($profile[$key] ?? ''));
        $gst = $text('company_gst') !== '' ? $text('company_gst') : (string) ($company['gst'] ?? '');
        $state = IndianStates::code($text('company_state')) ?? IndianStates::codeFromGstin($gst) ?? IndianStates::code($company['state'] ?? null) ?? '';

        return [
            'company_name' => $text('company_name') !== '' ? $text('company_name') : $company['name'],
            'company_address' => $text('company_address') !== '' ? $text('company_address') : $company['address'],
            'company_gst' => $gst,
            'company_state' => $state,
            'company_state_name' => IndianStates::STATES[$state] ?? '',
            'name' => $text('display_name') !== '' ? $text('display_name') : (string) $this->assignedExecutive?->name,
            'designation' => $text('designation'),
            'email' => $text('contact_email'),
            'phone' => $text('phone'),
        ];
    }

    /**
     * The From fields as typed, for "Edit for this quotation" (P3): the
     * snapshot's own text, without the fall-backs fromDetails() adds.
     *
     * @return array{fields: array<string, string>, edited_here: bool}
     */
    public function fromEditable(): array
    {
        $profile = $this->profile_snapshot ?? [];
        $fields = [];
        foreach (self::FROM_FIELDS as $key) {
            $fields[$key] = trim((string) ($profile[$key] ?? ''));
        }

        return ['fields' => $fields, 'edited_here' => ($profile['edited_here'] ?? false) === true];
    }

    /**
     * Item lines to compare side by side (A12): main lines of one category,
     * when there are two or more of them and the quotation asks for it.
     *
     * @return list<array{category: string, lines: list<QuotationItem>, rows: list<array{name: string, values: list<?string>, differs: bool}>}>
     */
    public function comparisons(): array
    {
        if (! $this->show_comparison) {
            return [];
        }

        $byCategory = [];
        foreach ($this->items as $line) {
            if ($line->line_role === QuotationItem::ROLE_MAIN && $line->item_category !== null && $line->item_category !== '') {
                $byCategory[$line->item_category][] = $line;
            }
        }

        $out = [];
        foreach ($byCategory as $category => $lines) {
            if (count($lines) < 2) {
                continue;
            }

            $names = [];
            $values = [];
            foreach ($lines as $position => $line) {
                foreach ($line->spec_rows ?? [] as $spec) {
                    if (! $spec['is_printed']) {
                        continue;
                    }
                    $key = mb_strtolower($spec['name']);
                    $names[$key] ??= $spec['name'];
                    // A unit without a value is no value ("—"), as in the spec table.
                    $value = trim((string) ($spec['value'] ?? ''));
                    $values[$key][$position] = $value === '' ? null : trim($value.' '.($spec['unit'] ?? ''));
                }
            }

            $rows = [];
            foreach ($names as $key => $name) {
                $row = array_map(fn (int $position): ?string => $values[$key][$position] ?? null, array_keys($lines));
                $rows[] = ['name' => $name, 'values' => $row, 'differs' => count(array_unique(array_map(fn (?string $v): string => mb_strtolower((string) $v), $row))) > 1];
            }

            $out[] = ['category' => (string) $category, 'lines' => $lines, 'rows' => $rows];
        }

        return $out;
    }

    /** A user who created or submitted the quotation may not approve it (D13). */
    public function isOwnedBy(int $userId): bool
    {
        return $this->created_by === $userId || $this->submitted_by === $userId;
    }

    /**
     * @return HasMany<QuotationItem, $this>
     */
    public function items(): HasMany
    {
        // Saved order is the printed order (grouped lines are stored together).
        return $this->hasMany(QuotationItem::class)->orderBy('id');
    }

    /** @return BelongsTo<QuotationLayout, $this> */
    public function layout(): BelongsTo
    {
        return $this->belongsTo(QuotationLayout::class);
    }

    /**
     * The design this quotation prints with: its own snapshot, or the
     * built-in Standard layout when it never had one.
     *
     * @return LayoutDesign
     */
    public function layoutDesign(): array
    {
        return $this->layout_snapshot === null
            ? QuotationLayout::builtIn()
            : QuotationLayout::normalize($this->layout_snapshot);
    }

    /**
     * @return HasMany<QuotationGroup, $this>
     */
    public function groups(): HasMany
    {
        return $this->hasMany(QuotationGroup::class)->orderBy('sort_order')->orderBy('id');
    }

    /**
     * Days from the issue date to the valid-until date, worked out from the
     * two stored dates (there is no separate column), or null without a date.
     */
    public function validityDays(): ?int
    {
        if ($this->valid_until === null) {
            return null;
        }

        return (int) $this->issue_date->copy()->startOfDay()->diffInDays($this->valid_until->copy()->startOfDay());
    }

    /**
     * The printed rows, as resources/js/lib/quotation-item-lines.ts
     * arrangeLines() does for the React document: main lines and chosen
     * extras ("1.1"), each main line with its included supply; the extras
     * nobody chose; and the printed spec rows of each main line, with blank
     * sections carried down.
     *
     * @return array{
     *     rows: list<array{item: QuotationItem, sub: ?string, number: int, included: list<QuotationItem>}>,
     *     unchosen: list<array{main: QuotationItem, number: int, extras: list<QuotationItem>}>,
     *     specs: list<array{main: QuotationItem, number: int, rows: list<array{section: ?string, name: string, value: ?string, unit: ?string, is_key: bool}>}>
     * }
     */
    public function arrangedLines(): array
    {
        $children = [];
        foreach ($this->items as $item) {
            if ($item->parent_id !== null && $item->line_role !== QuotationItem::ROLE_MAIN) {
                $children[$item->parent_id][] = $item;
            }
        }

        $rows = [];
        $unchosen = [];
        $specs = [];
        $number = 0;

        foreach ($this->items as $item) {
            if ($item->line_role !== QuotationItem::ROLE_MAIN) {
                continue;
            }

            $number++;
            $subs = $children[$item->id] ?? [];
            $included = array_values(array_filter($subs, fn (QuotationItem $sub): bool => $sub->line_role === QuotationItem::ROLE_INCLUDED));
            $rows[] = ['item' => $item, 'sub' => null, 'number' => $number, 'included' => $included];

            $chosen = 0;
            $notChosen = [];
            foreach ($subs as $sub) {
                if ($sub->line_role !== QuotationItem::ROLE_OPTIONAL) {
                    continue;
                }
                if ($sub->is_chosen) {
                    $rows[] = ['item' => $sub, 'sub' => $number.'.'.(++$chosen), 'number' => $number, 'included' => []];
                } else {
                    $notChosen[] = $sub;
                }
            }
            if ($notChosen !== []) {
                $unchosen[] = ['main' => $item, 'number' => $number, 'extras' => $notChosen];
            }

            $section = null;
            $printed = [];
            foreach ($item->spec_rows ?? [] as $spec) {
                $section = ($spec['section'] ?? null) ?: $section;
                if ($spec['is_printed']) {
                    $printed[] = [
                        'section' => $section,
                        'name' => (string) $spec['name'],
                        'value' => $spec['value'] ?? null,
                        'unit' => $spec['unit'] ?? null,
                        'is_key' => $spec['is_key'],
                    ];
                }
            }
            if ($printed !== []) {
                $specs[] = ['main' => $item, 'number' => $number, 'rows' => $printed];
            }
        }

        return ['rows' => $rows, 'unchosen' => $unchosen, 'specs' => $specs];
    }

    /**
     * "3 kW · Raycus": the printed key specs that have a value.
     *
     * @param  list<array{section: ?string, name: string, value: ?string, unit: ?string, is_key?: bool, is_printed?: bool}>|null  $rows
     */
    public static function keySpecsText(?array $rows): string
    {
        $parts = [];
        foreach ($rows ?? [] as $row) {
            if (($row['is_key'] ?? false) && ($row['is_printed'] ?? true) !== false && trim((string) ($row['value'] ?? '')) !== '') {
                $parts[] = trim($row['value'].' '.($row['unit'] ?? ''));
            }
        }

        return implode(' · ', $parts);
    }

    /**
     * Server-computed subtotal of each group, keyed by group id.
     *
     * @return array<int, float>
     */
    public function groupSubtotals(): array
    {
        $subtotals = [];

        foreach ($this->items as $item) {
            if ($item->group_id !== null) {
                $subtotals[$item->group_id] = round(($subtotals[$item->group_id] ?? 0) + (float) $item->line_total, 2);
            }
        }

        return $subtotals;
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

    /**
     * Keep a quotation only when no later revision of it exists (P11).
     *
     * @param  Builder<Quotation>  $query
     */
    public function scopeLatestRevision(Builder $query): void
    {
        $query->whereNotExists(function ($later): void {
            $later->selectRaw('1')
                ->from('quotations as later')
                ->whereColumn('later.department_id', 'quotations.department_id')
                ->whereRaw('coalesce(later.revision_of, later.id) = coalesce(quotations.revision_of, quotations.id)')
                ->whereColumn('later.revision', '>', 'quotations.revision');
        });
    }
}
