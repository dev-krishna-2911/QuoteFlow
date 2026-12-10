<?php

namespace App\Support;

use RuntimeException;
use ZipArchive;

/**
 * Writes a plain .xlsx workbook (text and numbers, bold first row) with
 * PHP's own zip, for the sample files the import dialogs offer.
 */
final class XlsxWriter
{
    /**
     * @param  array<string, list<list<string|int|float|null>>>  $sheets  Sheet name => rows.
     */
    public static function make(array $sheets): string
    {
        $path = tempnam(sys_get_temp_dir(), 'xlsx');
        if ($path === false) {
            throw new RuntimeException('No temporary file for the workbook.');
        }

        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE);

        $main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
        $rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
        $pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
        $sheetList = '';
        $workbookRels = '';
        $overrides = '';
        $index = 0;

        foreach ($sheets as $name => $rows) {
            $index++;
            $sheetList .= '<sheet name="'.self::xml(mb_substr($name, 0, 31)).'" sheetId="'.$index.'" r:id="rId'.$index.'"/>';
            $workbookRels .= '<Relationship Id="rId'.$index.'" Type="'.$rel.'/worksheet" Target="worksheets/sheet'.$index.'.xml"/>';
            $overrides .= '<Override PartName="/xl/worksheets/sheet'.$index.'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';

            $rowXml = '';
            foreach ($rows as $r => $cells) {
                $cellXml = '';
                foreach ($cells as $c => $value) {
                    if ($value === null || $value === '') {
                        continue;
                    }
                    $ref = self::column($c).($r + 1);
                    $style = $r === 0 ? ' s="1"' : '';
                    $cellXml .= is_int($value) || is_float($value)
                        ? '<c r="'.$ref.'"'.$style.'><v>'.$value.'</v></c>'
                        : '<c r="'.$ref.'"'.$style.' t="inlineStr"><is><t xml:space="preserve">'.self::xml($value).'</t></is></c>';
                }
                $rowXml .= '<row r="'.($r + 1).'">'.$cellXml.'</row>';
            }

            $zip->addFromString('xl/worksheets/sheet'.$index.'.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                .'<worksheet xmlns="'.$main.'" xmlns:r="'.$rel.'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                .'<sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="30" width="18" customWidth="1"/></cols><sheetData>'.$rowXml.'</sheetData></worksheet>');
        }

        $workbookRels .= '<Relationship Id="rId'.($index + 1).'" Type="'.$rel.'/styles" Target="styles.xml"/>';

        $zip->addFromString('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
            .'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            .'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'.$overrides.'</Types>');
        $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="'.$pkg.'"><Relationship Id="rId1" Type="'.$rel.'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
        $zip->addFromString('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="'.$main.'" xmlns:r="'.$rel.'"><sheets>'.$sheetList.'</sheets></workbook>');
        $zip->addFromString('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="'.$pkg.'">'.$workbookRels.'</Relationships>');
        $zip->addFromString('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="'.$main.'">'
            .'<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            .'<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            .'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            .'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            .'<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
            .'</styleSheet>');
        $zip->close();

        $content = (string) file_get_contents($path);
        @unlink($path);

        return $content;
    }

    private static function xml(string $text): string
    {
        // Text only, never a formula: XML-escaped, without control characters.
        return htmlspecialchars((string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', $text), ENT_XML1 | ENT_QUOTES, 'UTF-8');
    }

    private static function column(int $index): string
    {
        $letters = '';
        $index++;
        while ($index > 0) {
            $mod = ($index - 1) % 26;
            $letters = chr(65 + $mod).$letters;
            $index = intdiv($index - 1, 26);
        }

        return $letters;
    }
}
