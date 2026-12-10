<?php

namespace App\Console\Commands;

use App\Models\Role;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class CreateSuperAdmin extends Command
{
    protected $signature = 'super-admin:create';

    protected $description = 'Create or assign the first Super Admin account';

    public function handle(): int
    {
        $name = $this->ask('Enter Super Admin name');
        $email = strtolower(trim($this->ask('Enter Super Admin email')));
        $password = $this->secret('Enter Super Admin password');

        if (! $name || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->error('Please enter a valid name and email.');

            return self::FAILURE;
        }

        if (! $password || strlen($password) < 8) {
            $this->error('Password must be at least 8 characters.');

            return self::FAILURE;
        }

        $role = Role::where('slug', Role::SUPER_ADMIN)->first();

        if (! $role) {
            $this->error('Super Admin role not found. Run the seeder first.');

            return self::FAILURE;
        }

        DB::transaction(function () use ($name, $email, $password, $role) {

            $user = User::where('email', $email)->first();

            if (! $user) {
                $user = new User;

                $user->name = $name;
                $user->email = $email;
                $user->password = Hash::make($password);

                // Add other required user fields
                // according to your actual users table.

                $user->save();
            }

            // Assign Super Admin role via the global role_id (single platform role).
            $user->forceFill(['role_id' => $role->id])->save();

            // Do not overwrite an existing user's password.
        });

        $this->info('Super Admin role assigned successfully.');
        $this->info('Email: '.$email);

        return self::SUCCESS;
    }
}
