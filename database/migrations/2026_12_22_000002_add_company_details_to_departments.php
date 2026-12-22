<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The company details a department's quotations print (set by its admin
     * on "Company details"): an employee's own Quotation profile can override
     * each one. The state (a GST state code) decides CGST + SGST or IGST.
     */
    public function up(): void
    {
        Schema::table('departments', function (Blueprint $table) {
            foreach (['company_name' => 160, 'company_address' => 500, 'company_gst' => 30] as $column => $length) {
                if (! Schema::hasColumn('departments', $column)) {
                    $table->string($column, $length)->nullable();
                }
            }
            if (! Schema::hasColumn('departments', 'company_state')) {
                $table->string('company_state', 2)->nullable();
            }
        });

        Schema::table('sales_profiles', function (Blueprint $table) {
            if (! Schema::hasColumn('sales_profiles', 'company_state')) {
                $table->string('company_state', 2)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('departments', function (Blueprint $table) {
            foreach (['company_name', 'company_address', 'company_gst', 'company_state'] as $column) {
                if (Schema::hasColumn('departments', $column)) {
                    $table->dropColumn($column);
                }
            }
        });

        Schema::table('sales_profiles', function (Blueprint $table) {
            if (Schema::hasColumn('sales_profiles', 'company_state')) {
                $table->dropColumn('company_state');
            }
        });
    }
};
