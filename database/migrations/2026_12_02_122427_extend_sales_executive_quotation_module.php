<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Additive quotation enhancements only. Existing rows are preserved and all
     * new nullable/defaulted columns remain backwards compatible.
     */
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table): void {
            if (! Schema::hasColumn('customers', 'contact_person')) {
                $table->string('contact_person')->nullable()->after('company');
            }

            if (! Schema::hasColumn('customers', 'billing_address')) {
                $table->text('billing_address')->nullable()->after('contact_person');
            }

            if (! Schema::hasColumn('customers', 'tax_number')) {
                $table->string('tax_number', 64)->nullable()->after('billing_address');
            }

            if (! Schema::hasColumn('customers', 'country')) {
                $table->string('country', 100)->nullable()->after('tax_number');
            }

            if (! Schema::hasColumn('customers', 'state')) {
                $table->string('state', 100)->nullable()->after('country');
            }

            if (! Schema::hasColumn('customers', 'city')) {
                $table->string('city', 100)->nullable()->after('state');
            }

            if (! Schema::hasColumn('customers', 'postal_code')) {
                $table->string('postal_code', 32)->nullable()->after('city');
            }
        });

        Schema::table('products', function (Blueprint $table): void {
            if (! Schema::hasColumn('products', 'category')) {
                $table->string('category', 120)->nullable()->after('description');
            }

            if (! Schema::hasColumn('products', 'specifications')) {
                $table->text('specifications')->nullable()->after('category');
            }

            if (! Schema::hasColumn('products', 'currency')) {
                $table->string('currency', 8)->default('USD')->after('unit_price');
            }

            if (! Schema::hasColumn('products', 'unit')) {
                $table->string('unit', 40)->nullable()->after('currency');
            }

            if (! Schema::hasColumn('products', 'max_discount_percent')) {
                $table->decimal('max_discount_percent', 5, 2)->default(25)->after('tax_rate');
            }
        });

        Schema::table('quotations', function (Blueprint $table): void {
            if (! Schema::hasColumn('quotations', 'title')) {
                $table->string('title')->nullable()->after('quotation_number');
            }

            if (! Schema::hasColumn('quotations', 'assigned_to')) {
                $table->foreignId('assigned_to')->nullable()->after('created_by')->constrained('users')->nullOnDelete();
            }

            if (! Schema::hasColumn('quotations', 'currency')) {
                $table->string('currency', 8)->default('USD')->after('assigned_to');
            }

            if (! Schema::hasColumn('quotations', 'additional_charges_total')) {
                $table->decimal('additional_charges_total', 12, 2)->default(0)->after('discount_total');
            }

            if (! Schema::hasColumn('quotations', 'additional_tax_total')) {
                $table->decimal('additional_tax_total', 12, 2)->default(0)->after('additional_charges_total');
            }

            if (! Schema::hasColumn('quotations', 'payment_terms')) {
                $table->text('payment_terms')->nullable()->after('terms');
            }

            if (! Schema::hasColumn('quotations', 'delivery_terms')) {
                $table->text('delivery_terms')->nullable()->after('payment_terms');
            }

            if (! Schema::hasColumn('quotations', 'warranty_terms')) {
                $table->text('warranty_terms')->nullable()->after('delivery_terms');
            }
        });

        Schema::table('quotation_items', function (Blueprint $table): void {
            if (! Schema::hasColumn('quotation_items', 'description')) {
                $table->text('description')->nullable()->after('sku');
            }

            if (! Schema::hasColumn('quotation_items', 'specifications')) {
                $table->text('specifications')->nullable()->after('description');
            }

            if (! Schema::hasColumn('quotation_items', 'currency')) {
                $table->string('currency', 8)->default('USD')->after('specifications');
            }

            if (! Schema::hasColumn('quotation_items', 'unit')) {
                $table->string('unit', 40)->nullable()->after('currency');
            }
        });

        if (! Schema::hasTable('quotation_additional_charges')) {
            Schema::create('quotation_additional_charges', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('quotation_id')->constrained('quotations')->cascadeOnDelete();
                $table->foreignId('department_id')->constrained('departments')->cascadeOnDelete();
                $table->string('name');
                $table->text('description')->nullable();
                $table->decimal('amount', 12, 2)->default(0);
                $table->string('tax_treatment', 24)->default('non_taxable');
                $table->decimal('tax_rate', 5, 2)->default(0);
                $table->decimal('line_tax', 12, 2)->default(0);
                $table->unsignedInteger('sort_order')->default(0);
                $table->timestamps();

                $table->index(['quotation_id']);
                $table->index(['department_id']);
            });
        }

        if (! Schema::hasTable('quotation_view_logs')) {
            Schema::create('quotation_view_logs', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('quotation_id')->constrained('quotations')->cascadeOnDelete();
                $table->foreignId('quotation_link_id')->nullable()->constrained('quotation_links')->nullOnDelete();
                $table->foreignId('department_id')->constrained('departments')->cascadeOnDelete();
                $table->string('action', 40);
                $table->string('ip_address', 45)->nullable();
                $table->text('user_agent')->nullable();
                $table->timestamp('created_at')->nullable();

                $table->index(['quotation_id', 'action']);
                $table->index(['department_id']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('quotation_view_logs');
        Schema::dropIfExists('quotation_additional_charges');

        Schema::table('quotation_items', function (Blueprint $table): void {
            $table->dropColumn(['description', 'specifications', 'currency', 'unit']);
        });

        Schema::table('quotations', function (Blueprint $table): void {
            $table->dropForeign(['assigned_to']);
            $table->dropColumn([
                'title', 'assigned_to', 'currency', 'additional_charges_total',
                'additional_tax_total', 'payment_terms', 'delivery_terms',
                'warranty_terms',
            ]);
        });

        Schema::table('products', function (Blueprint $table): void {
            $table->dropColumn(['category', 'specifications', 'currency', 'unit', 'max_discount_percent']);
        });

        Schema::table('customers', function (Blueprint $table): void {
            $table->dropColumn([
                'contact_person', 'billing_address', 'tax_number', 'country',
                'state', 'city', 'postal_code',
            ]);
        });
    }
};
