<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('items', function (Blueprint $table): void {
            $table->decimal('min_price', 12, 2)->nullable();
            $table->decimal('max_price', 12, 2)->nullable();
        });

        Schema::table('item_spec_rows', function (Blueprint $table): void {
            $table->json('option_min_prices')->nullable();
            $table->json('option_max_prices')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('items', function (Blueprint $table): void {
            $table->dropColumn(['min_price', 'max_price']);
        });

        Schema::table('item_spec_rows', function (Blueprint $table): void {
            $table->dropColumn(['option_min_prices', 'option_max_prices']);
        });
    }
};
