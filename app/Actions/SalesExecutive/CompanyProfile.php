<?php

namespace App\Actions\SalesExecutive;

use App\Models\Department;
use App\Models\PlatformSetting;
use App\Support\IndianStates;
use Illuminate\Support\Facades\Storage;

/**
 * Company details printed on quotations: the department's own (its admin's
 * "Company details" page) where set, else the Super Admin platform settings.
 * An employee's Quotation profile can still override each one per quotation.
 * Secrets are never stored here.
 */
class CompanyProfile
{
    /**
     * @return array{name:string, email:string, phone:string, address:string, gst:string, state:string, logo_url:?string}
     */
    public function get(?Department $department = null): array
    {
        $logo = $this->logoPath($department);
        $own = fn (?string $value): ?string => trim((string) $value) !== '' ? trim((string) $value) : null;

        return [
            'name' => $own($department?->company_name) ?? (PlatformSetting::get('company_name', (string) config('app.name', 'QuoteFlow')) ?: 'QuoteFlow'),
            'email' => (string) (PlatformSetting::get('company_email') ?? ''),
            'phone' => (string) (PlatformSetting::get('contact_number') ?? ''),
            'address' => $own($department?->company_address) ?? (string) (PlatformSetting::get('company_address') ?? ''),
            'gst' => (string) $own($department?->company_gst),
            // GST state code ("24"), from the chosen state or else the GSTIN.
            'state' => (string) ($own($department?->company_state) ?? IndianStates::codeFromGstin($department?->company_gst)),
            'logo_url' => $logo === null ? null : asset('storage/'.$logo),
        ];
    }

    /** The logo as a PNG data URI: dompdf reads it without a web request. */
    public function logoDataUri(?Department $department = null): ?string
    {
        $path = $this->logoPath($department);
        $disk = Storage::disk('public');

        if ($path === null || ! $disk->exists($path)) {
            return null;
        }

        $image = @imagecreatefromstring((string) $disk->get($path));

        if ($image === false) {
            return null;
        }

        imagesavealpha($image, true);
        ob_start();
        imagepng($image);

        return 'data:image/png;base64,'.base64_encode((string) ob_get_clean());
    }

    /** Path on the public disk. */
    private function logoPath(?Department $department): ?string
    {
        return $department?->logo_path ?: (PlatformSetting::get('company_logo') ?: null);
    }
}
