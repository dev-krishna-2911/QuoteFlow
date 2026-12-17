<?php

namespace App\Http\Controllers\DepartmentAdmin;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Models\Department;
use App\Models\DepartmentMembership;
use App\Models\DepartmentMessage;
use App\Models\Quotation;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** The department admins' shared inbox: one conversation per sales employee. */
class DepartmentMessageController extends DepartmentAdminController
{
    public function index(Request $request): Response
    {
        $department = $this->assignedDepartment($request);
        $employees = $this->salesTeam($department);
        $selected = $employees->firstWhere('id', $request->integer('employee'));

        if ($selected !== null) {
            DepartmentMessage::query()->unreadFromEmployees($department->id)
                ->where('employee_id', $selected->id)
                ->update(['read_at' => now()]);
        }

        $unread = DepartmentMessage::query()->unreadFromEmployees($department->id)
            ->selectRaw('employee_id, count(*) as total')->groupBy('employee_id')->pluck('total', 'employee_id');
        $last = DepartmentMessage::query()
            ->whereIn('id', DepartmentMessage::query()->where('department_id', $department->id)->selectRaw('max(id)')->groupBy('employee_id'))
            ->get()->keyBy('employee_id');

        return Inertia::render('department-admin/messages', [
            'department' => $this->departmentPayload($department),
            'approvals' => $this->approvalRequests($request, $department),
            'people' => $employees->map(fn (User $user): array => [
                'id' => $user->id,
                'name' => $user->name,
                'unread' => (int) ($unread[$user->id] ?? 0),
                'preview' => $last->get($user->id)?->body,
                'lastId' => $last->get($user->id)->id ?? 0,
            ])->sortByDesc('lastId')->values()->all(),
            'selected' => $selected === null ? null : ['id' => $selected->id, 'name' => $selected->name],
            'messages' => $selected === null ? [] : $this->conversation($department, $selected->id, $request->user()),
        ]);
    }

    /**
     * Quotations waiting for a decision, with the note sent along. Empty for an
     * admin without the approval permission; Approve and Reject post to the
     * shared approval routes, which check it again.
     *
     * @return list<array<string, mixed>>
     */
    private function approvalRequests(Request $request, Department $department): array
    {
        $user = $request->user();

        if ($user === null || ! $department->isActive() || ! app(SalesExecutiveContext::class)->canApprove($user, $department)) {
            return [];
        }

        $rows = Quotation::query()
            ->where('department_id', $department->id)
            ->where('status', Quotation::STATUS_PENDING_APPROVAL)
            ->with(['creator:id,name', 'submitter:id,name'])
            ->orderByRaw('approver_id = ? desc', [$user->id])
            ->orderBy('submitted_at')
            ->limit(50)
            ->get()
            ->map(fn (Quotation $quotation): array => [
                'id' => $quotation->id,
                'number' => $quotation->quotation_number,
                'customer' => $quotation->customer_company ?: $quotation->customer_name,
                'requested_by' => $quotation->submitter->name ?? $quotation->creator?->name,
                'message' => $quotation->submit_message,
                'own' => $quotation->isOwnedBy($user->id),
                'total' => round((float) $quotation->total, 2),
                'currency' => $quotation->currency ?: 'USD',
                'submitted_at' => $quotation->submitted_at?->toIso8601String(),
            ])->all();

        return array_values($rows);
    }

    public function store(Request $request, User $employee): RedirectResponse
    {
        $department = $this->assignedDepartment($request);
        abort_unless($this->salesTeam($department)->contains('id', $employee->id), 404);

        $this->send($department, $employee->id, $request->user(), $this->body($request));

        return back();
    }

    /** One copy in every employee's conversation, so each can reply on their own. */
    public function broadcast(Request $request): RedirectResponse
    {
        $department = $this->assignedDepartment($request);
        $body = $this->body($request);
        $employees = $this->salesTeam($department);

        foreach ($employees as $employee) {
            $this->send($department, $employee->id, $request->user(), $body);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => "Message sent to {$employees->count()} employee(s)."]);

        return back();
    }

    /** @return Collection<int, User> active sales employees of the department */
    private function salesTeam(Department $department): Collection
    {
        return User::query()
            ->whereHas('memberships', fn ($query) => $query
                ->where('department_id', $department->id)
                ->where('status', DepartmentMembership::STATUS_ACTIVE)
                ->whereHas('role', fn ($role) => $role->where('slug', Role::SALES_EXECUTIVE)))
            ->orderBy('name')
            ->get();
    }

    /** @return list<array{id:int, body:string, mine:bool, sender:?string, at:?string}> */
    public static function conversation(Department $department, int $employeeId, ?User $viewer): array
    {
        $messages = DepartmentMessage::query()
            ->where('department_id', $department->id)
            ->where('employee_id', $employeeId)
            ->with('sender:id,name')
            ->latest('id')
            ->limit(200)
            ->get()
            ->reverse()
            ->map(fn (DepartmentMessage $message): array => [
                'id' => $message->id,
                'body' => $message->body,
                'mine' => $message->sender_id === $viewer?->id,
                'sender' => $message->sender?->name,
                'at' => $message->created_at?->toIso8601String(),
            ])->all();

        return array_values($messages);
    }

    public static function send(Department $department, int $employeeId, ?User $sender, string $body): void
    {
        abort_if($sender === null, 403);

        DepartmentMessage::query()->create([
            'department_id' => $department->id,
            'employee_id' => $employeeId,
            'sender_id' => $sender->id,
            'body' => $body,
        ]);
    }

    private function body(Request $request): string
    {
        return (string) $request->validate(['body' => ['required', 'string', 'max:'.DepartmentMessage::MAX_BODY]])['body'];
    }
}
