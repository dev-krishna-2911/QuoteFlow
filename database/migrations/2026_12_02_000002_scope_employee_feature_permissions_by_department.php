<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Scope employee-level feature overrides to a department.
 *
 * The original table allowed only one row per (user, feature). A user can hold
 * active memberships in more than one department, so revoking a feature in one
 * department must not revoke it in another. Existing rows are preserved; rows
 * with a NULL department_id remain a global fallback for legacy data.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('employee_feature_permissions')) {
            return;
        }

        Schema::table('employee_feature_permissions', function (Blueprint $table): void {
            $table->dropUnique(['user_id', 'feature_key']);
            $table->unique(['user_id', 'department_id', 'feature_key']);
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('employee_feature_permissions')) {
            return;
        }

        Schema::table('employee_feature_permissions', function (Blueprint $table): void {
            $table->dropUnique(['user_id', 'department_id', 'feature_key']);
            $table->unique(['user_id', 'feature_key']);
        });
    }
};
