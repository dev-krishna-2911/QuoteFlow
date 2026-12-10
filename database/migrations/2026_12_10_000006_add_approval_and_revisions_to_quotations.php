<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Phase 4, step 9: who a quotation was sent to for approval, who decided,
 * the comment when it was returned, and revisions of a sent quotation.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            $table->foreignId('approver_id')->nullable()->after('layout_snapshot')
                ->constrained('users')->nullOnDelete();
            $table->foreignId('submitted_by')->nullable()->after('approver_id')
                ->constrained('users')->nullOnDelete();
            $table->timestamp('submitted_at')->nullable()->after('submitted_by');
            $table->text('submit_message')->nullable()->after('submitted_at');
            $table->foreignId('approved_by')->nullable()->after('submit_message')
                ->constrained('users')->nullOnDelete();
            $table->foreignId('returned_by')->nullable()->after('approved_by')
                ->constrained('users')->nullOnDelete();
            $table->timestamp('returned_at')->nullable()->after('returned_by');
            $table->text('return_comment')->nullable()->after('returned_at');
            $table->foreignId('revision_of')->nullable()->after('return_comment')
                ->constrained('quotations')->nullOnDelete();
            $table->unsignedSmallInteger('revision')->default(0)->after('revision_of');

            $table->index(['department_id', 'status', 'approver_id']);
        });
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table): void {
            $table->dropIndex(['department_id', 'status', 'approver_id']);
            $table->dropConstrainedForeignId('revision_of');
            $table->dropConstrainedForeignId('returned_by');
            $table->dropConstrainedForeignId('approved_by');
            $table->dropConstrainedForeignId('submitted_by');
            $table->dropConstrainedForeignId('approver_id');
            $table->dropColumn(['submitted_at', 'submit_message', 'returned_at', 'return_comment', 'revision']);
        });
    }
};
