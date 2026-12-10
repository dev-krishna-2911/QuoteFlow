/*
 * Add item (add item.md): the item master.
 * An item = basic details + a technical specification table + sub-products (included / optional).
 * Used by Manage Quotation → Items and by the Create page (item search, spec panel, kits).
 */
(function (QF) {
    'use strict';
    const esc = QF.esc;
    const I = {};
    QF.Items = I;
    const S = () => QF.S;
    const L = () => QF.L;

    I.ITEM_TYPES = {
        product: 'Product',
        accessory: 'Accessory',
        spare: 'Spare part',
        consumable: 'Consumable',
        service: 'Service',
    };
    I.SUB_LABELS = {
        accessory: 'Accessory',
        spare: 'Spare part',
        consumable: 'Consumable',
        service: 'Service',
    };
    I.UNITS = [
        'nos',
        'set',
        'pcs',
        'unit',
        'kit',
        'kg',
        'm',
        'sq m',
        'hours',
        'days',
        'day',
        'visit',
        'year',
        'lot',
        'job',
    ];
    I.SPEC_UNITS = [
        'kW',
        'W',
        'mm',
        'm',
        'm/min',
        'nm',
        'kg',
        'V',
        'Hz',
        'A',
        'bar',
        '°C',
        'kVA',
        '%',
    ];
    I.LIMITS = { rows: 150, subs: 50, keys: 4 };
    I.SPECS_WHERE = {
        section: 'In their own section after the prices',
        under: 'Under each item, in the price table',
        hidden: 'Not printed (key specs only)',
    };

    const blankRow = () => ({
        uid: QF.uid('r'),
        section: '',
        name: '',
        value: '',
        unit: '',
        note: '',
        key: false,
        print: true,
    });
    I.blankRow = blankRow;
    const rowUsed = (r) =>
        !!(
            String(r.name || '').trim() ||
            String(r.value || '').trim() ||
            String(r.section || '').trim()
        );
    I.rowUsed = rowUsed;
    /** Rows worth keeping: anything typed, without the empty row that waits at the end. */
    I.cleanRows = (rows) =>
        (rows || []).filter(rowUsed).map((r) =>
            Object.assign(blankRow(), r, {
                section: String(r.section || '').trim(),
                name: String(r.name || '').trim(),
                value: String(r.value || '').trim(),
                unit: String(r.unit || '').trim(),
                note: String(r.note || '').trim(),
                key: !!r.key,
                print: r.print !== false,
            }),
        );
    /** A blank section continues the section above it, like merged cells in a spreadsheet. */
    I.sectionOf = (rows, i) => {
        for (let j = i; j >= 0; j--)
            if (String(rows[j].section || '').trim())
                return String(rows[j].section).trim();
        return '';
    };
    I.valueText = (r) =>
        [
            String(r.value || '').trim(),
            String(r.value || '').trim() ? String(r.unit || '').trim() : '',
        ]
            .filter(Boolean)
            .join(' ');

    /* ---------- Data upkeep ---------- */
    /** Old saved items get the new parts with safe defaults; their field values become spec rows. */
    I.normalize = (it) => {
        const s = S();
        if (!Array.isArray(it.specRows)) {
            it.specRows = Object.entries(it.specs || {})
                .map(([fid, vid], n) => {
                    const f = s.field(fid);
                    const v = s.value(vid);
                    if (!f || !v) return null;
                    return Object.assign(blankRow(), {
                        name: f.name,
                        value: v.value,
                        unit: f.unit || '',
                        key: n < I.LIMITS.keys && f.id !== 7 && f.id !== 1,
                    });
                })
                .filter(Boolean);
        }
        if (!Array.isArray(it.subItems)) it.subItems = [];
        if (it.code === undefined) it.code = '';
        if (it.category === undefined) {
            const v = it.specs && it.specs[1] ? s.value(it.specs[1]) : null;
            it.category = v ? v.value : '';
        }
        if (!it.itemType) it.itemType = 'product';
        if (!it.unit) it.unit = 'nos';
        if (it.hsn === undefined) it.hsn = '';
        if (it.fixedPrice === undefined) it.fixedPrice = false;
        if (it.maxDiscount === undefined) it.maxDiscount = 0;
        if (!Array.isArray(it.keywords)) it.keywords = [];
        if (!it.version) it.version = 1;
        if (!it.updated_at)
            it.updated_at = it.lastUsed || new Date().toISOString();
        if (it.family === undefined) it.family = null;
        return it;
    };

    /** Field values (for layout columns, search and the requirement checklist) worked out from the spec rows. */
    I.specsFromRows = (rows) => {
        const s = S();
        const specs = {};
        (rows || []).forEach((r) => {
            const f = s
                .activeFields()
                .find((x) => QF.norm(x.name) === QF.norm(r.name));
            if (!f || specs[f.id]) return;
            const v = L().findValue(f.id, r.value);
            if (v) specs[f.id] = v.id;
        });
        return specs;
    };

    I.upgrade = (state) => {
        if (!Array.isArray(state.specTemplates))
            state.specTemplates = QF.clone(QF.SPEC_TEMPLATES || []);
        // Templates for any kind of item (bottle, laptop, service…), added once, also to older saved data.
        if (!state.genericTemplates) {
            state.seq = state.seq || {};
            let next = Math.max(
                state.seq.specTemplate || 0,
                ...state.specTemplates.map((t) => t.id || 0),
            );
            const added = [];
            (QF.SPEC_TEMPLATES_GENERIC || []).forEach((t) => {
                if (
                    state.specTemplates.some(
                        (x) =>
                            QF.norm(x.name) === QF.norm(t.name) ||
                            QF.norm(x.category) === QF.norm(t.category),
                    )
                )
                    return;
                next += 1;
                added.push(Object.assign(QF.clone(t), { id: next }));
            });
            state.specTemplates = added.concat(state.specTemplates); // General product first
            state.seq.specTemplate = next;
            state.genericTemplates = true;
        }
        state.savedItems.forEach(I.normalize);
        // Sample specs and sub-products for two demo models, once. Marked as samples: not real data.
        if (!state.itemsV2) {
            (QF.ITEM_SAMPLES || []).forEach((sample) => {
                const it = state.savedItems.find((x) => x.id === sample.id);
                if (!it) return;
                it.specRows = sample.specRows.map((r) =>
                    Object.assign(blankRow(), r),
                );
                it.subItems = sample.subItems.map((x) =>
                    Object.assign(
                        {
                            uid: QF.uid('s'),
                            ref: null,
                            name: '',
                            role: 'included',
                            label: 'accessory',
                            qty: 1,
                            follows: true,
                            defaultOn: false,
                            price: 0,
                            tax: 18,
                            unit: 'nos',
                            note: '',
                        },
                        x,
                    ),
                );
                Object.assign(it, sample.basic, { sample: true });
                it.specs = I.specsFromRows(it.specRows);
            });
            state.itemsV2 = true;
        }
    };

    /* ---------- Reading an item ---------- */
    I.item = (id) =>
        S().state.savedItems.find((x) => x.id === Number(id)) || null;
    I.activeItems = () => S().state.savedItems.filter((x) => !x.archived_at);
    I.label = (it) =>
        it.isTemplate && it.templateLabel ? it.templateLabel : it.name;
    I.keySpecs = (rows) =>
        (rows || [])
            .filter(
                (r) =>
                    r.key && r.print !== false && String(r.value || '').trim(),
            )
            .slice(0, I.LIMITS.keys)
            .map(I.valueText)
            .join(' · ');
    I.printRows = (rows) =>
        (rows || []).filter(
            (r) =>
                r.print !== false &&
                String(r.name || '').trim() &&
                String(r.value || '').trim(),
        );

    /** Name, price, GST and unit of a sub-product, read from the catalog or library item it points to. */
    I.subInfo = (sub) => {
        const s = S();
        if (sub.ref && sub.ref.kind === 'catalog') {
            const p = s.state.catalog.find((x) => x.id === sub.ref.id);
            if (p)
                return {
                    name: p.name,
                    price: p.price,
                    tax: p.tax,
                    unit: sub.unit || p.unit || 'nos',
                    source: 'catalog',
                    fixed: true,
                    missing: false,
                };
        }
        if (sub.ref && sub.ref.kind === 'item') {
            const it = I.item(sub.ref.id);
            if (it)
                return {
                    name: it.name,
                    price: QF.num(it.price),
                    tax: QF.num(it.tax, 18),
                    unit: sub.unit || it.unit || 'nos',
                    source: 'item',
                    fixed: !!it.fixedPrice,
                    missing: !!it.archived_at,
                };
        }
        return {
            name: sub.name || (sub.ref ? 'Item no longer available' : ''),
            price: QF.num(sub.price),
            tax: QF.num(sub.tax, 18),
            unit: sub.unit || 'nos',
            source: 'typed',
            fixed: false,
            missing: !!sub.ref,
        };
    };

    I.completeness = (it) => {
        const rows = (it.specRows || []).filter((r) =>
            String(r.name || '').trim(),
        );
        const empty = rows
            .filter((r) => !String(r.value || '').trim())
            .map((r) => r.name);
        const photo = !!(QF.Img && QF.Img.get(it.image));
        return {
            total: rows.length,
            filled: rows.length - empty.length,
            empty,
            photo,
            complete: rows.length > 0 && !empty.length && photo,
        };
    };
    I.usedIn = (id) =>
        S()
            .quotations()
            .filter((q) =>
                (q.lines || []).some((l) => l.savedItemId === Number(id)),
            );
    I.categories = () => {
        const set = new Set(
            S()
                .fieldValues(1)
                .map((v) => v.value),
        );
        I.templates().forEach((t) => {
            if (String(t.category || '').trim()) set.add(t.category.trim());
        });
        I.activeItems().forEach((x) => {
            if (String(x.category || '').trim()) set.add(x.category.trim());
        });
        return [...set].sort((a, b) => a.localeCompare(b));
    };

    /** Rules on save (add item.md 8.12). Returns a list of problems, empty when fine. */
    I.validate = (d, exceptId) => {
        const out = [];
        const name = String(d.name || '')
            .replace(/\s+/g, ' ')
            .trim();
        if (!name) out.push('Item name is required.');
        else if (
            I.activeItems().some(
                (x) => x.id !== exceptId && QF.norm(x.name) === QF.norm(name),
            )
        )
            out.push(`Another item is already called “${name}”.`);
        const code = String(d.code || '').trim();
        if (
            code &&
            I.activeItems().some(
                (x) => x.id !== exceptId && QF.norm(x.code) === QF.norm(code),
            )
        )
            out.push(`Another item already has the model / code “${code}”.`);
        const price = String(d.price).trim() === '' ? 0 : Number(d.price);
        if (!Number.isFinite(price) || price < 0)
            out.push('Price must be 0 or more.');
        const tax = Number(d.tax);
        if (!Number.isFinite(tax) || tax < 0 || tax > 100)
            out.push('GST must be between 0 and 100.');
        // Decision A7: everyone may edit items, but a fixed-price item only someone who can approve.
        const was = exceptId ? I.item(exceptId) : null;
        if ((d.fixedPrice || (was && was.fixedPrice)) && !S().me().canApprove)
            out.push(
                'Only a Department Admin (someone who can approve) can save a fixed-price item. Untick Fixed price, or switch to Approver at the top.',
            );
        if (d.fixedPrice) {
            const md = Number(d.maxDiscount);
            if (!Number.isFinite(md) || md < 0 || md > 25)
                out.push(
                    'Max discount for a fixed-price item must be between 0 and 25%.',
                );
        }
        const rows = d.specRows.filter(rowUsed);
        if (rows.length > I.LIMITS.rows)
            out.push(`Use at most ${I.LIMITS.rows} spec rows.`);
        const seen = new Set();
        d.specRows.forEach((r, i) => {
            if (!rowUsed(r)) return;
            const n = String(r.name || '').trim();
            if (!n && String(r.value || '').trim())
                out.push(
                    `Spec row ${i + 1}: the value “${String(r.value).trim()}” has no parameter name.`,
                );
            if (!n) return;
            const k = QF.norm(I.sectionOf(d.specRows, i)) + '|' + QF.norm(n);
            if (seen.has(k))
                out.push(
                    `Spec row ${i + 1}: “${n}” appears twice${I.sectionOf(d.specRows, i) ? ' in ' + I.sectionOf(d.specRows, i) : ''}.`,
                );
            seen.add(k);
        });
        if (rows.filter((r) => r.key).length > I.LIMITS.keys)
            out.push(`Mark at most ${I.LIMITS.keys} key specs (★).`);
        if (d.subItems.length > I.LIMITS.subs)
            out.push(`Use at most ${I.LIMITS.subs} sub-products.`);
        d.subItems.forEach((x) => {
            if (!x.ref && !String(x.name || '').trim())
                out.push('A typed sub-product needs a name.');
            if (!(Math.floor(QF.num(x.qty)) >= 1))
                out.push(
                    `${I.subInfo(x).name || 'A sub-product'}: quantity must be 1 or more.`,
                );
            if (x.ref && x.ref.kind === 'item') {
                if (exceptId && x.ref.id === exceptId)
                    out.push('An item cannot contain itself.');
                const child = I.item(x.ref.id);
                if (
                    child &&
                    exceptId &&
                    (child.subItems || []).some(
                        (y) =>
                            y.ref &&
                            y.ref.kind === 'item' &&
                            y.ref.id === exceptId,
                    )
                ) {
                    out.push(
                        `${child.name} already contains this item, so it cannot be inside it too.`,
                    );
                }
            }
        });
        return out;
    };

    /* ---------- Paste a table (add item.md 8.2) ---------- */
    const unitOf = (text) =>
        I.SPEC_UNITS.find(
            (u) =>
                u.toLowerCase() ===
                String(text || '')
                    .trim()
                    .toLowerCase(),
        ) || '';
    // A plain number + unit splits ("3 kW"); a dimension such as "1500 x 3000 mm" stays whole, as the Fields library stores it.
    const UNIT_RE = new RegExp(
        '^([\\d.,±+\\- ]*\\d)\\s*(' +
            I.SPEC_UNITS.map((u) => u.replace(/[/°%]/g, (c) => '\\' + c)).join(
                '|',
            ) +
            ')\\.?$',
        'i',
    );
    /** "Laser power: 3 kW", "Laser power<TAB>3<TAB>kW" or "Laser power   3 kW" → rows. A short line on its own becomes a section heading. */
    I.parseTable = (text) => {
        const rows = [];
        let section = '';
        String(text || '')
            .split(/\r?\n/)
            .forEach((raw) => {
                const line = raw
                    .replace(/^[\s•·*▪●]+|^[-–]\s+/g, '')
                    .replace(/\s+$/, '');
                if (!line.trim()) return;
                let parts;
                const sep = line.match(/^(.*?)(?:\s*[:=]\s*|\s+[–-]\s+)(.*)$/);
                if (line.includes('\t')) parts = line.split('\t');
                else if (/\S\s{2,}\S/.test(line.trim()))
                    parts = line.trim().split(/\s{2,}/);
                else if (sep && sep[1].trim()) parts = [sep[1], sep[2]];
                else parts = [line];
                parts = parts.map((p) => p.trim());
                const name = parts[0].replace(/:$/, '');
                const rest = parts.slice(1).filter(Boolean);
                if (!rest.length) {
                    // "Laser source" on its own line is a section heading.
                    if (name.length <= 40 && !/\d/.test(name)) {
                        section = name;
                        return;
                    }
                    rows.push(Object.assign(blankRow(), { name }));
                    return;
                }
                let unit =
                    rest.length >= 2 && unitOf(rest[rest.length - 1])
                        ? unitOf(rest.pop())
                        : '';
                let value = rest.join(' ').trim();
                if (!unit) {
                    const m = value.match(UNIT_RE);
                    if (m) {
                        value = m[1].trim();
                        unit = unitOf(m[2]);
                    }
                }
                const prevSection = rows.length
                    ? I.sectionOf(rows, rows.length - 1)
                    : '';
                rows.push(
                    Object.assign(blankRow(), {
                        section:
                            section && section !== prevSection ? section : '',
                        name,
                        value,
                        unit,
                    }),
                );
            });
        return rows;
    };

    I.pasteDialog = (onRows) => {
        let rows = [];
        const m = QF.modal({
            title: 'Paste a specification table',
            description:
                'Copy rows from Excel, Word or a PDF brochure and paste them here. Each line becomes one row: “Laser power: 3 kW”, “Laser power⇥3⇥kW” or “Laser power   3 kW”. A short line on its own becomes a section heading.',
            size: 'lg',
            body: `<div class="grid-2" style="align-items:start">
                <div class="field"><label class="label" for="pt-text">Pasted text</label><textarea class="textarea mono" id="pt-text" rows="14" placeholder="Laser source\nLaser power: 3 kW\nLaser source make: Raycus\nMachine\nWorking area: 1500 x 3000 mm"></textarea></div>
                <div><div class="label" style="margin-bottom:6px">Rows found <span id="pt-count" class="muted"></span></div><div id="pt-preview" class="pt-preview"><div class="empty small">Paste text on the left.</div></div></div>
            </div>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-ok disabled>${QF.icon('plus')} Add rows</button>`,
            onMount: (el) => {
                const ta = el.querySelector('#pt-text');
                const ok = el.querySelector('[data-ok]');
                const read = () => {
                    rows = I.parseTable(ta.value);
                    el.querySelector('#pt-count').textContent = rows.length
                        ? `(${rows.length})`
                        : '';
                    ok.disabled = !rows.length;
                    ok.innerHTML = `${QF.icon('plus')} Add ${rows.length || ''} row${rows.length === 1 ? '' : 's'}`;
                    el.querySelector('#pt-preview').innerHTML = rows.length
                        ? `<table class="table spec-mini"><thead><tr><th>Section</th><th>Parameter</th><th>Value</th><th>Unit</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="muted small">${esc(r.section)}</td><td>${esc(r.name)}</td><td>${esc(r.value) || '<span class="muted">—</span>'}</td><td>${esc(r.unit)}</td></tr>`).join('')}</tbody></table>`
                        : '<div class="empty small">No rows yet.</div>';
                };
                ta.addEventListener('input', read);
                ok.addEventListener('click', () => {
                    m.close();
                    onRows(rows);
                });
            },
        });
    };

    /* ---------- The spec grid (Add item, spec templates, a quotation line) ---------- */
    /**
     * A spreadsheet-like table that edits `rows` in place. An empty row always waits at the end.
     * mode: 'item' (all columns), 'template' (section, parameter, unit), 'line' (a quotation's own copy, with changed markers).
     */
    I.grid = (host, rows, { mode = 'item', onChange = () => {} } = {}) => {
        const cols =
            mode === 'template'
                ? ['section', 'name', 'unit']
                : mode === 'line'
                  ? ['section', 'name', 'value', 'unit', 'print']
                  : [
                        'section',
                        'name',
                        'value',
                        'unit',
                        'note',
                        'key',
                        'print',
                    ];
        const LABEL = {
            section: 'Section',
            name: 'Parameter',
            value: 'Value',
            unit: 'Unit',
            note: 'Note',
            key: '★',
            print: 'Print',
        };
        const ensureBlank = () => {
            if (!rows.length || rowUsed(rows[rows.length - 1]))
                rows.push(blankRow());
        };
        const otherNames = () => {
            const set = new Map();
            I.activeItems().forEach((it) =>
                (it.specRows || []).forEach((r) => {
                    const n = String(r.name || '').trim();
                    if (n && !set.has(QF.norm(n)))
                        set.set(QF.norm(n), { name: n, unit: r.unit || '' });
                }),
            );
            return [...set.values()];
        };

        const render = () => {
            ensureBlank();
            const active = document.activeElement;
            const focusKey =
                active &&
                host.contains(active) &&
                active.dataset.r !== undefined
                    ? [active.dataset.r, active.dataset.k]
                    : null;
            let caret = null;
            try {
                if (focusKey)
                    caret = [active.selectionStart, active.selectionEnd];
            } catch (e) {
                /* ignore */
            }
            host.innerHTML = `<div class="table-wrap spec-sheet-wrap"><table class="spec-sheet ${mode}"><thead><tr><th class="n">#</th>${cols.map((c) => `<th class="c-${c}" ${c === 'key' ? 'title="Key spec: printed on the item line and used in comparisons. Up to 4."' : c === 'print' ? 'title="Untick to keep a row off the quotation"' : ''}>${LABEL[c]}</th>`).join('')}<th class="act"></th></tr></thead><tbody>
                ${rows
                    .map((r, i) => {
                        const blank = i === rows.length - 1 && !rowUsed(r);
                        const changed =
                            mode === 'line' &&
                            r.std !== undefined &&
                            String(r.value || '').trim() !==
                                String(r.std || '').trim();
                        const added =
                            mode === 'line' && r.std === undefined && !blank;
                        const cell = (c) => {
                            if (c === 'key' || c === 'print')
                                return `<td class="c-${c}"><input type="checkbox" data-r="${i}" data-k="${c}" ${r[c] !== false && (c === 'print' || r[c]) ? 'checked' : ''} ${blank ? 'disabled' : ''} aria-label="${c === 'key' ? 'Key spec' : 'Print'} row ${i + 1}"></td>`;
                            const ph = blank
                                ? {
                                      section: 'Section',
                                      name: 'Type a parameter…',
                                      value: 'Value',
                                      unit: 'Unit',
                                      note: '',
                                  }[c]
                                : '';
                            const extra =
                                c === 'value' && changed
                                    ? `<span class="spec-changed" title="Standard: ${esc(I.valueText({ value: r.std, unit: r.unit }) || 'empty')}">●</span>`
                                    : '';
                            return `<td class="c-${c}">${extra}<input class="input sm" data-r="${i}" data-k="${c}" value="${esc(r[c])}" placeholder="${esc(ph)}" maxlength="${c === 'value' ? 500 : c === 'note' ? 200 : 120}" ${c === 'unit' ? 'list="qf-spec-units"' : ''} aria-label="${LABEL[c]} row ${i + 1}"></td>`;
                        };
                        return `<tr class="${blank ? 'blank' : ''} ${changed ? 'changed' : ''} ${String(r.section || '').trim() ? 'has-sec' : ''}"><td class="n">${blank ? '' : i + 1}</td>${cols.map(cell).join('')}
                        <td class="act">${
                            blank
                                ? ''
                                : `<div class="row" style="flex-wrap:nowrap;gap:0">
                            ${changed ? `<button type="button" class="btn btn-ghost btn-icon" data-reset="${i}" title="Back to standard: ${esc(I.valueText({ value: r.std, unit: r.unit }) || 'empty')}" aria-label="Back to standard">${QF.icon('refresh')}</button>` : ''}
                            ${added ? '<span class="chip" title="Added on this quotation">added</span>' : ''}
                            <button type="button" class="btn btn-ghost btn-icon" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move row ${i + 1} up">${QF.icon('arrowUp')}</button>
                            <button type="button" class="btn btn-ghost btn-icon" data-down="${i}" ${i >= rows.length - 2 ? 'disabled' : ''} aria-label="Move row ${i + 1} down">${QF.icon('arrowDown')}</button>
                            <button type="button" class="btn btn-ghost btn-icon" data-del="${i}" aria-label="Delete row ${i + 1}">${QF.icon('x')}</button></div>`
                        }</td></tr>`;
                    })
                    .join('')}
                </tbody></table></div>
                <datalist id="qf-spec-units">${I.SPEC_UNITS.map((u) => `<option value="${esc(u)}">`).join('')}</datalist>
                <p class="hint mt-1">Tab moves to the next box, Enter to the row below. A blank Section continues the section above.${mode === 'line' ? ' <span class="spec-changed">●</span> = changed from the item’s standard value.' : ''}</p>`;
            bind();
            if (focusKey) {
                const again = host.querySelector(
                    `[data-r="${focusKey[0]}"][data-k="${focusKey[1]}"]`,
                );
                if (again) {
                    again.focus();
                    try {
                        if (caret) again.setSelectionRange(caret[0], caret[1]);
                    } catch (e) {
                        /* ignore */
                    }
                }
            }
        };

        const bind = () => {
            host.querySelectorAll('input[data-k="name"]').forEach((input) => {
                QF.autocomplete(input, {
                    minChars: 1,
                    quiet: true,
                    source: (text) => {
                        const i = Number(input.dataset.r);
                        const out = [];
                        const fields = L().searchFields(text).slice(0, 6);
                        if (fields.length)
                            out.push({ header: 'Fields library' });
                        fields.forEach(({ f }) =>
                            out.push({
                                html: `<div>${QF.highlight(f.name, text)}${f.unit ? ` <span class="sub">(${esc(f.unit)})</span>` : ''}</div>`,
                                onPick: () => {
                                    rows[i].name = f.name;
                                    if (f.unit && !rows[i].unit)
                                        rows[i].unit = f.unit;
                                    render();
                                    onChange();
                                    focusCell(
                                        i,
                                        mode === 'template' ? 'unit' : 'value',
                                    );
                                },
                            }),
                        );
                        const others = otherNames()
                            .filter(
                                (x) =>
                                    !fields.some(
                                        ({ f }) =>
                                            QF.norm(f.name) === QF.norm(x.name),
                                    ) && L().matchScore(text, x.name).score > 0,
                            )
                            .slice(0, 6);
                        if (others.length)
                            out.push({ header: 'Used on other items' });
                        others.forEach((x) =>
                            out.push({
                                html: `<div>${QF.highlight(x.name, text)}${x.unit ? ` <span class="sub">(${esc(x.unit)})</span>` : ''}</div>`,
                                onPick: () => {
                                    rows[i].name = x.name;
                                    if (x.unit && !rows[i].unit)
                                        rows[i].unit = x.unit;
                                    render();
                                    onChange();
                                    focusCell(
                                        i,
                                        mode === 'template' ? 'unit' : 'value',
                                    );
                                },
                            }),
                        );
                        return out;
                    },
                });
            });
            if (mode === 'template') return;
            host.querySelectorAll('input[data-k="value"]').forEach((input) => {
                QF.autocomplete(input, {
                    quiet: true,
                    source: (text) => {
                        const i = Number(input.dataset.r);
                        const f = S()
                            .activeFields()
                            .find(
                                (x) =>
                                    QF.norm(x.name) === QF.norm(rows[i].name),
                            );
                        if (!f) return [];
                        const q = text === rows[i].value ? '' : text;
                        return L()
                            .searchValues(f.id, q)
                            .slice(0, 8)
                            .map((r) => ({
                                html: `<div>${QF.highlight(r.v.value, q)}${f.unit ? ' ' + esc(f.unit) : ''}</div><span class="sub">${r.v.usage}×</span>`,
                                onPick: () => {
                                    rows[i].value = r.v.value;
                                    if (f.unit && !rows[i].unit)
                                        rows[i].unit = f.unit;
                                    render();
                                    onChange();
                                    focusCell(i + 1, 'name');
                                },
                            }));
                    },
                });
            });
        };
        const focusCell = (i, k) => {
            const el = host.querySelector(`[data-r="${i}"][data-k="${k}"]`);
            if (el) el.focus();
        };

        host.addEventListener('input', (e) => {
            const t = e.target;
            if (t.dataset.r === undefined || t.type === 'checkbox') return;
            const i = Number(t.dataset.r);
            rows[i][t.dataset.k] = t.value;
            onChange();
            // Typing in the empty row makes it a real row, and a new empty row appears.
            if (i === rows.length - 1 && rowUsed(rows[i])) render();
        });
        host.addEventListener('change', (e) => {
            const t = e.target;
            if (t.dataset.r === undefined || t.type !== 'checkbox') return;
            const i = Number(t.dataset.r);
            rows[i][t.dataset.k] = t.checked;
            if (
                t.dataset.k === 'key' &&
                t.checked &&
                rows.filter((r) => r.key).length > I.LIMITS.keys
            ) {
                rows[i].key = false;
                t.checked = false;
                QF.toast(
                    `Up to ${I.LIMITS.keys} key specs. Untick another one first.`,
                    'info',
                );
                return;
            }
            onChange();
            render();
        });
        host.addEventListener('keydown', (e) => {
            const t = e.target;
            if (
                e.key !== 'Enter' ||
                t.dataset.r === undefined ||
                e.defaultPrevented ||
                document.querySelector('.ac-menu .ac-item.active')
            )
                return;
            e.preventDefault();
            QF.closeMenus();
            focusCell(
                Number(t.dataset.r) + 1,
                t.dataset.k === 'section' ? 'section' : 'name',
            );
        });
        host.addEventListener('click', (e) => {
            const b = e.target.closest('button');
            if (!b || !host.contains(b)) return;
            const move = (i, d) => {
                const [x] = rows.splice(i, 1);
                rows.splice(i + d, 0, x);
            };
            if (b.dataset.del !== undefined) {
                const i = Number(b.dataset.del);
                const [gone] = rows.splice(i, 1);
                render();
                onChange();
                QF.toast(
                    `Row “${gone.name || gone.value || i + 1}” deleted.`,
                    'info',
                    {
                        ms: 8000,
                        action: {
                            label: 'Undo',
                            run: () => {
                                rows.splice(i, 0, gone);
                                render();
                                onChange();
                            },
                        },
                    },
                );
                return;
            }
            if (b.dataset.up !== undefined) move(Number(b.dataset.up), -1);
            else if (b.dataset.down !== undefined)
                move(Number(b.dataset.down), 1);
            else if (b.dataset.reset !== undefined) {
                const r = rows[Number(b.dataset.reset)];
                r.value = r.std;
            } else return;
            render();
            onChange();
        });
        render();
        return { render, rows };
    };

    /* ---------- Spec templates (add item.md 5.2) ---------- */
    I.templates = () => S().state.specTemplates || [];
    I.templateFor = (category) =>
        I.templates().find((t) => QF.norm(t.category) === QF.norm(category)) ||
        null;
    /** Adds the template's rows that the item does not have yet. Returns how many were added. */
    I.applyTemplate = (rows, tpl) => {
        const have = new Set(
            rows
                .filter((r) => String(r.name || '').trim())
                .map((r) => QF.norm(r.name)),
        );
        const keep = rows.filter(rowUsed);
        let n = 0;
        tpl.rows.forEach((t) => {
            if (have.has(QF.norm(t.name))) return;
            keep.push(
                Object.assign(blankRow(), {
                    section: t.section || '',
                    name: t.name,
                    unit: t.unit || '',
                    key: !!t.key,
                }),
            );
            n++;
        });
        rows.length = 0;
        keep.forEach((r) => rows.push(r));
        return n;
    };

    I.templateDialog = (existing, onDone, presetRows = null) => {
        const draft = existing
            ? QF.clone(existing)
            : {
                  name: '',
                  category: '',
                  rows: presetRows
                      ? presetRows.map((r) =>
                            Object.assign(blankRow(), {
                                section: r.section,
                                name: r.name,
                                unit: r.unit,
                                key: r.key,
                            }),
                        )
                      : [],
              };
        QF.modal({
            title: existing
                ? `Edit spec template: ${existing.name}`
                : 'New spec template',
            description:
                'The parameters a category always has, without values. Choosing the category on a new item loads these rows, so only the values are left to fill. Changing a template never changes existing items.',
            size: 'lg',
            body: `<div class="grid-2"><div class="field"><label class="label" for="tp-name">Template name <span class="req">*</span></label><input class="input" id="tp-name" value="${esc(draft.name)}" maxlength="80" placeholder="e.g. Laser cutting machine"></div>
                <div class="field"><label class="label" for="tp-cat">Category it loads for</label><input class="input" id="tp-cat" list="tp-cats" value="${esc(draft.category)}" maxlength="80" placeholder="e.g. Bottles and containers"><datalist id="tp-cats">${I.categories()
                    .map((c) => `<option value="${esc(c)}">`)
                    .join('')}</datalist></div></div>
                <div class="label mt-3" style="margin-bottom:6px">Parameters</div><div id="tp-grid"></div><p class="error-text hidden" id="tp-err"></p>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-save>${QF.icon('check')} ${existing ? 'Save template' : 'Create template'}</button>`,
            onMount: (el, m) => {
                I.grid(el.querySelector('#tp-grid'), draft.rows, {
                    mode: 'template',
                });
                el.querySelector('[data-save]').addEventListener(
                    'click',
                    () => {
                        const err = el.querySelector('#tp-err');
                        const name = el
                            .querySelector('#tp-name')
                            .value.replace(/\s+/g, ' ')
                            .trim();
                        const category = el
                            .querySelector('#tp-cat')
                            .value.replace(/\s+/g, ' ')
                            .trim();
                        const rows = draft.rows
                            .filter((r) => String(r.name || '').trim())
                            .map((r) => ({
                                section: String(r.section || '').trim(),
                                name: r.name.trim(),
                                unit: String(r.unit || '').trim(),
                                key: !!r.key,
                            }));
                        const fail = (t) => {
                            err.textContent = t;
                            err.classList.remove('hidden');
                        };
                        if (!name) return fail('Give the template a name.');
                        if (
                            I.templates().some(
                                (t) =>
                                    t !== existing &&
                                    t.id !== (existing && existing.id) &&
                                    QF.norm(t.name) === QF.norm(name),
                            )
                        )
                            return fail(
                                `A template called “${name}” already exists.`,
                            );
                        if (!rows.length)
                            return fail('Add at least one parameter.');
                        if (
                            category &&
                            I.templates().some(
                                (t) =>
                                    (!existing || t.id !== existing.id) &&
                                    QF.norm(t.category) === QF.norm(category),
                            )
                        )
                            return fail(
                                `Another template already loads for “${category}”. One template per category.`,
                            );
                        if (existing) {
                            const t = I.templates().find(
                                (x) => x.id === existing.id,
                            );
                            Object.assign(t, { name, category, rows });
                            S().audit('library.spec_template_updated', name);
                        } else {
                            S().state.specTemplates.push({
                                id: S().next('specTemplate'),
                                name,
                                category,
                                rows,
                            });
                            S().audit('library.spec_template_created', name);
                        }
                        S().save();
                        m.close();
                        QF.toast(
                            existing
                                ? 'Template saved. Existing items are not changed.'
                                : `Template “${name}” created.`,
                        );
                        if (onDone) onDone();
                    },
                );
            },
        });
    };

    /* ---------- The Add item editor (add item.md section 4) ---------- */
    const TABS = [
        ['basic', 'Basic details'],
        ['specs', 'Technical specs'],
        ['subs', 'Sub-products'],
        ['photo', 'Photo and datasheet'],
    ];
    const newDraft = (preset = {}) =>
        I.normalize(
            Object.assign(
                {
                    id: null,
                    name: '',
                    description: '',
                    specs: {},
                    price: '',
                    qty: 1,
                    discount: 0,
                    tax: 18,
                    isTemplate: false,
                    templateLabel: '',
                    usage: 0,
                    lastUsed: null,
                    created_by: null,
                    archived_at: null,
                    image: null,
                    datasheet: null,
                    specRows: [],
                    subItems: [],
                    code: '',
                    category: '',
                    itemType: 'product',
                    unit: 'nos',
                    hsn: '',
                    fixedPrice: false,
                    maxDiscount: 0,
                    keywords: [],
                },
                preset,
            ),
        );
    I.newDraft = newDraft;

    /**
     * Opens the editor. existing = a library item or null.
     * opts.onSaved(item) after saving; opts.presetName fills the name of a new item, opts.preset any of its fields; opts.tab opens a tab.
     */
    I.openEditor = (existing, opts = {}) => {
        let draft = existing
            ? QF.clone(I.normalize(existing))
            : newDraft(
                  Object.assign(
                      { name: opts.presetName || '' },
                      opts.preset ? QF.clone(opts.preset) : {},
                  ),
              );
        draft.specRows = draft.specRows.map((r) =>
            Object.assign(blankRow(), r),
        );
        let tab = opts.tab || 'basic';
        let dirty = false;
        let grid = null;
        const used = existing ? I.usedIn(existing.id).length : 0;

        const head = () => {
            const c = I.completeness(draft);
            const n = draft.subItems.length;
            const inc = draft.subItems.filter(
                (x) => x.role === 'included',
            ).length;
            return `<div class="ie-head">
                <div class="ie-photo">${QF.Img && QF.Img.src(draft.image) ? `<img src="${esc(QF.Img.src(draft.image))}" alt="">` : QF.icon('package')}</div>
                <div style="min-width:0"><div class="strong text-ellipsis">${esc(draft.name) || '<span class="muted">New item</span>'}</div>
                <div class="small muted">${[draft.code, draft.category, I.ITEM_TYPES[draft.itemType]].filter(Boolean).map(esc).join(' · ')}${existing ? ` · v${existing.version} · used in ${used} quotation${used === 1 ? '' : 's'}` : ''}</div></div>
                <div class="chips" style="margin-left:auto">${draft.sample ? '<span class="chip amber" title="Sample values for the prototype, not real product data">Sample specs</span>' : ''}
                    <span class="chip ${c.total && !c.empty.length ? 'green' : c.total ? 'amber' : ''}">${c.filled} of ${c.total} specs</span>
                    <span class="chip">${inc} included · ${n - inc} optional</span>${c.photo ? '' : '<span class="chip">no photo</span>'}${draft.datasheet ? '<span class="chip blue">datasheet</span>' : ''}</div>
            </div>
            <nav class="subnav" role="tablist">${TABS.map(([k, label]) => `<button type="button" role="tab" class="subnav-btn ${k === tab ? 'on' : ''}" data-tab="${k}" aria-selected="${k === tab}">${label}${k === 'specs' ? ` <span class="count">${c.total}</span>` : k === 'subs' ? ` <span class="count">${n}</span>` : ''}</button>`).join('')}</nav>`;
        };

        // "What are you adding?": one click sets the category, unit and type and loads that kind's spec rows.
        const quickStart = () => {
            if (
                existing ||
                draft.specRows.some(rowUsed) ||
                String(draft.category || '').trim()
            )
                return '';
            const list = I.templates().slice(0, 8);
            if (!list.length) return '';
            return `<div class="ie-quick"><div class="small strong">What are you adding?</div>
                <div class="chips mt-1">${list.map((t) => `<button type="button" class="chip-btn" data-act="quick-tpl" data-id="${t.id}" title="Category “${esc(t.category)}”, ${t.rows.length} spec rows">${esc(t.name)}</button>`).join('')}</div>
                <p class="hint">Picks the category and loads the spec rows for that kind of item. Or just type below: any item works, with or without specs.</p></div>`;
        };
        const basicHtml = () =>
            quickStart() +
            `<div class="grid-2">
            <div class="field span-2"><label class="label" for="ie-name">Item name <span class="req">*</span></label><input class="input" id="ie-name" data-f="name" value="${esc(draft.name)}" maxlength="200" placeholder="Any product or service: e.g. Steel water bottle 1 L, Laptop 14 inch i5, Laser cutting machine 3 kW"></div>
            <div class="field"><label class="label" for="ie-code">Model / code</label><input class="input" id="ie-code" data-f="code" value="${esc(draft.code)}" maxlength="60" placeholder="e.g. BTL-1000, LP14-I5, FX-3015"></div>
            <div class="field"><label class="label" for="ie-cat">Category</label><input class="input" id="ie-cat" data-f="category" list="ie-cats" value="${esc(draft.category)}" maxlength="80" placeholder="e.g. Bottles and containers, Laptops and computers, Machines"><datalist id="ie-cats">${I.categories()
                .map((c) => `<option value="${esc(c)}">`)
                .join('')}</datalist>
                <p class="hint" id="ie-tpl-hint">${tplHint()}</p></div>
            <div class="field"><label class="label" for="ie-type">Item type</label><select class="select" id="ie-type" data-f="itemType">${Object.entries(
                I.ITEM_TYPES,
            )
                .map(
                    ([k, v]) =>
                        `<option value="${k}" ${k === draft.itemType ? 'selected' : ''}>${v}</option>`,
                )
                .join('')}</select></div>
            <div class="field"><label class="label" for="ie-unit">Unit</label><input class="input" id="ie-unit" data-f="unit" list="ie-units" value="${esc(draft.unit)}" maxlength="20"><datalist id="ie-units">${I.UNITS.map((u) => `<option value="${u}">`).join('')}</datalist></div>
            <div class="field"><label class="label" for="ie-price">Price (₹)</label><input class="input" id="ie-price" data-f="price" type="number" min="0" step="0.01" value="${esc(draft.price)}" placeholder="0 = typed on the quotation"><p class="hint">The default price on a quotation. Leave 0 to type it each time.</p></div>
            <div class="field"><label class="label" for="ie-tax">GST %</label><input class="input" id="ie-tax" data-f="tax" type="number" min="0" max="100" step="0.01" value="${esc(draft.tax)}"></div>
            <div class="field"><label class="check"><input type="checkbox" data-f="fixedPrice" ${draft.fixedPrice ? 'checked' : ''}> Fixed price</label><p class="hint">On: the sales executive cannot change the price on a quotation, and the discount is capped (catalog rules, D1). Only a Department Admin can save a fixed-price item.</p></div>
            <div class="field"><label class="label" for="ie-md">Max discount % (fixed price only)</label><input class="input" id="ie-md" data-f="maxDiscount" type="number" min="0" max="25" step="0.01" value="${esc(draft.maxDiscount)}" ${draft.fixedPrice ? '' : 'disabled'}></div>
            <div class="field"><label class="label" for="ie-hsn">HSN / SAC code</label><input class="input" id="ie-hsn" data-f="hsn" value="${esc(draft.hsn)}" maxlength="12" placeholder="e.g. 7323, 8471, 8456"></div>
            <div class="field"><label class="label" for="ie-keys">Keywords (comma separated)</label><input class="input" id="ie-keys" data-f="keywords" value="${esc(draft.keywords.join(', '))}" placeholder="e.g. flask, sipper, steel bottle"><p class="hint">Other words that find this item in the search.</p></div>
            <div class="field span-2"><label class="label" for="ie-desc">Short description</label><textarea class="textarea" id="ie-desc" data-f="description" rows="2" maxlength="500" placeholder="One or two lines, printed under the item name">${esc(draft.description)}</textarea></div>
        </div>`;

        const tplHint = () => {
            const t = I.templateFor(draft.category);
            if (!t)
                return 'Picks a spec template if one exists for this category.';
            const missing = t.rows.filter(
                (r) =>
                    !draft.specRows.some(
                        (x) => QF.norm(x.name) === QF.norm(r.name),
                    ),
            ).length;
            return missing
                ? `Spec template “${esc(t.name)}” has ${missing} row${missing === 1 ? '' : 's'} this item does not have yet. <button type="button" class="link-btn" data-act="load-tpl">Load them</button>`
                : `Spec template “${esc(t.name)}” is loaded.`;
        };

        const specsHtml =
            () => `<div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;gap:8px">
                <div class="row" style="gap:6px">
                    <select class="select sm" id="ie-tpl" aria-label="Load a spec template" style="width:auto;max-width:260px"><option value="">Load a spec template…</option>${I.templates()
                        .map(
                            (t) =>
                                `<option value="${t.id}">${esc(t.name)} (${t.rows.length})</option>`,
                        )
                        .join('')}</select>
                    <button type="button" class="btn btn-outline btn-sm" data-act="paste">${QF.icon('clipboard')} Paste a table</button>
                    <button type="button" class="btn btn-outline btn-sm" data-act="copy-from">${QF.icon('copy')} Copy from another item</button>
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-act="save-tpl" title="Save these parameters (without values) as a template">${QF.icon('star')} Save rows as a template</button>
            </div>${
                draft.specRows.some(rowUsed) || !I.templates().length
                    ? ''
                    : `<div class="ie-quick"><div class="small strong">Start from</div><div class="chips mt-1">${I.templates()
                          .slice(0, 8)
                          .map(
                              (t) =>
                                  `<button type="button" class="chip-btn" data-act="quick-tpl" data-id="${t.id}" data-keep="1">${esc(t.name)} (${t.rows.length})</button>`,
                          )
                          .join('')}</div></div>`
            }<div id="ie-grid"></div>
            <div class="small muted mt-2" id="ie-complete">${completeText()}</div>`;
        const completeText = () => {
            const c = I.completeness(draft);
            return c.total
                ? `Completeness: ${c.filled} of ${c.total} values filled${c.empty.length ? ' · missing: ' + esc(c.empty.slice(0, 5).join(', ')) + (c.empty.length > 5 ? '…' : '') : ''}`
                : 'No specs yet. Load a template, paste a table, or type the first parameter.';
        };

        const subRow = (x) => {
            const info = I.subInfo(x);
            const src =
                info.source === 'catalog'
                    ? '<span class="chip blue">Catalog</span>'
                    : info.source === 'item'
                      ? '<span class="chip">Item</span>'
                      : '<span class="chip">Typed</span>';
            return `<tr data-sub="${x.uid}" class="${info.missing ? 'archived' : ''}">
                <td>${x.ref ? `<b>${esc(info.name)}</b>` : `<input class="input sm" data-s="name" value="${esc(x.name)}" maxlength="200" placeholder="Name" aria-label="Sub-product name">`} ${src}${info.missing ? ' <span class="chip amber">archived</span>' : ''}</td>
                <td><select class="select sm" data-s="label" aria-label="Label">${Object.entries(
                    I.SUB_LABELS,
                )
                    .map(
                        ([k, v]) =>
                            `<option value="${k}" ${k === x.label ? 'selected' : ''}>${v}</option>`,
                    )
                    .join('')}</select></td>
                <td><input class="input sm" type="number" min="1" step="1" data-s="qty" value="${esc(x.qty)}" style="width:70px" aria-label="Quantity"></td>
                <td><label class="check small" title="On: 2 of the main item bring twice as many"><input type="checkbox" data-s="follows" ${x.follows ? 'checked' : ''}> per main item</label></td>
                ${
                    x.role === 'optional'
                        ? `<td class="num">${x.ref ? QF.money(info.price) : `<input class="input sm" type="number" min="0" step="0.01" data-s="price" value="${esc(x.price)}" style="width:110px" aria-label="Price">`}</td>
                    <td><label class="check small" title="Already ticked when the item is added to a quotation"><input type="checkbox" data-s="defaultOn" ${x.defaultOn ? 'checked' : ''}> ticked</label></td>`
                        : ''
                }
                <td><input class="input sm" data-s="note" value="${esc(x.note)}" maxlength="200" placeholder="Note" aria-label="Note"></td>
                <td class="num"><button type="button" class="btn btn-ghost btn-icon" data-act="sub-del" data-uid="${x.uid}" aria-label="Remove ${esc(info.name)}">${QF.icon('x')}</button></td></tr>`;
        };
        const subsHtml = () =>
            ['included', 'optional']
                .map((role) => {
                    const list = draft.subItems.filter((x) => x.role === role);
                    return `<div class="sub-block">
                <div class="row-between"><div><div class="strong">${role === 'included' ? 'Included' : 'Optional extras'}</div><div class="small muted">${role === 'included' ? 'Standard supply, part of the main price. Printed under the item with no price; never added to the total.' : 'Offered with their own price. Ticked ones become priced lines under the item on a quotation.'}</div></div></div>
                <div class="table-wrap mt-2"><table class="table sub-table"><thead><tr><th>Sub-product</th><th>Label</th><th>Qty</th><th>Quantity</th>${role === 'optional' ? '<th class="num">Price</th><th>Default</th>' : ''}<th>Note</th><th></th></tr></thead>
                <tbody>${list.length ? list.map(subRow).join('') : `<tr><td colspan="${role === 'optional' ? 8 : 6}"><div class="empty small">None yet.</div></td></tr>`}</tbody></table></div>
                <div class="icon-input mt-2" style="max-width:460px">${QF.icon('plus')}<input class="input sm" data-addsub="${role}" placeholder="Add ${role === 'included' ? 'an included' : 'an optional'} item: search items and catalog, or type a name"></div>
            </div>`;
                })
                .join('') +
            '<p class="hint">Only one level: a sub-product’s own sub-products are not pulled in. An item cannot contain itself.</p>';

        const photoHtml = () => {
            const src = QF.Img && QF.Img.src(draft.image);
            return `<div class="row" style="align-items:flex-start;gap:16px">
                <div class="ie-bigphoto">${src ? `<img src="${esc(src)}" alt="Photo of ${esc(draft.name)}">` : `<span class="muted">${QF.icon('image')}<br>No photo</span>`}</div>
                <div class="stack" style="gap:8px"><p class="small muted" style="max-width:420px">Comes along when the item is added to a quotation, at the left of the item row. Quotations already made keep their own photo.</p>
                <div class="row"><button type="button" class="btn btn-outline btn-sm" data-act="photo">${QF.icon('image')} ${src ? 'Change photo' : 'Add photo'}</button>${src ? `<button type="button" class="btn btn-ghost btn-sm" data-act="photo-remove">${QF.icon('trash')} Remove</button>` : ''}</div>
                </div></div>${datasheetHtml()}`;
        };
        // Datasheet (add item.md 8.9): a PDF or picture printed after the quotation when the line ticks it.
        const datasheetHtml = () => {
            const f = I.datasheetFile && I.datasheetFile(draft.datasheet);
            return `<div class="ie-ds mt-4"><div class="strong">Datasheet</div>
                <p class="small muted" style="max-width:560px">A PDF or picture of the brochure. On a quotation, tick “Print datasheet” on the item line and its pages are printed after the quotation (first ${I.DATASHEET_PAGES} pages). Not in Word files.</p>
                ${
                    f
                        ? `<div class="row mt-2" style="align-items:flex-start;gap:12px"><div class="ds-thumbs">${f.pages.map((pg) => `<img src="${esc(pg.src)}" alt="">`).join('')}</div>
                    <div class="small"><div class="strong">${esc(f.name)}</div><div class="muted">${f.pages.length} page${f.pages.length === 1 ? '' : 's'}${f.total > f.pages.length ? ` printed of ${f.total}` : ''}</div></div></div>`
                        : '<div class="small muted mt-2">No datasheet.</div>'
                }
                <div class="row mt-2"><button type="button" class="btn btn-outline btn-sm" data-act="ds-upload">${QF.icon('upload')} ${f ? 'Replace datasheet' : 'Upload PDF or picture'}</button>
                <button type="button" class="btn btn-ghost btn-sm" data-act="ds-sample" title="Draws one page from this item’s specs, to try printing without a real PDF">Make a sample datasheet</button>
                ${f ? `<button type="button" class="btn btn-ghost btn-sm" data-act="ds-remove">${QF.icon('trash')} Remove</button>` : ''}</div>
                <input type="file" id="ie-ds-file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden>
                <div id="ie-ds-msg" class="small mt-2"></div></div>`;
        };

        const m = QF.modal({
            title: existing ? `Edit item: ${existing.name}` : 'Add item',
            description:
                'Enter a product once: its details, its technical specifications as a table, and what comes with it. Picking it on a quotation brings everything along.',
            size: 'xl',
            body: '<div id="ie-head"></div><div id="ie-body" class="ie-body"></div><div id="ie-errs"></div>',
            footer: `<button class="btn btn-outline" data-close>Cancel</button>
                ${existing ? `<button class="btn btn-outline" data-act="variant" title="Copy this item, with its specs and sub-products, under a new name">${QF.icon('copy')} Save as a variant</button>` : `<button class="btn btn-outline" data-act="save-another">Save and add another</button>`}
                <button class="btn btn-primary" data-act="save">${QF.icon('check')} ${existing ? 'Save changes' : 'Save item'}</button>`,
            onMount: (el) => {
                const body = el.querySelector('#ie-body');
                const renderHead = () => {
                    el.querySelector('#ie-head').innerHTML = head();
                };
                const renderBody = () => {
                    QF.closeMenus();
                    if (tab === 'basic') body.innerHTML = basicHtml();
                    if (tab === 'specs') {
                        body.innerHTML = specsHtml();
                        grid = I.grid(
                            body.querySelector('#ie-grid'),
                            draft.specRows,
                            {
                                mode: 'item',
                                onChange: () => {
                                    dirty = true;
                                    const c =
                                        body.querySelector('#ie-complete');
                                    if (c) c.innerHTML = completeText();
                                    renderHead();
                                },
                            },
                        );
                    }
                    if (tab === 'subs') {
                        body.innerHTML = subsHtml();
                        bindSubSearch();
                    }
                    if (tab === 'photo') body.innerHTML = photoHtml();
                };
                const render = () => {
                    renderHead();
                    renderBody();
                };

                const bindSubSearch = () =>
                    body.querySelectorAll('[data-addsub]').forEach((input) => {
                        const role = input.dataset.addsub;
                        const add = (x) => {
                            draft.subItems.push(
                                Object.assign(
                                    {
                                        uid: QF.uid('s'),
                                        ref: null,
                                        name: '',
                                        role,
                                        label: 'accessory',
                                        qty: 1,
                                        follows: true,
                                        defaultOn: false,
                                        price: 0,
                                        tax: 18,
                                        unit: 'nos',
                                        note: '',
                                    },
                                    x,
                                ),
                            );
                            dirty = true;
                            render();
                            const again = body.querySelector(
                                `[data-addsub="${role}"]`,
                            );
                            if (again) again.focus();
                        };
                        QF.autocomplete(input, {
                            minChars: 1,
                            source: (text) => {
                                const out = [];
                                const items = I.activeItems()
                                    .filter(
                                        (x) =>
                                            !existing || x.id !== existing.id,
                                    )
                                    .map((x) => ({
                                        x,
                                        m: L().matchScore(
                                            text,
                                            x.name + ' ' + (x.code || ''),
                                            [x.category, ...(x.keywords || [])],
                                        ),
                                    }))
                                    .filter((r) => r.m.score > 0)
                                    .sort((a, b) => b.m.score - a.m.score)
                                    .slice(0, 6);
                                const cat = S()
                                    .state.catalog.map((p) => ({
                                        p,
                                        m: L().matchScore(
                                            text,
                                            p.name + ' ' + p.sku,
                                        ),
                                    }))
                                    .filter((r) => r.m.score > 0)
                                    .slice(0, 5);
                                if (items.length) out.push({ header: 'Items' });
                                items.forEach(({ x }) =>
                                    out.push({
                                        html: `<div><div>${QF.highlight(x.name, text)}</div><div class="sub">${QF.num(x.price) > 0 ? QF.money(x.price) : 'Price on quotation'}${x.code ? ' · ' + esc(x.code) : ''}</div></div>`,
                                        onPick: () =>
                                            add({
                                                ref: { kind: 'item', id: x.id },
                                                label:
                                                    {
                                                        accessory: 'accessory',
                                                        spare: 'spare',
                                                        consumable:
                                                            'consumable',
                                                        service: 'service',
                                                    }[x.itemType] ||
                                                    'accessory',
                                                unit: x.unit,
                                            }),
                                    }),
                                );
                                if (cat.length)
                                    out.push({
                                        header: 'Department catalog (fixed price)',
                                    });
                                cat.forEach(({ p }) =>
                                    out.push({
                                        html: `<div><div>${QF.highlight(p.name, text)}</div><div class="sub">${esc(p.sku)} · ${QF.money(p.price)}</div></div>`,
                                        onPick: () =>
                                            add({
                                                ref: {
                                                    kind: 'catalog',
                                                    id: p.id,
                                                },
                                                unit: p.unit,
                                                label: /svc|amc|install/i.test(
                                                    p.sku + p.name,
                                                )
                                                    ? 'service'
                                                    : 'accessory',
                                            }),
                                    }),
                                );
                                if (text.trim())
                                    out.push({
                                        create: true,
                                        html: `${QF.icon('plus')} Add “${esc(text.trim())}” as a typed line`,
                                        onPick: () =>
                                            add({
                                                name: text.trim().slice(0, 200),
                                            }),
                                    });
                                return out;
                            },
                        });
                    });

                el.addEventListener('input', (e) => {
                    const t = e.target;
                    if (t.dataset.f) {
                        const k = t.dataset.f;
                        if (t.type === 'checkbox') return;
                        draft[k] =
                            k === 'keywords'
                                ? L().parseKeywords(t.value)
                                : t.value;
                        dirty = true;
                        if (k === 'name' || k === 'code') renderHead();
                        if (k === 'category') {
                            const h = body.querySelector('#ie-tpl-hint');
                            if (h) h.innerHTML = tplHint();
                        }
                    }
                    if (t.dataset.s) {
                        const x = draft.subItems.find(
                            (s) =>
                                s.uid === t.closest('[data-sub]').dataset.sub,
                        );
                        if (
                            x &&
                            t.type !== 'checkbox' &&
                            t.tagName !== 'SELECT'
                        ) {
                            x[t.dataset.s] = t.value;
                            dirty = true;
                        }
                    }
                });
                el.addEventListener('change', (e) => {
                    const t = e.target;
                    if (t.dataset.f && t.type === 'checkbox') {
                        draft[t.dataset.f] = t.checked;
                        dirty = true;
                        if (t.dataset.f === 'fixedPrice') {
                            const md = body.querySelector('#ie-md');
                            if (md) md.disabled = !t.checked;
                        }
                    }
                    if (t.dataset.f === 'itemType') {
                        draft.itemType = t.value;
                        renderHead();
                    }
                    if (t.dataset.f === 'category' && !existing) {
                        // A new item in a category with a template gets its rows straight away.
                        const tpl = I.templateFor(draft.category);
                        if (tpl && !draft.specRows.some(rowUsed)) {
                            const n = I.applyTemplate(draft.specRows, tpl);
                            if (n) {
                                renderHead();
                                const h = body.querySelector('#ie-tpl-hint');
                                if (h) h.innerHTML = tplHint();
                                QF.toast(
                                    `${n} spec rows loaded from the template “${tpl.name}”. Fill the values in Technical specs.`,
                                    'info',
                                );
                            }
                        }
                    }
                    if (t.dataset.s) {
                        const x = draft.subItems.find(
                            (s) =>
                                s.uid === t.closest('[data-sub]').dataset.sub,
                        );
                        if (x) {
                            x[t.dataset.s] =
                                t.type === 'checkbox' ? t.checked : t.value;
                            dirty = true;
                        }
                    }
                    if (t.id === 'ie-tpl' && t.value) {
                        const tpl = I.templates().find(
                            (x) => x.id === Number(t.value),
                        );
                        const n = tpl
                            ? I.applyTemplate(draft.specRows, tpl)
                            : 0;
                        dirty = dirty || n > 0;
                        render();
                        QF.toast(
                            n
                                ? `${n} row${n === 1 ? '' : 's'} added from “${tpl.name}”.`
                                : 'This item already has every row of that template.',
                            n ? 'success' : 'info',
                        );
                    }
                });
                el.addEventListener('click', async (e) => {
                    const b = e.target.closest('button');
                    if (!b) return;
                    if (b.dataset.tab) {
                        tab = b.dataset.tab;
                        render();
                        return;
                    }
                    const act = b.dataset.act;
                    if (!act) return;
                    if (act === 'quick-tpl') {
                        const tpl = I.templates().find(
                            (x) => x.id === Number(b.dataset.id),
                        );
                        if (!tpl) return;
                        // From the Basic tab it also sets the category and the kind's defaults; from Specs it only adds rows.
                        if (!b.dataset.keep) {
                            if (!String(draft.category || '').trim())
                                draft.category = tpl.category;
                            const d = tpl.defaults || {};
                            if (d.unit && (!draft.unit || draft.unit === 'nos'))
                                draft.unit = d.unit;
                            if (d.itemType && draft.itemType === 'product')
                                draft.itemType = d.itemType;
                        }
                        const n = I.applyTemplate(draft.specRows, tpl);
                        dirty = true;
                        render();
                        QF.toast(
                            `${tpl.name}: ${n} spec row${n === 1 ? '' : 's'} ready to fill in Technical specs. Rename, remove or add rows as you like.`,
                            'info',
                        );
                        const nm = body.querySelector('#ie-name');
                        if (nm && !b.dataset.keep) nm.focus();
                    }
                    if (act === 'load-tpl') {
                        const n = I.applyTemplate(
                            draft.specRows,
                            I.templateFor(draft.category),
                        );
                        dirty = true;
                        tab = 'specs';
                        render();
                        QF.toast(
                            `${n} spec rows loaded. Fill the values.`,
                            'info',
                        );
                    }
                    if (act === 'paste')
                        I.pasteDialog((rows) => {
                            draft.specRows.splice(
                                0,
                                draft.specRows.length,
                                ...draft.specRows.filter(rowUsed),
                                ...rows,
                            );
                            dirty = true;
                            render();
                            QF.toast(
                                `${rows.length} row${rows.length === 1 ? '' : 's'} added. Check them, then mark the key specs (★).`,
                            );
                        });
                    if (act === 'copy-from') copyFrom();
                    if (act === 'save-tpl') {
                        const rows = draft.specRows.filter((r) =>
                            String(r.name || '').trim(),
                        );
                        if (!rows.length) {
                            QF.toast('Add some parameters first.', 'info');
                            return;
                        }
                        I.templateDialog(null, null, rows);
                        setTimeout(() => {
                            const c = document.querySelector('#tp-cat');
                            if (c && !c.value) c.value = draft.category;
                            const n = document.querySelector('#tp-name');
                            if (n && !n.value) n.value = draft.category || '';
                        }, 40);
                    }
                    if (act === 'sub-del') {
                        const i = draft.subItems.findIndex(
                            (x) => x.uid === b.dataset.uid,
                        );
                        if (i < 0) return;
                        const [gone] = draft.subItems.splice(i, 1);
                        dirty = true;
                        render();
                        QF.toast(`${I.subInfo(gone).name} removed.`, 'info', {
                            ms: 8000,
                            action: {
                                label: 'Undo',
                                run: () => {
                                    draft.subItems.splice(i, 0, gone);
                                    render();
                                },
                            },
                        });
                    }
                    if (act === 'photo') {
                        const res = await QF.Img.pick({
                            title: `Photo for ${draft.name || 'this item'}`,
                            description:
                                'Added with this item to new quotations, at the left of the item row.',
                            sampleLabel: String(draft.name || 'Item')
                                .split(/[,–]/)[0]
                                .trim(),
                        });
                        if (!res) return;
                        draft.image = res.id;
                        dirty = true;
                        render();
                    }
                    if (act === 'photo-remove') {
                        draft.image = null;
                        dirty = true;
                        render();
                    }
                    if (act === 'ds-upload') {
                        const input = body.querySelector('#ie-ds-file');
                        input.value = '';
                        input.onchange = async () => {
                            const file = input.files && input.files[0];
                            if (!file) return;
                            const msg = body.querySelector('#ie-ds-msg');
                            if (msg) msg.textContent = 'Reading…';
                            try {
                                const f = await I.readDatasheet(file);
                                draft.datasheet = f.id;
                                dirty = true;
                                render();
                            } catch (e) {
                                const m2 = body.querySelector('#ie-ds-msg');
                                if (m2)
                                    m2.innerHTML = `<span class="text-danger">${esc(e.message || 'Could not read the file.')}</span>`;
                            }
                        };
                        input.click();
                    }
                    if (act === 'ds-sample') {
                        draft.datasheet = I.sampleDatasheet(draft).id;
                        dirty = true;
                        render();
                    }
                    if (act === 'ds-remove') {
                        draft.datasheet = null;
                        dirty = true;
                        render();
                    }
                    if (act === 'save' || act === 'save-another')
                        save(act === 'save-another');
                    if (act === 'variant') variant();
                });

                const copyFrom = () => {
                    const others = I.activeItems().filter(
                        (x) =>
                            (!existing || x.id !== existing.id) &&
                            (x.specRows || []).length,
                    );
                    if (!others.length) {
                        QF.toast('No other item has specs yet.', 'info');
                        return;
                    }
                    const mm = QF.modal({
                        title: 'Copy specs from another item',
                        description:
                            'Its rows and values are added to this item. Then change only what is different.',
                        body: `<div class="field"><label class="label" for="cf-item">Item</label><select class="select" id="cf-item">${others.map((x) => `<option value="${x.id}">${esc(x.name)} (${x.specRows.length} rows)</option>`).join('')}</select></div>
                            <label class="check mt-2"><input type="checkbox" id="cf-replace"> Replace this item’s rows instead of adding</label>
                            <label class="check"><input type="checkbox" id="cf-subs"> Also copy its sub-products</label>`,
                        footer: '<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-ok>Copy</button>',
                        onMount: (x) =>
                            x
                                .querySelector('[data-ok]')
                                .addEventListener('click', () => {
                                    const src = I.item(
                                        x.querySelector('#cf-item').value,
                                    );
                                    const replace =
                                        x.querySelector('#cf-replace').checked;
                                    const rows = src.specRows.map((r) =>
                                        Object.assign(blankRow(), r, {
                                            uid: QF.uid('r'),
                                        }),
                                    );
                                    const keep = replace
                                        ? []
                                        : draft.specRows.filter(rowUsed);
                                    const have = new Set(
                                        keep.map((r) => QF.norm(r.name)),
                                    );
                                    draft.specRows.splice(
                                        0,
                                        draft.specRows.length,
                                        ...keep,
                                        ...rows.filter(
                                            (r) => !have.has(QF.norm(r.name)),
                                        ),
                                    );
                                    if (x.querySelector('#cf-subs').checked)
                                        draft.subItems = draft.subItems.concat(
                                            src.subItems
                                                .filter(
                                                    (s) =>
                                                        !(
                                                            s.ref &&
                                                            s.ref.kind ===
                                                                'item' &&
                                                            existing &&
                                                            s.ref.id ===
                                                                existing.id
                                                        ),
                                                )
                                                .map((s) =>
                                                    Object.assign(QF.clone(s), {
                                                        uid: QF.uid('s'),
                                                    }),
                                                ),
                                        );
                                    dirty = true;
                                    mm.close();
                                    render();
                                    QF.toast(`Copied from ${src.name}.`);
                                }),
                    });
                };

                const collect = () => {
                    const d = QF.clone(draft);
                    d.name = String(d.name || '')
                        .replace(/\s+/g, ' ')
                        .trim();
                    d.code = String(d.code || '').trim();
                    d.category = String(d.category || '')
                        .replace(/\s+/g, ' ')
                        .trim();
                    d.description = String(d.description || '').trim();
                    d.unit = String(d.unit || '').trim() || 'nos';
                    d.hsn = String(d.hsn || '').trim();
                    return d;
                };
                const finish = (d) => {
                    d.specRows = I.cleanRows(d.specRows);
                    d.price =
                        String(d.price).trim() === ''
                            ? 0
                            : Math.round(Number(d.price) * 100) / 100;
                    d.tax = Number(d.tax);
                    d.maxDiscount = d.fixedPrice
                        ? Number(d.maxDiscount) || 0
                        : 0;
                    d.subItems = d.subItems.map((x) =>
                        Object.assign(x, {
                            qty: Math.max(1, Math.floor(QF.num(x.qty)) || 1),
                            price: QF.num(x.price),
                            name: String(x.name || '').trim(),
                        }),
                    );
                    d.specs = I.specsFromRows(d.specRows);
                    return d;
                };
                const showErrors = (errs) => {
                    el.querySelector('#ie-errs').innerHTML = errs.length
                        ? `<div class="alert warn mt-3">${QF.icon('alert')}<div><ul style="margin:0">${errs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`
                        : '';
                    if (errs.length) QF.toast(errs[0], 'error');
                };

                const save = async (another) => {
                    const d = collect();
                    const errs = I.validate(d, existing ? existing.id : null);
                    showErrors(errs);
                    if (errs.length) return;
                    finish(d);
                    if (d.datasheet && !QF.Design.commitFile(d.datasheet)) {
                        showErrors([
                            'The browser storage is full, so the datasheet cannot be kept. Remove it, or use a smaller PDF.',
                        ]);
                        return;
                    }
                    const now = new Date().toISOString();
                    let saved;
                    if (existing) {
                        const ok = await QF.confirm({
                            title: `Save changes to ${esc(d.name)}?`,
                            message: `Quotations already made keep their copy.${used ? ` Open drafts that use it (${used}) will offer “Update this line”.` : ''}`,
                            confirmText: 'Save changes',
                        });
                        if (!ok) return;
                        const target = I.item(existing.id);
                        Object.assign(target, d, {
                            id: existing.id,
                            version: (target.version || 1) + 1,
                            updated_at: now,
                            updated_by: S().me().id,
                        });
                        saved = target;
                        S().audit('library.item_updated', d.name);
                    } else {
                        saved = Object.assign(d, {
                            id: S().next('item'),
                            version: 1,
                            usage: 0,
                            lastUsed: null,
                            created_by: S().me().id,
                            archived_at: null,
                            updated_at: now,
                            updated_by: S().me().id,
                        });
                        delete saved.sample;
                        S().state.savedItems.push(saved);
                        S().audit('library.item_created', d.name);
                    }
                    S().save();
                    dirty = false;
                    QF.toast(
                        existing
                            ? `${saved.name} saved (version ${saved.version}).`
                            : `${saved.name} saved. It now appears in the item search on quotations.`,
                    );
                    if (opts.onSaved) opts.onSaved(saved);
                    if (another && !existing) {
                        const keepCat = saved.category;
                        draft = newDraft({
                            category: keepCat,
                            itemType: saved.itemType,
                            unit: saved.unit,
                            tax: saved.tax,
                        });
                        const tpl = I.templateFor(keepCat);
                        if (tpl) I.applyTemplate(draft.specRows, tpl);
                        tab = 'basic';
                        render();
                        const n = body.querySelector('#ie-name');
                        if (n) n.focus();
                        return;
                    }
                    m.close();
                };

                const variant = async () => {
                    const d = collect();
                    const name = await QF.promptText({
                        title: 'Save as a variant',
                        message:
                            'A copy of this item with its specs and sub-products, under a new name. Change only what is different, such as the power.',
                        label: 'Name of the variant',
                        value: d.name + ' (variant)',
                        confirmText: 'Create variant',
                    });
                    if (!name) return;
                    d.name = name.replace(/\s+/g, ' ').trim();
                    d.code = '';
                    const errs = I.validate(d, null);
                    showErrors(errs);
                    if (errs.length) return;
                    finish(d);
                    const now = new Date().toISOString();
                    const v = Object.assign(d, {
                        id: S().next('item'),
                        version: 1,
                        usage: 0,
                        lastUsed: null,
                        created_by: S().me().id,
                        archived_at: null,
                        updated_at: now,
                        updated_by: S().me().id,
                        family: existing.family || existing.id,
                        isTemplate: false,
                        templateLabel: '',
                    });
                    delete v.sample;
                    S().state.savedItems.push(v);
                    S().audit('library.item_variant_created', v.name);
                    S().save();
                    QF.toast(
                        `Variant “${v.name}” created. It opens now so you can change what is different.`,
                    );
                    if (opts.onSaved) opts.onSaved(v);
                    dirty = false;
                    m.close();
                    setTimeout(
                        () =>
                            I.openEditor(
                                v,
                                Object.assign({}, opts, { tab: 'specs' }),
                            ),
                        60,
                    );
                };

                render();
                if (!existing)
                    setTimeout(() => {
                        const n = body.querySelector('#ie-name');
                        if (n) n.focus();
                    }, 40);
            },
            onClose: () => {
                if (dirty) QF.toast('The item was not saved.', 'info');
            },
        });
        return m;
    };

    /* ---------- On a quotation (add item.md section 7) ---------- */
    /** The quotation's own copy of the spec rows; std = the item's value, to show what changed. */
    I.lineSpecRows = (it) =>
        I.cleanRows(it.specRows).map((r) =>
            Object.assign({}, r, { std: r.value }),
        );
    I.lineIncluded = (it) =>
        (it.subItems || [])
            .filter((x) => x.role === 'included')
            .map((x) => {
                const info = I.subInfo(x);
                return {
                    uid: x.uid,
                    name: info.name,
                    perQty: Math.max(1, Math.floor(QF.num(x.qty)) || 1),
                    follows: x.follows !== false,
                    unit: info.unit,
                    label: x.label,
                    note: x.note || '',
                };
            })
            .filter((x) => x.name);
    I.lineOffers = (it) =>
        (it.subItems || [])
            .filter((x) => x.role === 'optional')
            .map((x) => {
                const info = I.subInfo(x);
                return {
                    uid: x.uid,
                    ref: x.ref ? QF.clone(x.ref) : null,
                    name: info.name,
                    perQty: Math.max(1, Math.floor(QF.num(x.qty)) || 1),
                    follows: x.follows !== false,
                    unit: info.unit,
                    label: x.label,
                    price: info.price,
                    tax: info.tax,
                    defaultOn: !!x.defaultOn,
                    note: x.note || '',
                    fixed: info.fixed,
                };
            })
            .filter((x) => x.name && !I.subInfo(x).missing);
    /** What a quotation line copies from a library item (decision A10: a snapshot, never a live link). */
    I.kitFields = (it) => ({
        specRows: I.lineSpecRows(it),
        included: I.lineIncluded(it),
        offers: I.lineOffers(it),
        itemVersion: it.version || 1,
        keepVersion: null,
        code: it.code || '',
        hsn: it.hsn || '',
        unit: it.unit && it.unit !== 'nos' ? it.unit : '',
        fixedPrice: !!it.fixedPrice,
        maxDiscount: it.fixedPrice
            ? Math.min(QF.num(it.maxDiscount), 25)
            : null,
        // Phase 3: the category groups lines for the comparison table; the datasheet prints only when ticked.
        category: it.category || '',
        datasheet: it.datasheet || null,
        datasheetOn: false,
    });
    const KIT_KEYS = [
        'specRows',
        'included',
        'offers',
        'itemVersion',
        'keepVersion',
        'code',
        'hsn',
        'fixedPrice',
        'maxDiscount',
        'offersPending',
        'category',
        'datasheet',
        'datasheetOn',
    ];
    /** A line that is no longer a library item drops its kit (and the caller drops its add-on lines). */
    I.clearKit = (line) => {
        KIT_KEYS.forEach((k) => {
            delete line[k];
        });
        return line;
    };
    I.hasKit = (line) =>
        !!(line && (line.specRows || line.included || line.offers));
    /** A chosen optional extra = a real priced line under its main line, numbered 1.1, 1.2… */
    I.offerLine = (main, offer) => {
        const line = baseOfferLine(main, offer);
        // An extra that is itself an item brings its own spec table, code and photo (one level: not its own sub-products).
        const it =
            offer.ref && offer.ref.kind === 'item'
                ? I.item(offer.ref.id)
                : null;
        if (it) {
            Object.assign(line, {
                specRows: I.lineSpecRows(it),
                specs: QF.clone(it.specs || {}),
                itemVersion: it.version || 1,
                code: it.code || '',
                hsn: it.hsn || '',
                category: it.category || '',
                image:
                    it.image && QF.Img && QF.Img.get(it.image)
                        ? it.image
                        : null,
                description: offer.note || it.description || '',
            });
        }
        return line;
    };
    const baseOfferLine = (main, offer) => ({
        uid: QF.uid('l'),
        type: offer.ref && offer.ref.kind === 'catalog' ? 'catalog' : 'custom',
        productId:
            offer.ref && offer.ref.kind === 'catalog' ? offer.ref.id : null,
        savedItemId:
            offer.ref && offer.ref.kind === 'item' ? offer.ref.id : null,
        name: offer.name,
        description: offer.note || '',
        specs: {},
        qty: I.kitQty(offer, main.qty),
        unit: offer.unit && offer.unit !== 'nos' ? offer.unit : '',
        price: offer.price || '',
        discount: 0,
        tax: offer.tax,
        nameEdited: true,
        image: null,
        parent: main.uid,
        offer: offer.uid,
        group: main.group || undefined,
    });
    /** Add-on lines of a main line, in order. */
    I.childrenOf = (lines, uid) => lines.filter((l) => l.parent === uid);
    /** Numbers as printed: 1, 1.1, 1.2, 2… An add-on takes its main line's number. Blank lines get none. */
    I.lineLabels = (lines, isUsed = (l) => true) => {
        const out = {};
        let n = 0;
        const sub = {};
        lines.forEach((l) => {
            if (l.parent && out[l.parent]) {
                sub[l.parent] = (sub[l.parent] || 0) + 1;
                out[l.uid] = `${out[l.parent]}.${sub[l.parent]}`;
            } else if (isUsed(l)) {
                n += 1;
                out[l.uid] = String(n);
            }
        });
        return out;
    };
    I.kitQty = (sub, mainQty) =>
        sub.follows
            ? sub.perQty * Math.max(1, Math.floor(QF.num(mainQty)) || 1)
            : sub.perQty;
    I.changedRows = (line) =>
        (line.specRows || []).filter(
            (r) =>
                r.std !== undefined &&
                String(r.value || '').trim() !== String(r.std || '').trim(),
        );
    I.includedText = (line) =>
        (line.included || [])
            .map(
                (x) =>
                    `${x.name} (${I.kitQty(x, line.qty)}${x.unit && !['nos', 'unit', 'pcs'].includes(x.unit) ? ' ' + x.unit : ''})`,
            )
            .join(', ');

    /**
     * The line's spec table, in a panel. Changes apply to this quotation only (decision A11).
     * opts: { title, readOnly, onApply(rows), onSaveToItem(rows) }
     */
    I.specPanel = (line, opts = {}) => {
        const rows = (line.specRows || []).map((r) => Object.assign({}, r));
        const changedCount = () =>
            rows.filter(
                (r) =>
                    r.std !== undefined &&
                    String(r.value || '').trim() !== String(r.std || '').trim(),
            ).length;
        const ro = !!opts.readOnly;
        const roTable = () => {
            const list = rows.filter((r) => String(r.name || '').trim());
            if (!list.length)
                return '<div class="empty">No specs on this line.</div>';
            return `<table class="table spec-mini"><thead><tr><th>Section</th><th>Parameter</th><th>Value</th><th>Print</th></tr></thead><tbody>${list
                .map((r, i) => {
                    const ch =
                        r.std !== undefined &&
                        String(r.value || '').trim() !==
                            String(r.std || '').trim();
                    return `<tr class="${ch ? 'changed' : ''}"><td class="muted small">${esc(I.sectionOf(list, i) !== I.sectionOf(list, i - 1) || i === 0 ? I.sectionOf(list, i) : '')}</td><td>${esc(r.name)}</td><td>${ch ? `<span class="spec-changed" title="Standard: ${esc(I.valueText({ value: r.std, unit: r.unit }) || 'empty')}">●</span> ` : ''}${esc(I.valueText(r)) || '<span class="muted">—</span>'}${ch ? `<div class="small muted">Standard: ${esc(I.valueText({ value: r.std, unit: r.unit }) || 'empty')}</div>` : ''}</td><td>${r.print === false ? 'No' : 'Yes'}</td></tr>`;
                })
                .join('')}</tbody></table>`;
        };
        const m = QF.modal({
            title: opts.title || 'Technical specs',
            description: ro
                ? 'Read-only. Values marked ● differ from the item’s standard value.'
                : 'Changes apply to this quotation only; the saved item stays as it is. Untick Print to keep a row off the quotation.',
            size: 'lg',
            body: `<div id="sp-sum" class="small muted" style="margin-bottom:8px"></div><div id="sp-grid"></div>`,
            footer: ro
                ? '<button class="btn btn-primary" data-close>Close</button>'
                : `<button class="btn btn-ghost" data-act="reset-all">${QF.icon('refresh')} Reset all to standard</button>
                ${opts.onSaveToItem ? `<button class="btn btn-outline" data-act="to-item" title="Write these values back to the saved item, for every new quotation">${QF.icon('star')} Save to item</button>` : ''}
                <button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-act="apply">${QF.icon('check')} Apply to this quotation</button>`,
            onMount: (el) => {
                const sum = () => {
                    const n = changedCount();
                    el.querySelector('#sp-sum').innerHTML = n
                        ? `<span class="spec-changed">●</span> ${n} value${n === 1 ? '' : 's'} changed from the standard. The approver sees this.`
                        : 'All values are the item’s standard values.';
                };
                let g = null;
                if (ro) el.querySelector('#sp-grid').innerHTML = roTable();
                else
                    g = I.grid(el.querySelector('#sp-grid'), rows, {
                        mode: 'line',
                        onChange: sum,
                    });
                sum();
                el.addEventListener('click', async (e) => {
                    const b = e.target.closest('[data-act]');
                    if (!b) return;
                    if (b.dataset.act === 'reset-all') {
                        rows.forEach((r) => {
                            if (r.std !== undefined) r.value = r.std;
                        });
                        g.render();
                        sum();
                    }
                    // cleanRows keeps each row's std (the item's value), so changed markers survive.
                    if (b.dataset.act === 'apply') {
                        m.close();
                        opts.onApply(I.cleanRows(rows));
                    }
                    if (b.dataset.act === 'to-item') {
                        const ok = await QF.confirm({
                            title: 'Save these specs to the item?',
                            message:
                                'New quotations will start with these values. Quotations already made keep their copy, and open drafts will offer “Update this line”.',
                            confirmText: 'Save to item',
                        });
                        if (!ok) return;
                        const clean = I.cleanRows(rows);
                        m.close();
                        opts.onSaveToItem(clean);
                    }
                });
            },
        });
        return m;
    };
})(window.QF);
