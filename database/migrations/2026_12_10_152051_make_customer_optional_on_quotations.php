<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A quotation may carry a customer typed on the form without that customer
 * being saved to Customers: the details live only in the quotation's
 * customer_* snapshot columns, and customer_id stays empty until someone
 * saves the customer on purpose.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            $table->foreignId('customer_id')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            $table->foreignId('customer_id')->nullable(false)->change();
        });
    }
};
