/*
 * Add item, phase 3 (add item.md section 8): helpers on top of the item master.
 *   8.6 Find by spec       "power ≥ 3 kW", "10 mm", "material ms" in the item searches
 *   8.7 Requirement match  numbers compared ("asked 5 kW, quoted 3 kW"); used by L.requirementCheck
 *   8.5 Comparison table   parameters down, models across, differences highlighted
 *   8.8 Import from Excel  one file with Items, Specs and Sub-products sheets
 *   8.9 Datasheet          an item's PDF (or a sample page) printed after the quotation
 */
(function (QF) {
    'use strict';
    const I = QF.Items;
    const esc = QF.esc;
    const S = () => QF.S;
    const L = () => QF.L;

    /* =====================================================================
     * Reading a spec value of an item or a quotation line
     * ===================================================================== */
    /** First number in a value: "±0.03" → 0.03, "up to 4" → 4, "1,500" → 1500. NaN when there is none. */
    I.firstNum = (v) => {
        const m = String(v ?? '')
            .replace(/(\d),(?=\d{3}\b)/g, '$1')
            .match(/-?\d+(?:\.\d+)?/);
        return m ? Number(m[0]) : NaN;
    };
    /** "Max Thickness 20 mm" covers a request for 10 mm; "Power 6 kW" does not cover 5 kW (it is a different machine). */
    I.atLeast = (name) =>
        /^(max|maximum)\b|thickness|capacity|up to/i.test(String(name || ''));
    /** A value by parameter name: the spec rows first, then the field values. */
    I.specOf = (obj, name) => {
        if (!obj) return null;
        const row = (obj.specRows || []).find(
            (r) =>
                QF.norm(r.name) === QF.norm(name) &&
                String(r.value || '').trim(),
        );
        if (row)
            return {
                text: I.valueText(row),
                raw: String(row.value).trim(),
                num: I.firstNum(row.value),
                unit: row.unit || '',
            };
        const f = S()
            .activeFields()
            .find((x) => QF.norm(x.name) === QF.norm(name));
        const v =
            f && obj.specs && obj.specs[f.id]
                ? S().value(obj.specs[f.id])
                : null;
        if (v)
            return {
                text: v.value + (f.unit ? ' ' + f.unit : ''),
                raw: v.value,
                num: I.firstNum(v.value),
                unit: f.unit || '',
                valueId: v.id,
            };
        return null;
    };

    /* =====================================================================
     * 8.6 Find by spec
     * ===================================================================== */
    const OPS = {
        '>=': '≥',
        '=>': '≥',
        '≥': '≥',
        '<=': '≤',
        '=<': '≤',
        '≤': '≤',
        '>': '>',
        '<': '<',
        '=': '=',
    };
    const rowNames = () => {
        const seen = new Map();
        I.activeItems().forEach((it) =>
            (it.specRows || []).forEach((r) => {
                const n = String(r.name || '').trim();
                if (n && !seen.has(QF.norm(n))) seen.set(QF.norm(n), n);
            }),
        );
        return [...seen.values()];
    };
    /** A parameter from what was typed: a field by name or keyword, else a spec row name used on some item. */
    const resolveParam = (words, { fieldsOnly = false } = {}) => {
        const w = QF.norm(words);
        if (!w || w.length < 2) return null;
        const fields = S().activeFields();
        const f =
            fields.find(
                (x) =>
                    QF.norm(x.name) === w ||
                    x.keywords.some((k) => QF.norm(k) === w),
            ) ||
            (w.length >= 3
                ? fields.find((x) => QF.norm(x.name).startsWith(w))
                : null);
        if (f) return { name: f.name, unit: f.unit || '', field: f };
        if (fieldsOnly) return null;
        const n = rowNames().find(
            (x) =>
                QF.norm(x) === w || (w.length >= 4 && QF.norm(x).startsWith(w)),
        );
        return n ? { name: n, unit: '' } : null;
    };
    const fmtNum = (n) => String(Math.round(n * 1000) / 1000);

    /**
     * Reads spec filters out of a search. Returns { filters, rest }: rest is what is left to match by name.
     *   "power >= 3 kw"     → Power ≥ 3 kW
     *   "6 kw", "10 mm"     → the number field with that unit (Max … fields mean "at least")
     *   "material ms"       → a field name, then words that find one of its values
     */
    I.parseSpecQuery = (q) => {
        const filters = [];
        let text = ' ' + String(q || '').replace(/\s+/g, ' ') + ' ';
        // 1. A parameter, a comparison and a number.
        text = text.replace(
            /([a-z][a-z ()./-]*?)\s*(>=|=>|≥|<=|=<|≤|>|<|=)\s*(\d+(?:[.,]\d+)?)\s*([a-z%/°]*)/gi,
            (all, words, op, num, unit) => {
                const ws = words.trim().split(/\s+/);
                for (let k = Math.min(3, ws.length); k >= 1; k--) {
                    const p = resolveParam(ws.slice(-k).join(' '));
                    if (!p) continue;
                    const n = Number(num.replace(',', '.'));
                    const u = unit || p.unit;
                    filters.push({
                        name: p.name,
                        op: OPS[op],
                        num: n,
                        label: `${p.name} ${OPS[op]} ${fmtNum(n)}${u ? ' ' + u : ''}`,
                    });
                    return ' ' + ws.slice(0, ws.length - k).join(' ') + ' ';
                }
                return all;
            },
        );
        // 2. A number with the unit of a number field.
        text = text.replace(
            /(^|\s)(\d+(?:[.,]\d+)?)\s*(kw|w|mm|kva|nm|kg|v|hz)(?=\s|$)/gi,
            (all, pre, num, unit, at, whole) => {
                // "1500 x 3000 mm" is a size, not a thickness of 3000 mm.
                if (/[x×*]\s*$/i.test(whole.slice(0, at + pre.length)))
                    return all;
                const f = S()
                    .activeFields()
                    .find(
                        (x) =>
                            x.type === 'number' &&
                            QF.norm(x.unit) === QF.norm(unit),
                    );
                if (!f || filters.some((x) => x.name === f.name)) return all;
                const n = Number(num.replace(',', '.'));
                const op = I.atLeast(f.name) ? '≥' : '=';
                filters.push({
                    name: f.name,
                    op,
                    num: n,
                    label: `${f.name} ${op} ${fmtNum(n)} ${f.unit}`,
                });
                return pre + ' ';
            },
        );
        // 3. A field name followed by one of its values: "material ms", "source raycus", "bed 1500 x 3000".
        let words = text.trim().split(/\s+/).filter(Boolean);
        for (let i = 0; i < words.length; i++) {
            let done = false;
            for (
                let k = Math.min(2, words.length - i - 1);
                k >= 1 && !done;
                k--
            ) {
                const p = resolveParam(words.slice(i, i + k).join(' '), {
                    fieldsOnly: true,
                });
                if (
                    !p ||
                    p.field.type === 'number' ||
                    filters.some((x) => x.name === p.name)
                )
                    continue;
                for (
                    let m = Math.min(4, words.length - i - k);
                    m >= 1 && !done;
                    m--
                ) {
                    const typed = words.slice(i + k, i + k + m).join(' ');
                    const hit = L()
                        .searchValues(p.field.id, typed)
                        .find((r) => r.m.score >= 2);
                    if (!hit) continue;
                    filters.push({
                        name: p.name,
                        op: 'is',
                        valueId: hit.v.id,
                        text: hit.v.value,
                        label: `${p.name}: ${hit.v.value}`,
                    });
                    words.splice(i, k + m);
                    i -= 1;
                    done = true;
                }
            }
        }
        return { filters, rest: words.join(' ').trim() };
    };

    I.specFilterOk = (obj, flt) => {
        const have = I.specOf(obj, flt.name);
        if (!have) return false;
        if (flt.op === 'is') {
            if (have.valueId) return have.valueId === flt.valueId;
            const v = S().value(flt.valueId);
            return [flt.text]
                .concat(v ? v.keywords : [])
                .some(
                    (t) =>
                        QF.norm(t) === QF.norm(have.raw) ||
                        QF.norm(t) === QF.norm(have.text),
                );
        }
        const n = have.num;
        if (!Number.isFinite(n)) return false;
        return {
            '≥': n >= flt.num,
            '>': n > flt.num,
            '≤': n <= flt.num,
            '<': n < flt.num,
            '=': Math.abs(n - flt.num) < 1e-9,
        }[flt.op];
    };

    /* =====================================================================
     * 8.7 Requirement match: one asked value against what the line quotes
     * ===================================================================== */
    /**
     * fieldId: the field the customer named. asked: { valueId } or { text }.
     * Returns { ok, issue, note }: a note is a positive remark ("20 mm covers the 10 mm asked").
     */
    I.compareAsked = (line, fieldId, asked) => {
        const f = S().field(fieldId);
        if (!f) return { ok: true };
        const v = asked.valueId ? S().value(asked.valueId) : null;
        const askedRaw = v ? v.value : String(asked.text || '');
        const askedText =
            askedRaw +
            (f.unit && !new RegExp(f.unit + '$', 'i').test(askedRaw)
                ? ' ' + f.unit
                : '');
        const have = I.specOf(line, f.name);
        if (!have)
            return {
                ok: false,
                issue: `${f.name}: asked ${askedText}, not on the line`,
            };
        const an = I.firstNum(askedRaw);
        if (
            f.type === 'number' &&
            Number.isFinite(an) &&
            Number.isFinite(have.num)
        ) {
            if (I.atLeast(f.name)) {
                if (have.num >= an)
                    return {
                        ok: true,
                        note:
                            have.num > an
                                ? `${f.name}: ${have.text} covers the ${askedText} asked`
                                : '',
                    };
                return {
                    ok: false,
                    issue: `${f.name}: asked ${askedText}, quoted only ${have.text}`,
                };
            }
            if (Math.abs(have.num - an) < 1e-9) return { ok: true };
            return {
                ok: false,
                issue: `${f.name}: asked ${askedText}, quoted ${have.text}`,
            };
        }
        if (
            (asked.valueId && have.valueId === asked.valueId) ||
            QF.norm(have.raw) === QF.norm(askedRaw) ||
            (v && v.keywords.some((k) => QF.norm(k) === QF.norm(have.raw)))
        )
            return { ok: true };
        return {
            ok: false,
            issue: `${f.name}: asked ${askedText}, quoted ${have.text}`,
        };
    };

    /* =====================================================================
     * 8.5 Comparison table
     * ===================================================================== */
    const groupKey = (line) => {
        if (String(line.category || '').trim()) return line.category.trim();
        const tf = S().state.fields.find(
            (f) => QF.norm(f.name) === 'machine type',
        );
        const v = tf && line.specs ? S().value(line.specs[tf.id]) : null;
        return v ? v.value : '';
    };
    const printRows = (line) => {
        const all = (line.specRows || []).filter((r) =>
            String(r.name || '').trim(),
        );
        return all
            .map((r, i) => ({ r, sec: I.sectionOf(all, i) }))
            .filter(
                (x) => x.r.print !== false && String(x.r.value || '').trim(),
            );
    };
    /** Main lines with specs, grouped by category; only groups of 2 or more. */
    I.compareGroups = (lines) => {
        const map = new Map();
        lines
            .filter((l) => !l.parent && printRows(l).length)
            .forEach((l) => {
                const k = groupKey(l);
                if (!k) return;
                if (!map.has(QF.norm(k)))
                    map.set(QF.norm(k), { category: k, lines: [] });
                map.get(QF.norm(k)).lines.push(l);
            });
        return [...map.values()].filter((g) => g.lines.length >= 2);
    };
    /** One table per group: rows in the order they first appear, a value per line, diff when they differ. */
    I.comparisons = (lines) =>
        I.compareGroups(lines).map((g) => {
            const rows = [];
            const at = new Map();
            g.lines.forEach((l) =>
                printRows(l).forEach(({ r, sec }) => {
                    const k = QF.norm(r.name);
                    if (at.has(k)) return;
                    at.set(k, rows.length);
                    rows.push({ section: sec, name: r.name });
                }),
            );
            rows.forEach((row) => {
                row.values = g.lines.map((l) => {
                    const x = printRows(l).find(
                        ({ r }) => QF.norm(r.name) === QF.norm(row.name),
                    );
                    return x ? I.valueText(x.r) : '';
                });
                row.diff = new Set(row.values.map((v) => QF.norm(v))).size > 1;
            });
            return {
                category: g.category,
                lines: g.lines,
                rows,
                diffs: rows.filter((r) => r.diff).length,
            };
        });

    /* =====================================================================
     * 8.9 Datasheet after the quotation
     * ===================================================================== */
    I.DATASHEET_PAGES = 4;
    I.datasheetFile = (id) => (id && QF.Design ? QF.Design.file(id) : null);
    /** Reads a PDF or image into page pictures (kept until the item is saved). */
    I.readDatasheet = async (file) => {
        const f = await QF.Design.read(file);
        if (f.pages.length > I.DATASHEET_PAGES)
            f.pages = f.pages.slice(0, I.DATASHEET_PAGES);
        return f;
    };
    /** A made-up one-page datasheet from the item's own specs, to try the feature without a PDF. */
    I.sampleDatasheet = (it) => {
        const W = 1240,
            H = 1754,
            mm = W / 210;
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const x = c.getContext('2d');
        x.fillStyle = '#fff';
        x.fillRect(0, 0, W, H);
        x.fillStyle = '#0d1829';
        x.fillRect(0, 0, W, 40 * mm);
        x.fillStyle = '#fff';
        x.font = `600 ${7 * mm}px sans-serif`;
        x.fillText('DATASHEET', 15 * mm, 17 * mm);
        x.font = `500 ${5 * mm}px sans-serif`;
        x.fillText(String(it.name || 'Item').slice(0, 60), 15 * mm, 28 * mm);
        x.font = `${3.4 * mm}px sans-serif`;
        x.fillText(
            [it.code, it.category].filter(Boolean).join(' · ').slice(0, 80),
            15 * mm,
            35 * mm,
        );
        x.fillStyle = '#b45309';
        x.font = `${3.2 * mm}px sans-serif`;
        x.fillText(
            'Sample datasheet made by the prototype from the item’s specs. Not a real brochure.',
            15 * mm,
            50 * mm,
        );
        let y = 62 * mm;
        const all = (it.specRows || []).filter(
            (r) => String(r.name || '').trim() && String(r.value || '').trim(),
        );
        all.forEach((r, i) => {
            if (y > H - 20 * mm) return;
            const sec = I.sectionOf(all, i);
            if (sec && sec !== I.sectionOf(all, i - 1)) {
                y += 3 * mm;
                x.fillStyle = '#f1f5f9';
                x.fillRect(15 * mm, y - 5 * mm, 180 * mm, 7.5 * mm);
                x.fillStyle = '#334155';
                x.font = `600 ${3.4 * mm}px sans-serif`;
                x.fillText(sec.toUpperCase(), 17 * mm, y);
                y += 8 * mm;
            }
            x.fillStyle = '#475569';
            x.font = `${3.6 * mm}px sans-serif`;
            x.fillText(String(r.name).slice(0, 40), 17 * mm, y);
            x.fillStyle = '#0f172a';
            x.fillText(I.valueText(r).slice(0, 50), 95 * mm, y);
            x.strokeStyle = '#e2e8f0';
            x.beginPath();
            x.moveTo(15 * mm, y + 2.5 * mm);
            x.lineTo(195 * mm, y + 2.5 * mm);
            x.stroke();
            y += 8 * mm;
        });
        if (!all.length) {
            x.fillStyle = '#64748b';
            x.font = `${3.6 * mm}px sans-serif`;
            x.fillText('No specs yet.', 17 * mm, y);
        }
        const f = {
            id: QF.Design.newId(),
            name: 'Sample datasheet.jpg',
            kind: 'image',
            pages: [{ src: c.toDataURL('image/jpeg', 0.8), w: W, h: H }],
            total: 1,
            at: new Date().toISOString(),
        };
        QF.Design.addPending(f);
        return f;
    };

    /* =====================================================================
     * 8.8 Import items from Excel: Items, Specs and Sub-products sheets
     * ===================================================================== */
    const HEADS = {
        items: {
            name: ['item', 'item name', 'name', 'product', 'product name'],
            code: [
                'code',
                'model',
                'model code',
                'item code',
                'sku',
                'part no',
                'model / code',
            ],
            category: ['category', 'machine type', 'group'],
            itemType: ['type', 'item type'],
            unit: ['unit', 'uom'],
            price: [
                'price',
                'unit price',
                'rate',
                'list price',
                'price (₹)',
                'price (rs)',
            ],
            tax: ['gst', 'gst %', 'tax', 'tax %', 'gst rate'],
            hsn: ['hsn', 'hsn code', 'sac', 'hsn/sac', 'hsn / sac'],
            description: [
                'description',
                'desc',
                'details',
                'short description',
            ],
            keywords: ['keywords', 'search words', 'tags'],
            fixedPrice: ['fixed price', 'fixed'],
            maxDiscount: [
                'max discount',
                'max discount %',
                'max disc',
                'max disc %',
            ],
        },
        specs: {
            item: [
                'item code',
                'code',
                'model',
                'item',
                'item name',
                'product',
            ],
            section: ['section', 'group', 'heading'],
            name: ['parameter', 'spec', 'specification', 'name', 'property'],
            value: ['value', 'spec value'],
            unit: ['unit', 'uom'],
            note: ['note', 'notes', 'remarks', 'remark'],
            key: ['key', 'key spec', '★', 'star'],
            print: ['print', 'printed', 'show'],
        },
        subs: {
            main: [
                'main code',
                'main item',
                'main item code',
                'item code',
                'main',
                'parent',
                'item',
                'machine',
            ],
            sub: [
                'sub code or name',
                'sub code',
                'sub name',
                'sub item',
                'sub-product',
                'sub product',
                'sub-product code or name',
                'sub product code or name',
                'component',
                'accessory',
                'name',
            ],
            role: ['role', 'included or optional', 'type'],
            label: ['label', 'kind'],
            qty: ['qty', 'quantity'],
            follows: ['per main item', 'follows', 'per machine', 'per main'],
            price: ['price', 'unit price', 'rate'],
            tax: ['gst', 'gst %', 'tax'],
            defaultOn: ['default on', 'ticked', 'default', 'ticked by default'],
            note: ['note', 'notes', 'remarks'],
        },
    };
    const hnorm = (h) =>
        QF.norm(h)
            .replace(/[._:*]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    const mapHeads = (row, kind) => {
        const out = {};
        row.forEach((h, i) => {
            const n = hnorm(h);
            const bare = n.replace(/\s*\(.*?\)\s*/g, ' ').trim();
            Object.entries(HEADS[kind]).forEach(([key, names]) => {
                if (
                    out[key] === undefined &&
                    (names.includes(n) || names.includes(bare))
                )
                    out[key] = i;
            });
        });
        return out;
    };
    const yes = (v) =>
        /^(y|yes|true|1|✓|✔|x|on|ticked)$/i.test(String(v || '').trim());
    const no = (v) => /^(n|no|false|0|off)$/i.test(String(v || '').trim());
    const sheetKind = (name) => {
        const n = QF.norm(name);
        if (/sub|accessor|component|kit/.test(n)) return 'subs';
        if (/spec|technical/.test(n)) return 'specs';
        if (/item|product|machine|model/.test(n)) return 'items';
        return null;
    };
    I.IMPORT_MAX = 300;

    /**
     * From the sheets of a file to a plan: what each item would become, and what is wrong.
     * sheets: [{ name, rows: [[cell…]…] }]. mode: 'skip' or 'update' for items that already exist.
     */
    I.planImport = (sheets, { mode = 'skip' } = {}) => {
        const out = {
            items: [],
            problems: [],
            counts: { new: 0, update: 0, skip: 0, error: 0 },
        };
        const byKind = {};
        sheets.forEach((s) => {
            const k = sheetKind(s.name);
            if (k && !byKind[k]) byKind[k] = s;
        });
        if (!byKind.items && sheets.length === 1) byKind.items = sheets[0];
        if (!byKind.items) {
            out.problems.push(
                'No Items sheet. Name the sheets Items, Specs and Sub-products, as in the sample file.',
            );
            return out;
        }

        const body = (s, kind) => {
            const rows = s.rows.slice();
            const head = rows.shift() || [];
            return { map: mapHeads(head, kind), rows };
        };
        const cell = (row, map, key) =>
            map[key] === undefined ? '' : String(row[map[key]] ?? '').trim();

        // Items
        const it = body(byKind.items, 'items');
        if (it.map.name === undefined) {
            out.problems.push(
                `The ${byKind.items.name} sheet needs an “Item name” column.`,
            );
            return out;
        }
        const X = QF.Import;
        const fileKey = (code, name) =>
            code ? 'c:' + QF.norm(code) : 'n:' + QF.norm(name);
        const index = new Map();
        it.rows.slice(0, I.IMPORT_MAX).forEach((row, n) => {
            const name = cell(row, it.map, 'name').replace(/\s+/g, ' ');
            if (/^total$/i.test(name)) return;
            if (!name) {
                // A blank row is skipped quietly; a row with something in it but no name is reported.
                if (row.some((c) => String(c ?? '').trim()))
                    out.problems.push(
                        `${byKind.items.name} row ${n + 2}: no item name, so the row is not imported.`,
                    );
                return;
            }
            const code = cell(row, it.map, 'code');
            const errors = [];
            const price = X.amount(cell(row, it.map, 'price'));
            const tax = X.percent(cell(row, it.map, 'tax'));
            const md = X.percent(cell(row, it.map, 'maxDiscount'));
            if (Number.isNaN(price))
                errors.push(
                    `Price “${cell(row, it.map, 'price')}” is not a number.`,
                );
            if (Number.isNaN(tax))
                errors.push(
                    `GST “${cell(row, it.map, 'tax')}” is not a number.`,
                );
            const typeText = QF.norm(cell(row, it.map, 'itemType'));
            const itemType =
                Object.keys(I.ITEM_TYPES).find(
                    (k) =>
                        QF.norm(I.ITEM_TYPES[k]) === typeText ||
                        k === typeText ||
                        (typeText &&
                            QF.norm(I.ITEM_TYPES[k]).startsWith(typeText)),
                ) || 'product';
            const draft = I.newDraft({
                name,
                code,
                category: cell(row, it.map, 'category'),
                itemType,
                unit: cell(row, it.map, 'unit') || 'nos',
                price: price === null || Number.isNaN(price) ? 0 : price,
                tax: tax === null || Number.isNaN(tax) ? 18 : tax,
                hsn: cell(row, it.map, 'hsn'),
                description: cell(row, it.map, 'description'),
                keywords: L().parseKeywords(cell(row, it.map, 'keywords')),
                fixedPrice: yes(cell(row, it.map, 'fixedPrice')),
                maxDiscount: md === null || Number.isNaN(md) ? 0 : md,
            });
            const existing =
                I.activeItems().find(
                    (x) =>
                        (code && QF.norm(x.code) === QF.norm(code)) ||
                        QF.norm(x.name) === QF.norm(name),
                ) || null;
            const entry = {
                rowNo: n + 2,
                sheet: byKind.items.name,
                key: fileKey(code, name),
                draft,
                existingId: existing ? existing.id : null,
                errors,
                warnings: [],
                subRefs: [],
            };
            if (index.has(entry.key) || index.has(fileKey('', name)))
                entry.errors.push(`“${name}” appears twice in the file.`);
            index.set(entry.key, entry);
            if (code) index.set(fileKey('', name), entry);
            out.items.push(entry);
        });
        if (it.rows.length > I.IMPORT_MAX)
            out.problems.push(
                `Only the first ${I.IMPORT_MAX} item rows are read.`,
            );
        const findEntry = (text) => {
            const t = String(text || '').trim();
            return t
                ? index.get(fileKey(t, '')) || index.get(fileKey('', t)) || null
                : null;
        };

        // Specs
        if (byKind.specs) {
            const sp = body(byKind.specs, 'specs');
            if (sp.map.item === undefined || sp.map.name === undefined)
                out.problems.push(
                    `The ${byKind.specs.name} sheet needs “Item code” and “Parameter” columns.`,
                );
            else
                sp.rows.forEach((row, n) => {
                    const ref = cell(row, sp.map, 'item');
                    const name = cell(row, sp.map, 'name');
                    if (!ref && !name) return;
                    const e = findEntry(ref);
                    if (!e) {
                        out.problems.push(
                            `${byKind.specs.name} row ${n + 2}: no item “${ref}” in the Items sheet.`,
                        );
                        return;
                    }
                    const printCell = cell(row, sp.map, 'print');
                    e.draft.specRows.push(
                        Object.assign(I.blankRow(), {
                            section: cell(row, sp.map, 'section'),
                            name,
                            value: cell(row, sp.map, 'value'),
                            unit: cell(row, sp.map, 'unit'),
                            note: cell(row, sp.map, 'note'),
                            key: yes(cell(row, sp.map, 'key')),
                            print: !no(printCell),
                        }),
                    );
                });
        }

        // Sub-products
        if (byKind.subs) {
            const sb = body(byKind.subs, 'subs');
            if (sb.map.main === undefined || sb.map.sub === undefined)
                out.problems.push(
                    `The ${byKind.subs.name} sheet needs “Main code” and “Sub code or name” columns.`,
                );
            else
                sb.rows.forEach((row, n) => {
                    const mainRef = cell(row, sb.map, 'main');
                    const subText = cell(row, sb.map, 'sub');
                    if (!mainRef && !subText) return;
                    const e = findEntry(mainRef);
                    const where = `${byKind.subs.name} row ${n + 2}`;
                    if (!e) {
                        out.problems.push(
                            `${where}: no item “${mainRef}” in the Items sheet.`,
                        );
                        return;
                    }
                    if (!subText) {
                        e.errors.push(
                            `${where}: the sub-product has no code or name.`,
                        );
                        return;
                    }
                    const roleText = QF.norm(cell(row, sb.map, 'role'));
                    const role = /opt|extra|choice/.test(roleText)
                        ? 'optional'
                        : 'included';
                    const labelText = QF.norm(
                        cell(row, sb.map, 'label') || roleText,
                    );
                    const label = /spare/.test(labelText)
                        ? 'spare'
                        : /consum/.test(labelText)
                          ? 'consumable'
                          : /serv|install|amc|train/.test(labelText)
                            ? 'service'
                            : 'accessory';
                    const qty = X.qty(cell(row, sb.map, 'qty'));
                    const price = X.amount(cell(row, sb.map, 'price'));
                    const tax = X.percent(cell(row, sb.map, 'tax'));
                    if (Number.isNaN(qty) || (qty !== null && qty < 1))
                        e.errors.push(
                            `${where}: quantity “${cell(row, sb.map, 'qty')}” must be a whole number, 1 or more.`,
                        );
                    const sub = {
                        uid: QF.uid('s'),
                        ref: null,
                        name: '',
                        role,
                        label,
                        qty: qty && qty >= 1 ? qty : 1,
                        follows: !no(cell(row, sb.map, 'follows')),
                        defaultOn:
                            role === 'optional' &&
                            yes(cell(row, sb.map, 'defaultOn')),
                        price:
                            price === null || Number.isNaN(price) ? 0 : price,
                        tax: tax === null || Number.isNaN(tax) ? 18 : tax,
                        unit: 'nos',
                        note: cell(row, sb.map, 'note'),
                    };
                    // Another item in this file, a library item, a catalog product, or a typed name.
                    const inFile = findEntry(subText);
                    const lib = I.activeItems().find(
                        (x) =>
                            (x.code && QF.norm(x.code) === QF.norm(subText)) ||
                            QF.norm(x.name) === QF.norm(subText),
                    );
                    const cat = S().state.catalog.find(
                        (p) =>
                            QF.norm(p.sku) === QF.norm(subText) ||
                            QF.norm(p.name) === QF.norm(subText),
                    );
                    if (inFile === e || (lib && e.existingId === lib.id)) {
                        e.errors.push(
                            `${where}: an item cannot contain itself.`,
                        );
                        return;
                    }
                    if (inFile) {
                        sub.fileRef = inFile.key;
                        sub.name = inFile.draft.name;
                    } else if (lib) sub.ref = { kind: 'item', id: lib.id };
                    else if (cat) {
                        sub.ref = { kind: 'catalog', id: cat.id };
                        sub.unit = cat.unit || 'nos';
                    } else sub.name = subText.slice(0, 200);
                    e.draft.subItems.push(sub);
                });
        }

        // Rules on save, and what happens to each item.
        out.items.forEach((e) => {
            const d = e.draft;
            d.specs = I.specsFromRows(I.cleanRows(d.specRows));
            const check = Object.assign({}, d, {
                subItems: d.subItems.filter((x) => !x.fileRef),
            });
            e.errors = e.errors.concat(
                I.validate(
                    check,
                    mode === 'update' ? e.existingId : null,
                ).filter(
                    (m) =>
                        !(
                            e.existingId &&
                            mode !== 'update' &&
                            /already called|already has the model/.test(m)
                        ),
                ),
            );
            e.action = e.errors.length
                ? 'error'
                : e.existingId
                  ? mode === 'update'
                      ? 'update'
                      : 'skip'
                  : 'new';
            out.counts[e.action] += 1;
        });
        // Two items in the file that contain each other.
        out.items.forEach((e) =>
            e.draft.subItems
                .filter((x) => x.fileRef)
                .forEach((x) => {
                    const other = out.items.find((o) => o.key === x.fileRef);
                    if (
                        other &&
                        other.draft.subItems.some((y) => y.fileRef === e.key) &&
                        e.action !== 'error'
                    ) {
                        e.errors.push(
                            `${e.draft.name} and ${other.draft.name} contain each other.`,
                        );
                        out.counts[e.action] -= 1;
                        e.action = 'error';
                        out.counts.error += 1;
                    }
                }),
        );
        return out;
    };

    /** Creates and updates the items of a plan. Returns how many of each. */
    I.applyImport = (plan) => {
        const now = new Date().toISOString();
        const me = S().me().id;
        const idOf = new Map();
        const done = { new: 0, update: 0 };
        plan.items
            .filter((e) => e.action === 'new' || e.action === 'update')
            .forEach((e) => {
                const d = QF.clone(e.draft);
                d.specRows = I.cleanRows(d.specRows);
                d.specs = I.specsFromRows(d.specRows);
                if (e.action === 'update') {
                    const target = I.item(e.existingId);
                    const keep = {
                        id: target.id,
                        usage: target.usage,
                        lastUsed: target.lastUsed,
                        created_by: target.created_by,
                        image: target.image,
                        datasheet: target.datasheet,
                        family: target.family,
                        isTemplate: target.isTemplate,
                        templateLabel: target.templateLabel,
                    };
                    Object.assign(target, d, keep, {
                        version: (target.version || 1) + 1,
                        updated_at: now,
                        updated_by: me,
                    });
                    delete target.sample;
                    idOf.set(e.key, target.id);
                    done.update += 1;
                } else {
                    const it = Object.assign(d, {
                        id: S().next('item'),
                        version: 1,
                        usage: 0,
                        lastUsed: null,
                        created_by: me,
                        archived_at: null,
                        updated_at: now,
                        updated_by: me,
                    });
                    S().state.savedItems.push(it);
                    idOf.set(e.key, it.id);
                    done.new += 1;
                }
            });
        // Sub-products that point at another item of the file get its id; a skipped one stays a typed name.
        plan.items.forEach((e) => {
            const it = idOf.has(e.key) ? I.item(idOf.get(e.key)) : null;
            if (!it) return;
            it.subItems.forEach((x) => {
                if (!x.fileRef) return;
                const other = plan.items.find((o) => o.key === x.fileRef);
                const id = idOf.get(x.fileRef) || (other && other.existingId);
                if (id) {
                    x.ref = { kind: 'item', id };
                    x.name = '';
                }
                delete x.fileRef;
            });
        });
        S().audit(
            'library.items_imported',
            `${done.new} new, ${done.update} updated`,
        );
        S().save();
        return done;
    };

    /** The sample file: three sheets, filled from the demo items, with the headings the importer knows. */
    I.importSampleRows = () => {
        const items = [
            [
                'Item name',
                'Model / code',
                'Category',
                'Item type',
                'Unit',
                'Price',
                'GST %',
                'HSN / SAC',
                'Description',
                'Keywords',
                'Fixed price',
                'Max discount %',
            ],
        ];
        const specs = [
            [
                'Item code',
                'Section',
                'Parameter',
                'Value',
                'Unit',
                'Note',
                'Key',
                'Print',
            ],
        ];
        const subs = [
            [
                'Main code',
                'Sub code or name',
                'Role',
                'Label',
                'Qty',
                'Per main item',
                'Price',
                'GST %',
                'Default on',
                'Note',
            ],
        ];
        items.push([
            'Example Cutter 3015 4 kW',
            'EX-3015-4KW',
            'Metal laser cutting machine',
            'Product',
            'set',
            '32,50,000',
            '18%',
            '8456',
            'Example row: replace with your own machine',
            'cutter, fiber',
            'No',
            '',
        ]);
        items.push([
            'Example exhaust blower',
            'EX-BLOWER',
            'Accessory',
            'Accessory',
            'nos',
            '28,000',
            '18%',
            '8414',
            '',
            'blower',
            'No',
            '',
        ]);
        [
            ['General', 'Model', 'Example Cutter', '', 'No'],
            ['', 'Machine Type', 'Metal laser cutting machine', '', 'No'],
            ['Laser source', 'Power', '4', 'kW', 'Yes'],
            ['', 'Laser Source', 'Raycus', '', 'Yes'],
            ['Machine', 'Bed Size', '1500 x 3000 mm', '', 'Yes'],
            ['', 'Max Thickness', '16', 'mm', 'Yes'],
            ['', 'Repeatability', '±0.02', 'mm', 'No'],
        ].forEach(([sec, p, v, u, k]) =>
            specs.push(['EX-3015-4KW', sec, p, v, u, '', k, 'Yes']),
        );
        specs.push([
            'EX-BLOWER',
            '',
            'Air flow',
            '2000',
            'm³/h',
            '',
            'Yes',
            'Yes',
        ]);
        subs.push([
            'EX-3015-4KW',
            'CW-6000',
            'Included',
            'Accessory',
            1,
            'Yes',
            '',
            '',
            '',
            'Catalog SKU: price from the catalog',
        ]);
        subs.push([
            'EX-3015-4KW',
            'EX-BLOWER',
            'Included',
            'Accessory',
            1,
            'Yes',
            '',
            '',
            '',
            'Another item of this file',
        ]);
        subs.push([
            'EX-3015-4KW',
            'Servo stabiliser 20 kVA',
            'Optional',
            'Accessory',
            1,
            'Yes',
            '1,45,000',
            '18%',
            'Yes',
            'Typed name',
        ]);
        subs.push([
            'EX-3015-4KW',
            'SVC-AMC',
            'Optional',
            'Service',
            1,
            'No',
            '',
            '',
            'No',
            '',
        ]);
        return { Items: items, Specs: specs, 'Sub-products': subs };
    };
    I.downloadImportSample = async () => {
        await QF.Import.loadSheetJS();
        const XL = window.XLSX;
        if (!XL.utils || !XL.writeFile)
            throw new Error('This Excel tool cannot write files.');
        const wb = XL.utils.book_new();
        Object.entries(I.importSampleRows()).forEach(([name, rows]) =>
            XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet(rows), name),
        );
        XL.writeFile(wb, 'items-import-sample.xlsx');
    };

    const ACTION = {
        new: ['green', 'New'],
        update: ['blue', 'Update'],
        skip: ['', 'Already there: skipped'],
        error: ['red', 'Not imported'],
    };
    /** Manage Quotation → Items → Import from Excel. */
    I.importDialog = (onDone) => {
        let sheets = null;
        let fileName = '';
        let mode = 'skip';
        let plan = null;
        const m = QF.modal({
            title: 'Import items from Excel',
            description:
                'One file with three sheets: <b>Items</b> (one row per item), <b>Specs</b> (one row per spec, by item code) and <b>Sub-products</b> (main code, then the sub-product’s code or name). A CSV file is read as the Items sheet only.',
            size: 'xl',
            body: `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
                    <label class="btn btn-primary btn-sm" for="ii-file">${QF.icon('upload')} Choose file</label><input type="file" id="ii-file" class="sr-only" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
                    <button type="button" class="btn btn-outline btn-sm" data-act="sample">${QF.icon('download')} Download sample file</button>
                    <span class="small muted" id="ii-name"></span></div>
                <div class="row mt-2" style="gap:14px;flex-wrap:wrap"><span class="small strong">Items that already exist (same code or name):</span>
                    <label class="check small"><input type="radio" name="ii-mode" value="skip" checked> Skip them</label>
                    <label class="check small"><input type="radio" name="ii-mode" value="update"> Update them (new version; quotations keep their copy)</label></div>
                <div id="ii-out" class="mt-3"><div class="empty small">Choose a file to see what would be imported. Nothing is saved until you click Import.</div></div>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-act="import" disabled>${QF.icon('check')} Import</button>`,
            onMount: (el) => {
                const out = el.querySelector('#ii-out');
                const btn = el.querySelector('[data-act="import"]');
                const show = () => {
                    if (!sheets) return;
                    plan = I.planImport(sheets, { mode });
                    const c = plan.counts;
                    const n = c.new + c.update;
                    btn.disabled = !n;
                    btn.innerHTML = `${QF.icon('check')} Import ${n} item${n === 1 ? '' : 's'}`;
                    out.innerHTML = `<div class="chips" style="margin-bottom:8px"><span class="chip green">${c.new} new</span><span class="chip blue">${c.update} to update</span><span class="chip">${c.skip} skipped</span><span class="chip ${c.error ? 'red' : ''}">${c.error} with problems</span></div>
                        ${
                            plan.problems.length
                                ? `<div class="alert warn" style="margin-bottom:8px">${QF.icon('alert')}<div><ul style="margin:0">${plan.problems
                                      .slice(0, 12)
                                      .map((p) => `<li>${esc(p)}</li>`)
                                      .join(
                                          '',
                                      )}${plan.problems.length > 12 ? `<li>…and ${plan.problems.length - 12} more</li>` : ''}</ul></div></div>`
                                : ''
                        }
                        <div class="table-wrap" style="max-height:46vh;overflow:auto"><table class="table"><thead><tr><th>Row</th><th>Item</th><th>Code</th><th class="num">Specs</th><th>Sub-products</th><th>Result</th></tr></thead><tbody>
                        ${
                            plan.items
                                .map((e) => {
                                    const inc = e.draft.subItems.filter(
                                        (x) => x.role === 'included',
                                    ).length;
                                    const [cls, label] = ACTION[e.action];
                                    return `<tr><td class="small muted">${e.rowNo}</td><td><b>${esc(e.draft.name)}</b><div class="small muted">${esc([e.draft.category, QF.num(e.draft.price) > 0 ? QF.money(e.draft.price) : ''].filter(Boolean).join(' · '))}</div></td>
                                <td class="small">${esc(e.draft.code) || '—'}</td><td class="num">${I.cleanRows(e.draft.specRows).length}</td><td class="small">${inc} included · ${e.draft.subItems.length - inc} optional</td>
                                <td><span class="chip ${cls}">${label}</span>${e.errors.map((x) => `<div class="small error-text" style="margin-top:2px">${esc(x)}</div>`).join('')}</td></tr>`;
                                })
                                .join('') ||
                            '<tr><td colspan="6"><div class="empty small">No item rows found.</div></td></tr>'
                        }</tbody></table></div>`;
                };
                el.querySelector('#ii-file').addEventListener(
                    'change',
                    async (e) => {
                        const file = e.target.files[0];
                        if (!file) return;
                        out.innerHTML =
                            '<div class="empty small">Reading the file…</div>';
                        try {
                            const r = await QF.Import.readFile(file);
                            sheets = r.sheets;
                            fileName = r.name;
                            el.querySelector('#ii-name').textContent =
                                `${fileName} · ${sheets.map((s) => s.name).join(', ')}`;
                            show();
                        } catch (err) {
                            sheets = null;
                            btn.disabled = true;
                            out.innerHTML = `<div class="alert error">${QF.icon('alert')}<div>${esc(err.message || 'The file could not be read.')}</div></div>`;
                        }
                        e.target.value = '';
                    },
                );
                el.addEventListener('change', (e) => {
                    if (e.target.name === 'ii-mode') {
                        mode = e.target.value;
                        show();
                    }
                });
                el.addEventListener('click', async (e) => {
                    const b = e.target.closest('[data-act]');
                    if (!b) return;
                    if (b.dataset.act === 'sample') {
                        try {
                            await I.downloadImportSample();
                        } catch (err) {
                            QF.toast(
                                err.message ||
                                    'The sample file could not be made.',
                                'error',
                            );
                        }
                    }
                    if (b.dataset.act === 'import' && plan) {
                        const done = I.applyImport(plan);
                        m.close();
                        QF.toast(
                            `${done.new} item${done.new === 1 ? '' : 's'} added${done.update ? `, ${done.update} updated` : ''} from ${fileName}.`,
                        );
                        if (onDone) onDone();
                    }
                });
            },
        });
        return m;
    };
    /** For tests and the sample: plan from rows already read. */
    I.sheetsFromRows = (book) =>
        Object.entries(book).map(([name, rows]) => ({
            name,
            rows: rows.map((r) => r.map((c) => String(c ?? ''))),
        }));
})(window.QF);
