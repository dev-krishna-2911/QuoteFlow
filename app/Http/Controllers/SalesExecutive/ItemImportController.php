<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\ItemImporter;
use App\Actions\SalesExecutive\QuotationLineImporter;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Actions\SuperAdmin\RecordAuditLog;
use App\Http\Controllers\Controller;
use App\Models\Item;
use App\Support\Feature;
use App\Support\XlsxException;
use App\Support\XlsxReader;
use App\Support\XlsxWriter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

/**
 * Import items from Excel (P7.7): preview first, nothing saved; then Import.
 * Needs the same rights as adding an item by hand, plus the department's
 * CSV import feature, like every other import.
 */
class ItemImportController extends Controller
{
    public const MAX_EXCEL_BYTES = 10 * 1024 * 1024;

    public const MAX_PICTURES = 60;

    public function __construct(
        private readonly SalesExecutiveContext $context,
        private readonly ItemImporter $importer,
        private readonly QuotationLineImporter $lines,
    ) {}

    public function preview(Request $request): JsonResponse
    {
        $this->authorizeImport($request);
        [$records, $sheets, $mode] = $this->read($request);
        $department = $this->context->department($request);

        return response()->json([
            ...$this->importer->plan($department, $records, $mode, $this->canFixPrice($request), $this->pictures($request)),
            'sheets' => $sheets,
            'mode' => $mode,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorizeImport($request);
        [$records, $sheets, $mode] = $this->read($request);
        $department = $this->context->department($request);
        $user = $this->context->user($request);

        $result = $this->importer->import($department, $user, $records, $mode, $this->canFixPrice($request), $this->pictures($request));

        app(RecordAuditLog::class)(
            'item.imported',
            $user,
            'item',
            null,
            $department->id,
            metadata: [
                'file' => $request->file('file') instanceof UploadedFile ? mb_substr($request->file('file')->getClientOriginalName(), 0, 120) : null,
                'mode' => $mode,
                'created' => count($result['created']),
                'updated' => count($result['updated']),
                'skipped' => $result['skipped'],
                'errors' => $result['errors'],
                'item_ids' => array_map(fn (Item $item): int => $item->id, [...$result['created'], ...$result['updated']]),
            ],
            ipAddress: $request->ip(),
        );

        $parts = array_filter([
            count($result['created']) > 0 ? count($result['created']).' added' : null,
            count($result['updated']) > 0 ? count($result['updated']).' updated as a new version' : null,
            $result['skipped'] > 0 ? $result['skipped'].' skipped' : null,
            $result['errors'] > 0 ? $result['errors'].' not imported (problems)' : null,
        ]);

        return response()->json([
            'created' => count($result['created']),
            'updated' => count($result['updated']),
            'skipped' => $result['skipped'],
            'errors' => $result['errors'],
            'message' => $parts === [] ? 'Nothing to import.' : 'Items: '.implode(', ', $parts).'.',
        ]);
    }

    /** "Download sample file": the three sheets with their headings and one example. */
    public function sample(Request $request): Response
    {
        $this->authorizeImport($request);

        return $this->download(XlsxWriter::make([
            'Items' => [
                ['Item name', 'Model / code', 'Category', 'Item type', 'Unit', 'Price', 'GST %', 'HSN / SAC', 'Description', 'Keywords', 'Fixed price', 'Max discount %', 'Image'],
                ['Fiber laser cutting machine', 'FLC-3015', 'Laser cutting machine', 'Product', 'nos', 1850000, 18, '8456', 'Open-type fiber laser cutter', 'laser cutter fiber', 'No', null, null],
                ['Water chiller', 'CH-3000', 'Accessory', 'Accessory', 'nos', 95000, 18, '8418', null, 'chiller cooling', 'No', null, null],
            ],
            'Specs' => [
                ['Item code', 'Section', 'Parameter', 'Value', 'Unit', 'Note', 'Key', 'Print', 'Options', 'Follows'],
                ['FLC-3015', 'Laser source', 'Laser power', '3', 'kW', null, 'Yes', 'Yes', '3 | 4 | 6', null],
                ['FLC-3015', 'Cutting capacity', 'Mild steel max thickness', '20', 'mm', null, 'No', 'Yes', '20 | 22 | 25', 'Laser power'],
                ['FLC-3015', 'Machine', 'Working area', '3000 x 1500', 'mm', null, 'Yes', 'Yes', null, null],
            ],
            'Sub-products' => [
                ['Main code', 'Sub code or name', 'Role', 'Label', 'Qty', 'Per main item', 'Price', 'GST %', 'Default on', 'Note'],
                ['FLC-3015', 'CH-3000', 'Included', 'Accessory', 1, 'Yes', null, null, null, null],
                ['FLC-3015', 'Fume extractor', 'Optional', 'Accessory', 1, 'Yes', 65000, 18, 'No', null],
            ],
        ]), 'items-import-sample.xlsx');
    }

    /** "Download sample file" of the quotation line import (E5). */
    public function lineSample(Request $request): Response
    {
        abort_unless(QuotationLineImportController::allowed($this->context, $request), 403);

        return $this->download(XlsxWriter::make([
            'Lines' => [
                ['Item', 'Model', 'Description', 'Qty', 'Unit', 'Unit price', 'Disc %', 'GST %', 'Photo', 'Customer', 'Company', 'Phone', 'Email'],
                ['Steel water bottle 1 L', null, 'Brushed finish', 100, 'pcs', 250, 0, 18, 'bottle.png', 'Ravi Kumar', 'Apex Works', '+91 98765 43210', 'ravi@example.com'],
                ['Bottle cap', 'CAP-28', null, 100, 'pcs', 12.5, 5, 18, null, null, null, null, null],
            ],
        ]), 'quotation-lines-sample.xlsx');
    }

    private function download(string $content, string $name): Response
    {
        return response($content, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="'.$name.'"',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    private function authorizeImport(Request $request): void
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION);
        abort_unless($this->context->featureEnabled($request, Feature::CSV_IMPORT), 403, 'Importing is not turned on for your department.');
    }

    private function canFixPrice(Request $request): bool
    {
        return $this->context->canApprove($this->context->user($request), $this->context->department($request));
    }

    /**
     * The picture files chosen with the file, by lower-case file name. The
     * browser turns JPEG and WebP into PNG first; the image store re-draws
     * every one and refuses anything that is not a readable picture.
     *
     * @return array<string, UploadedFile>
     */
    private function pictures(Request $request): array
    {
        $request->validate([
            'pictures' => ['nullable', 'array', 'max:'.self::MAX_PICTURES],
            'pictures.*' => ['file', 'max:4096', 'extensions:png,gif,bmp'],
        ], [
            'pictures.max' => 'Choose at most '.self::MAX_PICTURES.' pictures at a time.',
            'pictures.*.max' => 'A picture can be at most 4 MB.',
            'pictures.*.extensions' => 'Pictures must be PNG, GIF or BMP files.',
        ]);

        $files = [];
        foreach ((array) $request->file('pictures', []) as $file) {
            if ($file instanceof UploadedFile) {
                $name = mb_strtolower($file->getClientOriginalName());
                $files[$name] = $file;
                $files[pathinfo($name, PATHINFO_FILENAME)] ??= $file;
            }
        }

        return $files;
    }

    /**
     * The Items, Specs and Sub-products rows of the uploaded file.
     *
     * @return array{0: array{items: list<array{row: int, cells: list<string|null>}>, specs: list<array{row: int, cells: list<string|null>}>, subs: list<array{row: int, cells: list<string|null>}>}, 1: array{items: ?string, specs: ?string, subs: ?string}, 2: string}
     */
    private function read(Request $request): array
    {
        $file = $request->file('file');
        $extension = $file instanceof UploadedFile ? mb_strtolower($file->getClientOriginalExtension()) : '';

        if ($extension === 'xls') {
            throw ValidationException::withMessages(['file' => 'Old Excel .xls files cannot be read. Save it as .xlsx (Excel Workbook) or CSV.']);
        }

        $excel = in_array($extension, ['xlsx', 'xlsm'], true);
        $validated = $request->validate([
            'file' => ['required', 'file', 'extensions:xlsx,xlsm,csv,txt', 'max:'.(($excel ? self::MAX_EXCEL_BYTES : QuotationLineImporter::MAX_BYTES) / 1024)],
            'mode' => ['required', 'in:'.ItemImporter::MODE_SKIP.','.ItemImporter::MODE_UPDATE],
        ], [
            'file.required' => 'Choose a file.',
            'file.max' => $excel ? 'An Excel file can be at most 10 MB.' : 'A CSV file can be at most 1 MB.',
            'file.extensions' => 'Choose an Excel .xlsx file or a CSV file.',
        ]);

        /** @var UploadedFile $upload */
        $upload = $validated['file'];
        $records = ['items' => [], 'specs' => [], 'subs' => []];
        $names = ['items' => null, 'specs' => null, 'subs' => null];

        if ($excel) {
            try {
                $reader = XlsxReader::open((string) $upload->getRealPath());
                $sheets = $reader->sheets();
                $roles = ItemImporter::sheetRoles($sheets, $reader->firstVisibleSheet());

                $records['items'] = $reader->rows($roles['items'], ItemImporter::MAX_ITEM_ROWS + 2, 30);
                $names['items'] = $sheets[$roles['items']]['name'];

                foreach (['specs', 'subs'] as $part) {
                    if ($roles[$part] !== null) {
                        $records[$part] = $reader->rows($roles[$part], ItemImporter::MAX_DETAIL_ROWS + 1, 30);
                        $names[$part] = $sheets[$roles[$part]]['name'];
                    }
                }
            } catch (XlsxException $problem) {
                throw ValidationException::withMessages(['file' => $problem->getMessage()]);
            }
        } else {
            // A CSV is read as the Items sheet only.
            $records['items'] = $this->lines->textRecords((string) $upload->get());
            $names['items'] = $upload->getClientOriginalName();
        }

        return [$records, $names, (string) $validated['mode']];
    }
}
