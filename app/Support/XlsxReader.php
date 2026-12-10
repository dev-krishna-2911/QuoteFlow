<?php

namespace App\Support;

use DateTimeImmutable;
use DateTimeZone;
use DOMDocument;
use DOMElement;
use DOMXPath;
use XMLReader;
use ZipArchive;

/**
 * Reads an Excel .xlsx workbook without any package: the file is a zip of
 * XML parts, opened with PHP's own zip and XML readers.
 *
 * What it reads:
 * - sheet names, and each sheet's rows as plain text cells;
 * - numbers as typed, dates (by the cell's number format) as YYYY-MM-DD;
 * - pictures placed over a row and pictures placed in a cell.
 *
 * Safety:
 * - Formulas are never run. A formula cell gives the value Excel saved
 *   with it, and a text cell starting with "=" is only text.
 * - Every part is read with a size cap, so a small file that unzips into
 *   something huge (a "zip bomb") is refused.
 * - XML with a DOCTYPE is refused, and no network access is allowed while
 *   parsing, so external entities can never be loaded.
 * - Links in the file are never followed: only parts inside the zip are read.
 */
final class XlsxReader
{
    /** Largest unzipped size of one XML part. */
    public const MAX_PART_BYTES = 40 * 1024 * 1024;

    /** Largest picture read from the file. */
    public const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

    /** Most pictures read from one sheet, and their total size. */
    public const MAX_PICTURES = 60;

    public const MAX_PICTURES_BYTES = 25 * 1024 * 1024;

    private const MAX_ENTRIES = 5000;

    private const MAX_SHEETS = 50;

    /** Number formats Excel shows as a date. */
    private const DATE_FORMATS = [14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57];

    private ZipArchive $zip;

    /** @var list<array{name: string, path: string, hidden: bool}> */
    private array $sheets = [];

    /** @var list<string> */
    private array $sharedStrings = [];

    /** @var array<int, bool> Style index => shows as a date. */
    private array $dateStyles = [];

    private bool $date1904 = false;

    /** @var array<string, array<string, string>> Relationship types per .rels part. */
    private array $types = [];

    private function __construct(ZipArchive $zip)
    {
        $this->zip = $zip;
    }

