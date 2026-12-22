<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * How the GST is shown on a quotation: null keeps one "Tax" line (as
     * before), "intra" shows CGST + SGST (same state), "inter" shows IGST
     * (another state). Only the display changes: the tax amount is the same.
     */
    public function up(): void
    {
        Schema::table('quotations', function (Blueprint $table) {
            if (! Schema::hasColumn('quotations', 'gst_split')) {
                $table->string('gst_split', 10)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table) {
            if (Schema::hasColumn('quotations', 'gst_split')) {
                $table->dropColumn('gst_split');
            }
        });
    }
};
