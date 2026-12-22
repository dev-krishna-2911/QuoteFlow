<?php

namespace App\Http\Controllers\DepartmentAdmin;

use App\Actions\SalesExecutive\CompanyProfile;
use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Customer;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Item;
use App\Models\Lead;
use App\Models\Quotation;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use App\Support\IndianStates;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Department Admin dashboard + department-scoped views. Every query is scoped
 * to the authenticated admin's assigned active department; backend middleware
 * (`department_admin`) enforces role + membership; no platform-wide data.
 */
class DepartmentAdminController extends Controller
{
    public function dashboard(Request $request): Response
    {
        $department = $this->assignedDepartment($request);
        $membershipIds = $department->memberships()->where('status', DepartmentMembership::STATUS_ACTIVE)->pluck('user_id');

        return Inertia::render('department-admin/dashboard', [
            'department' => $this->departmentPayload($department),
            'stats' => [
                // All metrics scoped to the authenticated admin's department; none platform-wide.
                'totalEmployees' => $department->memberships()->where('status', DepartmentMembership::STATUS_ACTIVE)->count(),
                'totalItems' => Item::query()->where('department_id', $department->id)->whereNull('archived_at')->count(),
                'totalCustomers' => Customer::query()->where('department_id', $department->id)->count(),
                'totalQuotations' => Quotation::query()->where('department_id', $department->id)->latestRevision()->count(),
                'pendingApproval' => Quotation::query()->where('department_id', $department->id)->latestRevision()->where('status', Quotation::STATUS_PENDING_APPROVAL)->count(),
                'accepted' => Quotation::query()->where('department_id', $department->id)->latestRevision()->where('status', Quotation::STATUS_ACCEPTED)->count(),
                'openLeads' => Lead::query()->where('department_id', $department->id)->whereNull('archived_at')->whereNotIn('status', [Lead::STATUS_WON, Lead::STATUS_LOST])->count(),
            ],
            // One row per currency: different currencies are never added together.
            'values' => Quotation::query()->where('department_id', $department->id)->latestRevision()
                ->selectRaw('currency, sum(total) as value')->groupBy('currency')->toBase()->get()
                ->map(fn (object $row): array => ['currency' => $row->currency ?: 'USD', 'value' => round((float) $row->value, 2)])->all(),
            'pending' => Quotation::query()->where('department_id', $department->id)->latestRevision()
                ->where('status', Quotation::STATUS_PENDING_APPROVAL)->latest('id')->limit(5)->get()
                ->map(fn (Quotation $quotation): array => [
                    'id' => $quotation->id,
                    'number' => $quotation->quotation_number,
                    'customer' => $quotation->customer_company ?: $quotation->customer_name,
                    'total' => (float) $quotation->total,
                    'currency' => $quotation->currency ?: 'USD',
                ])->all(),
            'recentDepartmentActivities' => AuditLog::query()
                ->with(['actor:id,name,email'])
                ->where('department_id', $department->id)
                ->latest('id')
                ->limit(10)
                ->get()
                ->map(fn (AuditLog $log): array => [
                    'id' => $log->id,
                    'actor' => $log->actor_label ?? $log->actor?->name,
                    'action' => $log->action,
                    'result' => $log->result,
                    'createdAt' => $log->created_at?->toIso8601String(),
                ])
                ->all(),
            'employeeIds' => $membershipIds->all(),
            'canImportCsv' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::CSV_IMPORT),
            'canAddEmployee' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::EMPLOYEE_MANAGEMENT),
            'featureAccess' => app(FeatureEntitlementService::class)->featureAccess($request->user(), $department),
        ]);
    }

    public function department(Request $request): Response
    {
        return Inertia::render('department-admin/department', [
            'department' => $this->departmentPayload($this->assignedDepartment($request)),
        ]);
    }

    public function employees(Request $request): Response
    {
        $department = $this->assignedDepartment($request);

        // Department-isolated employee list only. Backend search/filter/pagination.
        $search = $request->string('search')->toString();
        $status = $request->string('status')->toString();
        $role = $request->string('role')->toString();

        $employees = $department->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE) // active membership; employee status filtered below
            ->with(['user:id,name,email,status,created_at', 'role:id,name,slug'])
            ->when($search !== '', function ($query) use ($search): void {
                $term = '%'.$search.'%';
                $query->whereHas('user', fn ($u) => $u->where('name', 'like', $term)->orWhere('email', 'like', $term));
            })
            ->when($role !== '', fn ($query) => $query->whereHas('role', fn ($r) => $r->where('slug', $role)))
            ->when(in_array($status, ['active', 'inactive'], true), fn ($query) => $query->whereHas('user', fn ($u) => $u->where('status', $status)))
            ->orderBy('id')
            ->paginate(15)
            ->withQueryString()
            ->through(function (DepartmentMembership $m): array {
                $addedBy = $m->created_by ? User::find($m->created_by) : null;

                return [
                    'id' => $m->user_id,
                    'membershipId' => $m->id,
                    'name' => $m->user?->name,
                    'email' => $m->user?->email,
                    'role' => $m->role?->name,
                    'roleSlug' => $m->role?->slug,
                    'department' => null, // filled below
                    'status' => $m->user?->status,
                    'membershipStatus' => $m->status,
                    'userStatus' => $m->user?->status,
                    'createdAt' => $m->user?->created_at?->toIso8601String(),
                    'addedBy' => $addedBy !== null ? ($addedBy->name ?: $addedBy->email) : null,
                    'addedById' => $m->created_by,
                ];
            });

        // attach department name without extra queries per row
        $employees->getCollection()->transform(function (array $row) use ($department): array {
            $row['department'] = $department->name;

            return $row;
        });

        return Inertia::render('department-admin/employees', [
            'department' => $this->departmentPayload($department),
            'employees' => $employees,
            'filters' => ['search' => $search, 'status' => $status, 'role' => $role],
            'roles' => Role::orderBy('name')->get(['id', 'name', 'slug'])->all(),
            'canImportCsv' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::CSV_IMPORT),
            'canAddEmployee' => app(FeatureEntitlementService::class)->userCanUse($request->user(), $department, Feature::EMPLOYEE_MANAGEMENT),
            'featureAccess' => app(FeatureEntitlementService::class)->featureAccess($request->user(), $department),
        ]);
    }

    public function activity(Request $request): Response
    {
        $department = $this->assignedDepartment($request);

        return Inertia::render('department-admin/activity', [
            'department' => $this->departmentPayload($department),
            'events' => AuditLog::query()->with('actor:id,name')->where('department_id', $department->id)->latest('id')->paginate(25)->through(fn (AuditLog $log): array => [
                'id' => $log->id,
                'actor' => $log->actor_label ?? $log->actor?->name,
                'action' => $log->action,
                'result' => $log->result,
                'createdAt' => $log->created_at?->toIso8601String(),
            ]),
        ]);
    }

    public function settings(Request $request): Response
    {
        return Inertia::render('department-admin/settings', [
            'department' => $this->departmentPayload($department = $this->assignedDepartment($request)),
            'features' => collect(app(FeatureEntitlementService::class)->featureAccess($request->user(), $department))
                ->except(Feature::DEPARTMENT_ACTIVE)
                ->map(fn (bool $on, string $key): array => [
                    'label' => Feature::MVP_LABELS[$key] ?? $key,
                    'description' => Feature::MVP_DESCRIPTIONS[$key] ?? '',
                    'enabled' => $on,
                ])->values()->all(),
            // Who the permission switches may act on: sales employees, never an admin.
            'employees' => User::query()
                ->whereHas('memberships', fn ($query) => $query
                    ->where('department_id', $department->id)
                    ->where('status', DepartmentMembership::STATUS_ACTIVE)
                    ->whereHas('role', fn ($role) => $role->where('slug', Role::SALES_EXECUTIVE)))
                ->orderBy('name')
                ->get()
                ->reject(fn (User $user): bool => $user->isDepartmentAdmin($department) || $user->isSuperAdmin())
                ->map(fn (User $user): array => ['id' => $user->id, 'name' => $user->name, 'email' => $user->email])
                ->values()
                ->all(),
            'passwordRules' => Password::defaults()->toPasswordRulesString(),
        ]);
    }

    /** Company details printed on this department's quotations; the state decides CGST+SGST or IGST. */
    public function company(Request $request): Response
    {
        $department = $this->assignedDepartment($request);
        $profile = app(CompanyProfile::class)->get($department);
        $platform = app(CompanyProfile::class)->get();

        return Inertia::render('department-admin/company', [
            'department' => $this->departmentPayload($department),
            'company' => [
                'company_name' => (string) $department->company_name,
                'company_address' => (string) $department->company_address,
                'company_gst' => (string) $department->company_gst,
                'company_state' => (string) $department->company_state,
            ],
            // What prints where a field is left empty (the platform settings).
            'fallback' => [
                'company_name' => $platform['name'],
                'company_address' => $platform['address'],
            ],
            'effectiveState' => $profile['state'] === '' ? null : [
                'code' => $profile['state'],
                'name' => IndianStates::STATES[$profile['state']] ?? '',
            ],
            'states' => IndianStates::options(),
            'logo' => [
                'url' => $profile['logo_url'],
                'own' => $department->logo_path !== null,
            ],
        ]);
    }

    public function updateCompany(Request $request, RecordAuditLog $audit): RedirectResponse
    {
        $department = $this->assignedDepartment($request);
        $data = $request->validate([
            'company_name' => ['nullable', 'string', 'max:160'],
            'company_address' => ['nullable', 'string', 'max:500'],
            'company_gst' => ['nullable', 'string', 'regex:/^\s*\d{2}[A-Za-z0-9]{13}\s*$/'],
            'company_state' => ['nullable', 'string', Rule::in(IndianStates::codes())],
        ], [
            'company_gst.regex' => 'A GST number has 15 letters and digits and starts with the 2-digit state code, e.g. 24ABCDE1234F1Z5.',
        ]);

        $clean = fn (mixed $value): ?string => trim((string) $value) === '' ? null : trim((string) $value);
        $gst = $clean($data['company_gst'] ?? null);
        $gst = $gst === null ? null : strtoupper($gst);
        $state = $clean($data['company_state'] ?? null);
        $fromGst = IndianStates::codeFromGstin($gst);

        if ($state !== null && $fromGst !== null && $state !== $fromGst) {
            throw ValidationException::withMessages([
                'company_state' => 'The GST number is from '.IndianStates::STATES[$fromGst].'. Pick that state or check the number.',
            ]);
        }

        $department->forceFill([
            'company_name' => $clean($data['company_name'] ?? null),
            'company_address' => $clean($data['company_address'] ?? null),
            'company_gst' => $gst,
            // Left empty: taken from the GST number.
            'company_state' => $state ?? $fromGst,
        ])->save();

        $audit->fromRequest($request, 'department.company_updated', Department::class, $department->id, $department->id, 'success', [
            'company_state' => $department->company_state,
        ]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Company details saved. New quotations use them.']);

        return back();
    }

    /** The logo printed on this department's quotations. */
    public function updateLogo(Request $request, RecordAuditLog $audit): RedirectResponse
    {
        $department = $this->assignedDepartment($request);
        // PNG/JPG only: no safe SVG sanitizer, and dompdf needs a raster picture.
        $request->validate([
            'logo' => ['required', 'file', 'image', 'mimes:png,jpg,jpeg', 'max:2048', 'dimensions:max_width=4000,max_height=4000'],
        ]);

        $path = $request->file('logo')->store('department-logo', 'public');

        if (! is_string($path)) {
            return back()->withErrors(['logo' => 'The logo could not be stored. Your current logo was kept.']);
        }

        $this->replaceLogo($request, $audit, $department, $path);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Quotation logo saved.']);

        return back();
    }

    public function removeLogo(Request $request, RecordAuditLog $audit): RedirectResponse
    {
        $this->replaceLogo($request, $audit, $this->assignedDepartment($request), null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Department logo removed.']);

        return back();
    }

    private function replaceLogo(Request $request, RecordAuditLog $audit, Department $department, ?string $path): void
    {
        $previous = $department->logo_path;
        $department->forceFill(['logo_path' => $path])->save();

        if ($previous !== null) {
            Storage::disk('public')->delete($previous);
        }

        $audit->fromRequest($request, 'department.logo_changed', Department::class, $department->id, $department->id, 'success', [
            'path' => $path,
        ]);
    }

    protected function assignedDepartment(Request $request): Department
    {
        $user = $request->user();

        // Runtime check (not assert, which is a no-op in production).
        if (! $user instanceof User || ! $user->hasDepartmentAdminRole()) {
            abort(403, 'Department Admin access is required.');
        }

        $department = $user->departmentAdminDepartment();

        if (! $department instanceof Department || ! $department->isActive()) {
            abort(403, 'No active assigned department.');
        }

        return $department;
    }

    /**
     * @return array<string, mixed>
     */
    protected function departmentPayload(Department $department): array
    {
        return [
            'id' => $department->id,
            'name' => $department->name,
            'code' => $department->code,
            'description' => $department->description,
            'status' => $department->status,
        ];
    }
}
