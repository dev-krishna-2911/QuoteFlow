<?php

namespace App\Actions\SalesExecutive;

use App\Models\Department;
use App\Models\QuotationImage;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Stores quotation pictures. Every upload is decoded and drawn again with
 * PHP's GD and saved as a new PNG, so what is kept is always a plain image:
 * no metadata, nothing hidden after the picture data, and never a file that
 * only pretends to be an image. The browser converts photos (JPEG, WebP...)
 * to PNG first, because this PHP's GD cannot read JPEG or WebP.
 */
final class QuotationImageStore
{
    /** Image types this GD can read. */
    private const READABLE = [IMAGETYPE_PNG, IMAGETYPE_GIF, IMAGETYPE_BMP];

    public function store(UploadedFile $file, Department $department, User $user, string $purpose = QuotationImage::PURPOSE_PHOTO): QuotationImage
    {
        $path = $file->getRealPath();
        $info = $path === false ? false : @getimagesize($path);

        if ($info === false || ! in_array($info[2], self::READABLE, true)) {
            throw ValidationException::withMessages(['image' => 'This file is not a picture that can be read.']);
        }

        [$width, $height] = $info;

        if ($width < 1 || $height < 1 || $width > QuotationImage::MAX_SOURCE_SIDE || $height > QuotationImage::MAX_SOURCE_SIDE) {
            throw ValidationException::withMessages(['image' => 'The picture is too large. Use one under '.QuotationImage::MAX_SOURCE_SIDE.' pixels on each side.']);
        }

        $source = @imagecreatefromstring((string) file_get_contents($path));

        if ($source === false) {
            throw ValidationException::withMessages(['image' => 'This file is not a picture that can be read.']);
        }

        $scale = min(1, QuotationImage::maxSide($purpose) / max($width, $height));
        $newWidth = max(1, (int) round($width * $scale));
        $newHeight = max(1, (int) round($height * $scale));

        $canvas = imagecreatetruecolor($newWidth, $newHeight);

        if ($canvas === false) {
            throw ValidationException::withMessages(['image' => 'The picture could not be processed.']);
        }

        imagealphablending($canvas, false);
        imagesavealpha($canvas, true);
        $transparent = imagecolorallocatealpha($canvas, 255, 255, 255, 127);

        if ($transparent !== false) {
            imagefilledrectangle($canvas, 0, 0, $newWidth, $newHeight, $transparent);
        }

        imagecopyresampled($canvas, $source, 0, 0, 0, 0, $newWidth, $newHeight, $width, $height);

        ob_start();
        imagepng($canvas, null, 6);
        $png = (string) ob_get_clean();

        $relative = 'quotation-images/'.$department->id.'/'.Str::uuid().'.png';
        Storage::disk(QuotationImage::DISK)->put($relative, $png);

        return QuotationImage::create([
            'department_id' => $department->id,
            'purpose' => $purpose,
            'uploaded_by' => $user->id,
            'path' => $relative,
            'width' => $newWidth,
            'height' => $newHeight,
            'size' => strlen($png),
        ]);
    }

    /**
     * Sends the stored PNG; callers check who may see it first. Public link
     * pictures are checked again on every view, so a hidden picture or a
     * closed link stops showing at once instead of living on in a cache.
     */
    public function response(QuotationImage $image, bool $revalidate = false): StreamedResponse
    {
        $disk = Storage::disk(QuotationImage::DISK);
        abort_unless($disk->exists($image->path), 404);

        return $disk->response($image->path, null, [
            'Content-Type' => 'image/png',
            'Cache-Control' => $revalidate ? 'private, no-cache' : 'private, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => 'inline',
        ]);
    }

    /** The picture as a data URI, for the PDF (dompdf reads it without a web request). */
    public function dataUri(?QuotationImage $image, bool $opaque = false): ?string
    {
        if (! $image instanceof QuotationImage) {
            return null;
        }

        $disk = Storage::disk(QuotationImage::DISK);

        if (! $disk->exists($image->path)) {
            return null;
        }

        $png = (string) $disk->get($image->path);

        if ($opaque) {
            $png = $this->flattenOntoWhite($png) ?? $png;
        }

        return 'data:image/png;base64,'.base64_encode($png);
    }

    /**
     * Every stored picture keeps an alpha channel, and dompdf splits alpha
     * off pixel by pixel in PHP: about 3 seconds for one A4-sized page, so a
     * quotation with an 8-page annexure ran past PHP's 30-second limit and
     * the download failed. A page printed alone on white paper looks the same
     * flattened onto white, and an opaque PNG is embedded almost as-is.
     * Only for whole pages (datasheet, annexure, added design pages); logos
     * and product pictures keep their transparency.
     */
    private function flattenOntoWhite(string $png): ?string
    {
        $source = @imagecreatefromstring($png);

        if ($source === false) {
            return null;
        }

        $width = imagesx($source);
        $height = imagesy($source);
        $canvas = imagecreatetruecolor($width, $height);

        if ($canvas === false) {
            return null;
        }

        $white = imagecolorallocate($canvas, 255, 255, 255);

        if ($white !== false) {
            imagefilledrectangle($canvas, 0, 0, $width, $height, $white);
        }

        imagealphablending($canvas, true);
        imagecopy($canvas, $source, 0, 0, 0, 0, $width, $height);
        imagesavealpha($canvas, false);

        ob_start();
        imagepng($canvas, null, 6);

        return (string) ob_get_clean();
    }
}
