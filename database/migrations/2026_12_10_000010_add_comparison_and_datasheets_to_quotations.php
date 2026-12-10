<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Comparison table (A12, switched on per quotation) and datasheet pages after
 * the quotation (A14, one tick per item line). The datasheet page ids and the
 * category are copied from the item by the server when the line is saved.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotations', function (Blueprint $table) {
            $table->boolean('show_comparison')->default(false)->after('hide_images');
        });

        Schema::table('quotation_items', function (Blueprint $table) {
            $table->string('item_category', 80)->nullable()->after('item_version');
            $table->boolean('attach_datasheet')->default(false)->after('fixed_price');
            $table->json('datasheet')->nullable()->after('attach_datasheet');
        });
    }

    public function down(): void
    {
        Schema::table('quotation_items', function (Blueprint $table) {
            $table->dropColumn(['item_category', 'attach_datasheet', 'datasheet']);
        });

        Schema::table('quotations', function (Blueprint $table) {
            $table->dropColumn('show_comparison');
        });
    }
};
