<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Customers (P6): notes, and archive instead of delete. Archived customers
 * are hidden from search; old quotations keep their own copy.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table): void {
            $table->text('notes')->nullable();
            $table->timestamp('archived_at')->nullable();
            $table->index(['department_id', 'archived_at']);
        });
    }

    public function down(): void
    {
        Schema::table('customers', function (Blueprint $table): void {
            $table->dropIndex(['department_id', 'archived_at']);
            $table->dropColumn(['notes', 'archived_at']);
        });
    }
};
