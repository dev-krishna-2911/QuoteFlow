<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Every email sent about a quotation (D-M): the approval request, the
 * approved and returned notices, and the email to the customer. The row is
 * written before sending and updated when the queued job finishes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('quotation_emails', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('department_id')->constrained()->cascadeOnDelete();
            $table->foreignId('quotation_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 30);
            $table->string('to_email');
            $table->string('to_name')->nullable();
            $table->string('subject', 200);
            $table->text('message')->nullable();
            $table->string('attachment', 10)->default('none');
            $table->foreignId('link_id')->nullable()->constrained('quotation_links')->nullOnDelete();
            $table->string('status', 10)->default('queued');
            $table->string('error', 500)->nullable();
            $table->foreignId('sent_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();

            $table->index(['quotation_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('quotation_emails');
    }
};
