<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Layouts decide how a quotation prints: heading, colour, the sections and
 * their order, and the item table columns. They are shared by a department.
 * Each quotation keeps a snapshot, so editing a layout never changes a saved
 * quotation.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('quotation_layouts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('department_id')->constrained()->cascadeOnDelete();
            $table->string('title', 80);
            $table->string('heading', 40);
            $table->string('accent_color', 7);
            $table->json('sections');
            $table->json('columns');
            $table->json('options');
            $table->boolean('is_default')->default(false);
            $table->unsignedInteger('version')->default(1);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();

            $table->index(['department_id', 'archived_at']);
        });

        Schema::table('quotations', function (Blueprint $table): void {
            $table->foreignId('layout_id')->nullable()->after('hide_images')
                ->constrained('quotation_layouts')->nullOnDelete();
            $table->json('layout_snapshot')->nullable()->after('layout_id');
        });
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('layout_id');
            $table->dropColumn('layout_snapshot');
        });

        Schema::dropIfExists('quotation_layouts');
    }
};
