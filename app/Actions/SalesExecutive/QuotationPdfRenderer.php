<?php

namespace App\Actions\SalesExecutive;

use App\Models\Quotation;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Support\Facades\View;

/**
 * Server-side PDF renderer for quotations. The PDF uses the same persisted
 * line/charge/tax totals that the application has already calculated; it never
 * recalculates prices from client input.
 */
class QuotationPdfRenderer
{
    public function __construct(private readonly CompanyProfile $companyProfile) {}

    public function render(Quotation $quotation): string
    {
        // Safety net: a long quotation with many pictures must not be cut off
        // by PHP's default 30-second limit halfway through the PDF.
        if (function_exists('set_time_limit') && (int) ini_get('max_execution_time') !== 0) {
            @set_time_limit(120);
        }

        $quotation->loadMissing([
            'customer',
            'items.image',
            'groups.image',
            'additionalCharges',
            'department',
            'assignedExecutive:id,name,email',
        ]);

        $html = View::make('pdf.quotation', [
            'quotation' => $quotation,
            'company' => $this->companyProfile->get($quotation->department),
            'department' => $quotation->department,
            'generatedAt' => now(),
        ])->render();

        $options = new Options;
        $options->set('isRemoteEnabled', false);
        $options->set('defaultFont', 'DejaVu Sans');

        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($html, 'UTF-8');
        $dompdf->setPaper('A4');
        $dompdf->render();

        // "Page n of m" on every page; CSS counters cannot know the total.
        $canvas = $dompdf->getCanvas();
        $font = $dompdf->getFontMetrics()->getFont('DejaVu Sans');
        if ($font !== null) {
            $canvas->page_text($canvas->get_width() - 80, $canvas->get_height() - 16, 'Page {PAGE_NUM} of {PAGE_COUNT}', $font, 7, [0.58, 0.64, 0.72]);
        }

        return (string) $dompdf->output();
    }
}
