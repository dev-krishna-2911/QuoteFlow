<?php

namespace App\Actions\SalesExecutive;

use App\Models\Customer;
use App\Models\Department;
use App\Models\Item;
use App\Models\ItemSpecRow;
use App\Models\Product;
use App\Models\SpecField;
use App\Models\SpecFieldValue;
use Illuminate\Support\Collection;

/**
 * Reads a customer's message (WhatsApp, email or call notes; P3.16) on the
 * server, against the department's own customers, items, catalog and spec
 * values only. It returns the phone, email, a saved customer it names, and
 * one point per product asked for, with quantity and the specs asked. The
 * same points are the requirement checklist (P3.12). Nothing is saved here.
 *
 * @phpstan-type Ask array{name: ?string, number: ?float, unit: ?string, text: ?string, at_least: bool, label: string}
 * @phpstan-type Point array{text: string, label: string, quantity: int, quantity_given: bool, asks: list<Ask>, category: ?string, item: ?array{id: int, name: string}, product: ?array{id: int, name: string, sku: ?string}}
 */
class RequirementReader
{
    public const MAX_TEXT = 4000;

    public const MAX_POINTS = 50;

    /** Units read next to a number; quantities ("2 nos") are read apart. */
    private const UNITS = 'kw|kva|w|hp|mm|cm|mtr|m|kg|ton|tons|bar|nm|v|l|ml|inch|m\/min';

