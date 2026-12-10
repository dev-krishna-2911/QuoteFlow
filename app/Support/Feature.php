<?php

namespace App\Support;

/**
 * Canonical MVP feature keys. Stable strings stored in `feature_entitlements.feature`
 * and `employee_feature_permissions.feature_key`. Never trust client-sent keys.
 */
class Feature
{
    public const ERP_API_INTEGRATION = 'ERP_API_INTEGRATION';

    public const EMPLOYEE_MANAGEMENT = 'EMPLOYEE_MANAGEMENT';

    public const SECURE_QUOTATION_LINKS = 'SECURE_QUOTATION_LINKS';

    public const DEPARTMENT_ACTIVE = 'DEPARTMENT_ACTIVE';

    public const CSV_IMPORT = 'CSV_IMPORT';

    public const CSV_EXPORT = 'CSV_EXPORT';

    public const MANUAL_QUOTATION_CREATION = 'MANUAL_QUOTATION_CREATION';

    public const QUOTATION_EMAIL = 'QUOTATION_EMAIL';

    /** @var array<string, string> canonical key => human label */
    public const MVP_LABELS = [
        self::ERP_API_INTEGRATION => 'ERP/API Integration',
        self::EMPLOYEE_MANAGEMENT => 'Employee Management',
        self::SECURE_QUOTATION_LINKS => 'Secure Quotation Links',
        self::DEPARTMENT_ACTIVE => 'Department Active',
        self::CSV_IMPORT => 'CSV Import',
        self::CSV_EXPORT => 'CSV Export',
        self::MANUAL_QUOTATION_CREATION => 'Manual Quotation Creation',
        self::QUOTATION_EMAIL => 'Quotation Email',
    ];

    /** @var array<string, string> canonical key => description */
    public const MVP_DESCRIPTIONS = [
        self::ERP_API_INTEGRATION => 'Configure supported ERP/API integrations, connect external systems, and execute integration operations.',
        self::EMPLOYEE_MANAGEMENT => 'Add Department Employees: open Add Employee and create employees in your own department.',
        self::SECURE_QUOTATION_LINKS => 'Generate secure quotation access links and share them; existing links stay valid until expiry or revocation.',
        self::DEPARTMENT_ACTIVE => 'Whether the department is operational; inactive blocks normal department operations.',
        self::CSV_IMPORT => 'Import supported CSV data; upload CSV files and execute CSV import operations.',
        self::CSV_EXPORT => 'Export supported department data and download CSV reports.',
        self::MANUAL_QUOTATION_CREATION => 'Create and save manual quotations for customers in the department.',
        self::QUOTATION_EMAIL => 'Email approved quotations to customers with the PDF or a 15-day secure link.',
    ];

    /**
     * Backwards-compatible aliases from older lowercase keys to canonical keys.
     *
     * @var array<string, string>
     */
    public const ALIASES = [
        'csv_import' => self::CSV_IMPORT,
        'csv_export' => self::CSV_EXPORT,
        'employee_management' => self::EMPLOYEE_MANAGEMENT,
        'erp_api_integration' => self::ERP_API_INTEGRATION,
        'secure_quotation_links' => self::SECURE_QUOTATION_LINKS,
        'department_active' => self::DEPARTMENT_ACTIVE,
        'manual_quotation_creation' => self::MANUAL_QUOTATION_CREATION,
        'quotation_email' => self::QUOTATION_EMAIL,
    ];

    /** @return list<string> */
    public static function mvpKeys(): array
    {
        return array_keys(self::MVP_LABELS);
    }

    public static function label(string $key): string
    {
        $key = self::normalize($key);

        return self::MVP_LABELS[$key] ?? $key;
    }

    public static function normalize(string $key): string
    {
        $key = trim($key);

        if ($key === '') {
            return '';
        }

        $upper = mb_strtoupper($key);

        if (in_array($upper, self::mvpKeys(), true)) {
            return $upper;
        }

        $lower = mb_strtolower($key);

        return self::ALIASES[$lower] ?? $upper;
    }

    public static function isValid(string $key): bool
    {
        return in_array(self::normalize($key), self::mvpKeys(), true);
    }

    /**
     * DB value variants to match when reading, so legacy lowercase rows still count.
     *
     * @return list<string>
     */
    public static function storageVariants(string $key): array
    {
        $key = self::normalize($key);
        $variants = [$key];

        foreach (self::ALIASES as $alias => $canonical) {
            if ($canonical === $key) {
                $variants[] = $alias;
            }
        }

        return array_values(array_unique($variants));
    }
}
