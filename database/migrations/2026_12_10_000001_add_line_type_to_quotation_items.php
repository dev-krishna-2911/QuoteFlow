<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Additive: a quotation line is either a catalog line (price, tax and
     * discount cap come from the department catalog) or a custom line typed
     * by the sales executive. Existing rows are all catalog lines.
     */
    public function up(): void
    {
        Schema::table('quotation_items', function (Blueprint $table): void {
            if (! Schema::hasColumn('quotation_items', 'line_type')) {
                $table->string('line_type', 16)->default('catalog')->after('product_id');
            }
        });
    }

    public function down(): void
    {
        Schema::table('quotation_items', function (Blueprint $table): void {
            if (Schema::hasColumn('quotation_items', 'line_type')) {
                $table->dropColumn('line_type');
            }
        });
    }
};
