<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\Annexure;
use App\Models\AuditLog;
use App\Models\Quotation;
use App\Support\Feature;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Manage Quotations → Annexures: the department's shared library. The
 * department is always resolved on the server.
 */
class AnnexureController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
        private readonly RecordAuditLog $recordAuditLog,
    ) {}

    public function index(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_VIEW);

        return Inertia::render('sales-executive/annexures/index', [
            'annexures' => $this->library($request),
            'canManage' => $this->canManage($request),
        ]);
    }

    /** The same library for the quotation form's search. */
    public function list(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_VIEW);

        return response()->json(['annexures' => $this->library($request)]);
    }

    public function store(Request $request): RedirectResponse
    {
        abort_unless($this->canManage($request), 403, 'You are not allowed to add annexures.');
        $department = $this->context->department($request);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120', Rule::unique('annexures', 'name')->where('department_id', $department->id)],
            'pages' => ['required', 'array', 'max:'.Quotation::MAX_ANNEXURE_PAGES],
            'pages.*' => ['integer'],
        ], ['name.unique' => 'An annexure with this name already exists.', 'pages.required' => 'Upload the annexure file first.']);

        if (Annexure::query()->where('department_id', $department->id)->count() >= Annexure::MAX_PER_DEPARTMENT) {
            throw ValidationException::withMessages(['name' => 'The library is full. Delete an annexure you no longer use.']);
        }

        $pages = Annexure::ownPages($data['pages'], $department->id);
        if ($pages === []) {
            throw ValidationException::withMessages(['pages' => 'Upload the annexure file first.']);
        }

        $annexure = Annexure::query()->create([
            'department_id' => $department->id,
            'name' => trim((string) $data['name']),
            'pages' => $pages,
            'created_by' => $this->context->user($request)->id,
        ]);
        $this->audit($request, 'annexure.created', $annexure);
        Inertia::flash('toast', ['type' => 'success', 'message' => "Annexure \"{$annexure->name}\" saved."]);

        return back();
    }

    /** Only the person who added it, or the Department Admin. */
    public function destroy(Request $request, Annexure $annexure): RedirectResponse
    {
        abort_unless($this->canManage($request), 403);
        abort_unless($annexure->department_id === $this->context->department($request)->id, 404);
        abort_unless($this->mayDelete($request, $annexure), 403, 'Only the person who added it or the Department Admin can delete it.');

        $annexure->delete();
        $this->audit($request, 'annexure.deleted', $annexure);
        Inertia::flash('toast', ['type' => 'success', 'message' => "Annexure \"{$annexure->name}\" deleted."]);

        return back();
    }

    /** @return list<array{id:int, name:string, pages:list<int>, author:?string, can_delete:bool}> */
    private function library(Request $request): array
    {
        $manage = $this->canManage($request);
        $rows = Annexure::query()
            ->leftJoin('users', 'users.id', '=', 'annexures.created_by')
            ->where('annexures.department_id', $this->context->department($request)->id)
            ->orderBy('annexures.name')
            ->get(['annexures.*', 'users.name as author_name'])
            ->map(fn (Annexure $annexure): array => [
                'id' => $annexure->id,
                'name' => $annexure->name,
                'pages' => $annexure->pages,
                'author' => $annexure->getAttribute('author_name'),
                'can_delete' => $manage && $this->mayDelete($request, $annexure),
            ])->all();

        return array_values($rows);
    }

    private function mayDelete(Request $request, Annexure $annexure): bool
    {
        $user = $this->context->user($request);

        return $annexure->created_by === $user->id || $user->isDepartmentAdmin($this->context->department($request));
    }

    private function canManage(Request $request): bool
    {
        return $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION)
            || $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);
    }

    private function audit(Request $request, string $action, Annexure $annexure): void
    {
        ($this->recordAuditLog)(
            $action,
            $this->context->user($request),
            'annexure',
            $annexure->id,
            $annexure->department_id,
            AuditLog::RESULT_SUCCESS,
            ['name' => $annexure->name],
        );
    }
}