    private const WORD_NUMBERS = ['one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'seven' => 7, 'eight' => 8, 'nine' => 9, 'ten' => 10];

    /** Too common to name one item or product on their own. */
    private const GENERIC = ['machine', 'machines', 'laser', 'lasers', 'unit', 'units', 'with', 'annual', 'industrial', 'system', 'systems', 'cutting', 'station', 'service', 'services', 'quotation', 'please', 'price', 'required', 'need', 'model', 'standard'];

    private const GENERIC_CODE = ['svc', 'kit', 'set', 'demo'];

    /**
     * @return array{phone: ?string, email: ?string, customer: ?array{id: int, name: string, company: ?string, phone: ?string, email: ?string}, points: list<Point>}
     */
    public function read(Department $department, string $text): array
    {
        $raw = mb_substr($text, 0, self::MAX_TEXT);

        $email = preg_match('/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/u', $raw, $m) === 1 ? $m[0] : null;
        $phone = null;
        if (preg_match_all('/\+?\d[\d\s-]{8,16}\d/', $raw, $all) > 0) {
            foreach ($all[0] as $candidate) {
                $length = strlen($this->digits($candidate));
                if ($length >= 10 && $length <= 13) {
                    $phone = trim($candidate);
                    break;
                }
            }
        }

        $customer = $this->customer($department, $raw, $phone, $email);

        return [
            'phone' => $phone,
            'email' => $email,
            'customer' => $customer === null ? null : [
                'id' => $customer->id,
                'name' => $customer->name,
                'company' => $customer->company,
                'phone' => $customer->phone,
                'email' => $customer->email,
            ],
            'points' => $this->points($department, $raw),
        ];
    }

    /**
     * Only the checklist points; used to show a saved requirement.
     *
     * @return list<Point>
     */
    public function points(Department $department, string $text): array
    {
        $raw = mb_substr($text, 0, self::MAX_TEXT);
        if (trim($raw) === '') {
            return [];
        }

        $items = Item::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->with('specRows')
            ->orderBy('id')
            ->limit(1000)
            ->get();
        $products = Product::query()
            ->where('department_id', $department->id)
            ->where('status', 'active')
            ->orderBy('id')
            ->limit(1000)
            ->get(['id', 'name', 'sku']);
        $values = $this->specValues($department);

        $segments = preg_split('/\R|;|\band also\b|\balso need\b|\bplus\b/iu', (string) preg_replace('/[•·▪]/u', "\n", $raw)) ?: [];
        $points = [];

        foreach ($segments as $segment) {
            $segment = trim($segment);
            if (mb_strlen($segment) < 3 || count($points) >= self::MAX_POINTS) {
                continue;
            }

            foreach ($this->segmentPoints($segment, $items, $products, $values) as $point) {
                // The same catalog product or item twice is one point.
                $duplicate = collect($points)->contains(fn (array $have): bool => ($point['product'] !== null && $have['product'] !== null && $have['product']['id'] === $point['product']['id'])
                    || ($point['item'] !== null && $have['item'] !== null && $have['item']['id'] === $point['item']['id'] && $have['text'] === $point['text']));
                if (! $duplicate && count($points) < self::MAX_POINTS) {
                    $points[] = $point;
                }
            }
        }

        return $points;
    }

    /**
     * @param  Collection<int, Item>  $items
     * @param  Collection<int, Product>  $products
     * @param  list<array{field: string, value: string, words: list<string>}>  $values
     * @return list<Point>
     */
    private function segmentPoints(string $segment, Collection $items, Collection $products, array $values): array
    {
        $norm = $this->norm($segment);
        $words = $this->words($norm);
        $asks = [...$this->unitAsks($norm), ...$this->valueAsks($norm, $values)];
        [$quantity, $given] = $this->quantity($segment);
        $label = $this->label($segment);

        // Item: by code, then a distinctive name word; several hits are settled by the specs asked.
        $itemHits = $items->filter(fn (Item $item): bool => $this->codeHit((string) $item->code, $words) || $this->nameHit($item->name, $words));
        $category = null;
        if ($itemHits->isEmpty()) {
            $category = $items->pluck('category')->filter(fn ($value): bool => is_string($value) && mb_strlen(trim($value)) >= 4)
                ->map(fn (string $value): string => trim($value))
                ->unique()
                ->first(fn (string $value): bool => str_contains($norm, $this->norm($value)));
            if ($category !== null) {
                $itemHits = $items->filter(fn (Item $item): bool => $item->category !== null && $this->norm($item->category) === $this->norm($category));
            }
        }
        $item = $this->bestItem($itemHits, $asks, $words);

        // A segment with only specs ("3 kW, 10 mm MS") suggests the item meeting them.
        if ($item === null && $asks !== [] && $this->numericAsks($asks) !== []) {
            $item = $this->bestItem($items->filter(fn (Item $candidate): bool => $this->meetsAll($candidate, $asks)), $asks, $words);
        }

        // Catalog products; words already naming the item do not count twice.
        $itemWords = $item === null ? [] : $this->words($this->norm($item->name.' '.$item->category));
        $productWords = array_values(array_diff($words, $itemWords));
        $productHits = $products->filter(fn (Product $product): bool => $this->codeHit((string) $product->sku, $productWords) || $this->nameHit($product->name, $productWords))->values();

        $points = [];
        if ($item !== null || $category !== null || ($asks !== [] && $productHits->isEmpty())) {
            $points[] = [
                'text' => mb_substr($segment, 0, 200),
                'label' => $label,
                'quantity' => $quantity,
                'quantity_given' => $given,
                'asks' => $asks,
                'category' => $category ?? ($item?->category),
                'item' => $item === null ? null : ['id' => $item->id, 'name' => $item->name],
                'product' => null,
            ];
        }

        // Extras next to a machine get qty 1; on their own line they take the line's quantity.
        $alone = $points === [] && $productHits->count() === 1;
        foreach ($productHits as $product) {
            $points[] = [
                'text' => mb_substr($segment, 0, 200),
                'label' => $points === [] ? $label : $product->name,
                'quantity' => $alone ? $quantity : 1,
                'quantity_given' => $alone && $given,
                'asks' => [],
                'category' => null,
                'item' => null,
                'product' => ['id' => $product->id, 'name' => $product->name, 'sku' => $product->sku],
            ];
        }

        return $points;
    }

    /**
     * "5 kw", "up to 10 mm", "max 3 kW".
     *
     * @return list<Ask>
     */
    private function unitAsks(string $norm): array
    {
        $asks = [];
        if (preg_match_all('/(up\s*to|upto|max(?:imum)?|at\s*least|min(?:imum)?)?\s*(\d+(?:\.\d+)?)\s*('.self::UNITS.')\b/u', $norm, $all, PREG_SET_ORDER) > 0) {
            foreach ($all as $m) {
                $unit = $this->unit($m[3]);
                $number = (float) $m[2];
                $asks[] = [
                    'name' => null,
                    'number' => $number,
                    'unit' => $unit,
                    'text' => null,
                    'at_least' => trim($m[1]) !== '',
                    'label' => $this->number($number).' '.$this->unitLabel($unit),
                ];
            }
        }

        return $asks;
    }

    /**
     * Words naming a value of the department's text spec fields ("ms" finds Mild steel).
     *
     * @param  list<array{field: string, value: string, words: list<string>}>  $values
     * @return list<Ask>
     */
    private function valueAsks(string $norm, array $values): array
    {
        $asks = [];
        $padded = ' '.preg_replace('/[^\p{L}\p{N}.]+/u', ' ', $norm).' ';
        $fields = [];
        foreach ($values as $value) {
            if (isset($fields[$value['field']])) {
                continue;
            }
            foreach ($value['words'] as $phrase) {
                if (mb_strlen($phrase) >= 2 && str_contains($padded, ' '.$phrase.' ')) {
                    $fields[$value['field']] = true;
                    $asks[] = ['name' => $value['field'], 'number' => null, 'unit' => null, 'text' => $value['value'], 'at_least' => false, 'label' => $value['value']];
                    break;
                }
            }
        }

        return $asks;
    }

    /**
     * @return list<array{field: string, value: string, words: list<string>}>
     */
    private function specValues(Department $department): array
    {
        $fields = SpecField::query()
            ->where('department_id', $department->id)
            ->whereNull('archived_at')
            ->where('type', 'text')
            ->with(['values' => fn ($query) => $query->whereNull('archived_at')])
            ->limit(SpecField::MAX_FIELDS)
            ->get();

        $values = [];
        foreach ($fields as $field) {
            foreach ($field->values as $value) {
                /** @var SpecFieldValue $value */
                $words = [$this->norm($value->value)];
                foreach (explode(',', (string) $value->keywords) as $keyword) {
                    if (trim($keyword) !== '') {
                        $words[] = $this->norm($keyword);
                    }
                }
                // Longer phrases first, so "mild steel" wins over "steel".
                usort($words, fn (string $a, string $b): int => mb_strlen($b) <=> mb_strlen($a));
                $values[] = ['field' => $field->name, 'value' => $value->value, 'words' => $words];
            }
        }

        return $values;
    }

    /**
     * @param  Collection<int, Item>  $items
     * @param  list<Ask>  $asks
     * @param  list<string>  $words
     */
    private function bestItem(Collection $items, array $asks, array $words): ?Item
    {
        if ($items->isEmpty()) {
            return null;
        }

        return $items->sortByDesc(fn (Item $item): int => ($this->meetsAll($item, $asks) ? 100 : 0)
            + count(array_intersect($words, $this->words($this->norm($item->name.' '.$item->code))))
            - $item->id / 100000)->first();
    }

    /**
     * Whether the item's spec rows meet every number asked. Power is exact;
     * "max", thickness, capacity and "up to" mean at least.
     *
     * @param  list<Ask>  $asks
     */
    private function meetsAll(Item $item, array $asks): bool
    {
        $numeric = $this->numericAsks($asks);
        if ($numeric === []) {
            return false;
        }

        foreach ($numeric as $ask) {
            $hit = $item->specRows->contains(function (ItemSpecRow $row) use ($ask): bool {
                $value = $this->leadingNumber((string) $row->value);
                if ($value === null || $this->unit(mb_strtolower(trim((string) $row->unit))) !== $ask['unit']) {
                    return false;
                }

                return self::atLeast($row->name) || $ask['at_least'] ? $value >= (float) $ask['number'] : abs($value - (float) $ask['number']) < 0.0001;
            });
            if (! $hit) {
                return false;
            }
        }

        return true;
    }

    /** Spec names whose number is a limit, not an exact match. */
    public static function atLeast(string $name): bool
    {
        return preg_match('/^max|thickness|capacity|up to|upto/i', trim($name)) === 1;
    }

    /**
     * @param  list<Ask>  $asks
     * @return list<Ask>
     */
    private function numericAsks(array $asks): array
    {
        return array_values(array_filter($asks, fn (array $ask): bool => $ask['number'] !== null && $ask['unit'] !== null));
    }

    /**
     * "qty 3", "2 nos", "3 x", "2 fiber lasers", "two".
     *
     * @return array{0: int, 1: bool}
     */
    private function quantity(string $segment): array
    {
        $patterns = [
            '/(?:qty|quantity)\s*[:=-]?\s*(\d{1,5})/i',
            '/\b(\d{1,4})\s*(?:nos?|pcs|pieces|units?|sets?|machines?|kits?)\b/i',
            '/^\s*(\d{1,4})\s*(?:x|×)\s/iu',
            '/^[\s\-*•]*(?:(?:we|i)\s+need\s+|need\s+)?(\d{1,3})\s+(?!(?:'.self::UNITS.'|w)\b)(?=[a-z])/iu',
            '/^[\s\-*•]*(?:(?:we|i)\s+need\s+|need\s+)?(one|two|three|four|five|six|seven|eight|nine|ten)\b/iu',
        ];
        foreach ($patterns as $pattern) {
            if (preg_match($pattern, $segment, $m) === 1) {
                $value = self::WORD_NUMBERS[mb_strtolower($m[1])] ?? (int) $m[1];

                return [max(1, min(QuotationCalculator::MAX_QUANTITY, $value)), true];
            }
        }

        return [1, false];
    }

    /** The point as the customer wrote it, without bullets or list numbers. */
    private function label(string $segment): string
    {
        $label = trim((string) preg_replace(['/^[\s\-*•]+/u', '/^\d{1,2}[.)]\s+/u'], '', $segment));

        return mb_substr($label === '' ? $segment : $label, 0, 160);
    }

    /**
     * @param  list<string>  $words
     */
    private function codeHit(string $code, array $words): bool
    {
        $code = $this->norm($code);
        if ($code === '') {
            return false;
        }
        if (in_array($code, $words, true)) {
            return true;
        }

        foreach (preg_split('/[-_\/\s]+/u', $code) ?: [] as $part) {
            if (mb_strlen($part) >= 3 && ! ctype_digit($part) && ! in_array($part, self::GENERIC_CODE, true) && ! in_array($part, self::GENERIC, true) && in_array($part, $words, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<string>  $words
     */
    private function nameHit(string $name, array $words): bool
    {
        foreach ($this->words($this->norm($name)) as $word) {
            if (mb_strlen($word) >= 5 && ! in_array($word, self::GENERIC, true) && in_array($word, $words, true)) {
                return true;
            }
        }

        return false;
    }

    private function customer(Department $department, string $raw, ?string $phone, ?string $email): ?Customer
    {
        // Archived customers are hidden (P6).
        $query = fn () => Customer::query()->where('department_id', $department->id)->whereNull('archived_at')->orderBy('id');

        if ($phone !== null) {
            $digits = $this->digits($phone);
            $hit = $query()->whereNotNull('phone')->lazy(200)
                ->first(fn (Customer $customer): bool => ($have = $this->digits((string) $customer->phone)) !== '' && strlen($have) >= 7
                    && (str_ends_with($digits, $have) || str_ends_with($have, $digits)));
            if ($hit !== null) {
                return $hit;
            }
        }

        if ($email !== null) {
            $hit = $query()->whereRaw('lower(email) = ?', [mb_strtolower($email)])->first();
            if ($hit !== null) {
                return $hit;
            }
        }

        $norm = $this->norm($raw);

        return $query()->lazy(200)->first(function (Customer $customer) use ($norm): bool {
            $company = $this->norm((string) $customer->company);
            $name = $this->norm($customer->name);

            return (mb_strlen($company) >= 4 && str_contains($norm, $company)) || (mb_strlen($name) >= 5 && str_contains($norm, $name));
        });
    }

    private function unit(string $unit): string
    {
        return match ($unit) {
            'mtr' => 'm',
            'tons' => 'ton',
            default => $unit,
        };
    }

    private function unitLabel(string $unit): string
    {
        return match ($unit) {
            'kw' => 'kW',
            'kva' => 'kVA',
            'w' => 'W',
            'hp' => 'HP',
            'v' => 'V',
            'l' => 'L',
            default => $unit,
        };
    }

    private function number(float $number): string
    {
        return rtrim(rtrim(number_format($number, 2, '.', ''), '0'), '.');
    }

    private function leadingNumber(string $value): ?float
    {
        return preg_match('/-?\d+(?:\.\d+)?/', str_replace(',', '', $value), $m) === 1 ? (float) $m[0] : null;
    }

    private function digits(string $value): string
    {
        return (string) preg_replace('/\D+/', '', $value);
    }

    private function norm(string $value): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', mb_strtolower($value)));
    }

    /**
     * @return list<string>
     */
    private function words(string $norm): array
    {
        $clean = (string) preg_replace('/\.(?!\d)/u', ' ', (string) preg_replace('/[^\p{L}\p{N}.\-\s]/u', ' ', $norm));

        return array_values(array_filter(preg_split('/\s+/u', $clean) ?: [], fn (string $word): bool => $word !== ''));
    }
}
