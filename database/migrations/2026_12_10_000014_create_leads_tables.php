<?php

use App\Actions\SalesExecutive\SalesExecutivePermissions;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Leads (P9): every saved customer requirement, department-wide, with its
 * activity timeline; quotations made from a lead keep its id. Also the
 * date a quotation was first sent, and the two lead permissions for the
 * Sales Executive role (additive; existing rows are never changed).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('leads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('department_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->text('requirement');
            $table->string('source', 20);
            $table->string('status', 20)->default('new');
            $table->string('priority', 10)->default('normal');
            $table->string('lost_reason', 300)->nullable();
            $table->date('next_follow_up_at')->nullable();
            $table->string('follow_up_note', 500)->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();

            $table->index(['department_id', 'status']);
            $table->index(['department_id', 'next_follow_up_at']);
        });

        Schema::create('lead_activities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lead_id')->constrained()->cascadeOnDelete();
            $table->string('type', 20);
            $table->string('body', 1000);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('created_at')->nullable();

            $table->index(['lead_id', 'created_at']);
        });

        Schema::table('quotations', function (Blueprint $table) {
            $table->foreignId('lead_id')->nullable()->after('customer_id')->constrained('leads')->nullOnDelete();
            $table->timestamp('sent_at')->nullable()->after('approved_at');
        });

        $now = now();
        $roleId = DB::table('roles')->where('slug', 'sales-executive')->value('id');
        foreach ([SalesExecutivePermissions::LEADS_VIEW, SalesExecutivePermissions::LEADS_MANAGE] as $slug) {
            DB::table('permissions')->updateOrInsert(
                ['slug' => $slug],
                ['name' => SalesExecutivePermissions::all()[$slug], 'updated_at' => $now, 'created_at' => $now],
            );
            $permissionId = DB::table('permissions')->where('slug', $slug)->value('id');
            if ($roleId !== null && $permissionId !== null) {
                DB::table('role_permission')->insertOrIgnore(['role_id' => $roleId, 'permission_id' => $permissionId]);
            }
        }
    }

    public function down(): void
    {
        Schema::table('quotations', function (Blueprint $table) {
            $table->dropConstrainedForeignId('lead_id');
            $table->dropColumn('sent_at');
        });
        Schema::dropIfExists('lead_activities');
        Schema::dropIfExists('leads');

        $ids = DB::table('permissions')->whereIn('slug', [SalesExecutivePermissions::LEADS_VIEW, SalesExecutivePermissions::LEADS_MANAGE])->pluck('id')->all();
        DB::table('role_permission')->whereIn('permission_id', $ids)->delete();
        DB::table('permissions')->whereIn('id', $ids)->delete();
    }
};
