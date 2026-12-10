<?php

namespace Database\Seeders;

use App\Models\Customer;
use App\Models\Department;
use App\Models\Product;
use Illuminate\Database\Seeder;

/**
 * Idempotent development sample data for the Sales Executive quotation module.
 *
 * - Only seeds active departments.
 * - Uses firstOrCreate so existing rows are never overwritten or duplicated.
 * - Never deletes data. Safe to run repeatedly.
 * - Skipped entirely in production.
 */
class SalesExecutiveDemoDataSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->environment('production')) {
            return;
        }

        $departments = Department::query()
            ->where('status', Department::STATUS_ACTIVE)
            ->orderBy('id')
            ->get();

        foreach ($departments as $department) {
            $this->seedCustomers($department);
            $this->seedProducts($department);
        }
    }

    private function seedCustomers(Department $department): void
    {
        $customers = [
            [
                'name' => 'Apex Precision Works',
                'company' => 'Apex Precision Works Pvt Ltd',
                'contact_person' => 'Nadia Farooq',
                'email' => 'procurement@apex-precision.test',
                'phone' => '+1 415 555 0142',
                'billing_address' => '1140 Harbor Industrial Park, Unit 7',
                'tax_number' => 'GST-DEMO-1001',
                'country' => 'United States',
                'state' => 'California',
                'city' => 'Oakland',
                'postal_code' => '94607',
            ],
            [
                'name' => 'Meridian Medical Devices',
                'company' => 'Meridian Medical Devices LLC',
                'contact_person' => 'Dr. Owen Castillo',
                'email' => 'sourcing@meridian-medical.test',
                'phone' => '+1 617 555 0187',
                'billing_address' => '55 Longwood Research Boulevard',
                'tax_number' => 'GST-DEMO-1002',
                'country' => 'United States',
                'state' => 'Massachusetts',
                'city' => 'Boston',
                'postal_code' => '02215',
            ],
            [
                'name' => 'Northline Fabrication',
                'company' => 'Northline Fabrication GmbH',
                'contact_person' => 'Lena Hoffmann',
                'email' => 'einkauf@northline-fabrication.test',
                'phone' => '+49 30 555 0119',
                'billing_address' => 'Industriestrasse 24',
                'tax_number' => 'GST-DEMO-1003',
                'country' => 'Germany',
                'state' => 'Berlin',
                'city' => 'Berlin',
                'postal_code' => '10115',
            ],
        ];

        foreach ($customers as $customer) {
            Customer::firstOrCreate(
                [
                    'department_id' => $department->id,
                    'email' => $customer['email'],
                ],
                [
                    ...$customer,
                    'created_by' => null,
                ],
            );
        }
    }

    private function seedProducts(Department $department): void
    {
        $products = [
            [
                'sku' => 'DEMO-LASER-100',
                'name' => 'Fiber Laser Cutting System 100W',
                'description' => 'Compact fiber laser cutter for precision sheet metal work.',
                'category' => 'Laser Cutting',
                'specifications' => '100W fiber source, 300 x 300 mm work area, air-cooled',
                'unit_price' => 28500.00,
                'currency' => 'USD',
                'unit' => 'unit',
                'tax_rate' => 8.25,
                'max_discount_percent' => 12.0,
                'status' => Product::STATUS_ACTIVE,
            ],
            [
                'sku' => 'DEMO-LASER-250',
                'name' => 'Fiber Laser Cutting System 250W',
                'description' => 'Mid-range fiber laser cutter with automatic focus.',
                'category' => 'Laser Cutting',
                'specifications' => '250W fiber source, 600 x 600 mm work area, auto-focus head',
                'unit_price' => 54200.00,
                'currency' => 'USD',
                'unit' => 'unit',
                'tax_rate' => 8.25,
                'max_discount_percent' => 15.0,
                'status' => Product::STATUS_ACTIVE,
            ],
            [
                'sku' => 'DEMO-MARK-060',
                'name' => 'Laser Marking Station 60W',
                'description' => 'Benchtop laser marking station for serialized components.',
                'category' => 'Laser Marking',
                'specifications' => '60W marking laser, rotary axis, fume extraction',
                'unit_price' => 14950.00,
                'currency' => 'USD',
                'unit' => 'unit',
                'tax_rate' => 8.25,
                'max_discount_percent' => 10.0,
                'status' => Product::STATUS_ACTIVE,
            ],
            [
                'sku' => 'DEMO-SERVICE-INSTALL',
                'name' => 'On-site Installation & Commissioning',
                'description' => 'Certified engineer installation, calibration and operator training.',
                'category' => 'Services',
                'specifications' => '2-day on-site visit, calibration report, operator training',
                'unit_price' => 2400.00,
                'currency' => 'USD',
                'unit' => 'service',
                'tax_rate' => 0.00,
                'max_discount_percent' => 5.0,
                'status' => Product::STATUS_ACTIVE,
            ],
            [
                'sku' => 'DEMO-SERVICE-AMC',
                'name' => 'Annual Maintenance Contract',
                'description' => 'Preventive maintenance and priority support for one year.',
                'category' => 'Services',
                'specifications' => '4 preventive visits, 24-hour response, spare parts discount',
                'unit_price' => 6200.00,
                'currency' => 'USD',
                'unit' => 'year',
                'tax_rate' => 8.25,
                'max_discount_percent' => 8.0,
                'status' => Product::STATUS_ACTIVE,
            ],
        ];

        foreach ($products as $product) {
            Product::firstOrCreate(
                [
                    'department_id' => $department->id,
                    'sku' => $product['sku'],
                ],
                [
                    ...$product,
                    'created_by' => null,
                ],
            );
        }
    }
}
