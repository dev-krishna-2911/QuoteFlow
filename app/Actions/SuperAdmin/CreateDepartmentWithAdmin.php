<?php

namespace App\Actions\SuperAdmin;

use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Atomically create a department and (optionally) its Department Admin.
 * Nothing is partially created if any step fails.
 */
class CreateDepartmentWithAdmin
{
    /**
     * @param  array{name:string, code?:string|null, description?:string|null, status:string}  $departmentData
     * @param  array{mode:string, user_id?:int|null, name?:string|null, email?:string|null, password?:string|null}  $adminData
     */
    public function __invoke(array $departmentData, ?array $adminData, ?User $actor, ?string $ipAddress = null): Department
    {
        return DB::transaction(function () use ($departmentData, $adminData, $actor, $ipAddress): Department {
            $department = Department::create([
                'name' => $departmentData['name'],
                'code' => $departmentData['code'] ?? null,
                'description' => $departmentData['description'] ?? null,
                'status' => $departmentData['status'],
            ]);

            app(RecordAuditLog::class)(
                'department.created',
                $actor,
                Department::class,
                $department->id,
                $department->id,
                'success',
                ['name' => $department->name, 'code' => $department->code],
                $ipAddress,
            );

            if ($adminData !== null && $adminData['mode'] !== 'none') {
                $admin = $this->resolveAdmin($adminData);

                $roleId = Role::where('slug', Role::DEPARTMENT_ADMIN)->value('id');

                // Never assign a Super Admin as a Department Admin; never duplicate membership.
                $membership = DepartmentMembership::firstOrNew([
                    'user_id' => $admin->id,
                    'department_id' => $department->id,
                ]);
                $membership->fill(['role_id' => $roleId, 'status' => DepartmentMembership::STATUS_ACTIVE])->save();

                app(RecordAuditLog::class)(
                    'department_admin.assigned',
                    $actor,
                    DepartmentMembership::class,
                    $membership->id,
                    $department->id,
                    'success',
                    ['user_id' => $admin->id, 'user_email' => $admin->email, 'department_id' => $department->id, 'created_user' => $adminData['mode'] === 'create'],
                    $ipAddress,
                );
            }

            return $department->refresh();
        });
    }

    /**
     * @param  array{mode:string, user_id?:int|null, name?:string|null, email?:string|null, password?:string|null}  $adminData
     */
    private function resolveAdmin(array $adminData): User
    {
        if ($adminData['mode'] === 'existing') {
            $admin = User::whereKey($adminData['user_id'] ?? null)->firstOrFail();

            if ($admin->isSuperAdmin()) {
                throw new \InvalidArgumentException('A Super Admin cannot be assigned as a Department Admin.');
            }

            if (! $admin->isActive()) {
                throw new \InvalidArgumentException('Department Admin account must be active.');
            }

            return $admin;
        }

        // Create a new Department Admin. No plaintext password stored.
        $user = User::create([
            'name' => (string) ($adminData['name'] ?? ''),
            'email' => mb_strtolower((string) ($adminData['email'] ?? '')),
            'password' => Hash::make((string) ($adminData['password'] ?? '')),
            'status' => User::STATUS_ACTIVE,
        ]);
        $user->forceFill(['role_id' => null])->save();

        return $user;
    }
}
