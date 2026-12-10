<?php

use App\Support\XlsxException;
use App\Support\XlsxReader;
use Tests\Support\XlsxFixture;

test('reads sheets, text, numbers, dates and saved formula values', function () {
    $path = XlsxFixture::make([
        'Enquiry' => [
            ['Item', 'Qty', 'Rate', 'Date', 'Total'],
            ['Steel bottle 1 L', 4, 250.5, ['date' => 45999], ['f' => 'B2*C2', 'v' => 1002]],
            [],
            [['inline' => 'Inline cap'], '2 nos', '1,25,000', null, '=HYPERLINK("http://x")'],
        ],
        'Hidden' => [['secret']],
        'Second' => [['A', 'B']],
    ], ['hidden' => ['Hidden']]);

    $reader = XlsxReader::open($path);

    expect($reader->sheets())->toBe([
        ['index' => 0, 'name' => 'Enquiry', 'hidden' => false],
        ['index' => 1, 'name' => 'Hidden', 'hidden' => true],
        ['index' => 2, 'name' => 'Second', 'hidden' => false],
    ]);

    $rows = $reader->rows(0, 100, 30);

    expect($rows)->toHaveCount(3)
        ->and($rows[0]['cells'])->toBe(['Item', 'Qty', 'Rate', 'Date', 'Total'])
        ->and($rows[1]['cells'])->toBe(['Steel bottle 1 L', '4', '250.5', '2025-12-08', '1002'])
        // The empty row is left out, but the row numbers stay the sheet's own.
        ->and($rows[2]['row'])->toBe(4)
        // A formula-like text stays text; it is never run.
        ->and($rows[2]['cells'])->toBe(['Inline cap', '2 nos', '1,25,000', null, '=HYPERLINK("http://x")']);

    expect($reader->rows(0, 2, 30))->toHaveCount(2)
        ->and($reader->rows(0, 100, 2)[1]['cells'])->toBe(['Steel bottle 1 L', '4']);

    @unlink($path);
});

test('excel date serials follow the 1900 calendar', function () {
    expect(XlsxReader::serialToDate(1))->toBe('1900-01-01')
        ->and(XlsxReader::serialToDate(59))->toBe('1900-02-28')
        ->and(XlsxReader::serialToDate(61))->toBe('1900-03-01')
        ->and(XlsxReader::serialToDate(45658))->toBe('2025-01-01')
        ->and(XlsxReader::serialToDate(0))->toBeNull();
});

test('reads pictures floating over a row and pictures placed in a cell', function () {
    $red = XlsxFixture::png(220, 20, 20);
    $blue = XlsxFixture::png(20, 20, 220);

    $path = XlsxFixture::make([
        'Items' => [
            ['Item', 'Qty', 'Photo'],
            ['Bottle', 2, null],
            ['Cap', 3, 'placeholder'],
        ],
    ], [
        'floating' => [0 => [2 => $red]],
        'inCell' => [0 => ['C3' => $blue]],
    ]);

    $pictures = XlsxReader::open($path)->pictures(0);

    expect(array_keys($pictures))->toBe([2, 3])
        ->and($pictures[2]['mime'])->toBe('image/png')
        ->and($pictures[2]['bytes'])->toBe($red)
        ->and($pictures[3]['bytes'])->toBe($blue);

    @unlink($path);
});

test('refuses old xls files, non excel files, doctype xml and parts that leave the zip', function () {
    $xls = tempnam(sys_get_temp_dir(), 'xls');
    file_put_contents($xls, "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1".str_repeat("\0", 64));
    expect(fn () => XlsxReader::open($xls))->toThrow(XlsxException::class, 'old Excel .xls');

    $text = tempnam(sys_get_temp_dir(), 'txt');
    file_put_contents($text, 'Item,Qty');
    expect(fn () => XlsxReader::open($text))->toThrow(XlsxException::class, 'not an Excel .xlsx');

    // An external entity (XXE) in the shared strings is refused, never loaded.
    $xxe = XlsxFixture::make(['S' => [['a']]], ['replace' => [
        'xl/sharedStrings.xml' => '<?xml version="1.0"?><!DOCTYPE sst [<!ENTITY x SYSTEM "file:///etc/passwd">]><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>&x;</t></si></sst>',
    ]]);
    expect(fn () => XlsxReader::open($xxe))->toThrow(XlsxException::class, 'not allowed');

    // A picture link pointing outside the zip, or to the web, is ignored.
    $escape = XlsxFixture::make(['S' => [['Item'], ['Bottle']]], ['floating' => [0 => [2 => XlsxFixture::png()]], 'replace' => [
        'xl/drawings/_rels/drawing1.xml.rels' => '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../../../../etc/passwd"/></Relationships>',
    ]]);
    expect(XlsxReader::open($escape)->pictures(0))->toBe([]);

    $web = XlsxFixture::make(['S' => [['Item'], ['Bottle']]], ['floating' => [0 => [2 => XlsxFixture::png()]], 'replace' => [
        'xl/drawings/_rels/drawing1.xml.rels' => '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="http://example.test/a.png" TargetMode="External"/></Relationships>',
    ]]);
    expect(XlsxReader::open($web)->pictures(0))->toBe([]);

    // A "picture" that is not image data is dropped.
    $fake = XlsxFixture::make(['S' => [['Item'], ['Bottle']]], ['floating' => [0 => [2 => '<?php echo 1;']]]);
    expect(XlsxReader::open($fake)->pictures(0))->toBe([]);

    foreach ([$xls, $text, $xxe, $escape, $web, $fake] as $file) {
        @unlink($file);
    }
});

test('a sheet that unzips past the size cap is refused', function () {
    // 41 MB of repeated rows compresses to a few hundred KB: a zip bomb.
    $big = '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
        .str_repeat('<row><c t="inlineStr"><is><t>xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx</t></is></c></row>', 600000)
        .'</sheetData></worksheet>';
    $path = XlsxFixture::make(['S' => [['a']]], ['replace' => ['xl/worksheets/sheet1.xml' => $big]]);

    expect(filesize($path))->toBeLessThan(2 * 1024 * 1024);
    expect(fn () => XlsxReader::open($path)->rows(0, 10, 10))->toThrow(XlsxException::class, 'too large');

    @unlink($path);
});
