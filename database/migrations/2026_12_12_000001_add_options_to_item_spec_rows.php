<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A spec can offer choices (laser power 6, 8, 10 kW): `options` holds them,
 * with `value` as the default. `follows` names another spec of the same item
 * whose choice this one goes along with (cutting thickness follows laser
 * power): it holds one value per option of that spec, in the same order.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('item_spec_rows', function (Blueprint $table): void {
            $table->json('options')->nullable()->after('unit');
            $table->string('follows', 120)->nullable()->after('options');
        });
    }

    public function down(): void
    {
        Schema::table('item_spec_rows', function (Blueprint $table): void {
            $table->dropColumn(['options', 'follows']);
        });
    }
};