    /**
     * @throws XlsxException with a message the user can read.
     */
    public static function open(string $path): self
    {
        $handle = @fopen($path, 'rb');
        $magic = $handle === false ? '' : (string) fread($handle, 8);
        if ($handle !== false) {
            fclose($handle);
        }

        if (str_starts_with($magic, "\xD0\xCF\x11\xE0")) {
            throw new XlsxException('This is an old Excel .xls file. Save it as .xlsx (Excel Workbook) or CSV and try again.');
        }

        if (! str_starts_with($magic, "PK\x03\x04")) {
            throw new XlsxException('This file is not an Excel .xlsx workbook.');
        }

        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::RDONLY) !== true) {
            throw new XlsxException('This Excel file could not be opened. It may be damaged.');
        }

        if ($zip->numFiles > self::MAX_ENTRIES) {
            $zip->close();
            throw new XlsxException('This Excel file has too many parts to read.');
        }

        $reader = new self($zip);
        $reader->readWorkbook();
        $reader->readSharedStrings();
        $reader->readStyles();

        return $reader;
    }

    public function __destruct()
    {
        @$this->zip->close();
    }

    /**
     * The sheets, in workbook order.
     *
     * @return list<array{index: int, name: string, hidden: bool}>
     */
    public function sheets(): array
    {
        return array_map(
            fn (array $sheet, int $index): array => ['index' => $index, 'name' => $sheet['name'], 'hidden' => $sheet['hidden']],
            $this->sheets,
            array_keys($this->sheets),
        );
    }

    /** The first sheet that is not hidden. */
    public function firstVisibleSheet(): int
    {
        foreach ($this->sheets as $index => $sheet) {
            if (! $sheet['hidden']) {
                return $index;
            }
        }

        return 0;
    }

    /**
     * The sheet's non-empty rows, each with its row number in the sheet.
     *
     * @return list<array{row: int, cells: list<string|null>}>
     */
    public function rows(int $sheet, int $maxRows, int $maxColumns): array
    {
        $path = $this->sheetPath($sheet);
        $xml = $this->part($path);
        $this->assertSafeXml($xml);

        $reader = new XMLReader;
        if (! $reader->XML($xml, null, LIBXML_NONET | LIBXML_COMPACT)) {
            throw new XlsxException('A sheet in this Excel file could not be read.');
        }

        $rows = [];
        $nextRow = 1;

        while (@$reader->read()) {
            if ($reader->nodeType !== XMLReader::ELEMENT || $reader->localName !== 'row') {
                continue;
            }

            $rowNumber = (int) ($reader->getAttribute('r') ?? 0);
            $rowNumber = $rowNumber > 0 ? $rowNumber : $nextRow;
            $nextRow = $rowNumber + 1;
            $node = $reader->expand();

            if (! $node instanceof DOMElement) {
                continue;
            }

            $cells = $this->rowCells($node, $maxColumns);

            if (array_filter($cells, fn (?string $cell): bool => $cell !== null && trim($cell) !== '') === []) {
                continue;
            }

            $rows[] = ['row' => $rowNumber, 'cells' => $cells];

            if (count($rows) >= $maxRows) {
                break;
            }
        }

        $reader->close();

        return $rows;
    }

    /**
     * Pictures on the sheet, by row number: one picture per row, a picture
     * placed in a cell first, then one floating over the row. Only PNG,
     * JPEG, GIF, WebP and BMP data are returned, recognised by their bytes.
     *
     * @return array<int, array{mime: string, bytes: string}>
     */
    public function pictures(int $sheet): array
    {
        $path = $this->sheetPath($sheet);
        $found = [];
        $total = 0;

        $add = function (int $row, string $target) use (&$found, &$total): void {
            if (isset($found[$row]) || count($found) >= self::MAX_PICTURES) {
                return;
            }

            $bytes = $this->part($target, self::MAX_PICTURE_BYTES, quiet: true);
            $mime = $bytes === null ? null : self::pictureType($bytes);

            if ($bytes === null || $mime === null || $total + strlen($bytes) > self::MAX_PICTURES_BYTES) {
                return;
            }

            $total += strlen($bytes);
            $found[$row] = ['mime' => $mime, 'bytes' => $bytes];
        };

        foreach ($this->cellPictures($path) as $row => $target) {
            $add($row, $target);
        }

        foreach ($this->floatingPictures($path) as [$row, $target]) {
            $add($row, $target);
        }

        ksort($found);

        return $found;
    }

    /** The picture type from its first bytes, or null when it is not a picture. */
    public static function pictureType(string $bytes): ?string
    {
        return match (true) {
            str_starts_with($bytes, "\x89PNG\r\n\x1A\n") => 'image/png',
            str_starts_with($bytes, "\xFF\xD8\xFF") => 'image/jpeg',
            str_starts_with($bytes, 'GIF87a'), str_starts_with($bytes, 'GIF89a') => 'image/gif',
            str_starts_with($bytes, 'RIFF') && substr($bytes, 8, 4) === 'WEBP' => 'image/webp',
            str_starts_with($bytes, 'BM') => 'image/bmp',
            default => null,
        };
    }

    /** Column letters ("A", "AB") to a 0-based index. */
    public static function columnIndex(string $letters): int
    {
        $index = 0;
        foreach (str_split(strtoupper($letters)) as $letter) {
            $index = $index * 26 + (ord($letter) - 64);
        }

        return $index - 1;
    }

    /** An Excel date serial as YYYY-MM-DD. */
    public static function serialToDate(float $serial, bool $date1904 = false): ?string
    {
        if ($serial < 1 || $serial > 2958465) {
            return null;
        }

        // 1900 system: day 1 is 1900-01-01, and Excel counts a 29 Feb 1900
        // that never was, so serials from 61 on are one day ahead.
        $days = (int) floor($serial);
        if (! $date1904 && $days < 61) {
            $days++;
        }

        $base = new DateTimeImmutable($date1904 ? '1904-01-01' : '1899-12-30', new DateTimeZone('UTC'));

        return $base->modify('+'.$days.' days')->format('Y-m-d');
    }

    private function readWorkbook(): void
    {
        $workbook = $this->dom('xl/workbook.xml');
        $rels = $this->relationships('xl/workbook.xml');
        $xpath = new DOMXPath($workbook);

        $pr = $this->first($xpath, '//*[local-name()="workbookPr"]');
        $this->date1904 = $pr instanceof DOMElement && in_array(strtolower($pr->getAttribute('date1904')), ['1', 'true'], true);

        foreach ($this->elements($xpath, '//*[local-name()="sheets"]/*[local-name()="sheet"]') as $node) {
            if (count($this->sheets) >= self::MAX_SHEETS) {
                continue;
            }

            $relId = $this->relAttribute($node, 'id');
            $target = $relId === null ? null : ($rels[$relId] ?? null);

            if ($target === null) {
                continue;
            }

            $this->sheets[] = [
                'name' => mb_substr(trim($node->getAttribute('name')) ?: 'Sheet '.(count($this->sheets) + 1), 0, 80),
                'path' => $target,
                'hidden' => in_array($node->getAttribute('state'), ['hidden', 'veryHidden'], true),
            ];
        }

        if ($this->sheets === []) {
            throw new XlsxException('This Excel file has no sheets to read.');
        }
    }

    private function readSharedStrings(): void
    {
        $path = $this->relationshipOfType('xl/workbook.xml', 'sharedStrings') ?? 'xl/sharedStrings.xml';

        if ($this->zip->statName($path) === false) {
            return;
        }

        $xpath = new DOMXPath($this->dom($path));

        foreach ($this->elements($xpath, '/*/*[local-name()="si"]') as $si) {
            // Every text run, without the phonetic (rPh) hints.
            $text = '';
            foreach ($this->elements($xpath, './/*[local-name()="t"][not(ancestor::*[local-name()="rPh"])]', $si) as $t) {
                $text .= $t->textContent;
            }
            $this->sharedStrings[] = $text;
        }
    }

    private function readStyles(): void
    {
        $path = $this->relationshipOfType('xl/workbook.xml', 'styles') ?? 'xl/styles.xml';

        if ($this->zip->statName($path) === false) {
            return;
        }

        $xpath = new DOMXPath($this->dom($path));
        $custom = [];

        foreach ($this->elements($xpath, '//*[local-name()="numFmts"]/*[local-name()="numFmt"]') as $format) {
            $custom[(int) $format->getAttribute('numFmtId')] = $format->getAttribute('formatCode');
        }

        $index = 0;
        foreach ($this->elements($xpath, '//*[local-name()="cellXfs"]/*[local-name()="xf"]') as $xf) {
            $id = (int) $xf->getAttribute('numFmtId');
            $this->dateStyles[$index] = in_array($id, self::DATE_FORMATS, true)
                || (isset($custom[$id]) && self::looksLikeDate($custom[$id]));
            $index++;
        }
    }

    /** A custom number format shows a date when it has d, m or y outside quotes and brackets. */
    private static function looksLikeDate(string $code): bool
    {
        $plain = (string) preg_replace('/"[^"]*"|\[[^\]]*\]|\\\\./', '', $code);

        return preg_match('/[dy]|m(?![^;]*[0#])/i', $plain) === 1 && preg_match('/^[#0.,\s%]+$/', $plain) !== 1;
    }

    /**
     * @return list<string|null>
     */
    private function rowCells(DOMElement $row, int $maxColumns): array
    {
        $cells = [];
        $next = 0;

        foreach ($row->childNodes as $cell) {
            if (! $cell instanceof DOMElement || $cell->localName !== 'c') {
                continue;
            }

            $ref = $cell->getAttribute('r');
            $column = preg_match('/^([A-Z]{1,3})\d+$/i', $ref, $match) === 1 ? self::columnIndex($match[1]) : $next;
            $next = $column + 1;

            if ($column >= $maxColumns) {
                continue;
            }

            $cells[$column] = $this->cellText($cell);
        }

        if ($cells === []) {
            return [];
        }

        $width = max(array_keys($cells)) + 1;
        $list = [];
        for ($i = 0; $i < $width; $i++) {
            $list[] = $cells[$i] ?? null;
        }

        return $list;
    }

    private function cellText(DOMElement $cell): ?string
    {
        $type = $cell->getAttribute('t');
        $value = null;
        $inline = null;

        foreach ($cell->childNodes as $child) {
            if (! $child instanceof DOMElement) {
                continue;
            }
            if ($child->localName === 'v') {
                $value = $child->textContent;
            } elseif ($child->localName === 'is') {
                $inline = '';
                foreach ($child->getElementsByTagNameNS('*', 't') as $t) {
                    $inline .= $t->textContent;
                }
            }
        }

        $text = match ($type) {
            's' => $value === null ? null : ($this->sharedStrings[(int) $value] ?? null),
            'inlineStr' => $inline,
            'str' => $value,
            'b' => $value === null ? null : ($value === '1' ? 'TRUE' : 'FALSE'),
            'e' => null,
            default => $value === null ? null : $this->numberText($value, (int) $cell->getAttribute('s')),
        };

        if ($text === null) {
            return null;
        }

        // Plain text only: control characters (other than tab and new line) are dropped.
        $text = (string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $text);

        return mb_substr($text, 0, 4000);
    }

    private function numberText(string $value, int $style): string
    {
        if (! is_numeric($value)) {
            return $value;
        }

        $number = (float) $value;

        if (($this->dateStyles[$style] ?? false) === true) {
            $date = self::serialToDate($number, $this->date1904);
            if ($date !== null) {
                return $date;
            }
        }

        if (floor($number) === $number && abs($number) < 1e15) {
            return (string) (int) $number;
        }

        // Up to ten decimals, without float noise such as 0.30000000000000004.
        return rtrim(rtrim(number_format($number, 10, '.', ''), '0'), '.');
    }

    /**
     * Pictures placed in a cell (Excel's "Place in cell"): the cell's value
     * metadata points at a rich value whose image is a part of the file.
     *
     * @return array<int, string> Row number => picture part.
     */
    private function cellPictures(string $sheetPath): array
    {
        if ($this->zip->statName('xl/richData/rdrichvalue.xml') === false) {
            return [];
        }

        $images = $this->richValueImages();
        if ($images === []) {
            return [];
        }

        $metadata = $this->valueMetadata();
        $xml = $this->part($sheetPath);
        $found = [];

        if (preg_match_all('/<(?:\w+:)?c\b[^>]*\br="([A-Z]{1,3})(\d+)"[^>]*\bvm="(\d+)"/', $xml, $matches, PREG_SET_ORDER) > 0) {
            foreach ($matches as $match) {
                $vm = (int) $match[3];
                $richIndex = $metadata[$vm] ?? ($vm - 1);
                if (isset($images[$richIndex])) {
                    $found[(int) $match[2]] ??= $images[$richIndex];
                }
            }
        }

        return $found;
    }

    /**
     * @return array<int, string> Rich value index => picture part.
     */
    private function richValueImages(): array
    {
        // The position of the image key in each structure.
        $keyAt = [];
        if ($this->zip->statName('xl/richData/rdrichvaluestructure.xml') !== false) {
            $xpath = new DOMXPath($this->dom('xl/richData/rdrichvaluestructure.xml'));
            $index = 0;
            foreach ($this->elements($xpath, '/*/*[local-name()="s"]') as $structure) {
                $position = 0;
                foreach ($this->elements($xpath, './*[local-name()="k"]', $structure) as $key) {
                    if ($key->getAttribute('n') === '_rvRel:LocalImageIdentifier') {
                        $keyAt[$index] = $position;
                    }
                    $position++;
                }
                $index++;
            }
        }

        // Relationship list: LocalImageIdentifier => r:id => part.
        $relIds = [];
        $relPath = 'xl/richData/richValueRel.xml';
        if ($this->zip->statName($relPath) !== false) {
            $xpath = new DOMXPath($this->dom($relPath));
            foreach ($this->elements($xpath, '/*/*[local-name()="rel"]') as $rel) {
                $relIds[] = $this->relAttribute($rel, 'id');
            }
        }
        $targets = $this->relationships($relPath);

        $images = [];
        $xpath = new DOMXPath($this->dom('xl/richData/rdrichvalue.xml'));
        $index = 0;
        foreach ($this->elements($xpath, '/*/*[local-name()="rv"]') as $rv) {
            $structure = (int) $rv->getAttribute('s');
            $values = [];
            foreach ($this->elements($xpath, './*[local-name()="v"]', $rv) as $v) {
                $values[] = trim($v->textContent);
            }
            $position = $keyAt[$structure] ?? null;
            $local = $position === null ? null : ($values[$position] ?? null);
            $relId = $local !== null && is_numeric($local) ? ($relIds[(int) $local] ?? null) : null;
            if ($relId !== null && isset($targets[$relId])) {
                $images[$index] = $targets[$relId];
            }
            $index++;
        }

        return $images;
    }

    /**
     * Cell value metadata (vm, 1-based) => rich value index.
     *
     * @return array<int, int>
     */
    private function valueMetadata(): array
    {
        if ($this->zip->statName('xl/metadata.xml') === false) {
            return [];
        }

        $xpath = new DOMXPath($this->dom('xl/metadata.xml'));
        $future = [];
        foreach ($this->elements($xpath, '//*[local-name()="futureMetadata"][@name="XLRICHVALUE"]/*[local-name()="bk"]') as $bk) {
            $rvb = $this->first($xpath, './/*[local-name()="rvb"]', $bk);
            $future[] = $rvb instanceof DOMElement ? (int) $rvb->getAttribute('i') : null;
        }

        $map = [];
        $vm = 1;
        foreach ($this->elements($xpath, '//*[local-name()="valueMetadata"]/*[local-name()="bk"]') as $bk) {
            $rc = $this->first($xpath, './*[local-name()="rc"]', $bk);
            if ($rc instanceof DOMElement) {
                $richIndex = $future[(int) $rc->getAttribute('v')] ?? null;
                if ($richIndex !== null) {
                    $map[$vm] = $richIndex;
                }
            }
            $vm++;
        }

        return $map;
    }

    /**
     * Pictures floating over the sheet, by the row their top-left corner is on.
     *
     * @return list<array{0: int, 1: string}>
     */
    private function floatingPictures(string $sheetPath): array
    {
        $found = [];

        foreach ($this->relationshipsOfType($sheetPath, 'drawing') as $drawingPath) {
            if ($this->zip->statName($drawingPath) === false) {
                continue;
            }

            $targets = $this->relationships($drawingPath);
            $xpath = new DOMXPath($this->dom($drawingPath));

            foreach ($this->elements($xpath, '/*/*[local-name()="twoCellAnchor" or local-name()="oneCellAnchor"]') as $anchor) {
                $row = $this->first($xpath, './*[local-name()="from"]/*[local-name()="row"]', $anchor);
                $blip = $this->first($xpath, './/*[local-name()="pic"]//*[local-name()="blip"]', $anchor);

                if ($row === null || ! $blip instanceof DOMElement) {
                    continue;
                }

                $relId = $this->relAttribute($blip, 'embed');
                if ($relId !== null && isset($targets[$relId])) {
                    $found[] = [(int) trim($row->textContent) + 1, $targets[$relId]];
                }
            }
        }

        return $found;
    }

    /**
     * Elements matching an XPath query (never text or namespace nodes).
     *
     * @return list<DOMElement>
     */
    private function elements(DOMXPath $xpath, string $query, ?DOMElement $context = null): array
    {
        $found = [];
        foreach ($xpath->query($query, $context) ?: [] as $node) {
            if ($node instanceof DOMElement) {
                $found[] = $node;
            }
        }

        return $found;
    }

    private function first(DOMXPath $xpath, string $query, ?DOMElement $context = null): ?DOMElement
    {
        return $this->elements($xpath, $query, $context)[0] ?? null;
    }

    private function sheetPath(int $sheet): string
    {
        if (! isset($this->sheets[$sheet])) {
            throw new XlsxException('That sheet is not in this file.');
        }

        return $this->sheets[$sheet]['path'];
    }

    /**
     * Internal relationships of a part: id => part path. External links
     * (web addresses, other files) are left out.
     *
     * @return array<string, string>
     */
    private function relationships(string $partPath): array
    {
        $relsPath = self::relsPathOf($partPath);

        if ($this->zip->statName($relsPath) === false) {
            return [];
        }

        $xpath = new DOMXPath($this->dom($relsPath));
        $map = [];

        foreach ($this->elements($xpath, '/*/*[local-name()="Relationship"]') as $rel) {
            if (strcasecmp($rel->getAttribute('TargetMode'), 'External') === 0) {
                continue;
            }

            $target = self::resolve(dirname($partPath), $rel->getAttribute('Target'));
            if ($target !== null) {
                $map[$rel->getAttribute('Id')] = $target;
                $this->types[$relsPath][$rel->getAttribute('Id')] = $rel->getAttribute('Type');
            }
        }

        return $map;
    }

    private function relationshipOfType(string $partPath, string $type): ?string
    {
        return $this->relationshipsOfType($partPath, $type)[0] ?? null;
    }

    /**
     * @return list<string>
     */
    private function relationshipsOfType(string $partPath, string $type): array
    {
        $map = $this->relationships($partPath);
        $types = $this->types[self::relsPathOf($partPath)] ?? [];
        $found = [];

        foreach ($map as $id => $target) {
            if (str_ends_with($types[$id] ?? '', '/'.$type)) {
                $found[] = $target;
            }
        }

        return $found;
    }

    private static function relsPathOf(string $partPath): string
    {
        $dir = dirname($partPath);

        return ($dir === '.' ? '' : $dir.'/').'_rels/'.basename($partPath).'.rels';
    }

    /** A relationship target as a path inside the zip, or null when it leaves the zip. */
    private static function resolve(string $baseDir, string $target): ?string
    {
        if ($target === '' || preg_match('#^[a-z][a-z0-9+.-]*:#i', $target) === 1) {
            return null;
        }

        $path = str_starts_with($target, '/') ? ltrim($target, '/') : ($baseDir === '.' ? '' : $baseDir.'/').$target;
        $parts = [];

        foreach (explode('/', str_replace('\\', '/', $path)) as $segment) {
            if ($segment === '' || $segment === '.') {
                continue;
            }
            if ($segment === '..') {
                if ($parts === []) {
                    return null;
                }
                array_pop($parts);

                continue;
            }
            $parts[] = $segment;
        }

        return $parts === [] ? null : implode('/', $parts);
    }

    private function relAttribute(DOMElement $node, string $name): ?string
    {
        foreach ($node->attributes ?? [] as $attribute) {
            if ($attribute->localName === $name && $attribute->namespaceURI !== null && str_contains($attribute->namespaceURI, 'relationships')) {
                return $attribute->value;
            }
        }

        return null;
    }

    private function dom(string $path): DOMDocument
    {
        $xml = $this->part($path);
        $this->assertSafeXml($xml);

        $dom = new DOMDocument;
        if (! @$dom->loadXML($xml, LIBXML_NONET | LIBXML_COMPACT)) {
            throw new XlsxException('This Excel file could not be read. It may be damaged.');
        }

        return $dom;
    }

    private function assertSafeXml(string $xml): void
    {
        if (stripos($xml, '<!DOCTYPE') !== false || stripos($xml, '<!ENTITY') !== false) {
            throw new XlsxException('This Excel file has content that is not allowed.');
        }
    }

    /**
     * One part of the zip, never more than $max bytes unzipped.
     *
     * @return ($quiet is true ? string|null : string)
     */
    private function part(string $path, int $max = self::MAX_PART_BYTES, bool $quiet = false): ?string
    {
        $stat = $this->zip->statName($path);

        if ($stat === false) {
            if ($quiet) {
                return null;
            }
            throw new XlsxException('This Excel file is missing a part it needs. It may be damaged.');
        }

        if ($stat['size'] > $max) {
            if ($quiet) {
                return null;
            }
            throw new XlsxException('This Excel file is too large to read.');
        }

        // Read at most one byte past the limit, whatever the header claims.
        $content = $this->zip->getFromName($path, $max + 1);

        if ($content === false || strlen($content) > $max) {
            if ($quiet) {
                return null;
            }
            throw new XlsxException('This Excel file could not be read. It may be damaged.');
        }

        return $content;
    }
}
