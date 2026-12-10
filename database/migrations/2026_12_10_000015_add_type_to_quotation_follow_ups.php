<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Follow-ups (P10, decision D-E: the quotation table is extended, not
 * duplicated): the kind of contact planned and when it was done.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotation_follow_ups', function (Blueprint $table) {
            $table->string('type', 20)->default('call')->after('note');
            $table->timestamp('completed_at')->nullable()->after('status');
        });
    }

    public function down(): void
    {
        Schema::table('quotation_follow_ups', function (Blueprint $table) {
            $table->dropColumn(['type', 'completed_at']);
        });
    }
};
