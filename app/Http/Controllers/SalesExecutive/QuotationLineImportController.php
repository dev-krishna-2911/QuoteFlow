<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\QuotationLineImporter;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Http\Controllers\Controller;
use App\Support\Feature;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Import lines into the quotation form from a CSV/TSV file or pasted rows.
 * Answers with what each row would become; it saves nothing. Needs manual
 * quotation creation (to create or edit) and the department's CSV import
 * feature, like the customer import.
 */
class QuotationLineImportController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
        private readonly QuotationLineImporter $importer,
    ) {}

    /** Whether the form may offer Import: the same checks as this action. */
    public static function allowed(SalesExecutiveContext $context, Request $request): bool
    {
        $canWrite = $context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION)
            || $context->can($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);

        return $canWrite && $context->featureEnabled($request, Feature::CSV_IMPORT);
    }

    public function __invoke(Request $request): JsonResponse
    {
        abort_unless(self::allowed($this->context, $request), 403, 'You are not allowed to import quotation lines.');
        $department = $this->context->department($request);

        $file = $request->file('file');

        if ($file instanceof UploadedFile && in_array(mb_strtolower($file->getClientOriginalExtension()), ['xls', 'xlsx', 'xlsm', 'ods'], true)) {
            throw ValidationException::withMessages([
                'file' => 'Excel files cannot be read yet. Save the sheet as CSV, or copy the rows and paste them.',
            ]);
        }

        $validated = $request->validate([
            'file' => ['required_without:text', 'nullable', 'file', 'extensions:csv,tsv,txt', 'max:'.(QuotationLineImporter::MAX_BYTES / 1024)],
            'text' => ['required_without:file', 'nullable', 'string', 'max:'.QuotationLineImporter::MAX_BYTES],
            'columns' => ['nullable', 'array', 'max:'.QuotationLineImporter::MAX_COLUMNS],
            'columns.*' => ['nullable', 'string', Rule::in(QuotationLineImporter::FIELDS)],
        ], [
            'file.required_without' => 'Choose a file or paste some rows.',
            'text.required_without' => 'Choose a file or paste some rows.',
            'file.max' => 'The file can be at most 1 MB.',
        ]);

        $content = $file instanceof UploadedFile ? (string) $file->get() : (string) ($validated['text'] ?? '');
        /** @var list<string|null>|null $columns */
        $columns = isset($validated['columns']) ? array_values($validated['columns']) : null;
        $result = $this->importer->parse($content, $department, $columns);

        if ($result['rows'] === []) {
            throw ValidationException::withMessages([
                $file instanceof UploadedFile ? 'file' : 'text' => 'No rows were found to import.',
            ]);
        }

        return response()->json([
            ...$result,
            'source' => $file instanceof UploadedFile ? $file->getClientOriginalName() : 'Pasted rows',
        ]);
    }
}
