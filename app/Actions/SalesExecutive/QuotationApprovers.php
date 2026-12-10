<?php

namespace App\Actions\SalesExecutive;

use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\Quotation;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * Who may approve a department's quotations (D3, D13): active users with an
 * active membership in the department who pass the approval permission check
 * of the shared authorization funnel. The quotation's creator and the person
 * submitting it are never offered.
 */
class QuotationApprovers
{
    public function __construct(private readonly SalesExecutiveContext $context) {}

    /**
     * @return list<User>
     */
    public function for(Department $department, Quotation $quotation, User $submitter): array
    {
        $candidates = User::query()
            ->where('status', User::STATUS_ACTIVE)
            ->whereHas('memberships', function (Builder $query) use ($department): void {
                $query->where('department_id', $department->id)
                    ->where('status', DepartmentMembership::STATUS_ACTIVE);
            })
            ->whereKeyNot(array_values(array_filter([$quotation->created_by, $submitter->id])))
            ->orderBy('name')
            ->limit(200)
            ->get(['id', 'name', 'email', 'status']);

        $approvers = [];
        foreach ($candidates as $candidate) {
            if ($this->context->canApprove($candidate, $department)) {
                $approvers[] = $candidate;
            }
        }

        return $approvers;
    }

    /**
     * The approver this user chose last time in this department, if any.
     */
    public function lastChosenBy(User $user, Department $department): ?int
    {
        $id = Quotation::query()
            ->where('department_id', $department->id)
            ->where('submitted_by', $user->id)
            ->whereNotNull('approver_id')
            ->latest('submitted_at')
            ->value('approver_id');

        return $id === null ? null : (int) $id;
    }

    /**
     * The department a user approves for: their Sales Executive department, or
     * the department they administer. Null when they have neither.
     */
    public function departmentOf(User $user, Request $request): ?Department
    {
        if ($user->hasSalesExecutiveRole()) {
            return $this->context->membership($request)->department;
        }

        return $user->departmentAdminDepartment();
    }
}
