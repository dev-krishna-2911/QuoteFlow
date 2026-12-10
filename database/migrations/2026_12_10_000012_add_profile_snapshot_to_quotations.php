<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Each quotation keeps a copy of the salesman's quotation profile (P5, "From"
 * part) taken when it was made, so editing the profile later never changes a
 * quotation already made; plus the per-quotation "Print signature" switch.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotations', function (Blueprint $table) {
            $table->json('profile_snapshot')->nullable()->after('layout_snapshot');
            $table->boolean('signature_on')->default(true)->after('profile_snapshot');
        });
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table) {
            $table->dropColumn(['profile_snapshot', 'signature_on']);
        });
    }
};
