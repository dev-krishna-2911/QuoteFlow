<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // Additive, nullable. `created_by` = user id of the authorized admin who
        // created this membership (e.g. a Department Admin adding an employee).
        // No FK constraint added to existing SQLite table; preserve history.
        Schema::table('department_memberships', function (Blueprint $table) {
            $table->unsignedBigInteger('created_by')->nullable();
            $table->index('created_by');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('department_memberships', function (Blueprint $table) {
            $table->dropIndex(['created_by']);
            $table->dropColumn('created_by');
        });
    }
};
