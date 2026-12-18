<?php

namespace App\Jobs;

use App\Actions\SalesExecutive\QuotationPdfExports;
use App\Actions\SalesExecutive\QuotationPdfRenderer;
use App\Models\Quotation;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Throwable;

/**
 * Makes one requested quotation PDF on the queue worker (see
 * QuotationPdfExports), so a long PDF never ties up the web server.
 */
class RenderQuotationPdf implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    /** A PDF the user is waiting for is not worth retrying minutes later. */
    public int $tries = 1;

    public int $timeout = 180;

    public function __construct(public string $exportId) {}

    public function handle(QuotationPdfExports $exports, QuotationPdfRenderer $renderer): void
    {
        // Expired, cancelled, or already taken by another renderer (a queue
        // worker and a spawned process may both be offered the same export).
        if (! $exports->claim($this->exportId)) {
            return;
        }

        $export = $exports->find($this->exportId);
        $quotation = $export === null ? null : Quotation::query()->find($export['quotation_id']);

        if ($export === null || ! $quotation instanceof Quotation || $quotation->department_id !== $export['department_id']) {
            $exports->markFailed($this->exportId);

            return;
        }

        try {
            $exports->store($this->exportId, $renderer->render($quotation));
        } catch (Throwable $exception) {
            $exports->markFailed($this->exportId);
            report($exception);
        }
    }
}
