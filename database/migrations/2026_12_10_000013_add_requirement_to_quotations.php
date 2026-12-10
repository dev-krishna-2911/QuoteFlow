<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What the customer asked for (P3.12): the pasted or typed message, kept with
 * the quotation for the checklist. It is never printed.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotations', function (Blueprint $table) {
            $table->text('requirement_text')->nullable()->after('signature_on');
            $table->string('requirement_source', 20)->nullable()->after('requirement_text');
        });
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table) {
            $table->dropColumn(['requirement_text', 'requirement_source']);
        });
    }
};
