<?php

namespace App\Actions\Messages;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Models\DepartmentMessage;
use App\Models\User;
use Illuminate\Http\Request;

/**
 * Unread messages for the signed-in person: for a sales employee, what the
 * admins wrote to them; for a department admin, what the employees wrote.
 * Feeds the bell and the Messages menu badge. Never throws.
 */
class UnreadMessageCount
{
    public function __construct(private readonly SalesExecutiveContext $context) {}

    public function for(Request $request): int
    {
        $user = $request->user();

        if (! $user instanceof User) {
            return 0;
        }

        try {
            if ($user->hasSalesExecutiveRole()) {
                $department = $this->context->department($request);

                return DepartmentMessage::query()->unreadForEmployee($department->id, $user->id)->count();
            }

            $department = $user->departmentAdminDepartment();

            return $department === null ? 0 : DepartmentMessage::query()->unreadFromEmployees($department->id)->count();
        } catch (\Throwable) {
            return 0;
        }
    }
}
