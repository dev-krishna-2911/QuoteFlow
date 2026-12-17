<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * A message between an employee and the admins of their department.
 *
 * @property int $id
 * @property int $department_id
 * @property int $employee_id
 * @property int $sender_id
 * @property string $body
 * @property Carbon|null $read_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['department_id', 'employee_id', 'sender_id', 'body', 'read_at'])]
class DepartmentMessage extends Model
{
    public const MAX_BODY = 2000;

    protected function casts(): array
    {
        return ['read_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sender_id');
    }

    /**
     * Unread messages an employee wrote to the admins.
     *
     * @param  Builder<DepartmentMessage>  $query
     */
    public function scopeUnreadFromEmployees(Builder $query, int $departmentId): void
    {
        $query->where('department_id', $departmentId)->whereColumn('sender_id', 'employee_id')->whereNull('read_at');
    }

    /**
     * Unread messages the admins wrote to one employee.
     *
     * @param  Builder<DepartmentMessage>  $query
     */
    public function scopeUnreadForEmployee(Builder $query, int $departmentId, int $employeeId): void
    {
        $query->where('department_id', $departmentId)->where('employee_id', $employeeId)->where('sender_id', '!=', $employeeId)->whereNull('read_at');
    }
}
