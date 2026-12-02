<?php

namespace Database\Seeders;

use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Seeder;

class SuperAdminSeeder extends Seeder
{
    public function run(): void
    {
        // Required platform roles (reused, never duplicated).
        $superAdmin = Role::firstOrCreate(
            ['slug' => Role::SUPER_ADMIN],
            ['name' => 'Super Admin', 'description' => 'Full platform access.', 'is_system' => true],
        );

        Role::firstOrCreate(
            ['slug' => Role::DEPARTMENT_ADMIN],
            ['name' => 'Department Admin', 'description' => 'Manages a single assigned department.', 'is_system' => true],
        );

        Role::firstOrCreate(
            ['slug' => Role::SALES_EXECUTIVE],
            ['name' => 'Sales Executive', 'description' => 'Department member.', 'is_system' => true],
        );

        foreach (SuperAdminPermissions::all() as $slug => $name) {
            Permission::firstOrCreate(['slug' => $slug], ['name' => $name]);
        }

        $superAdmin->permissions()->syncWithoutDetaching(
            Permission::where('slug', 'like', 'super_admin.%')->pluck('id')->all()
        );
    }
}
