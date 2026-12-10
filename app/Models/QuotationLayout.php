<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * How a quotation prints: heading, colour, which sections show and in what
 * order, and the item table columns. Shared by a department. A quotation
 * keeps a snapshot (see snapshot()), so editing a layout never changes a
 * saved quotation.
 *
 * Every reader goes through normalize(), so an old snapshot or a layout
 * saved before a section existed still prints in a sensible order.
 *
 * @property int $id
 * @property int $department_id
 * @property string $title
 * @property string $heading
 * @property string $accent_color
 * @property list<array{key: string, enabled: bool}> $sections
 * @property list<string> $columns
 * @property array<string, mixed> $options
 * @property bool $is_default
 * @property int $version
 * @property int|null $created_by
 * @property int|null $updated_by
 * @property Carbon|null $archived_at
 * @property Carbon|null $created_at
 * @property array<string, mixed>|null $design
 * @property Carbon|null $updated_at
 *
 * @phpstan-type LayoutPage array{image_id: int, use: string}
 * @phpstan-type LayoutOwnDesign array{pages: list<LayoutPage>, margins: array{top: float, right: float, bottom: float, left: float}, print_company: bool}
 * @phpstan-type LayoutDesign array{id: int|null, title: string, version: int, heading: string, accent_color: string, sections: list<array{key: string, enabled: bool}>, columns: list<string>, options: array{spec_placement: string, key_specs: bool, included: bool, unchosen_extras: bool}, design: LayoutOwnDesign|null}
 */
#[Fillable([
    'department_id', 'title', 'heading', 'accent_color', 'sections', 'columns',
    'options', 'design', 'is_default', 'version', 'created_by', 'updated_by', 'archived_at',
])]
class QuotationLayout extends Model
{
    /** Sections in their default order. The item table cannot be turned off. */
    public const SECTIONS = [
        'header' => 'Company header',
        'customer' => 'Customer details',
        'items' => 'Item table',
        'totals' => 'Totals and charges',
        'terms' => 'Terms',
        'signature' => 'Signature',
    ];

    /**
     * Item table columns. "item" is always first and "amount" always last;
     * the ones between can be turned off and reordered.
     */
    public const COLUMNS = [
        'item' => 'Item',
        'description' => 'Description',
        'qty' => 'Qty',
        'unit_price' => 'Unit price',
        'discount' => 'Discount %',
        'tax' => 'Tax %',
        'amount' => 'Amount',
    ];

    /** Middle columns shown by the built-in Standard layout. */
    public const DEFAULT_COLUMNS = ['item', 'unit_price', 'qty', 'discount', 'tax', 'amount'];

    /** Where technical spec tables print, once items carry specs. */
    public const SPEC_PLACEMENTS = ['section', 'under_item', 'none'];

    public const DEFAULT_HEADING = 'QUOTATION';

    public const DEFAULT_COLOR = '#1e3a8a';

    public const MAX_LAYOUTS = 30;

    /**
     * How each page of an own design is used (E2). "first" and "rest" let the
     * first page look different; "append" prints the page after the
     * quotation, for example terms or a company profile.
     */
    public const PAGE_USES = [
        'all' => 'Background, all pages',
        'first' => 'Background, page 1',
        'rest' => 'Background, page 2 on',
        'append' => 'Add after quotation',
        'unused' => "Don't use",
    ];

    public const MAX_DESIGN_PAGES = 6;

    /** Largest writing-area margin, in millimetres (A4 is 210 x 297). */
    public const MAX_MARGIN_MM = 120;

