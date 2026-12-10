<?php

namespace App\Actions\SalesExecutive;

/**
 * Canonical Sales Executive permission set. These are role permissions stored
 * in the existing `permissions` / `role_permission` tables; they are additive
 * and never replace feature entitlements or department membership checks.
 */
class SalesExecutivePermissions
{
    public const DASHBOARD_VIEW = 'sales_executive.dashboard.view';

    public const QUOTATIONS_VIEW = 'sales_executive.quotations.view';

    public const QUOTATIONS_CREATE = 'sales_executive.quotations.create';

    public const QUOTATIONS_UPDATE = 'sales_executive.quotations.update';

    public const CUSTOMERS_VIEW = 'sales_executive.customers.view';

    public const CUSTOMERS_CREATE = 'sales_executive.customers.create';

    public const CUSTOMERS_UPDATE = 'sales_executive.customers.update';

    public const CUSTOMERS_IMPORT = 'sales_executive.customers.import';

    public const CUSTOMERS_EXPORT = 'sales_executive.customers.export';

    public const PRODUCTS_VIEW = 'sales_executive.products.view';

    public const FOLLOW_UPS_VIEW = 'sales_executive.follow_ups.view';

    public const FOLLOW_UPS_UPDATE = 'sales_executive.follow_ups.update';

    public const REPORTS_VIEW = 'sales_executive.reports.view';

    public const REPORTS_EXPORT = 'sales_executive.reports.export';

    public const QUOTATION_LINKS_MANAGE = 'sales_executive.quotation_links.manage';

    public const ERP_SYNC = 'sales_executive.integrations.erp';

    public const LEADS_VIEW = 'sales_executive.leads.view';

    public const LEADS_MANAGE = 'sales_executive.leads.manage';

    /** @return array<string, string> slug => human name */
    public static function all(): array
    {
        return [
            self::DASHBOARD_VIEW => 'View sales executive dashboard',
            self::QUOTATIONS_VIEW => 'View quotations',
            self::QUOTATIONS_CREATE => 'Create quotations',
            self::QUOTATIONS_UPDATE => 'Update quotations',
            self::CUSTOMERS_VIEW => 'View customers',
            self::CUSTOMERS_CREATE => 'Create customers',
            self::CUSTOMERS_UPDATE => 'Update customers',
            self::CUSTOMERS_IMPORT => 'Import customers CSV',
            self::CUSTOMERS_EXPORT => 'Export customers CSV',
            self::PRODUCTS_VIEW => 'View products and services',
            self::FOLLOW_UPS_VIEW => 'View follow-ups',
            self::FOLLOW_UPS_UPDATE => 'Record follow-ups',
            self::REPORTS_VIEW => 'View sales reports',
            self::REPORTS_EXPORT => 'Export sales reports',
            self::QUOTATION_LINKS_MANAGE => 'Manage secure quotation links',
            self::ERP_SYNC => 'Run ERP/API integration operations',
            self::LEADS_VIEW => 'View leads',
            self::LEADS_MANAGE => 'Create and update leads',
        ];
    }
}
