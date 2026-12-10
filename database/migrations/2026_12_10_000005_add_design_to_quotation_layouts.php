<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * "Your own format": a layout can print the quotation on the department's
 * own letterhead. The page pictures are stored like photos (re-saved by the
 * server, private disk), marked as design pages so they may be larger.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotation_images', function (Blueprint $table): void {
            $table->string('purpose', 20)->default('photo')->after('department_id');
        });

        Schema::table('quotation_layouts', function (Blueprint $table): void {
            $table->json('design')->nullable()->after('options');
        });
    }

    public function down(): void
    {
        Schema::table('quotation_layouts', function (Blueprint $table): void {
            $table->dropColumn('design');
        });

        Schema::table('quotation_images', function (Blueprint $table): void {
            $table->dropColumn('purpose');
        });
    }
};
