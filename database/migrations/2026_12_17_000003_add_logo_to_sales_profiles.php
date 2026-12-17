<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sales_profiles', function (Blueprint $table): void {
            // The salesman's own quotation logo; null = department or platform logo.
            $table->unsignedBigInteger('logo_image_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('sales_profiles', function (Blueprint $table): void {
            $table->dropColumn('logo_image_id');
        });
    }
};
