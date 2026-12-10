<?php

namespace Tests\Support;

use ZipArchive;

/**
 * Builds .xlsx files for tests, laid out the way Excel writes them: shared
 * strings, a styles part with a date format, formulas with their saved
 * value, pictures floating over a row and pictures placed in a cell.
 *
 * Cell values: a string (shared string), an int or float (number),
 * ['date' => serial], ['f' => 'SUM(A1:A2)', 'v' => 3], ['inline' => 'text'].
 */
final class XlsxFixture
{
    /**
     * @param  array<string, list<list<mixed>>>  $sheets  Sheet name => rows.
     * @param  array{floating?: array<int, array<int, string>>, inCell?: array<int, array<string, string>>, hidden?: list<string>, extra?: array<string, string>, replace?: array<string, string>}  $options
     */
    public static function make(array $sheets, array $options = []): string
    {
        $path = tempnam(sys_get_temp_dir(), 'xlsx').'.xlsx';
        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE);

        $strings = [];
        $stringIndex = function (string $text) use (&$strings): int {
            $at = array_search($text, $strings, true);
            if ($at === false) {
                $strings[] = $text;
                $at = count($strings) - 1;
            }

            return (int) $at;
        };

        $main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
        $r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
        $pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';

        $sheetEntries = '';
        $workbookRels = '';
        $index = 0;
        $mediaCount = 0;
        $hasRich = false;
        $richValues = [];
        $richRels = [];

