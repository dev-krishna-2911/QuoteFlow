<?php

namespace App\Support;

/**
 * The Indian states and union territories with their GST state codes (the
 * first two digits of a GSTIN). One list for the server and the pages (sent
 * as a prop), so they never drift.
 *
 * GST: the same state on both sides means CGST + SGST, different states
 * (or a customer outside India) mean IGST.
 */
final class IndianStates
{
    /**
     * GST state code => name. PHP stores "10" to "38" as integer keys, so
     * read codes through codes() / options(), which give them as text.
     *
     * @var array<int|string, string>
     */
    public const STATES = [
        '01' => 'Jammu and Kashmir',
        '02' => 'Himachal Pradesh',
        '03' => 'Punjab',
        '04' => 'Chandigarh',
        '05' => 'Uttarakhand',
        '06' => 'Haryana',
        '07' => 'Delhi',
        '08' => 'Rajasthan',
        '09' => 'Uttar Pradesh',
        '10' => 'Bihar',
        '11' => 'Sikkim',
        '12' => 'Arunachal Pradesh',
        '13' => 'Nagaland',
        '14' => 'Manipur',
        '15' => 'Mizoram',
        '16' => 'Tripura',
        '17' => 'Meghalaya',
        '18' => 'Assam',
        '19' => 'West Bengal',
        '20' => 'Jharkhand',
        '21' => 'Odisha',
        '22' => 'Chhattisgarh',
        '23' => 'Madhya Pradesh',
        '24' => 'Gujarat',
        '26' => 'Dadra and Nagar Haveli and Daman and Diu',
        '27' => 'Maharashtra',
        '29' => 'Karnataka',
        '30' => 'Goa',
        '31' => 'Lakshadweep',
        '32' => 'Kerala',
        '33' => 'Tamil Nadu',
        '34' => 'Puducherry',
        '35' => 'Andaman and Nicobar Islands',
        '36' => 'Telangana',
        '37' => 'Andhra Pradesh',
        '38' => 'Ladakh',
    ];

    /** @var array<string, string> other spellings (normalised) => code */
    private const ALIASES = [
        'jk' => '01', 'j k' => '01', 'jammu kashmir' => '01', 'jammu' => '01', 'kashmir' => '01',
        'hp' => '02', 'himachal' => '02',
        'pb' => '03',
        'ch' => '04',
        'uk' => '05', 'ut' => '05', 'uttaranchal' => '05',
        'hr' => '06',
        'dl' => '07', 'new delhi' => '07', 'nct of delhi' => '07', 'nct delhi' => '07',
        'rj' => '08',
        'up' => '09',
        'br' => '10',
        'sk' => '11',
        'ar' => '12',
        'nl' => '13',
        'mn' => '14',
        'mz' => '15',
        'tr' => '16',
        'ml' => '17',
        'as' => '18',
        'wb' => '19', 'bengal' => '19',
        'jh' => '20',
        'od' => '21', 'or' => '21', 'orissa' => '21',
        'cg' => '22', 'ct' => '22', 'chattisgarh' => '22',
        'mp' => '23',
        'gj' => '24', 'gujrat' => '24', 'gujarath' => '24',
        'dd' => '26', 'dn' => '26', 'daman and diu' => '26', 'daman diu' => '26', 'dadra and nagar haveli' => '26', 'dadra nagar haveli' => '26', 'dnh' => '26', 'dnhdd' => '26',
        'mh' => '27', 'maharastra' => '27',
        'ka' => '29', 'karnatak' => '29',
        'ga' => '30',
        'ld' => '31',
        'kl' => '32',
        'tn' => '33', 'tamilnadu' => '33',
        'py' => '34', 'pondicherry' => '34', 'pondy' => '34',
        'an' => '35', 'andaman' => '35', 'andaman nicobar' => '35',
        'ts' => '36', 'tg' => '36', 'telengana' => '36',
        'ap' => '37',
        'la' => '38',
    ];

    /** A state's code from a name, a code ("24") or a common short form ("GJ"); null when unknown. */
    public static function code(?string $state): ?string
    {
        $key = trim((string) preg_replace('/[^a-z0-9]+/', ' ', mb_strtolower(trim((string) $state))));
        if ($key === '') {
            return null;
        }

        if (preg_match('/^\d{1,2}$/', $key) === 1) {
            $code = str_pad($key, 2, '0', STR_PAD_LEFT);

            return isset(self::STATES[$code]) ? $code : null;
        }

        foreach (self::STATES as $code => $name) {
            if ($key === trim((string) preg_replace('/[^a-z0-9]+/', ' ', mb_strtolower($name)))) {
                return self::text($code);
            }
        }

        return self::ALIASES[$key] ?? self::ALIASES[str_replace(' ', '', $key)] ?? null;
    }

    /** The code a GSTIN starts with, when it is a GSTIN of a known state. */
    public static function codeFromGstin(?string $gstin): ?string
    {
        $gstin = strtoupper(trim((string) $gstin));

        return preg_match('/^(\d{2})[A-Z0-9]{13}$/', $gstin, $match) === 1 && isset(self::STATES[$match[1]]) ? $match[1] : null;
    }

    /** A known state as its standard name; anything else is kept as typed (a foreign state). */
    public static function normalize(?string $state): ?string
    {
        $state = trim((string) $state);
        if ($state === '') {
            return null;
        }

        $code = self::code($state);

        return $code === null ? $state : self::STATES[$code];
    }

    public static function isIndia(?string $country): bool
    {
        $country = trim(mb_strtolower((string) $country));

        return $country === '' || in_array($country, ['india', 'in', 'ind', 'bharat'], true);
    }

    /**
     * Where a party is for GST: its state's code, else its GSTIN's; "abroad"
     * outside India; null when not known.
     */
    public static function placeOf(?string $state, ?string $gstin, ?string $country = null): ?string
    {
        if (! self::isIndia($country)) {
            return 'abroad';
        }

        return self::code($state) ?? self::codeFromGstin($gstin);
    }

    /**
     * How the GST is split between two places: "intra" (CGST + SGST) for the
     * same state, "inter" (IGST) otherwise, null when either is unknown.
     */
    public static function split(?string $companyPlace, ?string $customerPlace): ?string
    {
        if ($companyPlace === null || $customerPlace === null || $companyPlace === 'abroad') {
            return null;
        }

        return $companyPlace === $customerPlace ? 'intra' : 'inter';
    }

    /** @return list<string> every state code, as text ("01" … "38") */
    public static function codes(): array
    {
        return array_map(self::text(...), array_keys(self::STATES));
    }

    /** A code key as its 2-digit text. */
    private static function text(int|string $code): string
    {
        return str_pad((string) $code, 2, '0', STR_PAD_LEFT);
    }

    /**
     * For the pages: each state with its other spellings ("gj", "orissa"),
     * so the browser reads a typed state the same way as the server.
     *
     * @return list<array{code: string, name: string, aliases: list<string>}>
     */
    public static function options(): array
    {
        $aliases = [];
        foreach (self::ALIASES as $alias => $code) {
            $aliases[$code][] = $alias;
        }

        $options = [];
        foreach (self::STATES as $code => $name) {
            $code = self::text($code);
            $options[] = ['code' => $code, 'name' => $name, 'aliases' => $aliases[$code] ?? []];
        }
        usort($options, fn (array $a, array $b): int => strcmp($a['name'], $b['name']));

        return $options;
    }
}
