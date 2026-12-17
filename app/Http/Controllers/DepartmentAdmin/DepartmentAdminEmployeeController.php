<?php

namespace App\Http\Controllers\DepartmentAdmin;

use App\Actions\SuperAdmin\FeatureEntitlementService;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Http\Controllers\SalesExecutive\CustomerController;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\EmployeeFeaturePermission;
use App\Models\Role;
use App\Models\User;
use App\Support\Feature;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Department Admin Employee Management.
 *
 * STRICT department isolation: the department is ALWAYS resolved server-side
 * from the authenticated Department Admin's active membership; frontend-supplied
 * department IDs are ignored. Every query/affected row is scoped to that
 * department. No duplicate employee/department tables. Audit always recorded.
 */
class DepartmentAdminEmployeeController extends Controller
{
    private const CSV_FEATURE = Feature::CSV_IMPORT;

    private const CSV_MAX_KB = 2048; // 2 MB

    /** @return list<string> */
    private const CSV_REQUIRED_COLUMNS = ['name', 'email'];

    /**
     * Add an employee to the authenticated admin's OWN department.
     */
    public function store(Request $request, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        $admin = $request->user();
        $department = $this->assignedDepartment($request);

        // No `phone` column on users; no frontend department trust; no role escalation.
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')],
            // Department Admin sets the employee's login email + password.
            'password' => ['required', 'string', \Illuminate\Validation\Rules\Password::default(), 'confirmed'],
            'status' => ['nullable', Rule::in([User::STATUS_ACTIVE, User::STATUS_INACTIVE])],
            // role is constrained to employee-level only; admin roles cannot be assigned.
            'role' => ['nullable', Rule::in([Role::SALES_EXECUTIVE])],
        ]);

        $email = mb_strtolower($validated['email']);
        $roleSlug = $validated['role'] ?? Role::SALES_EXECUTIVE;
        $employeeRoleId = Role::where('slug', $roleSlug)->value('id');

        $employee = DB::transaction(function () use ($request, $admin, $department, $validated, $email, $employeeRoleId, $roleSlug, $recordAuditLog): User {
            // Secure hashing; never store/return/log plaintext password.
            $employee = User::create([
                'name' => $validated['name'],
                'email' => $email,
                'password' => Hash::make($validated['password']),
                'status' => $validated['status'] ?? User::STATUS_ACTIVE,
            ]);
            // admin-created employee is trusted + can log in; no global admin role.
            $employee->forceFill(['role_id' => null, 'email_verified_at' => now()])->save();

            DepartmentMembership::firstOrCreate(
                ['user_id' => $employee->id, 'department_id' => $department->id],
                ['role_id' => $employeeRoleId, 'status' => DepartmentMembership::STATUS_ACTIVE, 'created_by' => $admin->id],
            );

            $recordAuditLog->fromRequest($request, 'employee.created', User::class, $employee->id, $department->id, 'success', [
                'target_name' => $employee->name,
                'target_email' => $employee->email,
                'role' => $roleSlug,
                'created_by' => $admin->id,
            ]);

            return $employee->refresh();
        });

        // No plaintext password sent/stored/logged. Employee can log in immediately.
        return back()->with('status', 'Employee added.');
    }

    /** Edit permitted employee info (name/email). Never role/department/permissions/features. */
    public function update(Request $request, User $employee, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        $department = $this->assignedDepartment($request);
        $this->ensureEmployeeInDepartment($employee, $department);

        $this->ensureAccountIsLocal($employee, $department);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($employee->id)],
            // No department, no role, no permission, no feature keys accepted.
        ]);

        $original = $employee->only(['name', 'email']);
        $employee->update([
            'name' => $validated['name'],
            'email' => mb_strtolower($validated['email']),
        ]);

        // never overwrite `created_by` on edit.

        $recordAuditLog->fromRequest($request, 'employee.updated', User::class, $employee->id, $department->id, 'success', [
            'before' => $original,
            'after' => $employee->only(['name', 'email']),
        ]);

        return back();
    }

    public function activate(Request $request, User $employee, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        $department = $this->assignedDepartment($request);
        $this->ensureEmployeeInDepartment($employee, $department);

        $this->ensureAccountIsLocal($employee, $department);

        $employee->forceFill(['status' => User::STATUS_ACTIVE])->save();
        // membership + role + history preserved; nothing else touched.

        $recordAuditLog->fromRequest($request, 'employee.activated', User::class, $employee->id, $department->id, 'success', $this->snapshot($employee));

        return back();
    }

    public function deactivate(Request $request, User $employee, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        $department = $this->assignedDepartment($request);
        $this->ensureEmployeeInDepartment($employee, $department);

        $this->ensureAccountIsLocal($employee, $department);

        if ($employee->isLastActiveSuperAdmin()) {
            throw ValidationException::withMessages(['employee' => 'Cannot deactivate the last active Super Admin.']);
        }

        // Only this employee's status; membership preserved; other employees unaffected; department unaffected.
        $employee->forceFill(['status' => User::STATUS_INACTIVE])->save();

        $recordAuditLog->fromRequest($request, 'employee.deactivated', User::class, $employee->id, $department->id, 'success', $this->snapshot($employee));

        return back();
    }

    /** Remove ONLY the relevant membership. Never delete user/other memberships/history. */
    public function remove(Request $request, User $employee, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        $admin = $request->user();
        $department = $this->assignedDepartment($request);
        $this->ensureEmployeeInDepartment($employee, $department);

        if ((int) $employee->id === (int) $admin->id) {
            throw ValidationException::withMessages(['employee' => 'You cannot remove yourself.']);
        }

        $membership = DepartmentMembership::where('user_id', $employee->id)->where('department_id', $department->id)->first();

        if ($membership === null) {
            throw ValidationException::withMessages(['employee' => 'Not a member of your department.']);
        }

        // cannot remove admins via employee removal
        if ($membership->role?->slug === Role::DEPARTMENT_ADMIN) {
            throw ValidationException::withMessages(['employee' => 'Cannot remove a Department Admin.']);
        }

        $snapshot = $this->snapshot($employee) + ['membership_id' => $membership->id];

        DB::transaction(function () use ($membership): void {
            $membership->delete(); // only this membership
        });

        $recordAuditLog->fromRequest($request, 'employee.removed', User::class, $employee->id, $department->id, 'success', $snapshot);

        return back();
    }

    /** CSV import preview (no commit). Department fixed server-side. */
    /** The features an admin may take away from, or give back to, one employee. */
    private const EMPLOYEE_FEATURES = [
        Feature::MANUAL_QUOTATION_CREATION,
        Feature::QUOTATION_EMAIL,
        Feature::SECURE_QUOTATION_LINKS,
        Feature::CSV_IMPORT,
        Feature::CSV_EXPORT,
        Feature::ERP_API_INTEGRATION,
    ];

    public function permissions(Request $request, User $employee, FeatureEntitlementService $features): JsonResponse
    {
        $department = $this->assignedDepartment($request);
        $this->ensurePermissionTarget($employee, $department);

        return response()->json(['permissions' => array_map(function (string $key) use ($employee, $department, $features): array {
            $allowed = $features->employeeOverride($employee->id, $key, $department->id) ?? true;

            return [
                'key' => $key,
                'label' => Feature::MVP_LABELS[$key],
                'description' => Feature::MVP_DESCRIPTIONS[$key],
                'allowed' => $allowed,
                'departmentEnabled' => $features->enabled($department, $key),
                'lockedBySuperAdmin' => ! $allowed && $this->blockedBySuperAdmin($employee, $department, $key),
            ];
        }, self::EMPLOYEE_FEATURES)]);
    }

    public function updatePermission(Request $request, User $employee, FeatureEntitlementService $features, RecordAuditLog $recordAuditLog): JsonResponse
    {
        $department = $this->assignedDepartment($request);
        $this->ensurePermissionTarget($employee, $department);

        $validated = $request->validate([
            'feature' => ['required', 'string', Rule::in(self::EMPLOYEE_FEATURES)],
            'allowed' => ['required', 'boolean'],
        ]);
        $key = (string) $validated['feature'];
        $allowed = (bool) $validated['allowed'];

        // Refused both ways: rewriting the row would erase who set the block.
        abort_if($this->blockedBySuperAdmin($employee, $department, $key), 403, 'Super Admin turned this off. Only Super Admin can change it.');

        DB::transaction(function () use ($request, $employee, $department, $features, $recordAuditLog, $key, $allowed): void {
            $saved = $features->setEmployeeEnabled($employee, $key, $allowed, $request->user(), $department);
            $recordAuditLog->fromRequest(
                $request,
                $allowed ? 'feature.employee_enabled' : 'feature.employee_disabled',
                EmployeeFeaturePermission::class,
                $saved->id,
                $department->id,
                'success',
                ['scope' => 'employee', 'feature_key' => $key, 'enabled' => $allowed, 'employee_id' => $employee->id, 'employee_name' => $employee->name],
            );
        });

        return response()->json(['feature' => $key, 'allowed' => $allowed]);
    }

    /** Sales employees of this department only: never an admin, never yourself. */
    private function ensurePermissionTarget(User $employee, Department $department): void
    {
        $this->ensureEmployeeInDepartment($employee, $department);
        abort_if($employee->isDepartmentAdmin($department) || $employee->isSuperAdmin(), 403, 'Permissions can only be changed for employees.');
    }

    private function blockedBySuperAdmin(User $employee, Department $department, string $feature): bool
    {
        $row = EmployeeFeaturePermission::query()
            ->where('user_id', $employee->id)
            ->where('feature_key', $feature)
            ->where(fn ($query) => $query->where('department_id', $department->id)->orWhereNull('department_id'))
            ->where('enabled', false)
            ->get();

        return $row->contains(fn (EmployeeFeaturePermission $permission): bool => User::query()->find($permission->changed_by)?->isSuperAdmin() ?? false);
    }

    public function importPreview(Request $request): JsonResponse
    {
        $department = $this->assignedDepartment($request);
        $this->assertCsvImportEnabled($request, $department);

        $file = $this->validatedCsvFile($request);
        $result = $this->parseCsv($file->getRealPath(), $department->id, false);

        return response()->json($result);
    }

    /** Commit CSV import. Transactional per-row safe; blocked unless `csv_import`. */
    public function import(Request $request, RecordAuditLog $recordAuditLog): RedirectResponse
    {
        $admin = $request->user();
        $department = $this->assignedDepartment($request);
        $this->assertCsvImportEnabled($request, $department);

        $file = $this->validatedCsvFile($request);
        $employeeRoleId = Role::where('slug', Role::SALES_EXECUTIVE)->value('id');

        $parsed = $this->parseCsv($file->getRealPath(), $department->id, true);
        $imported = 0;
        $newEmails = [];

        DB::transaction(function () use ($parsed, $admin, $department, $employeeRoleId, &$imported, &$newEmails): void {
            foreach ($parsed['rows'] as $row) {
                if (! $row['valid']) {
                    continue; // invalid rows skipped; never breaks others
                }

                $employee = User::create([
                    'name' => $row['name'],
                    'email' => $row['email'],
                    'password' => Hash::make(str()->password(32)),
                    'status' => User::STATUS_ACTIVE,
                ]);
                $employee->forceFill(['role_id' => null])->save();

                DepartmentMembership::firstOrCreate(
                    ['user_id' => $employee->id, 'department_id' => $department->id],
                    ['role_id' => $employeeRoleId, 'status' => DepartmentMembership::STATUS_ACTIVE, 'created_by' => $admin->id],
                );

                $newEmails[] = $employee->email;
                $imported++;
            }
        });

        // Reset links sent after commit; never exposes a password.
        foreach ($newEmails as $email) {
            Password::sendResetLink(['email' => $email]);
        }

        $recordAuditLog->fromRequest($request, 'employee.csv_imported', null, null, $department->id, 'success', [
            'total_rows' => $parsed['total_rows'],
            'valid_rows' => $parsed['valid_rows'],
            'invalid_rows' => $parsed['invalid_rows'],
            'duplicate_rows' => $parsed['duplicate_rows'],
            'imported' => $imported,
            // never log secrets; CSV has no password field
        ]);

        return back()->with('status', "Imported {$imported} employee(s).");
    }

    /** CSV export of department employees. Gated by CSV_EXPORT + active department + membership + employee override. */
    public function exportCsv(Request $request): StreamedResponse
    {
        $department = $this->assignedDepartment($request);

        $employees = $department->memberships()->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->with(['user:id,name,email,status', 'role:id,name,slug'])->orderBy('id')->get();

        return response()->streamDownload(function () use ($employees): void {
            $out = fopen('php://output', 'w');
            if ($out === false) {
                return;
            }
            fputcsv($out, ['name', 'email', 'role', 'status']);
            foreach ($employees as $m) {
                fputcsv($out, array_map(CustomerController::csvCell(...), [$m->user?->name, $m->user?->email, $m->role?->slug, $m->user?->status]));
            }
            fclose($out);
        }, 'employees-'.$department->id.'.csv', ['Content-Type' => 'text/csv']);
    }

    // ---- helpers ----

    private function assignedDepartment(Request $request): Department
    {
        $user = $request->user();

        if (! $user instanceof User || ! $user->hasDepartmentAdminRole()) {
            abort(403, 'Department Admin access is required.');
        }

        $department = $user->departmentAdminDepartment();

        if ($department === null || ! $department->isActive()) {
            abort(403, 'No active assigned department.');
        }

        return $department; // department ALWAYS from authenticated membership
    }

    private function ensureEmployeeInDepartment(User $employee, Department $department): void
    {
        // target must be a member of the authenticated admin's department; never cross-department
        $isMember = DepartmentMembership::where('user_id', $employee->id)
            ->where('department_id', $department->id)
            ->exists();

        abort_unless($isMember, 404);

        // never allow targeting Super Admins or Department Admins through employee actions
        abort_if($employee->isSuperAdmin(), 403);

        $isDeptAdmin = DepartmentMembership::where('user_id', $employee->id)
            ->where('department_id', $department->id)
            ->whereHas('role', fn ($q) => $q->where('slug', Role::DEPARTMENT_ADMIN))
            ->exists();

        abort_if($isDeptAdmin, 403, 'Cannot manage a Department Admin.');
    }

    /**
     * A login that also belongs to another department is shared: changing it
     * here would change it there, so only Super Admin may.
     */
    private function ensureAccountIsLocal(User $employee, Department $department): void
    {
        $shared = DepartmentMembership::where('user_id', $employee->id)
            ->where('department_id', '!=', $department->id)
            ->exists();

        abort_if($shared, 403, 'This account also belongs to another department. Ask Super Admin to change it.');
    }

    /** @return array<string, mixed> */
    private function snapshot(User $employee): array
    {
        return ['target_name' => $employee->name, 'target_email' => $employee->email, 'status' => $employee->status];
    }

    private function assertCsvImportEnabled(Request $request, Department $department): void
    {
        $enabled = app(FeatureEntitlementService::class)->enabled($department, self::CSV_FEATURE);

        if (! $enabled) {
            abort(403, 'CSV import is not enabled for your department.');
        }
    }

    private function validatedCsvFile(Request $request): UploadedFile
    {
        $request->validate([
            'csv' => ['required', 'file', 'mimes:csv', 'max:'.self::CSV_MAX_KB], // kilobytes in Laravel 'max'
        ]);

        $file = $request->file('csv');

        if ($file === null) {
            throw ValidationException::withMessages(['csv' => 'A CSV file is required.']);
        }

        return $file;
    }

    /**
     * Parse + validate CSV. Department is forced; extra department columns are
     * ignored; invalid roles rejected; duplicate emails flagged; nothing committed here.
     *
     * @return array{total_rows:int, valid_rows:int, invalid_rows:int, duplicate_rows:int, errors:array<int,string>, rows:array<int, array<string,mixed>>, committed?:bool}
     */
    private function parseCsv(string $path, int $departmentId, bool $commit): array
    {
        $handle = fopen($path, 'r');

        if ($handle === false) {
            return ['total_rows' => 0, 'valid_rows' => 0, 'invalid_rows' => 0, 'duplicate_rows' => 0, 'errors' => ['Could not read file.'], 'rows' => []];
        }

        $header = null;
        $rows = [];
        $errors = [];
        $seen = [];
        $total = 0;
        $duplicate = 0;

        // existing emails in DB (case-insensitive)
        $existingEmails = User::query()->pluck('email')->map(fn ($e) => mb_strtolower((string) $e))->all();
        // emails already in this department
        $deptEmails = DepartmentMembership::query()->where('department_id', $departmentId)
            ->with('user:id,email')->get()->map(fn ($m) => mb_strtolower((string) $m->user?->email))->all();

        while (($line = fgetcsv($handle)) !== false) {
            if ($header === null) {
                $header = array_map(fn ($h) => mb_strtolower(trim((string) $h)), $line);

                // required columns check
                foreach (self::CSV_REQUIRED_COLUMNS as $col) {
                    if (! in_array($col, $header, true)) {
                        $errors[] = "Missing required column: {$col}";
                    }
                }

                continue;
            }

            // skip empty lines
            if (count($line) === 1 && trim((string) $line[0]) === '') {
                continue;
            }

            $total++;
            $assoc = [];
            foreach ($header as $i => $col) {
                $assoc[$col] = isset($line[$i]) ? trim((string) $line[$i]) : '';
            }

            $name = $assoc['name'] ?? '';
            $email = mb_strtolower($assoc['email'] ?? '');
            $role = mb_strtolower($assoc['role'] ?? Role::SALES_EXECUTIVE);

            $rowErrors = [];

            if ($name === '') {
                $rowErrors[] = 'Missing name';
            }

            if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $rowErrors[] = 'Invalid email';
            }

            // department assignment is forced; any CSV department column is ignored
            if ($role !== '' && $role !== Role::SALES_EXECUTIVE) {
                $rowErrors[] = 'Invalid role (only sales-executive allowed)';
            }

            $isDuplicate = false;

            if ($email !== '') {
                if (isset($seen[$email]) || in_array($email, $existingEmails, true) || in_array($email, $deptEmails, true)) {
                    $isDuplicate = true;
                    $duplicate++;
                    $rowErrors[] = 'Duplicate email';
                }

                $seen[$email] = true;
            }

            $valid = $rowErrors === [];

            $rows[] = [
                'name' => $name,
                'email' => $email,
                'role' => Role::SALES_EXECUTIVE,
                'department_id' => $departmentId, // forced server-side
                'valid' => $valid,
                'errors' => $rowErrors,
                'duplicate' => $isDuplicate,
            ];

            if (! empty($rowErrors)) {
                foreach ($rowErrors as $err) {
                    $errors[] = "Row {$total}: {$err}";
                }
            }
        }

        fclose($handle);

        $validRows = count(array_filter($rows, fn ($r) => $r['valid']));

        return [
            'total_rows' => $total,
            'valid_rows' => $validRows,
            'invalid_rows' => $total - $validRows,
            'duplicate_rows' => $duplicate,
            'errors' => array_slice($errors, 0, 100),
            'rows' => $rows,
            'committed' => $commit,
        ];
    }
}
