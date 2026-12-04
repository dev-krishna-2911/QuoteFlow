<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Additive customer snapshot columns. Quotations keep the customer values
     * that were current when the quotation was created so that later edits to
     * the customer record never rewrite historical quotations.
     */
    public function up(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            if (! Schema::hasColumn('quotations', 'customer_name')) {
                $table->string('customer_name')->nullable()->after('customer_id');
            }

            if (! Schema::hasColumn('quotations', 'customer_company')) {
                $table->string('customer_company')->nullable()->after('customer_name');
            }

            if (! Schema::hasColumn('quotations', 'customer_contact_person')) {
                $table->string('customer_contact_person')->nullable()->after('customer_company');
            }

            if (! Schema::hasColumn('quotations', 'customer_email')) {
                $table->string('customer_email')->nullable()->after('customer_contact_person');
            }

            if (! Schema::hasColumn('quotations', 'customer_phone')) {
                $table->string('customer_phone', 32)->nullable()->after('customer_email');
            }

            if (! Schema::hasColumn('quotations', 'customer_billing_address')) {
                $table->text('customer_billing_address')->nullable()->after('customer_phone');
            }

            if (! Schema::hasColumn('quotations', 'customer_tax_number')) {
                $table->string('customer_tax_number', 64)->nullable()->after('customer_billing_address');
            }

            if (! Schema::hasColumn('quotations', 'customer_country')) {
                $table->string('customer_country', 100)->nullable()->after('customer_tax_number');
            }

            if (! Schema::hasColumn('quotations', 'customer_state')) {
                $table->string('customer_state', 100)->nullable()->after('customer_country');
            }

            if (! Schema::hasColumn('quotations', 'customer_city')) {
                $table->string('customer_city', 100)->nullable()->after('customer_state');
            }

            if (! Schema::hasColumn('quotations', 'customer_postal_code')) {
                $table->string('customer_postal_code', 32)->nullable()->after('customer_city');
            }
        });
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            $table->dropColumn([
                'customer_name', 'customer_company', 'customer_contact_person',
                'customer_email', 'customer_phone', 'customer_billing_address',
                'customer_tax_number', 'customer_country', 'customer_state',
                'customer_city', 'customer_postal_code',
            ]);
        });
    }
};
