<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Laravel\Fortify\Contracts\PasskeyUser;
use Laravel\Fortify\PasskeyAuthenticatable;

/**
 * @property int $id
 * @property string $name
 * @property string $email
 * @property Carbon|null $email_verified_at
 * @property string $password
 * @property string $status
 * @property int|null $role_id
 * @property string|null $two_factor_secret
 * @property string|null $two_factor_recovery_codes
 * @property Carbon|null $two_factor_confirmed_at
 * @property string|null $remember_token
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['name', 'email', 'password', 'status'])]
#[Hidden(['password', 'two_factor_secret', 'two_factor_recovery_codes', 'remember_token'])]
class User extends Authenticatable implements PasskeyUser
{
    public const STATUS_ACTIVE = 'active';

    public const STATUS_INACTIVE = 'inactive';

    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable, PasskeyAuthenticatable;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
        ];
    }

    /**
     * The user's global platform role (e.g. Super Admin). Department-level
     * roles live on department memberships.
     *
     * @return BelongsTo<Role, $this>
     */
    public function role(): BelongsTo
    {
        return $this->belongsTo(Role::class, 'role_id');
    }

    /**
     * @return HasMany<DepartmentMembership, $this>
     */
    public function memberships(): HasMany
    {
        return $this->hasMany(DepartmentMembership::class);
    }

    /**
     * @return BelongsToMany<Department, $this>
     */
    public function departments(): BelongsToMany
    {
        return $this->belongsToMany(Department::class, 'department_memberships')
            ->wherePivot('status', DepartmentMembership::STATUS_ACTIVE)
            ->withPivot(['role_id', 'status'])
            ->withTimestamps();
    }

    /**
     * @return HasMany<AuditLog, $this>
     */
    public function auditLogs(): HasMany
    {
        return $this->hasMany(AuditLog::class, 'actor_id');
    }

    public function isActive(): bool
    {
        return $this->status === self::STATUS_ACTIVE;
    }

    public function isSuperAdmin(): bool
    {
        return $this->isActive()
            && $this->role !== null
            && $this->role->slug === Role::SUPER_ADMIN;
    }

    public function hasPermission(string $permissionSlug): bool
    {
        if (! $this->isActive()) {
            return false;
        }

        if ($this->isSuperAdmin()) {
            return true;
        }

        return $this->role !== null && $this->role->hasPermission($permissionSlug);
    }

    public function hasDepartmentPermission(Department $department, string $permissionSlug): bool
    {
        if (! $this->isActive()) {
            return false;
        }

        if ($this->isSuperAdmin()) {
            return true;
        }

        if (! $department->isActive()) {
            return false;
        }

        $membership = $this->memberships()
            ->where('department_id', $department->id)
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->first();

        if ($membership === null || $membership->role === null) {
            return false;
        }

        return $membership->role->hasPermission($permissionSlug);
    }

    /** Active Sales Executive (global role OR active membership with that role). */
    public function hasSalesExecutiveRole(): bool
    {
        if (! $this->isActive()) {
            return false;
        }

        if ($this->role?->slug === Role::SALES_EXECUTIVE) {
            return true;
        }

        return $this->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->whereHas('role', fn ($query) => $query->where('slug', Role::SALES_EXECUTIVE))
            ->exists();
    }

    public function isLastActiveSuperAdmin(): bool
    {
        if (! $this->isSuperAdmin()) {
            return false;
        }

        $superAdminRoleId = $this->role?->id;

        return self::query()
            ->where('status', self::STATUS_ACTIVE)
            ->where('role_id', $superAdminRoleId)
            ->count() <= 1;
    }

    public function hasDepartmentAdminRole(): bool
    {
        if (! $this->isActive()) {
            return false;
        }

        return $this->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->whereHas('role', fn ($query) => $query->where('slug', Role::DEPARTMENT_ADMIN))
            ->exists();
    }

    public function activeDepartmentAdminMembership(): ?DepartmentMembership
    {
        return $this->memberships()
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->whereHas('role', fn ($query) => $query->where('slug', Role::DEPARTMENT_ADMIN))
            ->whereHas('department', fn ($query) => $query->where('status', Department::STATUS_ACTIVE))
            ->with('department')
            ->first();
    }

    public function departmentAdminDepartment(): ?Department
    {
        return $this->activeDepartmentAdminMembership()?->department;
    }

    public function isDepartmentAdmin(Department $department): bool
    {
        if (! $this->isActive()) {
            return false;
        }

        return $this->memberships()
            ->where('department_id', $department->id)
            ->where('status', DepartmentMembership::STATUS_ACTIVE)
            ->whereHas('role', fn ($query) => $query->where('slug', Role::DEPARTMENT_ADMIN))
            ->exists();
    }
}
