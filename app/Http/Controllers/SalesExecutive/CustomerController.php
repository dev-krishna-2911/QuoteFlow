<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\Department;
use App\Models\User;
use App\Support\Feature;
use App\Support\IndianStates;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Department-scoped customer directory. Customers are only ever read/created
 * inside the authenticated executive's department.
 */
class CustomerController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
    ) {}

    public function index(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_VIEW);
        $department = $this->context->department($request);

        $search = $request->string('search')->toString();
        $status = in_array($request->string('status')->toString(), ['active', 'archived', 'all'], true)
            ? $request->string('status')->toString()
            : 'active';

        $query = Customer::query()
            ->where('department_id', $department->id)
            ->when($status === 'active', fn (Builder $builder) => $builder->whereNull('archived_at'))
            ->when($status === 'archived', fn (Builder $builder) => $builder->whereNotNull('archived_at'))
            ->withCount('quotations')
            ->withSum('quotations as quotations_total_value', 'total')
            ->withMax('quotations as last_quotation_at', 'created_at');

        $query->when($search !== '', function (Builder $builder) use ($search): void {
            $term = '%'.$search.'%';
            $builder->where(function (Builder $inner) use ($term): void {
                $inner->where('name', 'like', $term)
                    ->orWhere('email', 'like', $term)
                    ->orWhere('phone', 'like', $term)
                    ->orWhere('company', 'like', $term)
                    ->orWhere('contact_person', 'like', $term)
                    ->orWhere('tax_number', 'like', $term)
                    ->orWhere('city', 'like', $term)
                    ->orWhere('state', 'like', $term);
            });
        });

        $paginator = $query->orderBy('name')
            ->paginate(15, ['*'], 'customer_page')
            ->withQueryString();

        return Inertia::render('sales-executive/customers/index', [
            'department' => $this->departmentPayload($department),
            'states' => IndianStates::options(),
            'customers' => [
                'data' => collect($paginator->items())->map(fn (Customer $customer): array => $this->row($customer))->all(),
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'filters' => ['search' => $search, 'status' => $status],
            'counts' => [
                'active' => Customer::query()->where('department_id', $department->id)->whereNull('archived_at')->count(),
                'archived' => Customer::query()->where('department_id', $department->id)->whereNotNull('archived_at')->count(),
            ],
            'abilities' => [
                'create' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_CREATE),
                'update' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_UPDATE),
                'import' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_IMPORT, Feature::CSV_IMPORT),
                'quote' => $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION),
                'export' => $this->context->can($request, SalesExecutivePermissions::CUSTOMERS_EXPORT, Feature::CSV_EXPORT),
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_CREATE);
        $department = $this->context->department($request);

        // The Customers page (P6) asks for a phone and refuses one already in use;
        // the quotation form's quick add keeps D11 and reuses the saved customer.
        $directory = $request->boolean('directory');
        $validated = $this->validateCustomer($request, $directory);

        if ($directory) {
            $this->ensurePhoneFree($department, $validated['phone']);
        }

        // D11: a saved customer with the same phone is used instead of a duplicate.
        $existing = $this->samePhone($department, $validated['phone']);
        if ($existing instanceof Customer) {
            Inertia::flash('customer_created', $this->customerPayload($existing));
            Inertia::flash('toast', ['type' => 'success', 'message' => $existing->name.' already has this phone, so the saved customer is used.']);

            return back();
        }

        $customer = Customer::create([
            ...$validated,
            'department_id' => $department->id,
            'created_by' => $this->context->user($request)->id,
        ]);

        $this->audit($request, 'customer.created', $this->context->user($request), $customer, $department);

        Inertia::flash('customer_created', $this->customerPayload($customer));
        Inertia::flash('toast', ['type' => 'success', 'message' => $customer->name.' was added to Customers.']);

        return back();
    }

    /**
     * Searchable customer endpoint used by the quotation form. Results are
     * always constrained to the authenticated executive's department.
     */
    public function searchJson(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_VIEW);
        $department = $this->context->department($request);

        // New quotation form sends three independent filters. The legacy
        // `search` term is still accepted so existing callers keep working.
        $companyName = trim($request->string('company_name')->toString());

        if ($companyName === '') {
            $companyName = trim($request->string('company')->toString());
        }

        $email = trim($request->string('email')->toString());
        $phone = trim($request->string('phone')->toString());
        $legacySearch = trim($request->string('search')->toString());
        $perPage = min(20, max(1, $request->integer('per_page', 10)));

        // Archived customers are hidden from search (P6).
        $query = Customer::query()->where('department_id', $department->id)->whereNull('archived_at');

        if ($companyName !== '') {
            $term = $this->likePattern($companyName);
            $query->where(function (Builder $inner) use ($term): void {
                $inner->whereRaw("LOWER(company) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(contact_person) LIKE ? ESCAPE '!'", [$term]);
            });
        }

        if ($email !== '') {
            $query->whereRaw("LOWER(email) LIKE ? ESCAPE '!'", [$this->likePattern($email)]);
        }

        if ($phone !== '') {
            $digits = Customer::phoneDigits($phone);

            if (strlen($digits) >= 6) {
                $phones = Customer::query()
                    ->where('department_id', $department->id)
                    ->whereNull('archived_at')
                    ->whereNotNull('phone')
                    ->pluck('phone', 'id');

                $exactIds = $phones
                    ->filter(fn (mixed $storedPhone): bool => is_string($storedPhone) && Customer::phoneDigits($storedPhone) === $digits)
                    ->keys();

                $looksInternational = str_starts_with($phone, '+') || strlen($digits) > 10;

                // A full international number wins over looser suffix matches;
                // local numbers stay ambiguous so the user can choose.
                $phoneIds = $looksInternational && $exactIds->isNotEmpty()
                    ? $exactIds->all()
                    : $phones
                        ->filter(fn (mixed $storedPhone): bool => is_string($storedPhone) && $this->phoneMatches($storedPhone, $digits))
                        ->keys()
                        ->all();

                $query->whereIn('id', $phoneIds);
            } else {
                $query->where('phone', 'like', '%'.$phone.'%');
            }
        }

        if ($legacySearch !== '') {
            $term = '%'.$legacySearch.'%';
            $query->where(function (Builder $inner) use ($term): void {
                $inner->where('name', 'like', $term)
                    ->orWhere('email', 'like', $term)
                    ->orWhere('phone', 'like', $term)
                    ->orWhere('company', 'like', $term)
                    ->orWhere('contact_person', 'like', $term)
                    ->orWhere('tax_number', 'like', $term);
            });
        }

        $paginator = $query->orderBy('name')
            ->paginate($perPage, ['*'], 'page', max(1, $request->integer('page', 1)));

        return response()->json([
            'data' => collect($paginator->items())->map(fn (Customer $customer): array => $this->customerPayload($customer))->all(),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }

    /** Build a case-insensitive LIKE pattern while escaping wildcard input. */
    private function likePattern(string $value): string
    {
        $escaped = str_replace(
            ['!', '%', '_'],
            ['!!', '!%', '!_'],
            mb_strtolower($value),
        );

        return '%'.$escaped.'%';
    }

    /**
     * Compare phone numbers without letting formatting block a match.
     * Full international numbers match exactly or by their trailing digits;
     * local numbers match when the stored number ends with the same digits.
     */
    private function phoneMatches(string $storedPhone, string $searchDigits): bool
    {
        $storedDigits = Customer::phoneDigits($storedPhone);

        if ($storedDigits === '' || $searchDigits === '') {
            return false;
        }

        if (str_contains($storedDigits, $searchDigits) || str_contains($searchDigits, $storedDigits)) {
            return true;
        }

        $suffixLength = min(strlen($searchDigits), 10);
        $searchSuffix = substr($searchDigits, -$suffixLength);

        return str_ends_with($storedDigits, $searchSuffix);
    }

    /**
     * A customer of this department whose phone has the same digits (7 or
     * more), ignoring spaces, dashes, brackets and a leading +.
     */
    private function samePhone(Department $department, ?string $phone): ?Customer
    {
        return Customer::withSamePhone($department->id, $phone);
    }

    public function showJson(Request $request, Customer $customer): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_VIEW);
        $department = $this->context->department($request);
        $this->ensureDepartment($customer, $department);

        return response()->json(['data' => $this->customerPayload($customer)]);
    }

    public function storeJson(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_CREATE);
        $department = $this->context->department($request);
        $validated = $this->validateCustomer($request);

        // D11: a saved customer with the same phone is used instead of a duplicate.
        $existing = $this->samePhone($department, $validated['phone']);
        if ($existing instanceof Customer) {
            return response()->json([
                'message' => $existing->name.' already has this phone, so the saved customer is used.',
                'matched' => true,
                'data' => $this->customerPayload($existing),
            ]);
        }

        $customer = Customer::create([
            ...$validated,
            'department_id' => $department->id,
            'created_by' => $this->context->user($request)->id,
        ]);

        $this->audit($request, 'customer.created', $this->context->user($request), $customer, $department);

        return response()->json([
            'message' => 'Customer created.',
            'data' => $this->customerPayload($customer),
        ], 201);
    }

    public function update(Request $request, Customer $customer): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_UPDATE);
        $department = $this->context->department($request);
        $this->ensureDepartment($customer, $department);

        $validated = $this->validateCustomer($request, true);

        if (! $customer->isArchived()) {
            $this->ensurePhoneFree($department, $validated['phone'], $customer->id);
        }

        $customer->forceFill($validated)->save();

        $this->audit($request, 'customer.updated', $this->context->user($request), $customer, $department);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Customer updated. New quotations use the new details; existing quotations keep their own copy.']);

        return back();
    }

    /** Archive (P6): hidden from search and the phone match; old quotations keep their copy. */
    public function archive(Request $request, Customer $customer): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_UPDATE);
        $department = $this->context->department($request);
        $this->ensureDepartment($customer, $department);

        if (! $customer->isArchived()) {
            $customer->forceFill(['archived_at' => now()])->save();
            $this->audit($request, 'customer.archived', $this->context->user($request), $customer, $department);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => $customer->name.' was archived.']);

        return back();
    }

    /** Restore: refused while an active customer uses the same phone. */
    public function restore(Request $request, Customer $customer): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_UPDATE);
        $department = $this->context->department($request);
        $this->ensureDepartment($customer, $department);

        if ($customer->isArchived()) {
            $this->ensurePhoneFree($department, $customer->phone, $customer->id, 'restore');
            $customer->forceFill(['archived_at' => null])->save();
            $this->audit($request, 'customer.restored', $this->context->user($request), $customer, $department);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => $customer->name.' was restored.']);

        return back();
    }

    /** "Already used by {name} ({company})" when an active customer has the phone. */
    private function ensurePhoneFree(Department $department, ?string $phone, ?int $exceptId = null, string $field = 'phone'): void
    {
        $other = Customer::withSamePhone($department->id, $phone, $exceptId);

        if ($other instanceof Customer) {
            throw ValidationException::withMessages([
                $field => 'Already used by '.$other->name.($other->company ? ' ('.$other->company.')' : '').'.',
            ]);
        }
    }

    public function import(Request $request): RedirectResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_IMPORT, Feature::CSV_IMPORT);
        $department = $this->context->department($request);

        $request->validate([
            'csv' => ['required', 'file', 'mimes:csv,txt', 'max:2048'],
        ]);

        $file = $request->file('csv');

        if (! $file instanceof UploadedFile) {
            throw ValidationException::withMessages(['csv' => 'A CSV file is required.']);
        }

        $rows = $this->parseCsv($file);

        if ($rows === []) {
            throw ValidationException::withMessages(['csv' => 'The CSV file has no data rows.']);
        }

        if (count($rows) > 1000) {
            throw ValidationException::withMessages(['csv' => 'Import at most 1000 customers at a time.']);
        }

        $errors = [];
        $prepared = [];
        $seenEmails = [];

        foreach ($rows as $index => $row) {
            $line = $index + 2;
            $validator = Validator::make($row, [
                'name' => ['required', 'string', 'max:255'],
                'email' => ['nullable', 'email', 'max:255'],
                'phone' => ['nullable', 'string', 'max:32'],
                'company' => ['nullable', 'string', 'max:255'],
            ]);

            if ($validator->fails()) {
                foreach ($validator->errors()->all() as $message) {
                    $errors[] = "Line $line: $message";
                }

                continue;
            }

            /** @var array{name:string, email?:string|null, phone?:string|null, company?:string|null} $valid */
            $valid = $validator->validated();
            $email = isset($valid['email']) ? mb_strtolower((string) $valid['email']) : null;

            if ($email !== null && $email !== '') {
                $alreadyExists = Customer::query()
                    ->where('department_id', $department->id)
                    ->whereRaw('LOWER(email) = ?', [$email])
                    ->exists();

                if ($alreadyExists || isset($seenEmails[$email])) {
                    $errors[] = "Line $line: a customer with this email already exists in your department.";

                    continue;
                }

                $seenEmails[$email] = true;
            }

            $prepared[] = [
                'name' => (string) $valid['name'],
                'email' => $email,
                'phone' => $valid['phone'] ?? null,
                'company' => $valid['company'] ?? null,
            ];
        }

        if ($errors !== []) {
            throw ValidationException::withMessages([
                'csv' => array_slice($errors, 0, 20),
            ]);
        }

        $created = DB::transaction(function () use ($prepared, $department, $request): int {
            $count = 0;

            foreach ($prepared as $row) {
                Customer::create([
                    ...$row,
                    'department_id' => $department->id,
                    'created_by' => $request->user()?->id,
                ]);
                $count++;
            }

            return $count;
        });

        $this->audit($request, 'customer.imported', $this->context->user($request), null, $department, [
            'rows' => $created,
        ]);

        Inertia::flash('toast', ['type' => 'success', 'message' => $created.' customers imported.']);

        return back();
    }

    public function export(Request $request): StreamedResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::CUSTOMERS_EXPORT, Feature::CSV_EXPORT);
        $department = $this->context->department($request);

        $customers = Customer::query()
            ->where('department_id', $department->id)
            ->withCount('quotations')
            ->orderBy('name')
            ->get();

        return response()->streamDownload(function () use ($customers): void {
            $out = fopen('php://output', 'w');

            if ($out === false) {
                return;
            }

            fputcsv($out, ['Name', 'Company', 'Phone', 'Email', 'Address', 'City', 'State', 'GST', 'Notes', 'Status', 'Contact person', 'Country', 'Postal code', 'Quotations']);

            foreach ($customers as $customer) {
                fputcsv($out, array_map(self::csvCell(...), [
                    $customer->name,
                    $customer->company,
                    $customer->phone,
                    $customer->email,
                    $customer->billing_address,
                    $customer->city,
                    $customer->state,
                    $customer->tax_number,
                    $customer->notes,
                    $customer->isArchived() ? 'Archived' : 'Active',
                    $customer->contact_person,
                    $customer->country,
                    $customer->postal_code,
                    (string) $customer->getAttribute('quotations_count'),
                ]));
            }

            fclose($out);
        }, 'customers.csv', ['Content-Type' => 'text/csv']);
    }

    /**
     * A cell that starts with =, +, - or @ is written as text, so a
     * spreadsheet never runs it as a formula (CSV injection).
     */
    public static function csvCell(?string $value): string
    {
        $value = (string) $value;

        return $value !== '' && in_array($value[0], ['=', '+', '-', '@', "\t", "\r"], true) ? "'".$value : $value;
    }

    /**
     * @return array{
     *     name:string, email:?string, phone:?string, company:?string,
     *     contact_person:?string, billing_address:?string, tax_number:?string,
     *     country:?string, state:?string, city:?string, postal_code:?string,
     *     notes?:?string
     * }
     */
    private function validateCustomer(Request $request, bool $strict = false): array
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            // P6: on the Customers page the phone is required, with 7 to 15 digits.
            'phone' => $strict
                ? ['required', 'string', 'max:32', function (string $attribute, mixed $value, \Closure $fail): void {
                    $digits = strlen(Customer::phoneDigits((string) $value));
                    if ($digits < 7 || $digits > 15) {
                        $fail('The phone needs 7 to 15 digits.');
                    }
                }]
                : ['nullable', 'string', 'max:32'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'company' => ['nullable', 'string', 'max:255'],
            'contact_person' => ['nullable', 'string', 'max:255'],
            'billing_address' => ['nullable', 'string', 'max:2000'],
            'tax_number' => ['nullable', 'string', 'max:64'],
            'country' => ['nullable', 'string', 'max:100'],
            'state' => ['nullable', 'string', 'max:100'],
            'city' => ['nullable', 'string', 'max:100'],
            'postal_code' => ['nullable', 'string', 'max:32'],
        ]);

        $optional = static fn (string $key): ?string => isset($validated[$key]) && trim((string) $validated[$key]) !== ''
            ? trim((string) $validated[$key])
            : null;

        return [
            'name' => (string) $validated['name'],
            'email' => isset($validated['email']) ? mb_strtolower((string) $validated['email']) : null,
            'phone' => $optional('phone'),
            'company' => $optional('company'),
            'contact_person' => $optional('contact_person'),
            'billing_address' => $optional('billing_address'),
            'tax_number' => $optional('tax_number'),
            'country' => $optional('country'),
            'state' => $optional('state'),
            'city' => $optional('city'),
            'postal_code' => $optional('postal_code'),
            ...($request->has('notes') ? ['notes' => $optional('notes')] : []),
        ];
    }

    /**
     * @return list<array{name:string, email:?string, phone:?string, company:?string}>
     */
    private function parseCsv(UploadedFile $file): array
    {
        $handle = fopen($file->getRealPath(), 'r');

        if ($handle === false) {
            return [];
        }

        $header = fgetcsv($handle);

        if ($header === false) {
            fclose($handle);

            return [];
        }

        $columns = array_map(
            static fn (mixed $value): string => mb_strtolower(trim((string) $value)),
            $header,
        );

        if (! in_array('name', $columns, true)) {
            fclose($handle);

            throw ValidationException::withMessages([
                'csv' => 'The CSV header must include a "name" column.',
            ]);
        }

        $rows = [];

        while (($line = fgetcsv($handle)) !== false) {
            if ($line === [null]) {
                continue;
            }

            $record = [];

            foreach ($columns as $index => $column) {
                $record[$column] = isset($line[$index]) ? trim((string) $line[$index]) : '';
            }

            if ($record['name'] === '') {
                continue;
            }

            $email = $record['email'] ?? '';
            $phone = $record['phone'] ?? '';
            $company = $record['company'] ?? '';

            $rows[] = [
                'name' => $record['name'],
                'email' => $email !== '' ? $email : null,
                'phone' => $phone !== '' ? $phone : null,
                'company' => $company !== '' ? $company : null,
            ];
        }

        fclose($handle);

        return $rows;
    }

    private function ensureDepartment(Customer $customer, Department $department): void
    {
        if ($customer->department_id !== $department->id) {
            abort(404);
        }
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    private function audit(Request $request, string $action, User $user, ?Customer $customer, Department $department, array $metadata = []): void
    {
        app(RecordAuditLog::class)(
            $action,
            $user,
            $customer instanceof Customer ? 'customer' : null,
            $customer?->id,
            $department->id,
            AuditLog::RESULT_SUCCESS,
            $metadata,
            $request->ip(),
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function row(Customer $customer): array
    {
        $lastQuotation = $customer->getAttribute('last_quotation_at');
        $lastActivity = is_string($lastQuotation)
            ? Carbon::parse($lastQuotation)->toIso8601String()
            : $customer->updated_at?->toIso8601String();

        return [
            ...$this->customerPayload($customer),
            'quotations_count' => (int) $customer->getAttribute('quotations_count'),
            'notes' => $customer->notes,
            'archived' => $customer->isArchived(),
            'total_value' => round((float) ($customer->getAttribute('quotations_total_value') ?? 0), 2),
            'last_activity' => $lastActivity,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function customerPayload(Customer $customer): array
    {
        return [
            'id' => $customer->id,
            'name' => $customer->name,
            'email' => $customer->email,
            'phone' => $customer->phone,
            'company' => $customer->company,
            'contact_person' => $customer->contact_person,
            'billing_address' => $customer->billing_address,
            'tax_number' => $customer->tax_number,
            'country' => $customer->country,
            'state' => $customer->state,
            'city' => $customer->city,
            'postal_code' => $customer->postal_code,
        ];
    }

    /**
     * @return array{id:int, name:string, code:?string, status:string}
     */
    private function departmentPayload(Department $department): array
    {
        return [
            'id' => $department->id,
            'name' => $department->name,
            'code' => $department->code,
            'status' => $department->status,
        ];
    }
}
