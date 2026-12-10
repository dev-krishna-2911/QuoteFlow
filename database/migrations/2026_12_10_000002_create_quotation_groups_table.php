<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Additive: a group is a printed heading (e.g. "Phones") over several
     * priced lines, with a subtotal. Groups never change the grand total.
     */
    public function up(): void
    {
        if (! Schema::hasTable('quotation_groups')) {
            Schema::create('quotation_groups', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('quotation_id')->constrained('quotations')->cascadeOnDelete();
                $table->string('name', 120);
                $table->unsignedInteger('sort_order')->default(0);
                $table->timestamps();

                $table->index(['quotation_id', 'sort_order']);
            });
        }

        Schema::table('quotation_items', function (Blueprint $table): void {
            if (! Schema::hasColumn('quotation_items', 'group_id')) {
                $table->foreignId('group_id')->nullable()->after('line_type')
                    ->constrained('quotation_groups')->nullOnDelete();
            }
        });
    }

    public function down(): void
    {
        Schema::table('quotation_items', function (Blueprint $table): void {
            if (Schema::hasColumn('quotation_items', 'group_id')) {
                $table->dropForeign(['group_id']);
                $table->dropColumn('group_id');
            }
        });

        Schema::dropIfExists('quotation_groups');
    }
};
