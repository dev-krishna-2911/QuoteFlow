<?php

use App\Actions\SalesExecutive\SalesExecutivePermissions;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Additive reference data: the Sales Executive baseline role permissions and
     * the Department Admin quotation-approval permission. Existing rows are
     * never deleted or modified; only missing rows are inserted.
     */
    public function up(): void
    {
        $now = now();

        $salesRoleId = DB::table('roles')->where('slug', 'sales-executive')->value('id');

        if ($salesRoleId === null) {
            $salesRoleId = DB::table('roles')->insertGetId([
                'name' => 'Sales Executive',
                'slug' => 'sales-executive',
                'description' => 'Department member.',
                'is_system' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        $departmentAdminRoleId = DB::table('roles')->where('slug', 'department-admin')->value('id');

        if ($departmentAdminRoleId === null) {
            $departmentAdminRoleId = DB::table('roles')->insertGetId([
                'name' => 'Department Admin',
                'slug' => 'department-admin',
                'description' => 'Manages a single assigned department.',
                'is_system' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        $permissions = SalesExecutivePermissions::all();
        $permissions['department_admin.quotations.approve'] = 'Approve or reject quotations';

        foreach ($permissions as $slug => $name) {
            DB::table('permissions')->updateOrInsert(
                ['slug' => $slug],
                ['name' => $name, 'updated_at' => $now, 'created_at' => $now],
            );
        }

        $salesPermissionIds = DB::table('permissions')
            ->whereIn('slug', array_keys(SalesExecutivePermissions::all()))
            ->pluck('id')
            ->all();

        foreach ($salesPermissionIds as $permissionId) {
            DB::table('role_permission')->insertOrIgnore([
                'role_id' => $salesRoleId,
                'permission_id' => $permissionId,
            ]);
        }

        $approvalPermissionId = DB::table('permissions')
            ->where('slug', 'department_admin.quotations.approve')
            ->value('id');

        if ($approvalPermissionId !== null) {
            DB::table('role_permission')->insertOrIgnore([
                'role_id' => $departmentAdminRoleId,
                'permission_id' => $approvalPermissionId,
            ]);
        }
    }

    public function down(): void
    {
        $slugs = array_keys(SalesExecutivePermissions::all());
        $slugs[] = 'department_admin.quotations.approve';

        $permissionIds = DB::table('permissions')->whereIn('slug', $slugs)->pluck('id')->all();

        if ($permissionIds !== []) {
            DB::table('role_permission')->whereIn('permission_id', $permissionIds)->delete();
            DB::table('permissions')->whereIn('id', $permissionIds)->delete();
        }
    }
};
