/*
 * Import from file (newquotation.md, section 2): a CSV file, rows pasted from a spreadsheet,
 * or an Excel .xlsx file. It fills the normal form; nothing is saved until the salesman
 * has seen it, and every value stays editable afterwards.
 *
 * Money follows decision D1: a catalog line keeps the catalog price and discount limit,
 * whatever the file says. Totals in the file are never used; the quotation works its own out.
 */
(function (QF) {
    'use strict';
    const X = {};
    QF.Import = X;
    const S = QF.S;
    const L = QF.L;
    const esc = QF.esc;

    X.MAX_BYTES = 1024 * 1024;
    X.MAX_EXCEL_BYTES = 10 * 1024 * 1024; // an Excel file may carry pictures
    X.MAX_ROWS = 500;
    X.MAX_LINES = 50; // the server's limit per quotation

    /* ---------- Excel: SheetJS from its own CDN, only when an .xlsx is chosen ---------- */
    // The npm copy (0.18.5) has known security issues; 0.20.3 is published on cdn.sheetjs.com only.
    const SHEETJS = {
        src: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.mini.min.js',
        integrity:
            'sha384-NG/W3xvO3ynQEcDQYIOcZTXRtwUs83cLv1FIl9PuqWPDuNhsMRF6wutlNLFwlb71',
    };
    let sheetjs = null;
    const loadSheetJS = () => {
        if (window.XLSX && window.XLSX.read) return Promise.resolve();
        if (!sheetjs) {
            sheetjs = new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = SHEETJS.src;
                s.integrity = SHEETJS.integrity;
                s.crossOrigin = 'anonymous';
                s.onload = resolve;
                s.onerror = () => {
                    s.remove();
                    sheetjs = null;
                    reject(
                        new Error(
                            'The Excel reader could not load. Check the internet connection, or save the sheet as CSV and choose that.',
                        ),
                    );
                };
                document.head.appendChild(s);
            });
        }
        return sheetjs;
    };
    X.loadSheetJS = loadSheetJS;

    /* ---------- Reading text files ---------- */
    /** UTF-8 (with or without BOM), UTF-16 from "Unicode text", else the Windows encoding older Excel uses. */
    X.decode = (bytes) => {
        if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
            return new TextDecoder('utf-8').decode(bytes.subarray(3));
        if (bytes[0] === 0xff && bytes[1] === 0xfe)
            return new TextDecoder('utf-16le').decode(bytes.subarray(2));
        if (bytes[0] === 0xfe && bytes[1] === 0xff)
            return new TextDecoder('utf-16be').decode(bytes.subarray(2));
        try {
            return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch (e) {
            return new TextDecoder('windows-1252').decode(bytes);
        }
    };
    const detectDelimiter = (text) => {
        const first = text.split(/\r?\n/).find((l) => l.trim()) || '';
        const best = ['\t', ',', ';']
            .map((d) => [d, first.split(d).length - 1])
            .sort((a, b) => b[1] - a[1])[0];
        return best[1] ? best[0] : ',';
    };
    /** CSV, TSV or semicolon rows, with quoted cells. Formulas are never worked out: a cell is only text. */
    X.parseText = (text) => {
        const d = detectDelimiter(text);
        const rows = [];
        let row = [],
            cell = '',
            quoted = false;
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (quoted) {
                if (ch === '"') {
                    if (text[i + 1] === '"') {
                        cell += '"';
                        i++;
                    } else quoted = false;
                } else cell += ch;
                continue;
            }
            if (ch === '"' && cell.trim() === '') {
                quoted = true;
                cell = '';
                continue;
            }
            if (ch === d) {
                row.push(cell);
                cell = '';
                continue;
            }
            if (ch === '\r') continue;
            if (ch === '\n') {
                row.push(cell);
                rows.push(row);
                row = [];
                cell = '';
                if (rows.length > X.MAX_ROWS + 50) break;
                continue;
            }
            cell += ch;
        }
        if (cell !== '' || row.length) {
            row.push(cell);
            rows.push(row);
        }
        return rows;
    };
    /** Trimmed text cells. Each row keeps .n, its row number in the sheet (0 = first), to match pictures. */
    const clean = (rows, start = 0) =>
        rows
            .map((r, i) => {
                const a = r.map((c) =>
                    String(c ?? '')
                        .replace(/ /g, ' ')
                        .trim(),
                );
                a.n = start + i;
                return a;
            })
            .filter((r) => r.some(Boolean));

    /* ---------- Pictures inside an Excel file: attached to their row automatically ---------- */
    // JSZip: the same file and integrity check the Word tools use.
    const JSZIP = {
        src: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
        integrity:
            'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG',
    };
    let jszip = null;
    const loadJSZip = () => {
        if (window.JSZip) return Promise.resolve();
        if (!jszip) {
            jszip = new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = JSZIP.src;
                s.integrity = JSZIP.integrity;
                s.crossOrigin = 'anonymous';
                s.onload = resolve;
                s.onerror = () => {
                    s.remove();
                    jszip = null;
                    reject(new Error('zip'));
                };
                document.head.appendChild(s);
            });
        }
        return jszip;
    };
    const xmlDoc = (t) => new DOMParser().parseFromString(t, 'application/xml');
    const tags = (root, name) =>
        Array.from(root.getElementsByTagNameNS('*', name));
    const resolvePath = (dir, target) => {
        if (target.startsWith('/')) return target.slice(1);
        const out = [];
        (dir + target).split('/').forEach((p) => {
            if (p === '..') out.pop();
            else if (p && p !== '.') out.push(p);
        });
        return out.join('/');
    };
    /** Relationship id → part path, from the .rels file next to a part. */
    const relsOf = async (zip, part) => {
        const dir = part.replace(/[^/]+$/, '');
        const f = zip.file(dir + '_rels/' + part.split('/').pop() + '.rels');
        const out = {};
        if (!f) return out;
        tags(xmlDoc(await f.async('string')), 'Relationship').forEach((r) => {
            out[r.getAttribute('Id')] = resolvePath(
                dir,
                r.getAttribute('Target') || '',
            );
        });
        return out;
    };
    const PIC_TYPES = {
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        webp: 'image/webp',
    };
    const rowOf = (ref) => {
        const m = String(ref || '').match(/\d+$/);
        return m ? Number(m[0]) - 1 : -1;
    };

    /**
     * Sheet name → Map(row number → picture id). Two kinds of picture are found:
     *  - placed over the sheet: it belongs to the row its top-left corner is in;
     *  - placed in a cell (Excel 365 "Place in cell"): it belongs to that cell's row.
     * Other formats (EMF, WMF, GIF) are skipped and counted.
     */
    X.excelPictures = async (bytes) => {
        const found = new Map();
        let skipped = 0;
        try {
            await loadJSZip();
        } catch (e) {
            return { found, skipped, failed: true };
        }
        const zip = await window.JSZip.loadAsync(bytes);
        const media = new Map(); // path → picture id: one picture used twice is stored once
        const take = async (path, rowMap, row) => {
            if (!(row >= 0) || rowMap.has(row)) return;
            const type = PIC_TYPES[(path.split('.').pop() || '').toLowerCase()];
            const f = path && zip.file(path);
            if (!f || !type) {
                skipped += 1;
                return;
            }
            if (!media.has(path)) {
                try {
                    const blob = await f.async('blob');
                    media.set(
                        path,
                        await QF.Img.fromFile(
                            new File([blob], path.split('/').pop(), { type }),
                        ),
                    );
                } catch (e) {
                    media.set(path, null);
                    skipped += 1;
                }
            }
            if (media.get(path)) rowMap.set(row, media.get(path));
        };
        const wbPart = 'xl/workbook.xml';
        if (!zip.file(wbPart)) return { found, skipped };
        const wbRels = await relsOf(zip, wbPart);
        // Pictures in cells: a cell with vm="n" shows rich value n, whose first value points at the picture.
        let cellPics = [];
        const rv = zip.file('xl/richData/rdrichvalue.xml');
        const rvRel = zip.file('xl/richData/richValueRel.xml');
        if (rv && rvRel) {
            const relIds = tags(xmlDoc(await rvRel.async('string')), 'rel').map(
                (r) => r.getAttribute('r:id'),
            );
            const relPaths = await relsOf(zip, 'xl/richData/richValueRel.xml');
            cellPics = tags(xmlDoc(await rv.async('string')), 'rv').map((v) => {
                const first = tags(v, 'v')[0];
                const id = first ? relIds[Number(first.textContent)] : null;
                return id ? relPaths[id] : null;
            });
        }
        for (const sh of tags(
            xmlDoc(await zip.file(wbPart).async('string')),
            'sheet',
        )) {
            const part = wbRels[sh.getAttribute('r:id')];
            if (!part || !zip.file(part)) continue;
            const rowMap = new Map();
            const sheetXml = xmlDoc(await zip.file(part).async('string'));
            const sheetRels = await relsOf(zip, part);
            for (const d of tags(sheetXml, 'drawing')) {
                const dPart = sheetRels[d.getAttribute('r:id')];
                if (!dPart || !zip.file(dPart)) continue;
                const dRels = await relsOf(zip, dPart);
                const dXml = xmlDoc(await zip.file(dPart).async('string'));
                for (const a of tags(dXml, 'twoCellAnchor').concat(
                    tags(dXml, 'oneCellAnchor'),
                )) {
                    const from = tags(a, 'from')[0];
                    const blip = tags(a, 'blip')[0];
                    const rowEl = from && tags(from, 'row')[0];
                    if (blip && rowEl)
                        await take(
                            dRels[blip.getAttribute('r:embed')] || '',
                            rowMap,
                            Number(rowEl.textContent),
                        );
                }
            }
            for (const c of tags(sheetXml, 'c')) {
                const vm = Number(c.getAttribute('vm'));
                if (vm && cellPics[vm - 1])
                    await take(
                        cellPics[vm - 1],
                        rowMap,
                        rowOf(c.getAttribute('r')),
                    );
            }
            if (rowMap.size) found.set(sh.getAttribute('name'), rowMap);
        }
        return { found, skipped };
    };

    /** { name, kind, sheets: [{ name, rows }] } */
    X.readFile = async (file) => {
        const name = file.name || 'file';
        if (/\.xls$/i.test(name))
            throw new Error(
                'Old Excel files (.xls) cannot be read. In Excel choose File → Save as → Excel Workbook (.xlsx) or CSV, then choose that file.',
            );
        if (/\.(numbers|ods)$/i.test(name))
            throw new Error(
                'Save this sheet as Excel (.xlsx) or CSV first, then choose that file.',
            );
        const isExcel =
            /\.xlsx$/i.test(name) ||
            file.type ===
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        if (file.size > (isExcel ? X.MAX_EXCEL_BYTES : X.MAX_BYTES)) {
            throw new Error(
                isExcel
                    ? 'The Excel file is larger than 10 MB. Use smaller pictures in it, or split it into two files.'
                    : 'The file is larger than 1 MB. Keep only the item rows, or split it into two files.',
            );
        }
        if (isExcel) {
            await loadSheetJS();
            const bytes = new Uint8Array(await file.arrayBuffer());
            let wb;
            try {
                wb = window.XLSX.read(bytes, { type: 'array' });
            } catch (e) {
                throw new Error(
                    'This is not a readable Excel workbook. Save it again as .xlsx or CSV and try once more.',
                );
            }
            let pics = { found: new Map(), skipped: 0 };
            try {
                pics = await X.excelPictures(bytes);
            } catch (e) {
                pics.failed = true;
            }
            // Formatted text, as the sheet shows it: "18%", "1,25,000.00". Blank rows are kept until the
            // row numbers are known, so each picture lands on the right row.
            const sheets = wb.SheetNames.map((n) => {
                const ws = wb.Sheets[n];
                const start = ws['!ref']
                    ? window.XLSX.utils.decode_range(ws['!ref']).s.r
                    : 0;
                return {
                    name: n,
                    rows: clean(
                        window.XLSX.utils.sheet_to_json(ws, {
                            header: 1,
                            raw: false,
                            defval: '',
                            blankrows: true,
                        }),
                        start,
                    ),
                    pics: pics.found.get(n) || new Map(),
                };
            }).filter((s) => s.rows.length);
            if (!sheets.length) throw new Error('The workbook has no rows.');
            return {
                name,
                kind: 'xlsx',
                sheets,
                picsSkipped: pics.skipped,
                picsFailed: !!pics.failed,
            };
        }
        if (!/\.(csv|tsv|txt)$/i.test(name) && !file.type.startsWith('text/'))
            throw new Error('Choose a CSV, TSV or Excel (.xlsx) file.');
        const rows = clean(
            X.parseText(X.decode(new Uint8Array(await file.arrayBuffer()))),
        );
        if (!rows.length) throw new Error('The file has no rows.');
        return { name, kind: 'csv', sheets: [{ name, rows }] };
    };
    X.readPasted = (text) => {
        const rows = clean(X.parseText(String(text || '')));
        return rows.length
            ? {
                  name: 'Pasted rows',
                  kind: 'paste',
                  sheets: [{ name: 'Pasted rows', rows }],
              }
            : null;
    };

    /* ---------- Numbers, written the Indian way too ---------- */
    /** "1,25,000", "₹ 1,25,000.00", "1.25 L", "2.5 Cr", "45k", "1.234,56". Empty → null, unreadable → NaN. */
    X.amount = (v) => {
        let s = String(v ?? '')
            .trim()
            .toLowerCase();
        if (!s) return null;
        s = s.replace(/₹|\brs\.?|\binr\b|\$|€|£|\/-|\bonly\b/g, '').trim();
        let mult = 1;
        const m = s.match(/^(.*?\d)\s*(lakhs?|lacs?|l|crores?|cr|k)\.?$/);
        if (m) {
            s = m[1];
            mult = m[2].startsWith('l') ? 1e5 : m[2].startsWith('c') ? 1e7 : 1e3;
        }
        s = s.replace(/\s/g, '');
        if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s))
            s = s.replace(/\./g, '').replace(',', '.');
        else s = s.replace(/,/g, '');
        if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
        return Math.round(Number(s) * mult * 100) / 100;
    };
    X.percent = (v) => {
        const s = String(v ?? '').trim();
        if (!s) return null;
        const n = X.amount(s.replace(/%$/, ''));
        return n;
    };
    const WORD_NUM = {
        one: 1,
        two: 2,
        three: 3,
        four: 4,
        five: 5,
        six: 6,
        seven: 7,
        eight: 8,
        nine: 9,
        ten: 10,
    };
    X.qty = (v) => {
        const s = String(v ?? '')
            .trim()
            .replace(
                /\s*(nos?\.?|pcs\.?|pieces|units?|sets?|kits?|days?|years?|machines?)$/i,
                '',
            );
        if (!s) return null;
        if (WORD_NUM[s.toLowerCase()]) return WORD_NUM[s.toLowerCase()];
        const n = X.amount(s);
        return Number.isInteger(n) ? n : NaN;
    };

    /* ---------- Which column is what ---------- */
    const BUILT = [
        ['', 'Ignore this column'],
        ['name', 'Item name'],
        ['sku', 'SKU or item code'],
        ['description', 'Description'],
        ['qty', 'Qty'],
        ['price', 'Unit price'],
        ['discount', 'Disc. %'],
        ['tax', 'GST %'],
        ['unit', 'Unit (nos, kg, m…)'],
        ['image', 'Photo file name'],
        ['customer_name', 'Customer: name'],
        ['customer_company', 'Customer: company'],
        ['customer_phone', 'Customer: phone'],
        ['customer_email', 'Customer: email'],
    ];
    X.targets = () =>
        BUILT.concat(
            S.activeFields().map((f) => [
                'field:' + f.id,
                'Spec: ' + f.name + (f.unit ? ` (${f.unit})` : ''),
            ]),
        );
    const SYN = {
        name: [
            'item',
            'items',
            'item name',
            'product',
            'products',
            'product name',
            'particulars',
            'particular',
            'machine',
            'equipment',
            'goods',
            'item description',
            'description of goods',
            'name of item',
            'material description',
        ],
        sku: [
            'sku',
            'code',
            'item code',
            'product code',
            'part no',
            'part number',
            'catalogue no',
            'cat no',
        ],
        description: [
            'description',
            'details',
            'remarks',
            'specification',
            'specifications',
            'specs',
            'spec',
            'note',
            'notes',
        ],
        qty: [
            'qty',
            'quantity',
            'nos',
            'no of units',
            'units',
            'pcs',
            'quantity required',
            'req qty',
            'required qty',
            'qty required',
        ],
        price: [
            'rate',
            'price',
            'unit price',
            'unit rate',
            'rate per unit',
            'price per unit',
            'basic price',
            'unit cost',
            'cost',
            'basic rate',
            'ex works price',
        ],
        discount: ['discount', 'disc', 'disc %', 'discount %'],
        tax: [
            'gst',
            'gst %',
            'tax',
            'tax %',
            'igst',
            'igst %',
            'gst rate',
            'tax rate',
        ],
        image: [
            'image',
            'photo',
            'picture',
            'image file',
            'photo file',
            'picture file',
            'image name',
            'photo name',
        ],
        unit: ['unit', 'uom', 'unit of measure', 'unit of measurement'],
        customer_name: [
            'customer',
            'customer name',
            'contact person',
            'contact name',
            'client',
            'client name',
            'buyer',
        ],
        customer_company: [
            'company',
            'company name',
            'firm',
            'firm name',
            'organisation',
            'organization',
            'customer company',
        ],
        customer_phone: [
            'phone',
            'mobile',
            'mobile no',
            'phone no',
            'phone number',
            'contact no',
            'contact number',
            'whatsapp',
            'tel',
            'telephone',
        ],
        customer_email: [
            'email',
            'e-mail',
            'email id',
            'mail',
            'email address',
        ],
    };
    const IGNORE = [
        's no',
        'sno',
        'sr',
        'sr no',
        'sl no',
        'no',
        '#',
        'amount',
        'total',
        'line total',
        'value',
        'net amount',
        'total amount',
    ];
    const headNorm = (h) =>
        QF.norm(h)
            .replace(/[._:*]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    const bareHead = (h) =>
        headNorm(h)
            .replace(/\s*\(.*?\)\s*/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    X.guess = (heading) => {
        const h = headNorm(heading);
        const bare = bareHead(heading);
        if (!h) return '';
        for (const [k, list] of Object.entries(SYN))
            if (list.includes(h) || list.includes(bare)) return k;
        const f = S.activeFields().find(
            (x) => QF.norm(x.name) === bare || QF.norm(x.name) === h,
        );
        if (f) return 'field:' + f.id;
        if (IGNORE.includes(h) || IGNORE.includes(bare)) return '';
        if (/\bqty\b|quantity/.test(h)) return 'qty';
        if (/\b(rate|price)\b/.test(h)) return 'price';
        if (/\bdisc/.test(h)) return 'discount';
        if (/\bgst\b|\btax\b/.test(h)) return 'tax';
        if (/\b(photo|image|picture)\b/.test(h)) return 'image';
        if (/\b(item|product|machine|particular)/.test(h)) return 'name';
        if (/descr|spec|remark/.test(h)) return 'description';
        return '';
    };
    const isKnownHeading = (h) => !!X.guess(h) || IGNORE.includes(bareHead(h));
    /** Each meaning once: the first column that fits wins. */
    const guessAll = (heads) => {
        const used = new Set();
        return heads.map((h) => {
            const g = X.guess(h);
            if (!g || used.has(g)) return '';
            used.add(g);
            return g;
        });
    };
    const signature = (heads) => heads.map(headNorm).join('|');

    /* ---------- Spec values from a column ---------- */
    const specValue = (fieldId, text) => {
        const f = S.field(fieldId);
        let t = String(text || '').trim();
        if (f && f.unit)
            t = t
                .replace(
                    new RegExp(
                        '\\s*' +
                            f.unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
                            '\\.?$',
                        'i',
                    ),
                    '',
                )
                .trim();
        const n = QF.norm(t);
        if (!n) return null;
        return (
            S.fieldValues(fieldId).find(
                (v) =>
                    QF.norm(v.value) === n ||
                    (v.keywords || []).some((k) => QF.norm(k) === n),
            ) || { newValue: t }
        );
    };

    const TOTAL_ROW =
        /^(sub\s*-?\s*total|total|grand\s*total|net\s*total|total\s*amount|gst|igst|cgst|sgst|tax(es)?|discount|freight|packing|round(ing)?\s*off|amount\s*in\s*words)\b/i;

    /* ---------- One file row → what it becomes ---------- */
    X.analyseRow = (cells, map, ctx) => {
        const col = (key) => {
            const i = map.indexOf(key);
            return i >= 0 ? String(cells[i] || '').trim() : '';
        };
        const fieldCols = map
            .map((k, i) => [k, i])
            .filter(([k]) => k.startsWith('field:'))
            .map(([k, i]) => [
                Number(k.slice(6)),
                String(cells[i] || '').trim(),
            ]);
        const r = {
            cells,
            notes: [],
            problems: [],
            status: 'new',
            specs: {},
            newValues: [],
            product: null,
            item: null,
        };
        r.name =
            col('name') || (map.includes('name') ? '' : col('description'));
        r.description = map.includes('name') ? col('description') : '';
        r.sku = col('sku');
        const specText = fieldCols
            .map(([, t]) => t)
            .filter(Boolean)
            .join(' ');
        r.label = r.name || specText || r.sku;
        r.customer = {
            name: col('customer_name'),
            company: col('customer_company'),
            phone: col('customer_phone'),
            email: col('customer_email'),
        };

        if (!r.label && !col('qty') && !col('price')) {
            r.status = 'skip';
            r.notes.push('Empty row');
            return r;
        }
        if (
            TOTAL_ROW.test(r.label || cells.find(Boolean) || '') &&
            !(X.qty(col('qty')) > 0 && X.amount(col('price')) > 0)
        ) {
            r.status = 'skip';
            r.notes.push('A total row: the quotation works out its own totals');
            return r;
        }

        // Catalog by SKU first, then the same reading as Paste customer message.
        if (r.sku)
            r.product =
                S.state.catalog.find(
                    (p) => QF.norm(p.sku) === QF.norm(r.sku),
                ) || null;
        if (!r.product) {
            const found = L.parseMessage(
                [r.name, specText].filter(Boolean).join(' '),
            ).lines[0];
            if (found) {
                if (found.product) r.product = found.product;
                else {
                    r.item = found.item || null;
                    r.specs = Object.assign({}, found.specs);
                    r.newValues = found.newValues.slice();
                }
            }
        }
        if (!r.product) {
            fieldCols.forEach(([fid, text]) => {
                if (!text) return;
                const v = specValue(fid, text);
                if (!v) return;
                r.newValues = r.newValues.filter((n) => n.fieldId !== fid);
                if (v.id) r.specs[fid] = v.id;
                else {
                    delete r.specs[fid];
                    r.newValues.push({ fieldId: fid, newValue: v.newValue });
                }
            });
        }
        if (!r.label && !r.product && !r.item && !Object.keys(r.specs).length)
            r.problems.push('No item name');

        // Quantity
        const qRaw = col('qty');
        const q = X.qty(qRaw);
        if (q === null) {
            r.qty = 1;
            if (map.includes('qty')) r.notes.push('No quantity: 1 used');
        } else if (Number.isNaN(q) || q < 1)
            r.problems.push(`Quantity “${qRaw}” is not a whole number`);
        else if (q > 100000) r.problems.push('Quantity is above 100,000');
        else r.qty = q;

        // Price: catalog lines always keep the catalog price (D1).
        const pRaw = col('price');
        const p = X.amount(pRaw);
        if (pRaw && Number.isNaN(p))
            r.problems.push(`Price “${pRaw}” is not a number`);
        else if (p !== null && p < 0) r.problems.push('Price is below zero');
        if (r.product) {
            r.price = r.product.price;
            if (p > 0 && p !== r.product.price)
                r.notes.push(
                    `Catalog price kept: the file said ${QF.money(p)}`,
                );
        } else if (p > 0) {
            r.price = p;
        } else if (r.item && QF.num(r.item.price) > 0) {
            r.price = QF.num(r.item.price);
            r.notes.push('Price from the saved item');
        } else {
            const probe = {
                uid: 'probe',
                savedItemId: r.item ? r.item.id : null,
                productId: null,
                specs: Object.assign({}, r.item ? r.item.specs : {}, r.specs),
            };
            const h = L.priceHistory(probe, ctx.customerId);
            const pick = h.forCustomer || h.latest;
            if (pick) {
                r.price = pick.price;
                r.notes.push(`Last quoted price (${pick.number})`);
            } else {
                r.price = null;
                r.needsPrice = true;
            }
        }

        // Discount, capped for catalog lines.
        const dRaw = col('discount');
        const d = X.percent(dRaw);
        if (dRaw && (Number.isNaN(d) || d < 0 || d > 100))
            r.problems.push(`Discount “${dRaw}” is not between 0 and 100%`);
        r.discount = d > 0 ? d : 0;
        if (r.product) {
            const cap = L.lineMaxDiscount({
                type: 'catalog',
                productId: r.product.id,
            });
            if (r.discount > cap) {
                r.notes.push(
                    `Discount lowered to the catalog limit of ${cap}%`,
                );
                r.discount = cap;
            }
        }

        // GST
        const tRaw = col('tax');
        const t = X.percent(tRaw);
        if (tRaw && (Number.isNaN(t) || t < 0 || t > 100))
            r.problems.push(`GST “${tRaw}” is not between 0 and 100%`);
        if (r.product) {
            r.tax = r.product.tax;
            if (t !== null && !Number.isNaN(t) && t !== r.product.tax)
                r.notes.push(`Catalog GST kept: ${r.product.tax}%`);
        } else
            r.tax =
                t !== null && !Number.isNaN(t) ? t : r.item ? r.item.tax : 18;

        // Unit, for free lines: nos, set, kg, m, hours…
        r.unit = col('unit').slice(0, 20);
        if (/^\d+([.,]\d+)?$/.test(r.unit.trim())) r.unit = ''; // a number is not a unit

        // Photo: a picture placed in this row of the Excel sheet wins. Otherwise a file name in a
        // Photo column, matched to the pictures added in the dialog.
        r.imageName = col('image');
        const inRow =
            ctx.rowPics && cells.n !== undefined
                ? ctx.rowPics.get(cells.n)
                : null;
        if (inRow && QF.Img.get(inRow)) {
            r.imageId = inRow;
            r.notes.push('Photo from the Excel sheet');
        } else if (r.imageName) {
            const id = ctx.pics.get(QF.norm(r.imageName.split(/[\\/]/).pop()));
            if (id) r.imageId = id;
            else r.notes.push(`Photo “${r.imageName}” not added yet`);
        } else if (r.item && r.item.image && QF.Img.get(r.item.image))
            r.notes.push('Photo from the saved item');

        if (r.problems.length) r.status = 'error';
        else if (r.product) r.status = 'catalog';
        else if (r.item) r.status = 'saved';
        else r.status = 'new';
        return r;
    };

    /* ---------- Sample file ---------- */
    X.sampleCsv = () => {
        const fields = S.activeFields();
        const fieldHead = (f) => f.name + (f.unit ? ` (${f.unit})` : '');
        const head = ['Item', 'SKU'].concat(fields.map(fieldHead), [
            'Description',
            'Qty',
            'Unit price',
            'Disc %',
            'GST %',
            'Photo',
        ]);
        const rows = [head];
        const fromItem = (i, qty, photo) => {
            const vals = fields.map((f) => {
                const v = S.value(i.specs[f.id]);
                return v ? v.value : '';
            });
            rows.push(
                [i.isTemplate ? i.templateLabel : i.name, ''].concat(vals, [
                    i.description || '',
                    qty,
                    QF.num(i.price) > 0 ? i.price : '',
                    0,
                    i.tax,
                    photo,
                ]),
            );
        };
        L.frequentItems(2).forEach((i, n) =>
            fromItem(i, n + 1, n === 0 ? 'machine-photo.jpg' : ''),
        );
        const chiller =
            S.state.catalog.find((p) => /chiller/i.test(p.name)) ||
            S.state.catalog[0];
        if (chiller)
            rows.push(
                [chiller.name, chiller.sku].concat(
                    fields.map(() => ''),
                    [
                        'Catalog item: the catalog price is used',
                        1,
                        '',
                        0,
                        chiller.tax,
                        '',
                    ],
                ),
            );
        rows.push(
            ['Custom loading fixture'].concat(
                [''],
                fields.map(() => ''),
                ['Made to drawing', 2, '45,000', 0, 18, ''],
            ),
        );
        rows.push(
            ['Total'].concat(
                [''],
                fields.map(() => ''),
                ['', '', '', '', '', ''],
            ),
        );
        QF.download(
            'quotation-items-sample.csv',
            '﻿' + QF.csv(rows),
            'text/csv',
        );
    };

    /* ---------- The dialog ---------- */
    const STATUS = {
        catalog: ['green', 'Catalog match'],
        saved: ['blue', 'Saved item'],
        new: ['', 'New line'],
        attention: ['amber', 'Needs a price'],
        error: ['red', 'Needs attention'],
        skip: ['', 'Skipped'],
    };

    /**
     * opts: { q, onApply({ rows, customer, keepRequirement, fileName }) }
     * rows: [{ r, qty }] for the ticked rows, in file order.
     */
    X.dialog = ({ q, onApply }) => {
        const st = {
            file: null,
            sheet: 0,
            header: true,
            map: [],
            pics: new Map(),
            qty: {},
            tick: {},
            busy: '',
            useCustomer: !(
                q.customerId || String(q.customer.name || '').trim()
            ),
            keepReq: false,
        };
        let results = [];
        let el = null;

        const rows = () => (st.file ? st.file.sheets[st.sheet].rows : []);
        const width = () => rows().reduce((m, r) => Math.max(m, r.length), 0);
        const heads = () => {
            const first = rows()[0] || [];
            return Array.from({ length: width() }, (_, i) =>
                st.header ? first[i] || `Column ${i + 1}` : `Column ${i + 1}`,
            );
        };
        const dataRows = () =>
            (st.header ? rows().slice(1) : rows()).slice(0, X.MAX_ROWS);

        const loadSheet = () => {
            const r = rows();
            // Heading row: the first row names known columns, or it has no numbers while the next one has.
            const hasNum = (row) =>
                (row || []).some(
                    (c) =>
                        c && !Number.isNaN(X.amount(c)) && X.amount(c) !== null,
                );
            st.header =
                (r[0] || []).some(isKnownHeading) ||
                (!hasNum(r[0]) && hasNum(r[1]));
            const hs = heads();
            const saved = (S.state.importMaps || {})[signature(hs)];
            st.map =
                saved && saved.length === hs.length
                    ? saved.slice()
                    : st.header
                      ? guessAll(hs)
                      : hs.map(() => '');
            st.qty = {};
            st.tick = {};
        };

        const analyse = () => {
            const ctx = {
                customerId: q.customerId,
                pics: st.pics,
                rowPics: st.file.sheets[st.sheet].pics,
            };
            results = dataRows().map((cells, i) => {
                const r = X.analyseRow(cells, st.map, ctx);
                r.idx = i;
                if (r.status !== 'error' && r.status !== 'skip' && r.needsPrice)
                    r.status = 'attention';
                if (!(i in st.tick))
                    st.tick[i] = r.status !== 'error' && r.status !== 'skip';
                if (r.status === 'error' || r.status === 'skip')
                    st.tick[i] = false;
                return r;
            });
        };
        const chosen = () => results.filter((r) => st.tick[r.idx]);
        const room = () => X.MAX_LINES;
        const fileCustomer = () => {
            const c = { name: '', company: '', phone: '', email: '' };
            results.forEach((r) =>
                Object.keys(c).forEach((k) => {
                    if (!c[k] && r.customer && r.customer[k])
                        c[k] = r.customer[k];
                }),
            );
            if (!Object.values(c).some(Boolean)) return null;
            const saved =
                (c.phone && S.customerByPhone(c.phone)) ||
                (c.email &&
                    S.activeCustomers().find(
                        (x) => x.email && QF.norm(x.email) === QF.norm(c.email),
                    )) ||
                (c.company &&
                    S.activeCustomers().find(
                        (x) =>
                            x.company &&
                            QF.norm(x.company) === QF.norm(c.company),
                    )) ||
                null;
            return { typed: c, saved };
        };

        /* ---- drawing ---- */
        const sourceHtml = () => `
            <div class="design-drop" id="im-drop">
                <span class="design-drop-icon">${QF.icon('sheet')}</span>
                <b class="strong">Drop a CSV or Excel file here</b>
                <span class="small muted">CSV or TSV up to 1 MB, Excel (.xlsx) up to 10 MB, ${X.MAX_ROWS} rows. Pictures placed in the Excel rows come along. Each row becomes a one-click item.</span>
                <div class="row" style="justify-content:center"><label class="btn btn-primary btn-sm" for="im-file">${QF.icon('upload')} Choose file</label>
                    <button type="button" class="btn btn-ghost btn-sm" data-im="sample">${QF.icon('download')} Download sample file</button></div>
                <input type="file" id="im-file" class="sr-only" accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
            </div>
            <div class="field mt-3"><label class="label" for="im-paste">Or paste rows copied from Excel or Google Sheets</label>
                <textarea class="textarea mono" id="im-paste" rows="4" placeholder="Item&#9;Qty&#9;Rate&#10;Future X 6 kW&#9;2&#9;32,50,000"></textarea>
                <div class="row mt-2"><button type="button" class="btn btn-outline btn-sm" data-im="read-paste">${QF.icon('check')} Read pasted rows</button><span class="hint">Copy with the heading row, if there is one.</span></div></div>`;

        const mapHtml = () => {
            const hs = heads();
            const sample = (i) => {
                const r = dataRows().find((x) => String(x[i] || '').trim());
                return r ? r[i] : '';
            };
            const opts = X.targets();
            return `<div class="table-wrap"><table class="table imp-map"><thead><tr><th>Column in your file</th><th>Example</th><th>Use it as</th></tr></thead><tbody>
                ${hs
                    .map(
                        (
                            h,
                            i,
                        ) => `<tr><td class="strong">${esc(h)}</td><td class="small muted text-ellipsis" style="max-width:220px">${esc(sample(i))}</td>
                    <td><select class="select sm" data-col="${i}" aria-label="Use column ${esc(h)} as">${opts.map(([k, v]) => `<option value="${esc(k)}" ${st.map[i] === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></td></tr>`,
                    )
                    .join('')}
                </tbody></table></div>
                ${st.map.includes('name') || st.map.includes('description') || st.map.includes('sku') || st.map.some((k) => k.startsWith('field:')) ? '' : `<div class="alert warn mt-2">${QF.icon('alert')}<div>Choose which column holds the item name.</div></div>`}`;
        };

        const rowsHtml = () => {
            if (!results.length)
                return '<p class="muted small">No rows under the heading.</p>';
            const body = results
                .map((r) => {
                    const [tone, label] = STATUS[r.status];
                    const off = r.status === 'error' || r.status === 'skip';
                    const name = r.product
                        ? r.product.name
                        : r.label ||
                          (r.item ? r.item.name : L.composeName(r.specs)) ||
                          '—';
                    const notes = r.problems.concat(r.notes);
                    const chips = Object.values(r.specs)
                        .map(
                            (id) =>
                                `<span class="chip">${esc(S.valueLabel(id))}</span>`,
                        )
                        .concat(
                            r.newValues.map(
                                (nv) =>
                                    `<span class="chip amber">${esc(nv.newValue)} ${esc((S.field(nv.fieldId) || {}).unit || '')} · new</span>`,
                            ),
                        )
                        .join('');
                    return `<tr class="${off ? 'muted-row' : ''}">
                    <td><input type="checkbox" data-tick="${r.idx}" ${st.tick[r.idx] ? 'checked' : ''} ${off ? 'disabled' : ''} aria-label="Use row ${r.idx + 1}"></td>
                    <td class="small muted">${r.idx + 1}</td>
                    <td><div class="strong">${esc(name)}</div><div class="chips mt-1"><span class="chip ${tone}">${label}</span>${chips}</div>
                        ${notes.length ? `<div class="small ${r.problems.length ? 'text-red' : 'muted'} mt-1">${notes.map(esc).join(' · ')}</div>` : ''}</td>
                    <td>${off ? '' : `<input class="input sm" type="number" min="1" max="100000" style="width:76px" data-qty="${r.idx}" value="${esc(st.qty[r.idx] || r.qty || 1)}" aria-label="Quantity for row ${r.idx + 1}">`}</td>
                    <td class="num small">${r.price > 0 ? QF.money(r.price) : off ? '' : '<span class="chip amber">Type it after</span>'}</td>
                    <td>${r.imageId ? `<img class="imp-thumb" src="${esc(QF.Img.src(r.imageId))}" alt="">` : ''}</td></tr>`;
                })
                .join('');
            return `<div class="table-wrap imp-rows"><table class="table"><thead><tr><th></th><th>Row</th><th>Item</th><th>Qty</th><th class="num">Price</th><th>Photo</th></tr></thead><tbody>${body}</tbody></table></div>`;
        };

        const optionsHtml = () => {
            const fc = fileCustomer();
            const c = fc && (fc.saved || fc.typed);
            const picsNeeded =
                st.map.includes('image') && results.some((r) => r.imageName);
            return `<div class="stack">
                ${
                    picsNeeded
                        ? `<div class="row"><label class="btn btn-outline btn-sm" for="im-pics">${QF.icon('image')} Add the photos named in the file</label><input type="file" id="im-pics" class="sr-only" multiple accept="image/png,image/jpeg,image/webp">
                    <span class="hint">${st.pics.size} photo${st.pics.size === 1 ? '' : 's'} added. They are matched by file name.</span></div>`
                        : ''
                }
                ${fc ? `<label class="check"><input type="checkbox" id="im-cust" ${st.useCustomer ? 'checked' : ''}> Use the customer from the file: <b>${esc(c.name || c.company)}</b>${c.company && c.name ? ' · ' + esc(c.company) : ''}${c.phone ? ` <span class="muted">(${esc(c.phone)})</span>` : ''}${fc.saved ? ' <span class="chip green">Saved customer</span>' : ' <span class="chip">New customer</span>'}</label>` : ''}
                <label class="check"><input type="checkbox" id="im-req" ${st.keepReq ? 'checked' : ''}> Keep the file as the customer requirement, to tick it off on the right</label>
                <p class="hint">The ticked rows go into <b>Add in one click</b> in the Items card. Click one there to add it as a line. A new import replaces the earlier file's items there; lines already added stay.</p>
            </div>`;
        };

        const footerState = () => {
            if (!el) return;
            const n = chosen().length;
            const btn = el.querySelector('[data-im="apply"]');
            const msg = el.querySelector('#im-count');
            btn.disabled = !n || n > room();
            btn.innerHTML = `${QF.icon('check')} Show ${n} item${n === 1 ? '' : 's'} in one click`;
            msg.textContent =
                n > room()
                    ? `A quotation holds at most ${X.MAX_LINES} lines. Untick ${n - room()} row${n - room() === 1 ? '' : 's'}.`
                    : '';
        };

        const draw = () => {
            const body = el.querySelector('.modal-body');
            if (st.busy) {
                body.innerHTML = `<div class="design-drop busy" aria-live="polite"><span class="spin" aria-hidden="true"></span><b>${esc(st.busy)}</b></div>`;
                footerState();
                return;
            }
            if (!st.file) {
                body.innerHTML = sourceHtml();
                footerState();
                return;
            }
            analyse();
            const f = st.file;
            body.innerHTML = `<div class="stack">
                <div class="row-between">
                    <div class="row"><span class="chip blue">${QF.icon('sheet')} ${esc(f.name)}</span>
                        ${f.sheets.length > 1 ? `<select class="select sm" id="im-sheet" style="width:auto" aria-label="Sheet">${f.sheets.map((s, i) => `<option value="${i}" ${i === st.sheet ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : ''}
                        <span class="small muted">${dataRows().length} row${dataRows().length === 1 ? '' : 's'}</span></div>
                    <button type="button" class="btn btn-ghost btn-sm" data-im="restart">Choose another file</button>
                </div>
                <div><div class="label">1. Match the columns</div><p class="hint">Guessed from the headings. Your choices are remembered for files with the same headings.</p>
                    <label class="check mt-1"><input type="checkbox" id="im-header" ${st.header ? 'checked' : ''}> The first row holds the column names</label>
                    <div class="mt-2">${mapHtml()}</div></div>
                <div><div class="label">2. Check the rows</div><p class="hint">Catalog items keep the catalog price and discount limit. Totals in the file are not used: the quotation works out its own.</p>
                    <div class="mt-2">${rowsHtml()}</div></div>
                ${f.kind === 'xlsx' && (f.picsSkipped || f.picsFailed) ? `<div class="alert warn">${QF.icon('info')}<div>${f.picsFailed ? 'The pictures in this file could not be read (the zip reader did not load). The items are fine.' : `${f.picsSkipped} picture${f.picsSkipped === 1 ? ' is' : 's are'} in a format the quotation cannot print (such as EMF or GIF) and ${f.picsSkipped === 1 ? 'was' : 'were'} left out.`}</div></div>` : ''}
                <div><div class="label">3. Options</div><div class="mt-2">${optionsHtml()}</div></div>
            </div>`;
            footerState();
        };

        const useFile = async (job, label) => {
            st.busy = label;
            draw();
            try {
                st.file = await job();
                // A workbook often starts with a cover sheet: open the sheet whose headings we know, else the biggest.
                const score = (sh) =>
                    (sh.rows[0] || []).filter(isKnownHeading).length * 1000 +
                    sh.rows.length;
                st.sheet = st.file.sheets.reduce(
                    (best, sh, i, all) =>
                        score(sh) > score(all[best]) ? i : best,
                    0,
                );
                loadSheet();
            } catch (e) {
                st.file = null;
                QF.toast(e.message || 'The file could not be read.', 'error');
            }
            st.busy = '';
            draw();
        };

        QF.modal({
            title: 'Import items from a file',
            description:
                'A CSV or Excel file, or rows copied from a spreadsheet. Each row becomes a one-click item in the Items card. Pictures placed in an Excel sheet come along with their row.',
            size: 'xl',
            body: '',
            footer: `<span class="small text-red" id="im-count" style="margin-right:auto"></span><button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-im="apply" disabled>${QF.icon('check')} Show 0 items in one click</button>`,
            onMount: (root, m) => {
                el = root;
                draw();
                root.addEventListener('click', async (e) => {
                    const b = e.target.closest('[data-im]');
                    if (!b || b.disabled) return;
                    const act = b.dataset.im;
                    if (act === 'sample') X.sampleCsv();
                    if (act === 'restart') {
                        st.file = null;
                        st.pics = new Map();
                        draw();
                    }
                    if (act === 'read-paste') {
                        const text = root.querySelector('#im-paste').value;
                        const f = X.readPasted(text);
                        if (!f) {
                            QF.toast('Paste some rows first.', 'info');
                            return;
                        }
                        st.file = f;
                        st.sheet = 0;
                        loadSheet();
                        draw();
                    }
                    if (act === 'apply') {
                        const list = chosen();
                        if (!list.length || list.length > room()) return;
                        const fc = fileCustomer();
                        S.state.importMaps = S.state.importMaps || {};
                        if (st.header)
                            S.state.importMaps[signature(heads())] =
                                st.map.slice();
                        S.save();
                        onApply({
                            rows: list.map((r) => ({
                                r,
                                qty: Math.max(
                                    1,
                                    Math.min(
                                        100000,
                                        Math.floor(
                                            QF.num(st.qty[r.idx] || r.qty || 1),
                                        ) || 1,
                                    ),
                                ),
                            })),
                            customer: fc && st.useCustomer ? fc : null,
                            keepRequirement: st.keepReq,
                            fileName: st.file.name,
                        });
                        m.close();
                    }
                });
                root.addEventListener('change', async (e) => {
                    const t = e.target;
                    if (t.id === 'im-file' && t.files[0]) {
                        const file = t.files[0];
                        useFile(
                            () => X.readFile(file),
                            /\.xlsx$/i.test(file.name)
                                ? 'Reading the Excel file…'
                                : 'Reading the file…',
                        );
                        return;
                    }
                    if (t.id === 'im-sheet') {
                        st.sheet = Number(t.value);
                        loadSheet();
                        draw();
                        return;
                    }
                    if (t.id === 'im-header') {
                        st.header = t.checked;
                        const hs = heads();
                        st.map = st.header ? guessAll(hs) : hs.map(() => '');
                        st.tick = {};
                        draw();
                        return;
                    }
                    if (t.dataset.col !== undefined) {
                        const i = Number(t.dataset.col);
                        // One meaning per column: picking it here clears it elsewhere.
                        if (t.value)
                            st.map = st.map.map((k, j) =>
                                j !== i && k === t.value ? '' : k,
                            );
                        st.map[i] = t.value;
                        st.tick = {};
                        draw();
                        return;
                    }
                    if (t.dataset.tick !== undefined) {
                        st.tick[Number(t.dataset.tick)] = t.checked;
                        footerState();
                        return;
                    }
                    if (t.id === 'im-cust') {
                        st.useCustomer = t.checked;
                        return;
                    }
                    if (t.id === 'im-req') {
                        st.keepReq = t.checked;
                        return;
                    }
                    if (t.id === 'im-pics') {
                        const files = Array.from(t.files || []);
                        let added = 0;
                        for (const file of files) {
                            try {
                                const id = await QF.Img.fromFile(file);
                                st.pics.set(QF.norm(file.name), id);
                                added += 1;
                            } catch (err) {
                                QF.toast(err.message, 'error');
                            }
                        }
                        if (added)
                            QF.toast(
                                `${added} photo${added === 1 ? '' : 's'} added.`,
                            );
                        draw();
                    }
                });
                root.addEventListener('input', (e) => {
                    if (e.target.dataset.qty !== undefined)
                        st.qty[Number(e.target.dataset.qty)] = e.target.value;
                });
                // Drop a file anywhere on the drop zone.
                root.addEventListener('dragover', (e) => {
                    const z = e.target.closest('#im-drop');
                    if (z) {
                        e.preventDefault();
                        z.classList.add('over');
                    }
                });
                root.addEventListener('dragleave', (e) => {
                    const z = e.target.closest('#im-drop');
                    if (z && !z.contains(e.relatedTarget))
                        z.classList.remove('over');
                });
                root.addEventListener('drop', (e) => {
                    if (!e.target.closest('#im-drop')) return;
                    e.preventDefault();
                    const file = e.dataTransfer.files[0];
                    if (file)
                        useFile(
                            () => X.readFile(file),
                            /\.xlsx$/i.test(file.name)
                                ? 'Reading the Excel file…'
                                : 'Reading the file…',
                        );
                });
            },
        });
    };
})(window.QF);
