<?php

namespace App\Console\Commands;

use App\Actions\SalesExecutive\QuotationPdfExports;
use App\Actions\SalesExecutive\QuotationPdfRenderer;
use App\Jobs\RenderQuotationPdf;
use Illuminate\Console\Command;

/**
 * Renders one background PDF export in its own PHP process. Started by
 * QuotationPdfExports::spawnRenderer() when the app runs on PHP's built-in
 * server (`php artisan serve`), which answers one request at a time: a PDF
 * rendered inside it would make every page switch wait for it.
 */
class RenderQuotationPdfExport extends Command
{
    protected $signature = 'quotations:render-pdf-export {export : The export id}';

    protected $description = 'Render one queued quotation PDF export (internal)';

    protected $hidden = true;

    public function handle(QuotationPdfExports $exports, QuotationPdfRenderer $renderer): int
    {
        (new RenderQuotationPdf((string) $this->argument('export')))->handle($exports, $renderer);

        return self::SUCCESS;
    }
}
