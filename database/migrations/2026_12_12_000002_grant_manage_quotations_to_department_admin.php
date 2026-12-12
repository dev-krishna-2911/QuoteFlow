<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /** Only what the Manage Quotations section needs; no dashboard, leads, follow-ups, reports or integrations. */
    private const SLUGS = [
        'sales_executive.quotations.view',
        'sales_executive.quotations.create',
        'sales_executive.quotations.update',
        'sales_executive.customers.view',
        'sales_executive.customers.create',
        'sales_executive.customers.update',
        'sales_executive.customers.import',
        'sales_executive.customers.export',
        'sales_executive.products.view',
        'sales_executive.quotation_links.manage',
    ];

    public function up(): void
    {
        $roleId = DB::table('roles')->where('slug', 'department-admin')->value('id');

        if ($roleId === null) {
            return;
        }

        foreach (DB::table('permissions')->whereIn('slug', self::SLUGS)->pluck('id') as $permissionId) {
            DB::table('role_permission')->insertOrIgnore([
                'role_id' => $roleId,
                'permission_id' => $permissionId,
            ]);
        }
    }

    public function down(): void
    {
        $roleId = DB::table('roles')->where('slug', 'department-admin')->value('id');

        if ($roleId === null) {
            return;
        }

        DB::table('role_permission')
            ->where('role_id', $roleId)
            ->whereIn('permission_id', DB::table('permissions')->whereIn('slug', self::SLUGS)->pluck('id'))
            ->delete();
    }
};