    protected function casts(): array
    {
        return [
            'sections' => 'array',
            'columns' => 'array',
            'options' => 'array',
            'design' => 'array',
            'is_default' => 'boolean',
            'version' => 'integer',
            'archived_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Department, $this> */
    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    /** @return BelongsTo<User, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** @param  Builder<self>  $query */
    public function scopeActive(Builder $query): void
    {
        $query->whereNull('archived_at');
    }

    /**
     * The frozen copy a quotation keeps.
     *
     * @return LayoutDesign
     */
    public function snapshot(): array
    {
        return self::normalize([
            'id' => $this->id,
            'title' => $this->title,
            'version' => $this->version,
            'heading' => $this->heading,
            'accent_color' => $this->accent_color,
            'sections' => $this->sections,
            'columns' => $this->columns,
            'options' => $this->options,
            'design' => $this->design,
        ]);
    }

    /**
     * The design used when a quotation has no layout: today's look.
     *
     * @return LayoutDesign
     */
    public static function builtIn(): array
    {
        return self::normalize(['title' => 'Standard (built in)']);
    }

    /**
     * Cleans any stored or submitted layout into the one shape every renderer
     * reads. Unknown keys are dropped, missing sections are added after their
     * natural neighbour, the item table is always on, and the columns always
     * start with Item and end with Amount.
     *
     * @param  array<string, mixed>|null  $layout
     * @return LayoutDesign
     */
    public static function normalize(?array $layout): array
    {
        $layout ??= [];

        $sections = [];
        foreach (is_array($layout['sections'] ?? null) ? $layout['sections'] : [] as $section) {
            $key = is_array($section) ? ($section['key'] ?? null) : null;
            if (is_string($key) && isset(self::SECTIONS[$key]) && ! isset($sections[$key])) {
                $sections[$key] = $key === 'items' || (bool) ($section['enabled'] ?? true);
            }
        }

        // Add sections the stored layout does not know yet, after the section
        // that comes before them in the default order.
        $ordered = array_keys($sections);
        $defaults = array_keys(self::SECTIONS);
        foreach ($defaults as $position => $key) {
            if (in_array($key, $ordered, true)) {
                continue;
            }
            $before = $position > 0 ? array_search($defaults[$position - 1], $ordered, true) : false;
            array_splice($ordered, $before === false ? ($position === 0 ? 0 : count($ordered)) : $before + 1, 0, [$key]);
            $sections[$key] = true;
        }

        $middle = [];
        foreach (is_array($layout['columns'] ?? null) ? $layout['columns'] : self::DEFAULT_COLUMNS as $column) {
            if (is_string($column) && isset(self::COLUMNS[$column]) && ! in_array($column, ['item', 'amount'], true) && ! in_array($column, $middle, true)) {
                $middle[] = $column;
            }
        }

        $options = is_array($layout['options'] ?? null) ? $layout['options'] : [];
        $placement = $options['spec_placement'] ?? 'section';
        $color = is_string($layout['accent_color'] ?? null) ? strtolower($layout['accent_color']) : '';
        $heading = is_string($layout['heading'] ?? null) ? trim($layout['heading']) : '';

        return [
            'id' => isset($layout['id']) && is_numeric($layout['id']) ? (int) $layout['id'] : null,
            'title' => is_string($layout['title'] ?? null) && $layout['title'] !== '' ? $layout['title'] : 'Standard (built in)',
            'version' => isset($layout['version']) && is_numeric($layout['version']) ? max(1, (int) $layout['version']) : 1,
            'heading' => $heading !== '' ? mb_substr($heading, 0, 40) : self::DEFAULT_HEADING,
            'accent_color' => preg_match('/^#[0-9a-f]{6}$/', $color) === 1 ? $color : self::DEFAULT_COLOR,
            'sections' => array_map(fn (string $key): array => ['key' => $key, 'enabled' => $sections[$key] ?? true], $ordered),
            'columns' => ['item', ...$middle, 'amount'],
            'options' => [
                'spec_placement' => is_string($placement) && in_array($placement, self::SPEC_PLACEMENTS, true) ? $placement : 'section',
                'key_specs' => (bool) ($options['key_specs'] ?? true),
                'included' => (bool) ($options['included'] ?? true),
                'unchosen_extras' => (bool) ($options['unchosen_extras'] ?? false),
            ],
            'design' => self::normalizeDesign($layout['design'] ?? null),
        ];
    }

    /**
     * An own letterhead design, or null. Pages point at department design
     * pictures by id (the controller checks they belong to the department);
     * margins are clamped to the page.
     *
     * @return LayoutOwnDesign|null
     */
    public static function normalizeDesign(mixed $design): ?array
    {
        if (! is_array($design)) {
            return null;
        }

        $pages = [];
        foreach (is_array($design['pages'] ?? null) ? $design['pages'] : [] as $page) {
            if (! is_array($page) || ! is_numeric($page['image_id'] ?? null) || count($pages) >= self::MAX_DESIGN_PAGES) {
                continue;
            }
            $use = is_string($page['use'] ?? null) && isset(self::PAGE_USES[$page['use']]) ? $page['use'] : 'unused';
            $pages[] = ['image_id' => (int) $page['image_id'], 'use' => $use];
        }

        if ($pages === []) {
            return null;
        }

        $margins = is_array($design['margins'] ?? null) ? $design['margins'] : [];
        $margin = fn (string $side, float $fallback): float => is_numeric($margins[$side] ?? null)
            ? round(max(0, min(self::MAX_MARGIN_MM, (float) $margins[$side])), 1)
            : $fallback;

        return [
            'pages' => $pages,
            'margins' => [
                'top' => $margin('top', 40),
                'right' => $margin('right', 15),
                'bottom' => $margin('bottom', 30),
                'left' => $margin('left', 15),
            ],
            'print_company' => (bool) ($design['print_company'] ?? false),
        ];
    }

    /**
     * The layout as the browser gets it: each design page with a URL.
     *
     * @param  LayoutDesign  $layout
     * @param  \Closure(int): string  $url
     * @return array<string, mixed>
     */
    public static function forBrowser(array $layout, \Closure $url): array
    {
        if ($layout['design'] === null) {
            return $layout;
        }

        $design = $layout['design'];
        $design['pages'] = array_map(fn (array $page): array => [...$page, 'url' => $url($page['image_id'])], $design['pages']);

        return [...$layout, 'design' => $design];
    }

    /**
     * Picture ids of an own design, by use.
     *
     * @param  LayoutDesign  $layout
     * @return array{first: int|null, rest: int|null, append: list<int>, all: list<int>}
     */
    public static function designPages(array $layout): array
    {
        $result = ['first' => null, 'rest' => null, 'append' => [], 'all' => []];
        foreach ($layout['design']['pages'] ?? [] as $page) {
            if ($page['use'] === 'unused') {
                continue;
            }
            $result['all'][] = $page['image_id'];
            match ($page['use']) {
                'all' => [$result['first'], $result['rest']] = [$result['first'] ?? $page['image_id'], $result['rest'] ?? $page['image_id']],
                'first' => $result['first'] = $page['image_id'],
                'rest' => $result['rest'] = $page['image_id'],
                'append' => $result['append'][] = $page['image_id'],
                default => null,
            };
        }

        return $result;
    }

    /**
     * Whether a section prints in this (normalized) layout.
     *
     * @param  array{sections: list<array{key: string, enabled: bool}>}  $layout
     */
    public static function shows(array $layout, string $section): bool
    {
        foreach ($layout['sections'] as $entry) {
            if ($entry['key'] === $section) {
                return $entry['enabled'];
            }
        }

        return false;
    }
}
