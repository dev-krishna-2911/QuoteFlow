<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Edit manually (E4, decisions D-K and D-L): what the salesman typed on the
 * page, kept as plain text runs (bold, italic and underline marks only),
 * never as HTML.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            $table->json('manual_edits')->nullable();
            $table->timestamp('manual_edited_at')->nullable();
            $table->foreignId('manual_edited_by')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('manual_edited_by');
            $table->dropColumn(['manual_edits', 'manual_edited_at']);
        });
    }
};
