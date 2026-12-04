<?php

namespace App\Actions\SalesExecutive;

use App\Models\PlatformSetting;

/**
 * Read-only company branding profile sourced from Super Admin platform
 * settings. Secrets are never stored here.
 */
class CompanyProfile
{
    /**
     * @return array{name:string, email:string, phone:string, address:string, logo_url:?string}
     */
    public function get(): array
    {
        $logo = PlatformSetting::get('company_logo');

        return [
            'name' => PlatformSetting::get('company_name', (string) config('app.name', 'QuoteFlow')) ?: 'QuoteFlow',
            'email' => (string) (PlatformSetting::get('company_email') ?? ''),
            'phone' => (string) (PlatformSetting::get('contact_number') ?? ''),
            'address' => (string) (PlatformSetting::get('company_address') ?? ''),
            'logo_url' => $logo ? asset('storage/'.$logo) : null,
        ];
    }
}
