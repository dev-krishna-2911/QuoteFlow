<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The salesman's quotation profile (newquotation.md P5): what customers see in
 * the "From" part, and the terms new quotations start with. Separate from the
 * login account; one per salesman per department.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sales_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('department_id')->constrained()->cascadeOnDelete();
            $table->string('display_name', 120)->nullable();
            $table->string('designation', 120)->nullable();
            $table->string('contact_email', 190)->nullable();
            $table->string('phone', 30)->nullable();
            $table->string('company_name', 160)->nullable();
            $table->string('company_address', 500)->nullable();
            $table->string('company_gst', 30)->nullable();
            $table->string('industry', 80)->nullable();
            $table->foreignId('signature_image_id')->nullable()->constrained('quotation_images')->nullOnDelete();
            $table->text('default_payment_terms')->nullable();
            $table->text('default_delivery_terms')->nullable();
            $table->text('default_warranty_terms')->nullable();
            $table->unsignedSmallInteger('default_validity_days')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'department_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sales_profiles');
    }
};
