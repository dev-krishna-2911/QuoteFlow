<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Http\Controllers\Controller;
use App\Http\Controllers\DepartmentAdmin\DepartmentMessageController;
use App\Models\DepartmentMessage;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** A sales employee's own conversation with their department admins. */
class MessageController extends Controller
{
    public function __construct(private readonly SalesExecutiveContext $context) {}

    public function index(Request $request): Response
    {
        $department = $this->context->department($request);
        $user = $this->context->user($request);

        DepartmentMessage::query()->unreadForEmployee($department->id, $user->id)->update(['read_at' => now()]);

        return Inertia::render('sales-executive/messages/index', [
            'department' => ['id' => $department->id, 'name' => $department->name],
            'messages' => DepartmentMessageController::conversation($department, $user->id, $user),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $body = (string) $request->validate(['body' => ['required', 'string', 'max:'.DepartmentMessage::MAX_BODY]])['body'];
        $user = $this->context->user($request);

        DepartmentMessageController::send($this->context->department($request), $user->id, $user, $body);

        return back();
    }
}
