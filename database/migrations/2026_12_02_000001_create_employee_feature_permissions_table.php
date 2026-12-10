<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Additive, SQLite-compatible employee-level feature overrides.
 * Reuses existing `users`, `departments`, `feature_entitlements`, `audit_logs`.
 * One employee override per (user_id, feature_key). Nothing is dropped.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('employee_feature_permissions')) {
            return;
        }

        Schema::create('employee_feature_permissions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('department_id')->nullable()->constrained('departments')->nullOnDelete();
            $table->string('feature_key');
            $table->boolean('enabled')->default(true);
            $table->foreignId('changed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('changed_at')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'feature_key']);
            $table->index(['department_id']);
            $table->index(['feature_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('employee_feature_permissions');
    }
};
