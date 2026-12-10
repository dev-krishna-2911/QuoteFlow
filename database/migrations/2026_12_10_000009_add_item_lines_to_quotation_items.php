<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Items on quotations (add item.md section 7). A library item becomes a main
 * line with its own copy of the spec table, plus sub-lines under it:
 * included supply (no price, never in the total) and optional extras
 * (priced; only chosen ones count).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotation_items', function (Blueprint $table) {
            $table->foreignId('item_id')->nullable()->after('product_id')->constrained('items')->nullOnDelete();
            $table->unsignedInteger('item_version')->nullable()->after('item_id');
            $table->string('line_role', 12)->default('main')->after('line_type');
            $table->foreignId('parent_id')->nullable()->after('line_role')->constrained('quotation_items')->cascadeOnDelete();
            $table->boolean('is_chosen')->default(true)->after('parent_id');
            $table->boolean('follows_main')->default(true)->after('is_chosen');
            $table->unsignedInteger('per_main')->nullable()->after('follows_main');
            $table->string('sub_label', 20)->nullable()->after('per_main');
            $table->string('note', 255)->nullable()->after('sub_label');
            $table->boolean('fixed_price')->default(false)->after('note');
            $table->json('spec_rows')->nullable()->after('specifications');
            $table->json('spec_standard')->nullable()->after('spec_rows');
            $table->unsignedSmallInteger('spec_changes')->default(0)->after('spec_standard');
        });
    }

    public function down(): void
    {
        Schema::table('quotation_items', function (Blueprint $table) {
            $table->dropConstrainedForeignId('parent_id');
            $table->dropConstrainedForeignId('item_id');
            $table->dropColumn(['item_version', 'line_role', 'is_chosen', 'follows_main', 'per_main', 'sub_label', 'note', 'fixed_price', 'spec_rows', 'spec_standard', 'spec_changes']);
        });
    }
};
