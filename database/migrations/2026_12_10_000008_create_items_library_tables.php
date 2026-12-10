<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Items library (P7, add item.md): the department's own products and
 * services with a spec table and sub-products, plus spec templates and the
 * shared spec fields with their values. The seeded `products` catalog stays
 * read-only; items are a separate, editable table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('department_id')->constrained()->cascadeOnDelete();
            $table->string('name', 150);
            $table->string('code', 60)->nullable();
            $table->string('category', 80)->nullable();
            $table->string('item_type', 20)->default('product');
            $table->string('unit', 20)->nullable();
            $table->decimal('price', 12, 2)->default(0);
            $table->decimal('tax_rate', 5, 2)->default(0);
            $table->string('hsn', 20)->nullable();
            $table->text('description')->nullable();
            $table->string('keywords', 500)->nullable();
            $table->boolean('fixed_price')->default(false);
            $table->decimal('max_discount_percent', 5, 2)->nullable();
            $table->foreignId('image_id')->nullable()->constrained('quotation_images')->nullOnDelete();
            $table->json('datasheet')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->unsignedBigInteger('family_id')->nullable()->index();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
            // Delete keeps the row for Undo; a deleted sub-product reads as a typed line.
            $table->softDeletes();

            $table->index(['department_id', 'archived_at']);
            $table->index(['department_id', 'category']);
        });

        Schema::create('item_spec_rows', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('item_id')->constrained()->cascadeOnDelete();
            $table->string('section', 80)->nullable();
            $table->string('name', 120);
            $table->string('value', 255)->nullable();
            $table->string('unit', 30)->nullable();
            $table->string('note', 255)->nullable();
            $table->boolean('is_key')->default(false);
            $table->boolean('is_printed')->default(true);
            $table->unsignedSmallInteger('sort_order')->default(0);
        });

        Schema::create('item_sub_products', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('item_id')->constrained()->cascadeOnDelete();
            $table->foreignId('child_item_id')->nullable()->constrained('items')->nullOnDelete();
            $table->foreignId('product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->string('name', 150);
            $table->string('role', 10)->default('included');
            $table->string('label', 20)->default('accessory');
            $table->unsignedInteger('quantity')->default(1);
            $table->boolean('follows_main')->default(true);
            $table->boolean('default_on')->default(false);
            $table->decimal('price', 12, 2)->default(0);
            $table->decimal('tax_rate', 5, 2)->default(0);
            $table->string('unit', 20)->nullable();
            $table->string('note', 255)->nullable();
            $table->unsignedSmallInteger('sort_order')->default(0);
        });

        Schema::create('spec_templates', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('department_id')->constrained()->cascadeOnDelete();
            $table->string('name', 80);
            $table->string('category', 80)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['department_id', 'category']);
        });

        Schema::create('spec_template_rows', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('spec_template_id')->constrained()->cascadeOnDelete();
            $table->string('section', 80)->nullable();
            $table->string('name', 120);
            $table->string('unit', 30)->nullable();
            $table->boolean('is_key')->default(false);
            $table->unsignedSmallInteger('sort_order')->default(0);
        });

        Schema::create('spec_fields', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('department_id')->constrained()->cascadeOnDelete();
            $table->string('name', 80);
            $table->string('type', 10)->default('text');
            $table->string('unit', 30)->nullable();
            $table->string('keywords', 255)->nullable();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();

            $table->index(['department_id', 'archived_at']);
        });

        Schema::create('spec_field_values', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('spec_field_id')->constrained()->cascadeOnDelete();
            $table->string('value', 120);
            $table->string('keywords', 255)->nullable();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('spec_field_values');
        Schema::dropIfExists('spec_fields');
        Schema::dropIfExists('spec_template_rows');
        Schema::dropIfExists('spec_templates');
        Schema::dropIfExists('item_sub_products');
        Schema::dropIfExists('item_spec_rows');
        Schema::dropIfExists('items');
    }
};