        foreach ($sheets as $name => $rows) {
            $index++;
            $state = in_array($name, $options['hidden'] ?? [], true) ? ' state="hidden"' : '';
            $sheetEntries .= '<sheet name="'.htmlspecialchars($name).'" sheetId="'.$index.'"'.$state.' r:id="rId'.$index.'"/>';
            $workbookRels .= '<Relationship Id="rId'.$index.'" Type="'.$r.'/worksheet" Target="worksheets/sheet'.$index.'.xml"/>';

            $inCell = $options['inCell'][$index - 1] ?? [];
            $rowXml = '';

            foreach ($rows as $rowIndex => $cells) {
                $rowNumber = $rowIndex + 1;
                $cellXml = '';

                foreach ($cells as $column => $value) {
                    $ref = self::letters($column).$rowNumber;

                    if (isset($inCell[$ref])) {
                        $hasRich = true;
                        $mediaCount++;
                        $zip->addFromString('xl/media/image'.$mediaCount.'.png', $inCell[$ref]);
                        $richRels[] = '../media/image'.$mediaCount.'.png';
                        $richValues[] = count($richRels) - 1;
                        $cellXml .= '<c r="'.$ref.'" t="e" vm="'.count($richValues).'"><v>#VALUE!</v></c>';

                        continue;
                    }

                    if ($value === null) {
                        continue;
                    }

                    $cellXml .= match (true) {
                        is_int($value), is_float($value) => '<c r="'.$ref.'"><v>'.$value.'</v></c>',
                        is_array($value) && isset($value['date']) => '<c r="'.$ref.'" s="1"><v>'.$value['date'].'</v></c>',
                        is_array($value) && isset($value['f']) => '<c r="'.$ref.'"><f>'.htmlspecialchars((string) $value['f']).'</f><v>'.$value['v'].'</v></c>',
                        is_array($value) && isset($value['inline']) => '<c r="'.$ref.'" t="inlineStr"><is><t>'.htmlspecialchars((string) $value['inline']).'</t></is></c>',
                        default => '<c r="'.$ref.'" t="s"><v>'.$stringIndex((string) $value).'</v></c>',
                    };
                }

                $rowXml .= '<row r="'.$rowNumber.'">'.$cellXml.'</row>';
            }

            $drawing = '';
            $floating = $options['floating'][$index - 1] ?? [];

            if ($floating !== []) {
                $anchors = '';
                $drawingRels = '';
                $n = 0;
                foreach ($floating as $row => $png) {
                    $n++;
                    $mediaCount++;
                    $zip->addFromString('xl/media/image'.$mediaCount.'.png', $png);
                    $drawingRels .= '<Relationship Id="rId'.$n.'" Type="'.$r.'/image" Target="../media/image'.$mediaCount.'.png"/>';
                    $anchors .= '<xdr:twoCellAnchor><xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>'.($row - 1).'</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>'
                        .'<xdr:to><xdr:col>6</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>'.$row.'</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>'
                        .'<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="'.$n.'" name="Picture '.$n.'"/><xdr:cNvPicPr/></xdr:nvPicPr>'
                        .'<xdr:blipFill><a:blip r:embed="rId'.$n.'"/></xdr:blipFill><xdr:spPr/></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>';
                }
                $zip->addFromString('xl/drawings/drawing'.$index.'.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    .'<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="'.$r.'">'.$anchors.'</xdr:wsDr>');
                $zip->addFromString('xl/drawings/_rels/drawing'.$index.'.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="'.$pkg.'">'.$drawingRels.'</Relationships>');
                $zip->addFromString('xl/worksheets/_rels/sheet'.$index.'.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="'.$pkg.'"><Relationship Id="rId1" Type="'.$r.'/drawing" Target="../drawings/drawing'.$index.'.xml"/></Relationships>');
                $drawing = '<drawing r:id="rId1"/>';
            }

            $zip->addFromString('xl/worksheets/sheet'.$index.'.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                .'<worksheet xmlns="'.$main.'" xmlns:r="'.$r.'"><sheetData>'.$rowXml.'</sheetData>'.$drawing.'</worksheet>');
        }

        $sharedIndex = $index + 1;
        $workbookRels .= '<Relationship Id="rId'.$sharedIndex.'" Type="'.$r.'/sharedStrings" Target="sharedStrings.xml"/>';
        $workbookRels .= '<Relationship Id="rId'.($sharedIndex + 1).'" Type="'.$r.'/styles" Target="styles.xml"/>';

        $zip->addFromString('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
        $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="'.$pkg.'"><Relationship Id="rId1" Type="'.$r.'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
        $zip->addFromString('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="'.$main.'" xmlns:r="'.$r.'"><workbookPr/><sheets>'.$sheetEntries.'</sheets></workbook>');
        $zip->addFromString('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="'.$pkg.'">'.$workbookRels.'</Relationships>');
        $zip->addFromString('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="'.$main.'"><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>');
        $zip->addFromString('xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="'.$main.'" count="'.count($strings).'" uniqueCount="'.count($strings).'">'
            .implode('', array_map(fn (string $text): string => '<si><t xml:space="preserve">'.htmlspecialchars($text).'</t></si>', $strings)).'</sst>');

        if ($hasRich) {
            $rv = '';
            foreach ($richValues as $local) {
                $rv .= '<rv s="0"><v>'.$local.'</v><v>5</v></rv>';
            }
            $zip->addFromString('xl/richData/rdrichvalue.xml', '<?xml version="1.0" encoding="UTF-8"?><rvData xmlns="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata" count="'.count($richValues).'">'.$rv.'</rvData>');
            $zip->addFromString('xl/richData/rdrichvaluestructure.xml', '<?xml version="1.0" encoding="UTF-8"?><rvStructures xmlns="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata" count="1"><s t="_localImage"><k n="_rvRel:LocalImageIdentifier" t="i"/><k n="CalcOrigin" t="i"/></s></rvStructures>');
            $rels = '';
            $relList = '';
            foreach ($richRels as $i => $target) {
                $rels .= '<Relationship Id="rId'.($i + 1).'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="'.$target.'"/>';
                $relList .= '<rel r:id="rId'.($i + 1).'"/>';
            }
            $zip->addFromString('xl/richData/richValueRel.xml', '<?xml version="1.0" encoding="UTF-8"?><richValueRels xmlns="http://schemas.microsoft.com/office/spreadsheetml/2022/richvaluerel" xmlns:r="'.$r.'">'.$relList.'</richValueRels>');
            $zip->addFromString('xl/richData/_rels/richValueRel.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="'.$pkg.'">'.$rels.'</Relationships>');
            $bk = '';
            $vbk = '';
            foreach ($richValues as $i => $_) {
                $bk .= '<bk><extLst><ext uri="{3e2802c4-a4d2-4d8b-9148-e3be6c30e623}"><xlrd:rvb i="'.$i.'"/></ext></extLst></bk>';
                $vbk .= '<bk><rc t="1" v="'.$i.'"/></bk>';
            }
            $zip->addFromString('xl/metadata.xml', '<?xml version="1.0" encoding="UTF-8"?><metadata xmlns="'.$main.'" xmlns:xlrd="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata">'
                .'<metadataTypes count="1"><metadataType name="XLRICHVALUE" minSupportedVersion="120000"/></metadataTypes>'
                .'<futureMetadata name="XLRICHVALUE" count="'.count($richValues).'">'.$bk.'</futureMetadata>'
                .'<valueMetadata count="'.count($richValues).'">'.$vbk.'</valueMetadata></metadata>');
        }

        foreach ($options['extra'] ?? [] as $name => $content) {
            $zip->addFromString($name, $content);
        }

        foreach ($options['replace'] ?? [] as $name => $content) {
            $zip->deleteName($name);
            $zip->addFromString($name, $content);
        }

        $zip->close();

        return $path;
    }

    /** A small real PNG, coloured so two pictures differ. */
    public static function png(int $red = 200, int $green = 40, int $blue = 40, int $width = 24, int $height = 16): string
    {
        $image = imagecreatetruecolor($width, $height);
        $colour = imagecolorallocate($image, $red, $green, $blue);
        imagefilledrectangle($image, 0, 0, $width, $height, (int) $colour);
        ob_start();
        imagepng($image);

        return (string) ob_get_clean();
    }

    private static function letters(int $column): string
    {
        $letters = '';
        $column++;
        while ($column > 0) {
            $mod = ($column - 1) % 26;
            $letters = chr(65 + $mod).$letters;
            $column = intdiv($column - 1, 26);
        }

        return $letters;
    }
}
