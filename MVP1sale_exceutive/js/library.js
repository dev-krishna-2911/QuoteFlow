/*
 * Library logic from plan sections 7.3, 7.4 and 10: ranked suggestions,
 * usage recording, quick paste parsing, totals and quotation checks.
 * No AI: plain matching on saved text and keywords.
 */
(function (QF) {
    'use strict';
    const S = QF.S;
    const L = {};
    QF.L = L;

    /** 2 = starts with, 1 = contains, 0 = no match. Checks the text and every keyword. */
    const matchScore = (q, text, keywords = []) => {
        const nq = QF.norm(q);
        if (!nq) return { score: 1, via: '' };
        const nt = QF.norm(text);
        const words = nt.split(/[\s,/-]+/);
        if (nt.startsWith(nq) || words.some((w) => w.startsWith(nq)))
            return { score: 2, via: '' };
        for (const k of keywords) {
            const nk = QF.norm(k);
            if (nk === nq || nk.startsWith(nq)) return { score: 2, via: k };
        }
        if (nt.includes(nq)) return { score: 1, via: '' };
        for (const k of keywords)
            if (QF.norm(k).includes(nq)) return { score: 1, via: k };
        // Several words in any order: "steel bottle" finds "Steel water bottle 1 L".
        const qw = nq.split(/\s+/).filter(Boolean);
        if (qw.length > 1) {
            const all = words.concat(
                ...keywords.map((k) => QF.norm(k).split(/[\s,/-]+/)),
            );
            if (qw.every((w) => all.some((x) => x.startsWith(w))))
                return { score: 1, via: '' };
        }
        return { score: 0, via: '' };
    };
    L.matchScore = matchScore;

    const timeOf = (iso) => (iso ? new Date(iso).getTime() : 0);

    L.searchFields = (q, excludeIds = []) =>
        S.activeFields()
            .filter((f) => !excludeIds.includes(f.id))
            .map((f) => ({ f, m: matchScore(q, f.name, f.keywords) }))
            .filter((x) => x.m.score > 0)
            .sort(
                (a, b) =>
                    b.m.score - a.m.score ||
                    b.f.usage - a.f.usage ||
                    timeOf(b.f.lastUsed) - timeOf(a.f.lastUsed),
            )
            .slice(0, 10);

    L.linkCount = (a, b) => {
        const key = Math.min(a, b) + '|' + Math.max(a, b);
        return S.state.valueLinks[key] || 0;
    };

    /**
     * Ranked values for one field. withValueIds are values already chosen on the
     * same line; values used together with them before rank higher.
     */
    L.searchValues = (
        fieldId,
        q,
        withValueIds = [],
        userId = S.state.salesUserId,
    ) => {
        const last = (S.state.lastChoice[userId] || {})[fieldId];
        return S.fieldValues(fieldId)
            .map((v) => {
                const m = matchScore(q, v.value, v.keywords);
                const linked = withValueIds.reduce(
                    (sum, id) => sum + L.linkCount(v.id, id),
                    0,
                );
                return { v, m, linked, last: v.id === last };
            })
            .filter((x) => x.m.score > 0)
            .sort(
                (a, b) =>
                    b.m.score - a.m.score ||
                    b.linked - a.linked ||
                    b.last - a.last ||
                    b.v.usage - a.v.usage ||
                    timeOf(b.v.lastUsed) - timeOf(a.v.lastUsed),
            )
            .slice(0, 10);
    };

    L.findValue = (fieldId, text) => {
        const n = QF.norm(text);
        return (
            S.fieldValues(fieldId, true).find((v) => QF.norm(v.value) === n) ||
            null
        );
    };

    /** Adds a value, or returns the existing one ("Mild Steel" == "mild steel"). Restores it if archived. */
    L.addValue = (fieldId, text, keywords = []) => {
        const field = S.field(fieldId);
        const clean = String(text || '')
            .replace(/\s+/g, ' ')
            .trim();
        if (!clean) return { error: 'Type a value first.' };
        if (field.type === 'number' && !/^\d+(\.\d+)?$/.test(clean))
            return { error: `${field.name} accepts numbers only.` };
        const existing = L.findValue(fieldId, clean);
        if (existing) {
            if (existing.archived_at) existing.archived_at = null;
            return { value: existing, existed: true };
        }
        const v = {
            id: S.next('value'),
            fieldId: field.id,
            value: clean,
            keywords: keywords.filter(Boolean),
            usage: 0,
            lastUsed: null,
            archived_at: null,
            created_by: S.me().id,
        };
        S.state.values.push(v);
        S.audit('library.value_created', `${field.name}: ${clean}`);
        S.save();
        return { value: v, existed: false };
    };

    L.addField = ({ name, type, unit, keywords }) => {
        const clean = String(name || '')
            .replace(/\s+/g, ' ')
            .trim();
        if (!clean) return { error: 'Field name is required.' };
        if (S.activeFields().some((f) => QF.norm(f.name) === QF.norm(clean)))
            return { error: `A field called "${clean}" already exists.` };
        if (!['dropdown', 'number', 'text'].includes(type))
            return { error: 'Choose a field type.' };
        const f = {
            id: S.next('field'),
            name: clean,
            type,
            unit: type === 'number' ? String(unit || '').trim() : '',
            keywords: (keywords || []).filter(Boolean).slice(0, 20),
            usage: 0,
            lastUsed: null,
            created_by: S.me().id,
            archived_at: null,
        };
        S.state.fields.push(f);
        S.audit('library.field_created', clean);
        S.save();
        return { field: f };
    };

    L.parseKeywords = (text) =>
        String(text || '')
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
            .slice(0, 20)
            .map((k) => k.slice(0, 40));

    /** Called when a value is picked on a line: use count, last used, last choice, linked pairs. */
    L.recordPick = (valueId, otherValueIds = []) => {
        const v = S.value(valueId);
        if (!v) return;
        const now = new Date().toISOString();
        v.usage += 1;
        v.lastUsed = now;
        const f = S.field(v.fieldId);
        if (f) {
            f.usage += 1;
            f.lastUsed = now;
        }
        const uid = S.state.salesUserId;
        S.state.lastChoice[uid] = S.state.lastChoice[uid] || {};
        S.state.lastChoice[uid][v.fieldId] = v.id;
        otherValueIds
            .filter((id) => id && id !== v.id)
            .forEach((id) => {
                const key = Math.min(id, v.id) + '|' + Math.max(id, v.id);
                S.state.valueLinks[key] = (S.state.valueLinks[key] || 0) + 1;
            });
        S.save();
    };

    /** Saved items, templates and catalog products for the line search box. */
    L.searchItems = (q) => {
        const I = QF.Items;
        const sq =
            I && I.parseSpecQuery
                ? I.parseSpecQuery(q)
                : { filters: [], rest: q };
        if (sq.filters.length) {
            const hits = S.state.savedItems
                .filter(
                    (i) =>
                        !i.archived_at &&
                        sq.filters.every((f) => I.specFilterOk(i, f)),
                )
                .map((i) => ({
                    i,
                    m: sq.rest
                        ? matchScore(
                              sq.rest,
                              (i.isTemplate ? i.templateLabel + ' ' : '') +
                                  i.name,
                              [i.code, i.category]
                                  .concat(i.keywords || [])
                                  .filter(Boolean),
                          )
                        : { score: 2, via: '' },
                }))
                .filter((x) => x.m.score > 0)
                .sort(
                    (a, b) =>
                        b.m.score - a.m.score ||
                        b.i.usage - a.i.usage ||
                        timeOf(b.i.lastUsed) - timeOf(a.i.lastUsed),
                )
                .slice(0, 8);
            return { saved: hits, catalog: [], filters: sq.filters };
        }
        const saved = S.state.savedItems
            .filter((i) => !i.archived_at)
            .map((i) => ({
                i,
                // Also found by model / code, category, keywords and any spec value ("6 kW", "Raycus").
                m: matchScore(
                    q,
                    (i.isTemplate ? i.templateLabel + ' ' : '') + i.name,
                    Object.values(i.specs || {})
                        .flatMap((id) => {
                            const v = S.value(id);
                            return v ? [v.value, ...v.keywords] : [];
                        })
                        .concat(
                            [i.code, i.category],
                            i.keywords || [],
                            (i.specRows || []).map((r) =>
                                [r.value, r.unit].filter(Boolean).join(' '),
                            ),
                        )
                        .filter(Boolean),
                ),
            }))
            .filter((x) => x.m.score > 0)
            .sort(
                (a, b) =>
                    b.m.score - a.m.score ||
                    b.i.usage - a.i.usage ||
                    timeOf(b.i.lastUsed) - timeOf(a.i.lastUsed),
            )
            .slice(0, 8);
        const catalog = S.state.catalog
            .map((p) => ({ p, m: matchScore(q, p.name + ' ' + p.sku) }))
            .filter((x) => x.m.score > 0)
            .sort((a, b) => b.m.score - a.m.score)
            .slice(0, 5);
        return { saved, catalog, filters: [] };
    };

    /** "Laser cutting machine, 5 kW, Mild steel, up to 5 mm" from the chosen values. */
    L.composeName = (specs) => {
        const parts = [];
        S.state.fields.forEach((f) => {
            const vid = specs[f.id];
            if (!vid) return;
            const v = S.value(vid);
            if (!v) return;
            if (f.unit === 'mm' && /thick/i.test(f.name))
                parts.push(`up to ${v.value} mm`);
            else parts.push(f.unit ? `${v.value} ${f.unit}` : v.value);
        });
        return parts.join(', ');
    };

    /* ---------- Quick paste (plan 7.4) ---------- */
    L.parseQuickPaste = (text) => {
        const raw = String(text || '').slice(0, 1000);
        // Keep decimal points ("2.5 kw") but drop full stops ("mild steel.").
        const n = QF.norm(raw)
            .replace(/[^\p{L}\p{N}.\s]/gu, ' ')
            .replace(/\.(?!\d)/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        const results = {};
        const add = (fieldId, payload) => {
            if (!results[fieldId]) results[fieldId] = payload;
        };

        // 1. Numbers next to a unit: "5kw", "5 kw", "5mm", "10 mm".
        const unitRe = /(\d+(?:\.\d+)?)\s*([a-z]{1,3})\b/g;
        let m;
        while ((m = unitRe.exec(n))) {
            const [whole, number, unit] = m;
            const field = S.activeFields().find(
                (f) => f.type === 'number' && QF.norm(f.unit) === unit,
            );
            if (!field) continue;
            const existing = S.fieldValues(field.id).find(
                (v) => QF.num(v.value, NaN) === QF.num(number, NaN),
            );
            add(
                field.id,
                existing
                    ? { valueId: existing.id, matched: whole }
                    : { newValue: number, matched: whole },
            );
        }

        // 2. Word groups (longest first) against value text and keywords.
        const words = n.split(' ').filter(Boolean);
        const grams = [];
        for (let size = 3; size >= 1; size--) {
            for (let i = 0; i + size <= words.length; i++)
                grams.push({
                    text: words.slice(i, i + size).join(' '),
                    from: i,
                    size,
                });
        }
        // An exact phrase match claims its words, so "carbon steel" (Material) is not also read as the "Carbon" model.
        const claimed = new Set();
        S.activeFields()
            .filter((f) => f.type !== 'number')
            .forEach((field) => {
                if (results[field.id]) return;
                const values = S.fieldValues(field.id);
                for (const gram of grams) {
                    const g = gram.text;
                    if (g.length < 2 || /^\d+$/.test(g)) continue;
                    let overlaps = false;
                    for (let i = gram.from; i < gram.from + gram.size; i++)
                        if (claimed.has(i)) overlaps = true;
                    if (overlaps) continue;
                    let exact = false;
                    const hit = values.find((v) => {
                        const nv = QF.norm(v.value);
                        // "cuts" / "cutters" also match "cut" / "cutter".
                        const forms =
                            g.length > 3 && /[a-z]s$/.test(g)
                                ? [g, g.slice(0, -1)]
                                : [g];
                        if (
                            forms.some(
                                (x) =>
                                    nv === x ||
                                    v.keywords.some((k) => QF.norm(k) === x),
                            )
                        ) {
                            exact = true;
                            return true;
                        }
                        return (
                            gram.size > 1 &&
                            g.length >= 4 &&
                            nv.startsWith(g + ' ')
                        );
                    });
                    if (hit) {
                        add(field.id, { valueId: hit.id, matched: g });
                        if (exact && gram.size > 1)
                            for (
                                let i = gram.from;
                                i < gram.from + gram.size;
                                i++
                            )
                                claimed.add(i);
                        break;
                    }
                }
            });

        return Object.keys(results).map((fid) =>
            Object.assign({ fieldId: Number(fid) }, results[fid]),
        );
    };

    /* ---------- Less typing: price memory, frequent items, whole-message fill ---------- */

    const MODEL_FIELD = () =>
        S.state.fields.find(
            (f) => QF.norm(f.name) === 'model' && !f.archived_at,
        );

    /** Same product? Same saved item, or same Model value, or same catalog product. */
    const sameProduct = (a, b) =>
        (a.savedItemId && a.savedItemId === b.savedItemId) ||
        (a.productId && a.productId === b.productId) ||
        (() => {
            const mf = MODEL_FIELD();
            return !!(
                mf &&
                a.specs &&
                b.specs &&
                a.specs[mf.id] &&
                a.specs[mf.id] === b.specs[mf.id]
            );
        })();

    /**
     * Prices this product was quoted at before, newest first. Returns the latest
     * for this customer and the latest overall, so the salesman does not retype them.
     */
    L.priceHistory = (line, customerId = null) => {
        if (
            !line ||
            (!line.savedItemId &&
                !line.productId &&
                !Object.keys(line.specs || {}).length)
        )
            return { forCustomer: null, latest: null };
        const hits = [];
        S.quotations().forEach((q) => {
            (q.lines || []).forEach((l) => {
                if (
                    l.uid === line.uid ||
                    !(QF.num(l.price) > 0) ||
                    !sameProduct(l, line)
                )
                    return;
                hits.push({
                    price: QF.num(l.price),
                    discount: QF.num(l.discount),
                    at: q.updated_at || q.created_at,
                    number: S.displayNumber(q),
                    customerId: q.customerId,
                    customer: q.customer.company || q.customer.name,
                    status: q.status,
                });
            });
        });
        hits.sort((a, b) => timeOf(b.at) - timeOf(a.at));
        return {
            forCustomer: customerId
                ? hits.find((h) => h.customerId === customerId) || null
                : null,
            latest: hits[0] || null,
        };
    };

    /** Saved items the salesman uses most, plus recently used ones, for one-click adding. */
    L.frequentItems = (limit = 8) =>
        S.state.savedItems
            .filter((i) => !i.archived_at)
            .sort(
                (a, b) =>
                    b.usage - a.usage ||
                    timeOf(b.lastUsed) - timeOf(a.lastUsed),
            )
            .slice(0, limit);

    /**
     * Reads a pasted customer message (WhatsApp, email, phone notes) and returns
     * the customer it mentions and one proposed line per product it asks for.
     */
    L.parseMessage = (text) => {
        const raw = String(text || '').slice(0, 4000);
        const out = { customer: null, phone: '', email: '', lines: [] };

        const email = raw.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
        if (email) out.email = email[0];
        const phones = raw.match(/\+?\d[\d\s-]{8,16}\d/g) || [];
        const phone = phones
            .map((p) => p.trim())
            .find(
                (p) => QF.digits(p).length >= 10 && QF.digits(p).length <= 13,
            );
        if (phone) out.phone = phone;

        // Saved customer: by phone, then email, then company or name written in the message.
        const n = QF.norm(raw);
        out.customer =
            (phone && S.customerByPhone(phone)) ||
            (out.email &&
                S.activeCustomers().find(
                    (c) => c.email && QF.norm(c.email) === QF.norm(out.email),
                )) ||
            S.activeCustomers().find(
                (c) =>
                    (c.company &&
                        QF.norm(c.company).length >= 4 &&
                        n.includes(QF.norm(c.company))) ||
                    (QF.norm(c.name).length >= 5 &&
                        n.includes(QF.norm(c.name))),
            ) ||
            null;

        // One segment per line, bullet, ";" or " and also ".
        const segments = raw
            .replace(/[•·▪]/g, '\n')
            .split(/\n|;|\band also\b|\balso need\b|\bplus\b/i)
            .map((s) => s.trim())
            .filter((s) => s.length >= 3);
        const mf = MODEL_FIELD();
        const typeField = S.state.fields.find(
            (f) => QF.norm(f.name) === 'machine type',
        );
        const productIds = [mf && mf.id, typeField && typeField.id].filter(
            Boolean,
        );
        const numQtyMatch = (s) =>
            s.match(/(?:qty|quantity)\s*[:=-]?\s*(\d{1,5})/i) ||
            s.match(
                /\b(\d{1,4})\s*(?:nos?|pcs|pieces|units?|sets?|machines?|days?|years?|kits?)\b/i,
            ) ||
            s.match(/^\s*(\d{1,4})\s*(?:x|×)\s/i) ||
            s.match(
                /^[\s\-*•]*(\d{1,3})\s+(?!(?:kw|mm|w|kg|m|cm|mtr|meter)\b)(?=[a-z])/i,
            );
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
        const qtyMatch = (s) =>
            numQtyMatch(s) ||
            s.match(
                /^[\s\-*•]*(?:(?:we|i)\s+need\s+|need\s+)?(one|two|three|four|five|six|seven|eight|nine|ten)\b/i,
            );
        const qtyOf = (s) => {
            const m = qtyMatch(s);
            if (!m) return 1;
            const v = WORD_NUM[String(m[1]).toLowerCase()] || Number(m[1]);
            return Math.max(1, v || 1);
        };
        // Catalog products are found by a distinctive word of their name, or their SKU.
        const GENERIC = new Set([
            'machine',
            'laser',
            'unit',
            'with',
            'annual',
            'industrial',
            'per',
            'day',
            'pcs',
            'and',
        ]);
        const GENERIC_SKU = new Set(['svc', 'kit', 'set']);
        const catalogHits = (seg) => {
            const words = new Set(
                QF.norm(seg)
                    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
                    .split(/\s+/),
            );
            return S.state.catalog.filter(
                (p) =>
                    words.has(QF.norm(p.sku)) ||
                    QF.norm(p.sku)
                        .split('-')
                        .some(
                            (w) =>
                                w.length >= 3 &&
                                !/^\d+$/.test(w) &&
                                !GENERIC_SKU.has(w) &&
                                words.has(w),
                        ) ||
                    QF.norm(p.name)
                        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
                        .split(/\s+/)
                        .some(
                            (w) =>
                                w.length >= 5 &&
                                !GENERIC.has(w) &&
                                words.has(w),
                        ),
            );
        };
        segments.forEach((seg) => {
            const found = L.parseQuickPaste(seg);
            const isMachine = found.some(
                (r) => productIds.includes(r.fieldId) && r.valueId,
            );
            const extras = catalogHits(seg);
            // Catalog extras next to a machine get qty 1; on their own line they take the line's quantity.
            const pushCatalog = () =>
                extras.forEach((p) => {
                    if (
                        out.lines.some(
                            (l) => l.product && l.product.id === p.id,
                        )
                    )
                        return;
                    out.lines.push({
                        text: seg,
                        specs: {},
                        newValues: [],
                        qty: isMachine || extras.length > 1 ? 1 : qtyOf(seg),
                        qtyGiven:
                            !isMachine &&
                            extras.length === 1 &&
                            !!qtyMatch(seg),
                        item: null,
                        product: p,
                    });
                });
            if (!isMachine) {
                pushCatalog();
                return;
            }
            const specs = {};
            const newValues = [];
            found.forEach((r) => {
                if (r.valueId) specs[r.fieldId] = r.valueId;
                else newValues.push(r);
            });
            const model = mf ? specs[mf.id] : null;
            const item = model
                ? S.state.savedItems.find(
                      (i) => !i.archived_at && i.specs[mf.id] === model,
                  )
                : null;
            out.lines.push({
                text: seg,
                specs,
                newValues,
                qty: qtyOf(seg),
                qtyGiven: !!qtyMatch(seg),
                item,
            });
            pushCatalog();
        });
        // A single requirement written as one sentence with only specs (no product word).
        if (!out.lines.length) {
            const found = L.parseQuickPaste(raw);
            if (found.some((r) => r.valueId)) {
                const specs = {};
                const newValues = [];
                found.forEach((r) => {
                    if (r.valueId) specs[r.fieldId] = r.valueId;
                    else newValues.push(r);
                });
                out.lines.push({
                    text: raw.trim().slice(0, 120),
                    specs,
                    newValues,
                    qty: qtyOf(raw),
                    qtyGiven: !!qtyMatch(raw),
                    item: null,
                });
            }
        }
        return out;
    };

    /**
     * Compares what the customer asked for (q.requirement) with the item lines.
     * Each point is 'ok' (on the quotation), 'check' (on it, but qty or a spec differs)
     * or 'missing'. Lines nobody asked for are listed as extras. Nothing is printed.
     */
    L.requirementCheck = (q) => {
        const text = String(q.requirement || '').trim();
        if (!text) return null;
        const parsed = L.parseMessage(text);
        const used = q.lines.filter(L.isLineUsed);
        const mf = MODEL_FIELD();
        const tf = S.state.fields.find(
            (f) => QF.norm(f.name) === 'machine type',
        );
        const taken = new Set();
        const seen = new Set();
        const nos = QF.Items ? QF.Items.lineLabels(q.lines) : {};
        const specLabel = (fid, vid) => {
            const f = S.field(fid);
            const v = S.value(vid);
            return v ? v.value + (f && f.unit ? ' ' + f.unit : '') : '—';
        };
        const points = parsed.lines.map((p) => {
            const want = Object.assign({}, p.item ? p.item.specs : {}, p.specs);
            const model = mf ? want[mf.id] : null;
            const type = tf ? want[tf.id] : null;
            const free = used.filter((l) => !taken.has(l.uid));
            const line =
                (p.product && free.find((l) => l.productId === p.product.id)) ||
                (model &&
                    free.find((l) => l.specs && l.specs[mf.id] === model)) ||
                (p.item && free.find((l) => l.savedItemId === p.item.id)) ||
                (!model &&
                    !p.product &&
                    type &&
                    free.find((l) => l.specs && l.specs[tf.id] === type)) ||
                null;
            const issues = [];
            const notes = [];
            if (line) {
                taken.add(line.uid);
                if (p.qtyGiven && Math.floor(QF.num(line.qty)) !== p.qty)
                    issues.push(
                        `Qty: asked ${p.qty}, quoted ${Math.floor(QF.num(line.qty))}`,
                    );
                // add item.md 8.7: read the line's spec table too; "up to 10 mm" is covered by 20 mm; 5 kW is not 3 kW.
                const compare = (fid, asked) => {
                    if (QF.Items && QF.Items.compareAsked) {
                        const r = QF.Items.compareAsked(
                            line,
                            Number(fid),
                            asked,
                        );
                        if (r.issue) issues.push(r.issue);
                        if (r.note) notes.push(r.note);
                        return;
                    }
                    const have = line.specs ? line.specs[fid] : null;
                    const f = S.field(fid);
                    const label = asked.valueId
                        ? specLabel(fid, asked.valueId)
                        : asked.text + (f && f.unit ? ' ' + f.unit : '');
                    if (!have)
                        issues.push(
                            `${f ? f.name : 'Field'}: asked ${label}, not on the line`,
                        );
                    else if (have !== asked.valueId)
                        issues.push(
                            `${f ? f.name : 'Field'}: asked ${label}, quoted ${specLabel(fid, have)}`,
                        );
                };
                Object.entries(p.specs).forEach(([fid, vid]) => {
                    if (
                        (mf && Number(fid) === mf.id) ||
                        (tf && Number(fid) === tf.id)
                    )
                        return;
                    compare(fid, { valueId: vid });
                });
                p.newValues.forEach((nv) =>
                    compare(nv.fieldId, { text: nv.newValue }),
                );
            }
            // Drop bullets and list numbers ("- ", "1. ") but keep quantities ("2 nos").
            // A second point from the same sentence is named by its product instead.
            const words =
                p.text
                    .replace(/^[\s\-*•]+/, '')
                    .replace(/^\d{1,2}[.)]\s+/, '')
                    .trim() || p.text;
            const label =
                seen.has(p.text) && p.product ? p.product.name : words;
            seen.add(p.text);
            return {
                point: p,
                label,
                line,
                index: line ? nos[line.uid] || q.lines.indexOf(line) + 1 : null,
                issues,
                notes,
                status: !line ? 'missing' : issues.length ? 'check' : 'ok',
            };
        });
        // Optional extras chosen with an item are part of it, not "not asked for".
        const extras = used
            .filter(
                (l) => !taken.has(l.uid) && !(l.parent && taken.has(l.parent)),
            )
            .map((l) => ({
                line: l,
                index: nos[l.uid] || q.lines.indexOf(l) + 1,
            }));
        return {
            points,
            extras,
            done: points.filter((x) => x.status === 'ok').length,
        };
    };

    /* ---------- Totals (preview of what the server recomputes) ---------- */
    // A free line (any item, service or part) counts from the moment it is added, so its name is asked for.
    L.isLineUsed = (line) =>
        !!(
            line.free ||
            String(line.name || '').trim() ||
            Object.keys(line.specs || {}).length ||
            QF.num(line.price) > 0 ||
            line.productId
        );

    L.lineMaxDiscount = (line) => {
        // A fixed-price library item follows catalog rules (add item.md, decision A8).
        if (line.fixedPrice && line.type !== 'catalog')
            return Math.min(QF.num(line.maxDiscount), 25);
        if (line.type !== 'catalog') return 100;
        const p = S.state.catalog.find((x) => x.id === line.productId);
        return p ? Math.min(p.maxDiscount, 25) : 0;
    };

    L.calc = (q) => {
        let subtotal = 0,
            discount = 0,
            tax = 0;
        const lines = q.lines.filter(L.isLineUsed).map((line) => {
            const qty = Math.max(0, Math.floor(QF.num(line.qty)));
            const price = Math.max(0, QF.num(line.price));
            const discPct = Math.min(
                Math.max(0, QF.num(line.discount)),
                L.lineMaxDiscount(line),
            );
            const taxPct = Math.min(Math.max(0, QF.num(line.tax)), 100);
            const sub = qty * price;
            const disc = (sub * discPct) / 100;
            const lineTax = ((sub - disc) * taxPct) / 100;
            subtotal += sub;
            discount += disc;
            tax += lineTax;
            return Object.assign({}, line, {
                qty,
                price,
                discount: discPct,
                tax: taxPct,
                lineSub: sub,
                lineDisc: disc,
                lineTax,
                lineTotal: sub - disc + lineTax,
            });
        });
        let chargesTotal = 0,
            chargesTax = 0;
        const charges = (q.charges || [])
            .filter((c) => String(c.name || '').trim() || QF.num(c.amount) > 0)
            .map((c) => {
                const amount = Math.max(0, QF.num(c.amount));
                const cTax = c.taxable
                    ? (amount * Math.min(Math.max(0, QF.num(c.rate)), 100)) /
                      100
                    : 0;
                chargesTotal += amount;
                chargesTax += cTax;
                return Object.assign({}, c, { amount, cTax });
            });
        const round = (v) => Math.round(v * 100) / 100;
        return {
            lines,
            charges,
            subtotal: round(subtotal),
            discount: round(discount),
            tax: round(tax),
            chargesTotal: round(chargesTotal),
            chargesTax: round(chargesTax),
            total: round(subtotal - discount + tax + chargesTotal + chargesTax),
        };
    };

    /* ---------- Checks (plan 10 and PDF 8.7) ---------- */
    L.canAutosave = (q) =>
        !!(
            String(q.customer.name || '').trim() &&
            QF.validPhone(q.customer.phone) &&
            q.lines.some(L.isLineUsed)
        );

    L.checks = (q) => {
        const blocking = [];
        const warnings = [];
        const c = q.customer;
        if (!String(c.name || '').trim())
            blocking.push({
                text: 'Customer name is required.',
                target: 'customer.name',
            });
        if (!String(c.phone || '').trim())
            blocking.push({
                text: 'Customer phone is required.',
                target: 'customer.phone',
            });
        else if (!QF.validPhone(c.phone))
            blocking.push({
                text: 'Customer phone must have 7 to 15 digits.',
                target: 'customer.phone',
            });
        if (String(c.email || '').trim() && !QF.validEmail(c.email))
            blocking.push({
                text: 'Customer email is not a valid address.',
                target: 'customer.email',
            });

        const used = q.lines.filter(L.isLineUsed);
        if (!used.length)
            blocking.push({
                text: 'Add at least one item line.',
                target: 'items',
            });
        const nos = QF.Items ? QF.Items.lineLabels(q.lines) : {};
        q.lines.forEach((line, i) => {
            if (!L.isLineUsed(line)) return;
            const label = `Item ${nos[line.uid] || i + 1}`;
            if (!String(line.name || '').trim())
                blocking.push({
                    text: `${label}: name is required.`,
                    target: `line:${line.uid}:name`,
                });
            if (!(Math.floor(QF.num(line.qty)) >= 1))
                blocking.push({
                    text: `${label}: quantity must be 1 or more.`,
                    target: `line:${line.uid}:qty`,
                });
            if (!(QF.num(line.price) > 0))
                blocking.push({
                    text: `${label}: price must be above zero.`,
                    target: `line:${line.uid}:price`,
                });
            if (
                (line.type === 'catalog' || line.fixedPrice) &&
                QF.num(line.discount) > L.lineMaxDiscount(line)
            )
                blocking.push({
                    text: `${label}: ${line.type === 'catalog' ? 'catalog' : 'fixed-price'} discount is limited to ${L.lineMaxDiscount(line)}%.`,
                    target: `line:${line.uid}:discount`,
                });
            if (QF.num(line.discount) === 100)
                warnings.push({ text: `${label}: the discount is 100%.` });
            // Technical specs (add item.md 8.12): never blocking; the approver sees changed values.
            const specRows = (line.specRows || []).filter(
                (r) => String(r.name || '').trim() && r.print !== false,
            );
            const empty = specRows
                .filter((r) => !String(r.value || '').trim())
                .map((r) => r.name);
            if (empty.length)
                warnings.push({
                    text: `${label}: ${empty.length} spec value${empty.length === 1 ? ' is' : 's are'} empty (${empty.slice(0, 3).join(', ')}${empty.length > 3 ? '…' : ''}). Fill or untick Print in Specs.`,
                });
            const changed = QF.Items ? QF.Items.changedRows(line).length : 0;
            if (changed)
                warnings.push({
                    text: `${label}: ${changed} spec value${changed === 1 ? ' differs' : 's differ'} from the item’s standard.`,
                });
            const it =
                line.savedItemId && QF.Items
                    ? QF.Items.item(line.savedItemId)
                    : null;
            if (
                it &&
                !it.archived_at &&
                line.itemVersion &&
                (it.version || 1) > line.itemVersion &&
                line.keepVersion !== it.version &&
                q.status === 'draft'
            ) {
                warnings.push({
                    text: `${label}: ${it.name} was updated in Items. Use “Update this line” or “Keep as is”.`,
                });
            }
        });

        const signatures = used.map((l) =>
            JSON.stringify([
                QF.norm(l.name),
                l.specs,
                QF.num(l.price),
                Math.floor(QF.num(l.qty)),
            ]),
        );
        if (new Set(signatures).size < signatures.length)
            warnings.push({ text: 'Some item lines look identical.' });
        const missing = S.profileMissing(q.profile);
        if (missing.length)
            warnings.push({
                text: `Your profile is missing ${missing.join(', ')}, so the header may print blank.`,
            });
        if (!String(c.email || '').trim())
            warnings.push({
                text: 'No customer email. It is needed to send the quotation.',
            });
        if (
            q.layout &&
            q.layout.word &&
            QF.Word &&
            QF.Design.file(q.layout.word.fileId) &&
            QF.Word.needsHelp(q.layout.word.fileId)
        ) {
            warnings.push({
                text: `The Word layout “${q.layout.title}” fills nothing in yet. Use Auto-fill my Word file at the top, or add markers in Word.`,
            });
        }
        if (
            q.layout &&
            q.layout.word &&
            QF.Design &&
            !QF.Design.file(q.layout.word.fileId)
        ) {
            warnings.push({
                text: `The Word template of “${q.layout.title}” is missing in this browser. Upload it again in Manage Quotation → Layouts.`,
            });
        }
        if (
            q.layout &&
            q.layout.design &&
            QF.Design &&
            !QF.Design.file(q.layout.design.fileId)
        ) {
            warnings.push({
                text: `The design file of “${q.layout.title}” is missing in this browser, so the quotation prints on plain pages. Upload it again in Manage Quotation → Layouts.`,
            });
        }
        // Pictures: never blocking, only a heads-up, and none when every picture is hidden.
        if (QF.Img && !q.hideImages) {
            const photoLines = q.lines.filter(
                (l) => L.isLineUsed(l) && QF.Img.get(l.image),
            );
            q.lines.forEach((l, i) => {
                if (L.isLineUsed(l) && QF.Img.isLow(l.image))
                    warnings.push({
                        text: `Item ${i + 1}: the photo is small and may look blurry when printed.`,
                    });
            });
            const pics = (q.images || []).filter((x) => QF.Img.get(x.image));
            pics.forEach((x, i) => {
                if (QF.Img.isLow(x.image))
                    warnings.push({
                        text: `Image ${i + 1} is small and may look blurry when printed.`,
                    });
            });
            if (
                q.layout &&
                q.layout.word &&
                QF.Word &&
                QF.Design &&
                QF.Design.file(q.layout.word.fileId)
            ) {
                const a = QF.Word.analyse(QF.Design.file(q.layout.word.fileId));
                if (photoLines.length && !a.hasPhoto)
                    warnings.push({
                        text: `This Word layout has no {%photo} marker, so product photos will not print. Add {%photo} in the first cell of the item row.`,
                    });
                if (pics.length && !a.hasImages)
                    warnings.push({
                        text: 'This Word layout has no {#images}, {%image} and {/images} markers (each on its own line), so the quotation images will not print.',
                    });
            } else if (
                pics.length &&
                q.layout &&
                !S.sectionOn(q.layout, 'images')
            ) {
                warnings.push({
                    text: `The layout “${q.layout.title}” has the Images section switched off, so the quotation images will not print.`,
                });
            }
        }
        const req = L.requirementCheck(q);
        if (req) {
            const missingPts = req.points.filter(
                (x) => x.status === 'missing',
            ).length;
            const diffPts = req.points.filter(
                (x) => x.status === 'check',
            ).length;
            if (missingPts)
                warnings.push({
                    text: `${missingPts} thing${missingPts === 1 ? '' : 's'} the customer asked for ${missingPts === 1 ? 'is' : 'are'} not on the quotation.`,
                });
            if (diffPts)
                warnings.push({
                    text: `${diffPts} item${diffPts === 1 ? '' : 's'} differ${diffPts === 1 ? 's' : ''} from what the customer asked (see Customer requirement).`,
                });
        }
        return { blocking, warnings };
    };
})(window.QF);
