<?php

namespace App\Actions\SuperAdmin;

/**
 * Canonical Super Admin permission set, aligned with the module's routes.
 */
class SuperAdminPermissions
{
    public const DASHBOARD_VIEW = 'super_admin.dashboard.view';

    public const DEPARTMENTS_VIEW = 'super_admin.departments.view';

    public const DEPARTMENTS_CREATE = 'super_admin.departments.create';

    public const DEPARTMENTS_UPDATE = 'super_admin.departments.update';

    public const DEPARTMENTS_ACTIVATE = 'super_admin.departments.activate';

    public const DEPARTMENTS_DEACTIVATE = 'super_admin.departments.deactivate';

    public const ADMINS_VIEW = 'super_admin.admins.view';

    public const ADMINS_CREATE = 'super_admin.admins.create';

    public const ADMINS_UPDATE = 'super_admin.admins.update';

    public const ADMINS_ASSIGN = 'super_admin.admins.assign';

    public const FEATURES_VIEW = 'super_admin.features.view';

    public const FEATURES_UPDATE = 'super_admin.features.update';

    public const AUDIT_LOGS_VIEW = 'super_admin.audit_logs.view';

    public const AUDIT_LOGS_DELETE = 'super_admin.audit_logs.delete';

    public const REPORTS_VIEW = 'super_admin.reports.view';

    public const SETTINGS_VIEW = 'super_admin.settings.view';

    public const SETTINGS_UPDATE = 'super_admin.settings.update';

    /**
     * @return array<string, string> slug => human name
     */
    public static function all(): array
    {
        return [
            self::DASHBOARD_VIEW => 'View super admin dashboard',
            self::DEPARTMENTS_VIEW => 'View departments',
            self::DEPARTMENTS_CREATE => 'Create departments',
            self::DEPARTMENTS_UPDATE => 'Update departments',
            self::DEPARTMENTS_ACTIVATE => 'Activate departments',
            self::DEPARTMENTS_DEACTIVATE => 'Deactivate departments',
            self::ADMINS_VIEW => 'View department admins',
            self::ADMINS_CREATE => 'Create department admins',
            self::ADMINS_UPDATE => 'Update department admins',
            self::ADMINS_ASSIGN => 'Assign department admins',
            self::FEATURES_VIEW => 'View feature entitlements',
            self::FEATURES_UPDATE => 'Update feature entitlements',
            self::AUDIT_LOGS_VIEW => 'View audit logs',
            self::AUDIT_LOGS_DELETE => 'Permanently delete audit logs',
            self::REPORTS_VIEW => 'View platform reports',
            self::SETTINGS_VIEW => 'View platform settings',
            self::SETTINGS_UPDATE => 'Update platform settings',
        ];
    }
}
