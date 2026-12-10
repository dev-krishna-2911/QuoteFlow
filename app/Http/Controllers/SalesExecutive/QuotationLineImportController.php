<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\QuotationLineImporter;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Http\Controllers\Controller;
use App\Support\Feature;
use App\Support\XlsxException;
use App\Support\XlsxReader;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Import lines into the quotation form from a CSV/TSV file, an Excel .xlsx
 * workbook (one sheet at a time, with its pictures) or pasted rows.
 * Answers with what each row would become; it saves nothing. Needs manual
 * quotation creation (to create or edit) and the department's CSV import
 * feature, like the customer import.
 */
class QuotationLineImportController extends Controller
{
    /** Largest Excel workbook read. */
    public const MAX_EXCEL_BYTES = 10 * 1024 * 1024;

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
        $extension = $file instanceof UploadedFile ? mb_strtolower($file->getClientOriginalExtension()) : '';

        if ($extension === 'xls') {
            throw ValidationException::withMessages(['file' => 'Old Excel .xls files cannot be read. Save it as .xlsx (Excel Workbook) or CSV.']);
        }

        if ($extension === 'ods') {
            throw ValidationException::withMessages(['file' => 'OpenDocument sheets cannot be read. Save it as .xlsx or CSV.']);
        }

        $excel = in_array($extension, ['xlsx', 'xlsm'], true);
        $maxKb = ($excel ? self::MAX_EXCEL_BYTES : QuotationLineImporter::MAX_BYTES) / 1024;

        $validated = $request->validate([
            'file' => ['required_without:text', 'nullable', 'file', 'extensions:csv,tsv,txt,xlsx,xlsm', 'max:'.$maxKb],
            'text' => ['required_without:file', 'nullable', 'string', 'max:'.QuotationLineImporter::MAX_BYTES],
            'sheet' => ['nullable', 'integer', 'min:0', 'max:49'],
            'header' => ['nullable', 'boolean'],
            'header_row' => ['nullable', 'integer', 'min:0', 'max:'.QuotationLineImporter::HEADER_ROWS],
            'columns' => ['nullable', 'array', 'max:'.QuotationLineImporter::MAX_COLUMNS],
            'columns.*' => ['nullable', 'string', Rule::in(QuotationLineImporter::FIELDS)],
        ], [
            'file.required_without' => 'Choose a file or paste some rows.',
            'text.required_without' => 'Choose a file or paste some rows.',
            'file.max' => $excel ? 'An Excel file can be at most 10 MB.' : 'The file can be at most 1 MB.',
            'file.extensions' => 'Choose a CSV, TSV or Excel .xlsx file.',
        ]);

        /** @var list<string|null>|null $columns */
        $columns = isset($validated['columns']) ? array_values($validated['columns']) : null;
        $header = isset($validated['header']) ? (bool) $validated['header'] : null;
        $headerRow = isset($validated['header_row']) ? (int) $validated['header_row'] : null;
        $sheets = null;
        $sheet = null;
        $pictures = [];

        if ($excel) {
            try {
                $reader = XlsxReader::open((string) $file->getRealPath());
                $sheets = $reader->sheets();
                $sheet = isset($validated['sheet']) ? (int) $validated['sheet'] : $this->itemsSheet($reader);
                $records = $reader->rows($sheet, QuotationLineImporter::MAX_ROWS + 2, QuotationLineImporter::MAX_COLUMNS);
                $pictures = $reader->pictures($sheet);
            } catch (XlsxException $problem) {
                throw ValidationException::withMessages(['file' => $problem->getMessage()]);
            }

            $result = $this->importer->parseRecords($records, $department, $columns, $header, $headerRow);
        } else {
            $content = $file instanceof UploadedFile ? (string) $file->get() : (string) ($validated['text'] ?? '');
            $result = $this->importer->parse($content, $department, $columns, $header, $headerRow);
        }

        if ($result['rows'] === [] && $sheets === null) {
            throw ValidationException::withMessages([
                $file instanceof UploadedFile ? 'file' : 'text' => 'No rows were found to import.',
            ]);
        }

        // A picture in the sheet goes with its row's line, as a data URI the
        // browser turns into a clean picture when the line is added.
        $rows = array_map(fn (array $row): array => [
            ...$row,
            'picture' => $row['line'] !== null && isset($pictures[$row['row']])
                ? 'data:'.$pictures[$row['row']]['mime'].';base64,'.base64_encode($pictures[$row['row']]['bytes'])
                : null,
        ], $result['rows']);

        return response()->json([
            ...$result,
            'rows' => $rows,
            'sheets' => $sheets,
            'sheet' => $sheet,
            'source' => $file instanceof UploadedFile ? $file->getClientOriginalName() : 'Pasted rows',
        ]);
    }

    /**
     * The sheet to open first: the first visible sheet whose opening rows
     * read as item column names (a workbook often starts with a cover or
     * notes sheet), else the first visible sheet.
     */
    private function itemsSheet(XlsxReader $reader): int
    {
        foreach ($reader->sheets() as $sheet) {
            if ($sheet['hidden']) {
                continue;
            }

            $opening = $reader->rows($sheet['index'], QuotationLineImporter::HEADER_ROWS, QuotationLineImporter::MAX_COLUMNS);

            if ($this->importer->headerIndex($opening) !== null) {
                return $sheet['index'];
            }
        }

        return $reader->firstVisibleSheet();
    }
}
