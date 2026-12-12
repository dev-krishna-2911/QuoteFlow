<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A spec with choices can price them: `option_prices` holds one amount per
 * entry of `options`, in the same order. The unit price of a line is the
 * item's own price plus the price of each choice picked.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('item_spec_rows', function (Blueprint $table): void {
            $table->json('option_prices')->nullable()->after('options');
        });
    }

    public function down(): void
    {
        Schema::table('item_spec_rows', function (Blueprint $table): void {
            $table->dropColumn('option_prices');
        });
    }
};
