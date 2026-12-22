<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\CompanyProfile;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\Quotation;
use App\Models\SalesProfile;
use App\Models\User;
use App\Support\Feature;
use App\Support\IndianStates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Manage Quotations → Quotation profile (newquotation.md P5): the salesman's
 * "From" details and default terms. Always the signed-in salesman's own
 * profile in their own department, resolved on the server; no id is taken
 * from the client.
 */
class SalesProfileController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
        private readonly CompanyProfile $companyProfile,
    ) {}

    public function show(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE);
        $profile = $this->profile($request);
        // What prints where a company field is left empty: the department's details.
        $inherited = self::inherited($this->companyProfile->get($this->context->department($request)));

        return Inertia::render('sales-executive/quotation-profile/index', [
            'profile' => self::payload($profile),
            'saved' => $profile->exists,
            'missing' => $profile->missing($inherited),
            'maxValidityDays' => Quotation::MAX_VALIDITY_DAYS,
            'departmentCompany' => $inherited,
            'departmentLogoUrl' => $this->companyProfile->get($this->context->department($request))['logo_url'],
            'states' => IndianStates::options(),
            'abilities' => [
                'update' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION),
            ],
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $profile = $this->profile($request);

        $validated = $request->validate([
            'display_name' => ['nullable', 'string', 'max:120'],
            'designation' => ['nullable', 'string', 'max:120'],
            'contact_email' => ['nullable', 'email:rfc', 'max:190'],
            'phone' => ['nullable', 'string', 'max:30', 'regex:/^[0-9+()\-\s.]*$/'],
            'company_name' => ['nullable', 'string', 'max:160'],
            'company_address' => ['nullable', 'string', 'max:500'],
            'company_gst' => ['nullable', 'string', 'max:30'],
            'company_state' => ['nullable', Rule::in(IndianStates::codes())],
            'industry' => ['nullable', 'string', 'max:80'],
            // Only pictures this salesman uploaded in this department.
            'logo_image_id' => [
                'nullable', 'integer',
                Rule::exists('quotation_images', 'id')
                    ->where('department_id', $profile->department_id)
                    ->where('uploaded_by', $profile->user_id),
            ],
            'signature_image_id' => [
                'nullable', 'integer',
                Rule::exists('quotation_images', 'id')
                    ->where('department_id', $profile->department_id)
                    ->where('uploaded_by', $profile->user_id),
            ],
            ...self::termRules(),
        ], [
            'signature_image_id.exists' => 'Upload the signature again.',
            'logo_image_id.exists' => 'Upload the logo again.',
            'phone.regex' => 'Use digits, spaces, +, - and brackets only.',
        ]);

        $profile->fill(array_map(fn ($value) => is_string($value) && trim($value) === '' ? null : $value, $validated))->save();
        $this->audit($request, $profile, 'sales_executive.quotation_profile_updated', ['fields' => array_keys($profile->getChanges())]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Profile saved. New quotations will use these details.']);

        return to_route('sales-executive.quotation-profile');
    }

    /**
     * "Change logo" on the live preview: the logo of the salesman's new
     * quotations until changed again. Null goes back to the company logo.
     */
    public function saveLogo(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $profile = $this->profile($request);

        $validated = $request->validate([
            'logo_image_id' => [
                'present', 'nullable', 'integer',
                Rule::exists('quotation_images', 'id')
                    ->where('department_id', $profile->department_id)
                    ->where('uploaded_by', $profile->user_id),
            ],
        ], ['logo_image_id.exists' => 'Upload the logo again.']);

        $id = $validated['logo_image_id'] === null ? null : (int) $validated['logo_image_id'];
        $profile->fill(['logo_image_id' => $id])->save();
        $this->audit($request, $profile, 'sales_executive.quotation_logo_saved', ['logo_image_id' => $id]);

        return response()->json(['logo_image_id' => $id]);
    }

    /**
     * "Save as my default" on the Create page (P3.11): only the default terms.
     */
    public function saveTerms(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        $profile = $this->profile($request);

        $validated = $request->validate(self::termRules());
        $profile->fill(array_map(fn ($value) => is_string($value) && trim($value) === '' ? null : $value, $validated))->save();
        $this->audit($request, $profile, 'sales_executive.default_terms_saved', ['fields' => array_keys($validated)]);

        return response()->json([
            'message' => 'Saved as your default terms. New quotations will start with them.',
            'terms' => $profile->defaultTerms(),
        ]);
    }

    /**
     * @return array<string, array<int, string>>
     */
    private static function termRules(): array
    {
        return [
            'default_payment_terms' => ['nullable', 'string', 'max:2000'],
            'default_delivery_terms' => ['nullable', 'string', 'max:2000'],
            'default_warranty_terms' => ['nullable', 'string', 'max:2000'],
            'default_validity_days' => ['nullable', 'integer', 'min:1', 'max:'.Quotation::MAX_VALIDITY_DAYS],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function payload(SalesProfile $profile): array
    {
        return [
            ...$profile->only([
                'display_name', 'designation', 'contact_email', 'phone', 'company_name', 'company_address',
                'company_gst', 'company_state', 'industry', 'default_payment_terms', 'default_delivery_terms',
                'default_warranty_terms', 'default_validity_days', 'signature_image_id',
            ]),
            'signature_url' => $profile->signature_image_id === null
                ? null
                : route('sales-executive.quotation-images.show', $profile->signature_image_id),
            // The salesman's own logo; null prints the department's.
            'logo_image_id' => $profile->logo_image_id,
            'logo_url' => $profile->logo_image_id === null
                ? null
                : route('sales-executive.quotation-images.show', $profile->logo_image_id),
        ];
    }

    /**
     * The department's company details, as shown under an empty profile field.
     *
     * @param  array{name:string, address:string, gst:string, state:string}  $company
     * @return array{company_name:string, company_address:string, company_gst:string, company_state:string, company_state_name:string}
     */
    public static function inherited(array $company): array
    {
        return [
            'company_name' => $company['name'],
            'company_address' => $company['address'],
            'company_gst' => $company['gst'],
            'company_state' => $company['state'],
            'company_state_name' => IndianStates::STATES[$company['state']] ?? '',
        ];
    }

    /**
     * The signed-in salesman's profile in their department (unsaved defaults when new).
     */
    public static function resolve(User $user, Department $department, CompanyProfile $company): SalesProfile
    {
        return SalesProfile::forMember($user, $department, $company->get($department));
    }

    private function profile(Request $request): SalesProfile
    {
        return self::resolve($this->context->user($request), $this->context->department($request), $this->companyProfile);
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function audit(Request $request, SalesProfile $profile, string $action, array $meta): void
    {
        app(RecordAuditLog::class)(
            $action,
            $this->context->user($request),
            'sales_profile',
            $profile->id,
            $profile->department_id,
            AuditLog::RESULT_SUCCESS,
            $meta,
            $request->ip(),
        );
    }
}
