<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * One conversation per employee with the admins of their department.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('department_messages', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('department_id')->constrained()->cascadeOnDelete();
            $table->foreignId('employee_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('sender_id')->constrained('users')->cascadeOnDelete();
            $table->text('body');
            // Set when the other side opens the conversation.
            $table->timestamp('read_at')->nullable();
            $table->timestamps();
            $table->index(['department_id', 'employee_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('department_messages');
    }
};
