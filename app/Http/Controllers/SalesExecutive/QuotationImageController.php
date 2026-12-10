<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\QuotationImageStore;
use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Http\Controllers\Controller;
use App\Models\QuotationImage;
use App\Support\Feature;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Pictures for quotation lines and groups: upload (for people who can
 * create or edit quotations) and viewing (for the department only). Files
 * live on the private disk and are only ever sent through these checks.
 */
class QuotationImageController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
        private readonly QuotationImageStore $images,
    ) {}

    public function store(Request $request): JsonResponse
    {
        $canWrite = $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_CREATE, Feature::MANUAL_QUOTATION_CREATION)
            || $this->context->can($request, SalesExecutivePermissions::QUOTATIONS_UPDATE, Feature::MANUAL_QUOTATION_CREATION);
        abort_unless($canWrite, 403, 'You are not allowed to add pictures to quotations.');

        $purpose = $request->input('purpose') === QuotationImage::PURPOSE_DESIGN_PAGE
            ? QuotationImage::PURPOSE_DESIGN_PAGE
            : QuotationImage::PURPOSE_PHOTO;
        $maxKilobytes = $purpose === QuotationImage::PURPOSE_DESIGN_PAGE ? QuotationImage::DESIGN_MAX_KILOBYTES : QuotationImage::MAX_KILOBYTES;

        $request->validate([
            'purpose' => ['nullable', 'in:'.implode(',', QuotationImage::PURPOSES)],
            'image' => ['required', 'file', 'mimes:png,gif,bmp', 'max:'.$maxKilobytes],
        ], [
            'image.mimes' => 'This file is not a picture that can be read.',
            'image.max' => 'The picture can be at most '.intdiv($maxKilobytes, 1024).' MB.',
        ]);

        $file = $request->file('image');
        abort_unless($file instanceof UploadedFile, 422);

        $image = $this->images->store($file, $this->context->department($request), $this->context->user($request), $purpose);

        return response()->json([
            'id' => $image->id,
            'url' => route('sales-executive.quotation-images.show', $image),
            'width' => $image->width,
            'height' => $image->height,
        ], 201);
    }

    public function show(Request $request, QuotationImage $image): StreamedResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::QUOTATIONS_VIEW);
        abort_unless($image->department_id === $this->context->department($request)->id, 404);

        return $this->images->response($image);
    }
}
