<?php

namespace App\Console\Commands;

use App\Actions\SuperAdmin\RecordAuditLog;
use App\Actions\SuperAdmin\SuperAdminPermissions;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

use function Laravel\Prompts\password;
use function Laravel\Prompts\text;

class SuperAdminCreate extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'super-admin:create
                            {--name= : Administrator name}
                            {--email= : Administrator email}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Create or promote the first Super Admin using the existing users/roles tables.';

    public function handle(RecordAuditLog $recordAuditLog): int
    {
        $name = $this->option('name') ?? text(label: 'Administrator name', required: true);
        $email = $this->option('email') ?? text(label: 'Administrator email', required: true);

        $emailValidator = Validator::make(['email' => $email], ['email' => ['required', 'email', 'max:255']]);

        if ($emailValidator->fails()) {
            $this->error('Invalid email address: '.$email);

            return self::FAILURE;
        }

        $name = trim((string) $name);
        $email = mb_strtolower(trim((string) $email));

        if ($name === '') {
            $this->error('Administrator name is required.');

            return self::FAILURE;
        }

        return DB::transaction(function () use ($name, $email, $recordAuditLog): int {
            [$role, $permissions] = $this->ensureRoleAndPermissions();

            $existing = User::where('email', $email)->first();

            if ($existing !== null) {
                $user = $existing;

                if (! $user->isSuperAdmin() && ! $this->confirm("User {$email} exists. Promote to Super Admin?", false)) {
                    $this->warn('Aborted. No changes made.');

                    return self::FAILURE;
                }

                $user->forceFill(['status' => User::STATUS_ACTIVE, 'role_id' => $role->id])->save();
            } else {
                $secret = password(label: 'Password (input hidden; never logged)', required: true, validate: fn (string $value) => strlen($value) >= 8 ? null : 'Password must be at least 8 characters.');

                $user = User::create([
                    'name' => $name,
                    'email' => $email,
                    'password' => Hash::make($secret),
                    'status' => User::STATUS_ACTIVE,
                ]);
                $user->forceFill(['role_id' => $role->id])->save();

                // Clear the local secret reference immediately.
                $secret = null;
            }

            // Attach required Super Admin permissions to the role (idempotent).
            $role->permissions()->syncWithoutDetaching($permissions->pluck('id')->all());

            $recordAuditLog(
                'super_admin.created',
                $user,
                User::class,
                $user->id,
                null,
                'success',
                ['email' => $user->email, 'promoted_existing' => $existing !== null, 'name' => $user->name],
            );

            $this->info("Super Admin ready: {$user->name} <{$user->email}>");

            return self::SUCCESS;
        });
    }

    /**
     * @return array{0: Role, 1: Collection<int, Permission>}
     */
    private function ensureRoleAndPermissions(): array
    {
        $role = Role::firstOrCreate(
            ['slug' => Role::SUPER_ADMIN],
            ['name' => 'Super Admin', 'description' => 'Full platform access.', 'is_system' => true],
        );

        $permissionSlugs = SuperAdminPermissions::all();

        $permissions = collect($permissionSlugs)->map(fn (string $name, string $slug): Permission => Permission::firstOrCreate(
            ['slug' => $slug],
            ['name' => $name, 'description' => null],
        ))->values();

        return [$role, $permissions];
    }
}
