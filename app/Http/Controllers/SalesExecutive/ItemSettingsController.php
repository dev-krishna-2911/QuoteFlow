<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\ItemLibrary;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\Item;
use App\Models\SpecField;
use App\Models\SpecFieldValue;
use App\Models\SpecTemplate;
use App\Models\SpecTemplateRow;
use App\Support\Feature;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Items → Spec templates (P7.4) and Fields and values (P7.6). Both are
 * shared by the department. Editing a template never changes existing items.
 */
class ItemSettingsController extends Controller
{
    public function __construct(private readonly SalesExecutiveContext $context) {}

    public function templates(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::PRODUCTS_VIEW);
        $department = $this->context->department($request);

        $counts = Item::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->whereNotNull('category')
            ->selectRaw('category, count(*) as total')
            ->groupBy('category')
            ->pluck('total', 'category');

        return Inertia::render('sales-executive/items/templates', [
            'templates' => SpecTemplate::query()
                ->where('department_id', $department->id)
                ->with('rows')
                ->orderBy('name')
                ->get()
                ->map(fn (SpecTemplate $template): array => [
                    'id' => $template->id,
                    'name' => $template->name,
                    'category' => $template->category,
                    'items' => $template->category === null ? 0 : (int) ($counts[$template->category] ?? 0),
                    'rows' => $template->rows->map(fn (SpecTemplateRow $row): array => $row->only(['section', 'name', 'unit', 'is_key']))->all(),
                ])->all(),
            'missingStarters' => $this->missingStarters($department),
            'itemsCount' => Item::query()->where('department_id', $department->id)->whereNull('archived_at')->count(),
            'abilities' => ['manage' => $this->canManage($request)],
        ]);
    }

    public function storeTemplate(Request $request): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->context->department($request);

        if (SpecTemplate::query()->where('department_id', $department->id)->count() >= SpecTemplate::MAX_TEMPLATES) {
            throw ValidationException::withMessages(['name' => 'Your department has '.SpecTemplate::MAX_TEMPLATES.' templates, the most allowed.']);
        }

        $data = $this->templateData($request, $department, null);
        $template = DB::transaction(function () use ($department, $request, $data): SpecTemplate {
            $template = SpecTemplate::create([
                'department_id' => $department->id,
                'name' => $data['name'],
                'category' => $data['category'],
                'created_by' => $this->context->user($request)->id,
            ]);
            $this->syncRows($template, $data['rows']);

            return $template;
        });

        $this->audit($request, 'spec_template.created', 'spec_template', $template->id, ['name' => $template->name]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Template "'.$template->name.'" saved.']);

        return back();
    }

    public function updateTemplate(Request $request, SpecTemplate $template): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->ensureTemplate($request, $template);
        $data = $this->templateData($request, $department, $template);

        DB::transaction(function () use ($template, $data): void {
            $template->forceFill(['name' => $data['name'], 'category' => $data['category']])->save();
            $this->syncRows($template, $data['rows']);
        });

        $this->audit($request, 'spec_template.updated', 'spec_template', $template->id, ['name' => $template->name]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Template saved. Existing items keep their rows.']);

        return back();
    }

    public function destroyTemplate(Request $request, SpecTemplate $template): RedirectResponse
    {
        $this->authorizeManage($request);
        $this->ensureTemplate($request, $template);
        $name = $template->name;
        $template->delete();

        $this->audit($request, 'spec_template.deleted', 'spec_template', $template->id, ['name' => $name]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Template "'.$name.'" deleted. Items keep their rows.']);

        return back();
    }

    /** Adds the starter templates the department does not have yet (P7.4). */
    public function starterTemplates(Request $request): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->context->department($request);
        $missing = $this->missingStarters($department);

        DB::transaction(function () use ($department, $request, $missing): void {
            foreach (ItemLibrary::STARTER_TEMPLATES as $starter) {
                if (! in_array($starter['name'], $missing, true)) {
                    continue;
                }
                $template = SpecTemplate::create([
                    'department_id' => $department->id,
                    'name' => $starter['name'],
                    'category' => $starter['category'],
                    'created_by' => $this->context->user($request)->id,
                ]);
                $this->syncRows($template, array_values(array_map(fn (array $row): array => [
                    'section' => $row[0], 'name' => $row[1], 'unit' => $row[2] === '' ? null : $row[2], 'is_key' => $row[3] ?? false,
                ], $starter['rows'])));
            }
        });

        $this->audit($request, 'spec_template.starters_added', null, null, ['names' => $missing]);
        Inertia::flash('toast', ['type' => 'success', 'message' => count($missing).' starter template(s) added.']);

        return back();
    }

    public function fields(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::PRODUCTS_VIEW);
        $department = $this->context->department($request);

        // How often each value is used in the department's items, to sort by "most used".
        $usage = DB::table('item_spec_rows')
            ->join('items', 'items.id', '=', 'item_spec_rows.item_id')
            ->where('items.department_id', $department->id)
            ->whereNull('items.deleted_at')
            ->whereNotNull('item_spec_rows.value')
            ->selectRaw('lower(item_spec_rows.name) as field, lower(item_spec_rows.value) as value, count(*) as total')
            ->groupByRaw('lower(item_spec_rows.name), lower(item_spec_rows.value)')
            ->get()
            ->mapWithKeys(fn (object $row): array => [($row->field ?? '').'|'.($row->value ?? '') => (int) ($row->total ?? 0)]);

        return Inertia::render('sales-executive/items/fields', [
            'fields' => SpecField::query()
                ->where('department_id', $department->id)
                ->with('values')
                ->orderBy('name')
                ->get()
                ->map(fn (SpecField $field): array => [
                    'id' => $field->id,
                    'name' => $field->name,
                    'type' => $field->type,
                    'unit' => $field->unit,
                    'keywords' => $field->keywords,
                    'archived' => $field->archived_at !== null,
                    'values' => $field->values
                        ->map(fn (SpecFieldValue $value): array => [
                            'id' => $value->id,
                            'value' => $value->value,
                            'keywords' => $value->keywords,
                            'archived' => $value->archived_at !== null,
                            'used' => $usage[mb_strtolower($field->name).'|'.mb_strtolower($value->value)] ?? 0,
                        ])
                        ->sortByDesc('used')
                        ->values()
                        ->all(),
                ])->all(),
            'abilities' => ['manage' => $this->canManage($request)],
        ]);
    }

    public function storeField(Request $request): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->context->department($request);

        if (SpecField::query()->where('department_id', $department->id)->count() >= SpecField::MAX_FIELDS) {
            throw ValidationException::withMessages(['name' => 'Your department has '.SpecField::MAX_FIELDS.' fields, the most allowed.']);
        }

        $data = $this->fieldData($request, $department, null);
        $field = SpecField::create([...$data, 'department_id' => $department->id]);

        $this->audit($request, 'spec_field.created', 'spec_field', $field->id, ['name' => $field->name]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Field "'.$field->name.'" added.']);

        return back();
    }

    public function updateField(Request $request, SpecField $field): RedirectResponse
    {
        $this->authorizeManage($request);
        $department = $this->ensureField($request, $field);
        $field->forceFill($this->fieldData($request, $department, $field))->save();

        $this->audit($request, 'spec_field.updated', 'spec_field', $field->id, ['name' => $field->name]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Field saved.']);

        return back();
    }

    public function archiveField(Request $request, SpecField $field): RedirectResponse
    {
        $this->authorizeManage($request);
        $this->ensureField($request, $field);
        $archive = ! $request->boolean('restore');
        $field->forceFill(['archived_at' => $archive ? now() : null])->save();

        $this->audit($request, $archive ? 'spec_field.archived' : 'spec_field.restored', 'spec_field', $field->id, ['name' => $field->name]);
        Inertia::flash('toast', ['type' => 'success', 'message' => $archive ? 'Field archived.' : 'Field restored.']);

        return back();
    }

    public function storeValue(Request $request, SpecField $field): RedirectResponse
    {
        $this->authorizeManage($request);
        $this->ensureField($request, $field);

        if ($field->values()->count() >= SpecField::MAX_VALUES) {
            throw ValidationException::withMessages(['value' => 'A field has at most '.SpecField::MAX_VALUES.' values.']);
        }

        $data = $this->valueData($request, $field, null);
        $field->values()->create($data);

        $this->audit($request, 'spec_field.value_added', 'spec_field', $field->id, ['value' => $data['value']]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Value added.']);

        return back();
    }

    public function updateValue(Request $request, SpecField $field, SpecFieldValue $value): RedirectResponse
    {
        $this->authorizeManage($request);
        $this->ensureField($request, $field);
        abort_unless($value->spec_field_id === $field->id, 404);

        if ($request->has('archived')) {
            $value->forceFill(['archived_at' => $request->boolean('archived') ? now() : null])->save();
        } else {
            $value->forceFill($this->valueData($request, $field, $value))->save();
        }

        $this->audit($request, 'spec_field.value_updated', 'spec_field', $field->id, ['value' => $value->value]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Value saved.']);

        return back();
    }

    /**
     * @return array{name: string, category: ?string, rows: list<array{section: ?string, name: string, unit: ?string, is_key: bool}>}
     */
    private function templateData(Request $request, Department $department, ?SpecTemplate $template): array
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'category' => ['nullable', 'string', 'max:80'],
            'rows' => ['array', 'max:'.Item::MAX_SPEC_ROWS],
            'rows.*.section' => ['nullable', 'string', 'max:80'],
            'rows.*.name' => ['nullable', 'string', 'max:120'],
            'rows.*.unit' => ['nullable', 'string', 'max:30'],
            'rows.*.is_key' => ['boolean'],
        ]);

        $name = trim($validated['name']);
        $clash = SpecTemplate::query()
            ->where('department_id', $department->id)
            ->whereRaw('lower(name) = ?', [mb_strtolower($name)])
            ->when($template instanceof SpecTemplate, fn ($q) => $q->whereKeyNot($template?->id))
            ->exists();
        if ($clash) {
            throw ValidationException::withMessages(['name' => 'Another template already has this name.']);
        }

        $rows = [];
        $seen = [];
        $section = null;
        foreach ($validated['rows'] ?? [] as $index => $row) {
            $rowName = trim((string) ($row['name'] ?? ''));
            $rowSection = trim((string) ($row['section'] ?? ''));
            if ($rowName === '') {
                continue;
            }
            $section = $rowSection !== '' ? $rowSection : $section;
            $id = mb_strtolower(($section ?? '').'|'.$rowName);
            if (isset($seen[$id])) {
                throw ValidationException::withMessages(['rows.'.$index => 'Row '.($index + 1).': "'.$rowName.'" is already in this section.']);
            }
            $seen[$id] = true;
            $unit = trim((string) ($row['unit'] ?? ''));
            $rows[] = ['section' => $rowSection === '' ? null : $rowSection, 'name' => $rowName, 'unit' => $unit === '' ? null : $unit, 'is_key' => (bool) ($row['is_key'] ?? false)];
        }

        if ($rows === []) {
            throw ValidationException::withMessages(['rows' => 'Add at least one parameter.']);
        }

        $category = trim((string) ($validated['category'] ?? ''));

        return ['name' => $name, 'category' => $category === '' ? null : $category, 'rows' => $rows];
    }

    /**
     * @param  list<array{section: ?string, name: string, unit: ?string, is_key: bool}>  $rows
     */
    private function syncRows(SpecTemplate $template, array $rows): void
    {
        $template->rows()->delete();
        foreach ($rows as $index => $row) {
            $template->rows()->create([...$row, 'sort_order' => $index]);
        }
    }

    /**
     * @return array{name: string, type: string, unit: ?string, keywords: ?string}
     */
    private function fieldData(Request $request, Department $department, ?SpecField $field): array
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'type' => ['required', 'in:'.implode(',', SpecField::TYPES)],
            'unit' => ['nullable', 'string', 'max:30'],
            'keywords' => ['nullable', 'string', 'max:255'],
        ]);

        $name = trim($validated['name']);
        $clash = SpecField::query()
            ->where('department_id', $department->id)
            ->whereRaw('lower(name) = ?', [mb_strtolower($name)])
            ->when($field instanceof SpecField, fn ($q) => $q->whereKeyNot($field?->id))
            ->exists();
        if ($clash) {
            throw ValidationException::withMessages(['name' => 'Another field already has this name.']);
        }

        return [
            'name' => $name,
            'type' => $validated['type'],
            'unit' => ($validated['unit'] ?? null) === null ? null : trim($validated['unit']),
            'keywords' => ($validated['keywords'] ?? null) === null ? null : trim($validated['keywords']),
        ];
    }

    /**
     * @return array{value: string, keywords: ?string}
     */
    private function valueData(Request $request, SpecField $field, ?SpecFieldValue $value): array
    {
        $validated = $request->validate([
            'value' => ['required', 'string', 'max:120'],
            'keywords' => ['nullable', 'string', 'max:255'],
        ]);

        $text = trim($validated['value']);
        $clash = $field->values()
            ->whereRaw('lower(value) = ?', [mb_strtolower($text)])
            ->when($value instanceof SpecFieldValue, fn ($q) => $q->whereKeyNot($value?->id))
            ->exists();
        if ($clash) {
            throw ValidationException::withMessages(['value' => 'This field already has that value.']);
        }

        return ['value' => $text, 'keywords' => ($validated['keywords'] ?? null) === null ? null : trim($validated['keywords'])];
    }

    /**
     * @return list<string>
     */
    private function missingStarters(Department $department): array
    {
        $have = SpecTemplate::query()->where('department_id', $department->id)->pluck('name')->map(fn (string $name): string => mb_strtolower($name))->all();

        return array_values(array_filter(
            array_column(ItemLibrary::STARTER_TEMPLATES, 'name'),
            fn (string $name): bool => ! in_array(mb_strtolower($name), $have, true),
        ));
    }

    private function canManage(Request $request): bool
    {
        return $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
    }

    private function authorizeManage(Request $request): void
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
    }

    private function ensureTemplate(Request $request, SpecTemplate $template): Department
    {
        $department = $this->context->department($request);
        abort_unless($template->department_id === $department->id, 404);

        return $department;
    }

    private function ensureField(Request $request, SpecField $field): Department
    {
        $department = $this->context->department($request);
        abort_unless($field->department_id === $department->id, 404);

        return $department;
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    private function audit(Request $request, string $action, ?string $type, ?int $id, array $metadata = []): void
    {
        app(RecordAuditLog::class)(
            $action,
            $this->context->user($request),
            $type,
            $id,
            $this->context->department($request)->id,
            AuditLog::RESULT_SUCCESS,
            $metadata,
            $request->ip(),
        );
    }
}
