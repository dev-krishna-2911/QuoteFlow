<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Additive: pictures on quotation lines and groups. A picture is uploaded
     * once (re-saved by the server as PNG on the private disk) and referenced
     * by id, so saving, editing and duplicating never copy or rewrite files.
     * `hide_images` hides every picture on a quotation without deleting any.
     */
    public function up(): void
    {
        if (! Schema::hasTable('quotation_images')) {
            Schema::create('quotation_images', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('department_id')->constrained('departments')->cascadeOnDelete();
                $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
                $table->string('path');
                $table->unsignedSmallInteger('width');
                $table->unsignedSmallInteger('height');
                $table->unsignedInteger('size');
                $table->timestamps();

                $table->index('department_id');
            });
        }

        Schema::table('quotation_items', function (Blueprint $table): void {
            if (! Schema::hasColumn('quotation_items', 'image_id')) {
                $table->foreignId('image_id')->nullable()->after('group_id')
                    ->constrained('quotation_images')->nullOnDelete();
            }
        });

        Schema::table('quotation_groups', function (Blueprint $table): void {
            if (! Schema::hasColumn('quotation_groups', 'image_id')) {
                $table->foreignId('image_id')->nullable()->after('sort_order')
                    ->constrained('quotation_images')->nullOnDelete();
            }
        });

        Schema::table('quotations', function (Blueprint $table): void {
            if (! Schema::hasColumn('quotations', 'hide_images')) {
                $table->boolean('hide_images')->default(false);
            }
        });
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            if (Schema::hasColumn('quotations', 'hide_images')) {
                $table->dropColumn('hide_images');
            }
        });

        foreach (['quotation_groups', 'quotation_items'] as $tableName) {
            Schema::table($tableName, function (Blueprint $table) use ($tableName): void {
                if (Schema::hasColumn($tableName, 'image_id')) {
                    $table->dropForeign(['image_id']);
                    $table->dropColumn('image_id');
                }
            });
        }

        Schema::dropIfExists('quotation_images');
    }
};
