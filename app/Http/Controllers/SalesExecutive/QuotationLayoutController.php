<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\CompanyProfile;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\Quotation;
use App\Models\QuotationImage;
use App\Models\QuotationLayout;
use App\Support\Feature;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Manage Quotations → Layouts. Layouts are shared by the department (D4):
 * anyone who may create quotations may add or change them. The department
 * is always the executive's own, resolved on the server.
 */
class QuotationLayoutController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
    ) {}

    public function index(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_VIEW);
        $department = $this->context->department($request);

        $layouts = QuotationLayout::query()
            ->where('department_id', $department->id)
            ->with('author:id,name')
            ->orderByDesc('is_default')
            ->orderBy('title')
            ->get();

        $usage = Quotation::query()
            ->where('department_id', $department->id)
            ->whereNotNull('layout_id')
            ->selectRaw('layout_id, count(*) as aggregate')
            ->groupBy('layout_id')
            ->pluck('aggregate', 'layout_id');

        return Inertia::render('sales-executive/layouts/index', [
            'layouts' => $layouts->map(fn (QuotationLayout $layout): array => [
                ...$this->layoutPayload($layout),
                'author' => $layout->author?->name,
                'quotations' => (int) ($usage[$layout->id] ?? 0),
            ])->values()->all(),
            'builtIn' => QuotationLayout::builtIn(),
            'labels' => $this->labels(),
            'abilities' => ['manage' => $this->canManage($request)],
        ]);
    }

    public function create(Request $request): Response
    {
        $this->authorizeManage($request);

        return $this->editor($request, null);
    }

    public function edit(Request $request, QuotationLayout $layout): Response
    {
        $this->authorizeManage($request);
        $this->ensureDepartment($request, $layout);
        abort_if($layout->archived_at !== null, 404);

        return $this->editor($request, $layout);
    }

    public function store(Request $request): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->context->department($request);
        $user = $this->context->user($request);

        if (QuotationLayout::query()->where('department_id', $department->id)->count() >= QuotationLayout::MAX_LAYOUTS) {
            throw ValidationException::withMessages(['title' => 'A department can keep at most '.QuotationLayout::MAX_LAYOUTS.' layouts. Delete one you no longer use.']);
        }

        $data = $this->validated($request, $department, null);

        $layout = DB::transaction(function () use ($data, $department, $user): QuotationLayout {
            $isFirst = ! QuotationLayout::query()->where('department_id', $department->id)->active()->exists();
            $layout = QuotationLayout::create([
                ...$data['design'],
                'department_id' => $department->id,
                'is_default' => false,
                'version' => 1,
                'created_by' => $user->id,
                'updated_by' => $user->id,
            ]);

            if ($data['is_default'] || $isFirst) {
                $this->makeDefault($layout);
            }

            return $layout;
        });

        $this->audit($request, 'quotation_layout.created', $layout, ['title' => $layout->title]);
        Inertia::flash('toast', ['type' => 'success', 'message' => "Layout \"{$layout->title}\" saved."]);

        return to_route('sales-executive.layouts.index');
    }

    public function update(Request $request, QuotationLayout $layout): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->ensureDepartment($request, $layout);
        abort_if($layout->archived_at !== null, 404);

        $data = $this->validated($request, $department, $layout);
        $before = $layout->snapshot();

        DB::transaction(function () use ($layout, $data, $request, $before): void {
            $layout->fill([...$data['design'], 'updated_by' => $this->context->user($request)->id]);
            $after = QuotationLayout::normalize([...$data['design'], 'id' => $layout->id, 'version' => $layout->version]);

            // A new version only when the printed design changes, so drafts can
            // offer "use the latest version" and saved quotations keep theirs.
            if ($this->design($before) !== $this->design($after)) {
                $layout->version++;
            }
            $layout->save();

            if ($data['is_default']) {
                $this->makeDefault($layout);
            }
        });

        $this->audit($request, 'quotation_layout.updated', $layout, ['title' => $layout->title, 'version' => $layout->version]);
        Inertia::flash('toast', ['type' => 'success', 'message' => "Layout \"{$layout->title}\" updated."]);

        return to_route('sales-executive.layouts.index');
    }

    public function setDefault(Request $request, QuotationLayout $layout): RedirectResponse
    {
        $this->authorizeManage($request);
        $this->ensureDepartment($request, $layout);
        abort_if($layout->archived_at !== null, 404);

        DB::transaction(fn () => $this->makeDefault($layout));

        $this->audit($request, 'quotation_layout.default_set', $layout, ['title' => $layout->title]);
        Inertia::flash('toast', ['type' => 'success', 'message' => "\"{$layout->title}\" is now the default for new quotations."]);

        return back();
    }

    public function duplicate(Request $request, QuotationLayout $layout): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->ensureDepartment($request, $layout);

        if (QuotationLayout::query()->where('department_id', $department->id)->count() >= QuotationLayout::MAX_LAYOUTS) {
            throw ValidationException::withMessages(['layout' => 'A department can keep at most '.QuotationLayout::MAX_LAYOUTS.' layouts.']);
        }

        $title = $this->freeTitle($department, $layout->title.' (copy)');
        $user = $this->context->user($request);
        $copy = QuotationLayout::create([
            ...$this->design($layout->snapshot()),
            'title' => $title,
            'department_id' => $department->id,
            'is_default' => false,
            'version' => 1,
            'created_by' => $user->id,
            'updated_by' => $user->id,
        ]);

        $this->audit($request, 'quotation_layout.created', $copy, ['title' => $copy->title, 'copied_from' => $layout->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => "Copied as \"{$copy->title}\"."]);

        return to_route('sales-executive.layouts.edit', $copy);
    }

    /** "Delete" archives: quotations keep their snapshot, and Restore brings it back. */
    public function destroy(Request $request, QuotationLayout $layout): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->ensureDepartment($request, $layout);
        abort_if($layout->archived_at !== null, 404);

        DB::transaction(function () use ($layout, $department): void {
            $wasDefault = $layout->is_default;
            $layout->forceFill(['archived_at' => now(), 'is_default' => false])->save();

            if ($wasDefault) {
                $next = QuotationLayout::query()->where('department_id', $department->id)->active()->orderBy('title')->first();
                if ($next !== null) {
                    $this->makeDefault($next);
                }
            }
        });

        $this->audit($request, 'quotation_layout.archived', $layout, ['title' => $layout->title]);
        Inertia::flash('toast', ['type' => 'success', 'message' => "Layout \"{$layout->title}\" deleted. Saved quotations keep their copy; Restore brings it back."]);

        return back();
    }

    public function restore(Request $request, QuotationLayout $layout): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->ensureDepartment($request, $layout);
        abort_if($layout->archived_at === null, 404);

        $clash = QuotationLayout::query()
            ->where('department_id', $department->id)
            ->active()
            ->whereRaw('lower(title) = ?', [mb_strtolower($layout->title)])
            ->exists();
        if ($clash) {
            throw ValidationException::withMessages(['layout' => "Another layout is already called \"{$layout->title}\". Rename it first."]);
        }

        DB::transaction(function () use ($layout, $department): void {
            $layout->forceFill(['archived_at' => null])->save();

            if (! QuotationLayout::query()->where('department_id', $department->id)->active()->where('is_default', true)->exists()) {
                $this->makeDefault($layout);
            }
        });

        $this->audit($request, 'quotation_layout.restored', $layout, ['title' => $layout->title]);
        Inertia::flash('toast', ['type' => 'success', 'message' => "Layout \"{$layout->title}\" restored."]);

        return back();
    }

    /**
     * Layout choices for the Create and Edit pages.
     *
     * @return array{options: array<int, array{id: int, title: string, version: int, is_default: bool, design: array<string, mixed>}>, default_id: int|null}
     */
    public static function choices(Department $department): array
    {
        $layouts = QuotationLayout::query()
            ->where('department_id', $department->id)
            ->active()
            ->orderByDesc('is_default')
            ->orderBy('title')
            ->get();

        return [
            'options' => $layouts->map(fn (QuotationLayout $layout): array => [
                'id' => $layout->id,
                'title' => $layout->title,
                'version' => $layout->version,
                'is_default' => $layout->is_default,
                'design' => QuotationLayout::forBrowser($layout->snapshot(), self::imageUrl(...)),
            ])->values()->all(),
            'default_id' => $layouts->firstWhere('is_default', true)?->id,
        ];
    }

    private function editor(Request $request, ?QuotationLayout $layout): Response
    {
        return Inertia::render('sales-executive/layouts/edit', [
            'layout' => $layout === null ? null : $this->layoutPayload($layout),
            'starter' => QuotationLayout::builtIn(),
            'labels' => $this->labels(),
            'company' => app(CompanyProfile::class)->get($this->context->department($request)),
            'department' => $this->context->department($request)->only(['id', 'name', 'code']),
        ]);
    }

    /**
     * @return array{design: array{title: string, heading: string, accent_color: string, sections: list<array{key: string, enabled: bool}>, columns: list<string>, options: array<string, mixed>, design: array<string, mixed>|null}, is_default: bool}
     */
    private function validated(Request $request, Department $department, ?QuotationLayout $layout): array
    {
        $validated = $request->validate([
            'title' => [
                'required', 'string', 'max:80',
                function (string $attribute, mixed $value, \Closure $fail) use ($department, $layout): void {
                    $taken = QuotationLayout::query()
                        ->where('department_id', $department->id)
                        ->active()
                        ->when($layout !== null, fn ($query) => $query->whereKeyNot($layout?->id))
                        ->whereRaw('lower(title) = ?', [mb_strtolower(trim((string) $value))])
                        ->exists();
                    if ($taken) {
                        $fail('Another layout already has this title.');
                    }
                },
            ],
            'heading' => ['required', 'string', 'max:40'],
            'accent_color' => ['required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'sections' => ['required', 'array', 'size:'.count(QuotationLayout::SECTIONS)],
            'sections.*.key' => ['required', 'string', 'distinct', Rule::in(array_keys(QuotationLayout::SECTIONS))],
            'sections.*.enabled' => ['required', 'boolean'],
            'columns' => ['required', 'array', 'min:2', 'max:'.count(QuotationLayout::COLUMNS)],
            'columns.*' => ['required', 'string', 'distinct', Rule::in(array_keys(QuotationLayout::COLUMNS))],
            'options' => ['nullable', 'array'],
            'options.spec_placement' => ['nullable', Rule::in(QuotationLayout::SPEC_PLACEMENTS)],
            'options.key_specs' => ['nullable', 'boolean'],
            'options.included' => ['nullable', 'boolean'],
            'options.unchosen_extras' => ['nullable', 'boolean'],
            'design' => ['nullable', 'array'],
            'design.pages' => ['required_with:design', 'array', 'min:1', 'max:'.QuotationLayout::MAX_DESIGN_PAGES],
            'design.pages.*.image_id' => ['required', 'integer', 'distinct'],
            'design.pages.*.use' => ['required', Rule::in(array_keys(QuotationLayout::PAGE_USES))],
            'design.margins' => ['nullable', 'array'],
            'design.margins.*' => ['numeric', 'min:0', 'max:'.QuotationLayout::MAX_MARGIN_MM],
            'design.print_company' => ['nullable', 'boolean'],
            'is_default' => ['sometimes', 'boolean'],
        ], [
            'accent_color.regex' => 'Choose a colour such as #1e3a8a.',
        ]);

        $columns = $validated['columns'];
        if (($columns[0] ?? null) !== 'item' || end($columns) !== 'amount') {
            throw ValidationException::withMessages(['columns' => 'The item table starts with Item and ends with Amount.']);
        }

        $itemsOn = false;
        foreach ($validated['sections'] as $section) {
            $itemsOn = $itemsOn || ($section['key'] === 'items' && (bool) $section['enabled']);
        }
        if (! $itemsOn) {
            throw ValidationException::withMessages(['sections' => 'The item table cannot be turned off.']);
        }

        $this->assertDesignPages($validated['design']['pages'] ?? [], $department);

        $design = QuotationLayout::normalize([
            'title' => trim((string) $validated['title']),
            'heading' => (string) $validated['heading'],
            'accent_color' => (string) $validated['accent_color'],
            'sections' => $validated['sections'],
            'columns' => $columns,
            'options' => $validated['options'] ?? [],
            'design' => $validated['design'] ?? null,
        ]);

        return [
            'design' => $this->design($design) + ['title' => $design['title']],
            'is_default' => (bool) ($validated['is_default'] ?? false),
        ];
    }

    /**
     * The printed parts of a layout, without title, id and version.
     *
     * @param  array<string, mixed>  $layout
     * @return array{heading: string, accent_color: string, sections: list<array{key: string, enabled: bool}>, columns: list<string>, options: array<string, mixed>, design: array<string, mixed>|null}
     */
    private function design(array $layout): array
    {
        $normalized = QuotationLayout::normalize($layout);

        return [
            'heading' => $normalized['heading'],
            'accent_color' => $normalized['accent_color'],
            'sections' => $normalized['sections'],
            'columns' => $normalized['columns'],
            'options' => $normalized['options'],
            'design' => $normalized['design'],
        ];
    }

    /**
     * Every design page must be a design picture of this department, uploaded
     * through the picture endpoint (so it was checked and re-saved).
     *
     * @param  array<int, array<string, mixed>>  $pages
     */
    private function assertDesignPages(array $pages, Department $department): void
    {
        $ids = array_values(array_unique(array_map(fn (array $page): int => (int) ($page['image_id'] ?? 0), $pages)));
        if ($ids === []) {
            return;
        }

        $known = QuotationImage::query()
            ->where('department_id', $department->id)
            ->where('purpose', QuotationImage::PURPOSE_DESIGN_PAGE)
            ->whereIn('id', $ids)
            ->count();

        if ($known !== count($ids)) {
            throw ValidationException::withMessages(['design' => 'A page of this design is not available. Upload the design again.']);
        }
    }

    private static function imageUrl(int $id): string
    {
        return route('sales-executive.quotation-images.show', $id);
    }

    private function makeDefault(QuotationLayout $layout): void
    {
        QuotationLayout::query()
            ->where('department_id', $layout->department_id)
            ->whereKeyNot($layout->id)
            ->update(['is_default' => false]);
        $layout->forceFill(['is_default' => true])->save();
    }

    private function freeTitle(Department $department, string $title): string
    {
        $base = mb_substr($title, 0, 72);
        $candidate = $base;
        $n = 2;
        while (QuotationLayout::query()->where('department_id', $department->id)->active()->whereRaw('lower(title) = ?', [mb_strtolower($candidate)])->exists()) {
            $candidate = $base.' '.$n++;
        }

        return $candidate;
    }

    /**
     * @return array<string, mixed>
     */
    private function layoutPayload(QuotationLayout $layout): array
    {
        return [
            ...QuotationLayout::forBrowser($layout->snapshot(), self::imageUrl(...)),
            'is_default' => $layout->is_default,
            'archived' => $layout->archived_at !== null,
            'updated_at' => $layout->updated_at?->toIso8601String(),
        ];
    }

    /**
     * @return array{sections: array<string, string>, columns: array<string, string>}
     */
    private function labels(): array
    {
        return ['sections' => QuotationLayout::SECTIONS, 'columns' => QuotationLayout::COLUMNS];
    }

    private function canManage(Request $request): bool
    {
        return $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
    }

    private function authorizeManage(Request $request): void
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
    }

    private function ensureDepartment(Request $request, QuotationLayout $layout): Department
    {
        $department = $this->context->department($request);
        abort_unless($layout->department_id === $department->id, 404);

        return $department;
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    private function audit(Request $request, string $action, QuotationLayout $layout, array $metadata): void
    {
        app(RecordAuditLog::class)(
            $action,
            $this->context->user($request),
            'quotation_layout',
            $layout->id,
            $layout->department_id,
            AuditLog::RESULT_SUCCESS,
            $metadata,
            $request->ip(),
        );
    }
}
