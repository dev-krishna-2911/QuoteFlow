/*
 * One document, four outputs (plan section 8).
 * buildDocument() turns a quotation into one payload; renderDocument() draws it.
 * The live preview, the layout preview, print, "PDF" and the public link all use
 * these two functions, so they can never drift apart.
 */
(function (QF) {
    'use strict';
    const S = QF.S;
    const L = QF.L;
    const esc = QF.esc;

    QF.DOC_CSS = `
    .qdoc { font-family: 'Instrument Sans', ui-sans-serif, system-ui, sans-serif; color: #0f172a; background: #fff; font-size: 12px; line-height: 1.45; border-radius: 10px; padding: 22px; box-shadow: 0 1px 2px rgba(15,23,42,.06); overflow-wrap: break-word; }
    .qdoc:not(.worddoc) * { box-sizing: border-box; }
    .qdoc .bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; background: #0d1829; color: #fff; border-radius: 8px; padding: 8px 12px; font-size: 11px; letter-spacing: .02em; }
    .qdoc .bar b { font-weight: 600; }
    .qdoc .head { display: flex; justify-content: space-between; gap: 16px; margin-top: 16px; }
    .qdoc h2 { font-size: 18px; margin: 0; color: #0f172a; letter-spacing: -0.01em; }
    .qdoc .co { font-size: 15px; font-weight: 600; color: #0f172a; }
    .qdoc .muted { color: #64748b; }
    .qdoc .meta-table td { padding: 1px 0 1px 12px; text-align: right; }
    .qdoc .meta-table td:first-child { color: #64748b; padding-left: 0; text-align: left; }
    .qdoc .blocks { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 14px; }
    .qdoc .block { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
    .qdoc .block h4 { margin: 0 0 4px; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #64748b; font-weight: 600; }
    .qdoc table.items { width: 100%; border-collapse: collapse; margin-top: 14px; }
    .qdoc table.items th { background: #f1f5f9; color: #334155; font-size: 10px; text-transform: uppercase; letter-spacing: .05em; text-align: left; padding: 7px 8px; border-bottom: 1px solid #e2e8f0; }
    .qdoc table.items td { padding: 7px 8px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
    .qdoc table.items .num { text-align: right; white-space: nowrap; }
    .qdoc table.items tr.grp td.photo { background: #f8fafc; }
    .qdoc table.items tr.grp td { font-weight: 700; color: #0f172a; background: #f8fafc; border-bottom: 1px solid #e2e8f0; padding-top: 9px; }
    .qdoc table.items tr.in-grp > td:first-child:not(.photo), .qdoc table.items tr.in-grp > td.photo + td { padding-left: 22px; }
    .qdoc table.items tr.grp-sub td { font-weight: 600; color: #334155; border-bottom: 1px solid #e2e8f0; text-align: right; }
    .qdoc .desc { color: #64748b; font-size: 11px; margin-top: 2px; }
    .qdoc .tag { display: inline-block; font-size: 9px; padding: 0 5px; border-radius: 99px; background: #eff6ff; color: #1d4ed8; margin-left: 4px; vertical-align: 1px; }
    .qdoc .totals { margin-left: auto; width: 270px; margin-top: 10px; }
    .qdoc .totals div { display: flex; justify-content: space-between; padding: 2px 0; }
    .qdoc .totals .grand { border-top: 2px solid #0f172a; margin-top: 4px; padding-top: 6px; font-size: 14px; font-weight: 600; }
    .qdoc .terms { margin-top: 16px; display: grid; gap: 8px; }
    .qdoc .terms h4 { margin: 0; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #64748b; }
    .qdoc .terms p { margin: 2px 0 0; white-space: pre-wrap; }
    .qdoc .sign { margin-top: 22px; display: flex; justify-content: flex-end; }
    .qdoc .sign .box { text-align: center; min-width: 190px; }
    .qdoc .sign img { max-height: 56px; max-width: 180px; display: block; margin: 0 auto 4px; }
    .qdoc .sign .line { border-top: 1px solid #94a3b8; padding-top: 4px; }
    .qdoc .watermark { margin-top: 14px; text-align: center; font-size: 10px; color: #94a3b8; }
    .qdoc .empty-row td { text-align: center; color: #94a3b8; padding: 14px; }
    .qdoc .qtitle { margin-top: 14px; font-size: 15px; font-weight: 600; color: #0f172a; }
    /* Pictures: product photo at the left of the item row, and the Images section. Fixed sizes, so A4 pages split the same every time. */
    .qdoc .qimg { position: relative; display: inline-block; vertical-align: top; }
    .qdoc table.items th.photo, .qdoc table.items td.photo { width: 76px; padding-right: 0; }
    .qdoc td.photo img { display: block; width: 68px; height: 52px; object-fit: contain; border-radius: 4px; background: #fff; }
    .qdoc .qimages { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
    .qdoc .qimages figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px; break-inside: avoid; }
    .qdoc .qimages .qimg { display: block; }
    .qdoc .qimages img { display: block; width: 100%; height: 150px; object-fit: contain; }
    .qdoc .qimages figcaption { font-size: 10.5px; color: #475569; margin-top: 4px; text-align: center; }
    /* Items with technical specs and sub-products (add item.md). */
    .qdoc .keys { font-size: 10.5px; color: #334155; margin-top: 2px; }
    .qdoc .incl { font-size: 10.5px; color: #475569; margin-top: 3px; }
    .qdoc .incl b { font-weight: 600; color: #334155; }
    .qdoc table.items tr.addon > td:first-child:not(.photo), .qdoc table.items tr.addon > td.photo + td { padding-left: 22px; }
    .qdoc table.items tr.in-grp.addon > td:first-child:not(.photo), .qdoc table.items tr.in-grp.addon > td.photo + td { padding-left: 36px; }
    .qdoc table.items tr.addon b { font-weight: 500; }
    .qdoc .tag.addon { background: #ecfdf5; color: #047857; }
    .qdoc table.items tr.spec-under > td { padding: 0 8px 8px 22px; }
    .qdoc table.spec { width: 100%; border-collapse: collapse; font-size: 11px; }
    .qdoc table.spec td { padding: 3px 8px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
    .qdoc table.spec td.k { color: #475569; width: 42%; }
    .qdoc table.spec .note { color: #64748b; font-size: 10px; }
    .qdoc table.spec tr.ssec td { background: #f8fafc; color: #334155; font-weight: 600; font-size: 9.5px; text-transform: uppercase; letter-spacing: .06em; padding-top: 5px; }
    .qdoc .tspecs { margin-top: 16px; }
    .qdoc .tspecs > h3, .qdoc .offers-avail > h3 { margin: 0; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #0f172a; }
    .qdoc .tspec { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; margin-top: 8px; break-inside: avoid; }
    .qdoc .tspec h4 { margin: 0 0 4px; font-size: 12px; font-weight: 600; }
    .qdoc .offers-avail { margin-top: 12px; }
    .qdoc .offers-avail table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 11px; }
    .qdoc .offers-avail td { padding: 3px 8px; border-bottom: 1px solid #f1f5f9; }
    .qdoc.designed .tspecs > h3, .qdoc.designed .offers-avail > h3 { color: var(--ink); }
    /* Comparison of items of one type, side by side (add item.md 8.5). */
    .qdoc .cmp-head { margin-top: 16px; }
    .qdoc .cmp-head h3 { margin: 0; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #0f172a; }
    .qdoc .cmp-head p { margin: 2px 0 0; font-size: 10.5px; color: #64748b; }
    .qdoc table.cmp { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 11px; }
    .qdoc table.cmp th { background: #f1f5f9; color: #334155; text-align: left; padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-size: 10.5px; vertical-align: bottom; }
    .qdoc table.cmp th small { display: block; font-weight: 400; color: #64748b; }
    .qdoc table.cmp td { padding: 4px 8px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
    .qdoc table.cmp td.k { color: #475569; width: 28%; }
    .qdoc table.cmp tr.ssec td { background: #f8fafc; color: #334155; font-weight: 600; font-size: 9.5px; text-transform: uppercase; letter-spacing: .06em; }
    .qdoc table.cmp tr.diff td { background: #fffbeb; }
    .qdoc table.cmp tr.diff td.k { font-weight: 600; color: #92400e; }
    .qdoc.designed .cmp-head h3 { color: var(--ink); }
    .qdoc.designed table.cmp th { background: color-mix(in srgb, var(--acc) 12%, #fff); }
    /* Datasheets printed after the quotation (add item.md 8.9). */
    .qdoc .ds-pages { margin-top: 18px; }
    .qdoc .ds-pg { margin-top: 12px; border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden; background: #fff; }
    .qdoc .ds-pg .ds-cap { font-size: 10px; color: #64748b; padding: 4px 8px; border-bottom: 1px solid #f1f5f9; }
    .qdoc .ds-pg img { display: block; width: 100%; height: auto; }
    .qdoc .dpage.ds-page .dbg { object-fit: contain; background: #fff; }
    @media print { .qdoc .ds-pg { break-before: page; border: 0; border-radius: 0; margin: 0; } .qdoc .ds-pg .ds-cap { display: none; } }
    .qdoc.designed .tspec { border-color: color-mix(in srgb, var(--acc) 25%, #e2e8f0); }
    @media (max-width: 640px) { .qdoc:not(.designed) .blocks { grid-template-columns: 1fr; } .qdoc:not(.designed) .head { flex-direction: column; } }
    @media print { .qdoc { box-shadow: none; border-radius: 0; padding: 0; } }

    /* Your own format: the quotation printed inside an uploaded design, on A4 pages. */
    .qdoc.designed { background: none; padding: 0; border-radius: 0; box-shadow: none; font-size: 11.5px; }
    .qdoc.designed .dsheet { zoom: var(--z, 1); }
    .qdoc .dpage { position: relative; width: 210mm; height: 297mm; background: #fff; overflow: hidden; margin: 0 auto 16px; box-shadow: 0 1px 4px rgba(15,23,42,.18); }
    .qdoc .dpage:last-child { margin-bottom: 0; }
    .qdoc .dpage .dbg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    .qdoc .darea { position: absolute; }
    .qdoc .darea > :first-child { margin-top: 0; }
    .qdoc .dpageno { position: absolute; font-size: 9px; color: #64748b; }
    .show-area .qdoc .darea { outline: 2px dashed rgba(37,99,235,.75); outline-offset: 1px; background: rgba(37,99,235,.05); }
    .qdoc.designed h2, .qdoc.designed .qtitle { color: var(--ink); }
    .qdoc.designed .block h4, .qdoc.designed .terms h4 { color: var(--ink); }
    .qdoc.designed .block { border-color: color-mix(in srgb, var(--acc) 25%, #e2e8f0); }
    .qdoc.designed table.items th { background: color-mix(in srgb, var(--acc) 12%, #fff); border-bottom: 2px solid var(--acc); color: #0f172a; }
    .qdoc.designed .totals .grand { border-top-color: var(--acc); }
    @media print {
        .qdoc.designed .dsheet { zoom: 1; }
        .qdoc .dpage { margin: 0; box-shadow: none; }
        .qdoc .dpage + .dpage { break-before: page; }
        .qdoc, .qdoc * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
    `;

    /** Single payload shared by every output (plan 8, step 1). */
    QF.buildDocument = (q) => {
        const calc = L.calc(q);
        // Hide all images (decision N13): left out of every output, never deleted from the quotation.
        const hide = !!q.hideImages;
        if (hide)
            calc.lines = calc.lines.map((l) =>
                Object.assign({}, l, { image: null }),
            );
        const layout = q.layout;
        const I = QF.Items;
        // Optional extras offered with a line that the customer did not choose (printed only when the layout asks).
        const notChosen = [];
        calc.lines.forEach((l) =>
            (l.offers || []).forEach((o) => {
                if (
                    !calc.lines.some(
                        (k) => k.parent === l.uid && k.offer === o.uid,
                    )
                )
                    notChosen.push({
                        line: l.uid,
                        name: o.name,
                        price: o.price,
                        tax: o.tax,
                        qty: I ? I.kitQty(o, l.qty) : o.perQty,
                        unit: o.unit,
                    });
            }),
        );
        // Comparison (8.5): when the quotation asks, items of the same type side by side.
        // Lines shown there are left out of the separate spec tables, so specs print once.
        const comparisons =
            q.compare && I && I.comparisons ? I.comparisons(calc.lines) : [];
        const compared = new Set();
        comparisons.forEach((c) => c.lines.forEach((l) => compared.add(l.uid)));
        // Datasheets (8.9): pages of the item's PDF printed after the quotation, for lines that tick it.
        const datasheets =
            I && I.datasheetFile
                ? calc.lines
                      .filter((l) => !l.parent && l.datasheetOn && l.datasheet)
                      .map((l) => ({
                          uid: l.uid,
                          name: l.name,
                          file: I.datasheetFile(l.datasheet),
                      }))
                      .filter((x) => x.file && x.file.pages.length)
                : [];
        return {
            comparisons,
            compared,
            datasheets,
            // Numbers as printed: 1, 1.1, 2… (an optional extra takes its item's number).
            nos: I ? I.lineLabels(calc.lines) : {},
            kit: {
                specsWhere: (layout && layout.specsWhere) || 'section',
                keySpecs: !layout || layout.keySpecs !== false,
                showIncluded: !layout || layout.showIncluded !== false,
                showOffers: !!(layout && layout.showOffers),
            },
            notChosen,
            heading:
                (layout && String(layout.heading || '').trim()) || 'QUOTATION',
            title: String(q.title || '').trim(),
            number: q.number,
            rev: q.rev,
            status: q.status,
            issueDate: q.issueDate,
            validUntil: S.validUntil(q),
            currency: S.state.department.currency,
            profile: q.profile,
            customer: q.customer,
            layout,
            lines: calc.lines,
            charges: calc.charges,
            totals: calc,
            terms: q.terms,
            signature: q.signatureOn ? q.profile.signature : null,
            signatureOn: q.signatureOn,
            manual: q.manual || null,
            // Only pictures this browser still has. A product photo prints at the left of its row.
            groups: (q.groups || []).map((g) => ({
                uid: g.uid,
                name: g.name,
                image: hide ? null : g.image || null,
            })),
            images: hide
                ? []
                : (q.images || []).filter((x) => QF.Img && QF.Img.get(x.image)),
            // The photo column also carries group pictures, in the group's heading row.
            photos:
                !!QF.Img &&
                (calc.lines.some((l) => QF.Img.get(l.image)) ||
                    (!hide &&
                        (q.groups || []).some(
                            (g) =>
                                QF.Img.get(g.image) &&
                                calc.lines.some((l) => l.group === g.uid),
                        ))),
        };
    };

    /*
     * Edited by hand (Edit manually on the Create page). What was typed on the page is kept with the
     * quotation and shown everywhere instead of the generated page: preview, Print, PDF, link, Word.
     * It belongs to one layout version; another layout shows the generated page again.
     */
    QF.manualKind = (layout) =>
        layout && layout.word
            ? 'word'
            : layout && layout.design
              ? 'designed'
              : 'html';
    QF.manualSig = (layout) =>
        layout
            ? [
                  layout.id,
                  layout.version,
                  layout.word && layout.word.fileId,
                  layout.design && layout.design.fileId,
              ].join('|')
            : '';
    QF.manualOf = (doc) => {
        const m = doc && doc.manual;
        return m &&
            doc.layout &&
            m.kind === QF.manualKind(doc.layout) &&
            m.sig === QF.manualSig(doc.layout)
            ? m
            : null;
    };

    const cell = (col, line, doc) => {
        const cur = doc.currency;
        if (col.type === 'field') {
            const v = S.value(line.specs && line.specs[col.fieldId]);
            return `<td>${v ? esc(v.value) : '<span class="muted">—</span>'}</td>`;
        }
        switch (col.key) {
            case 'name': {
                // A free line's description prints under its name when the layout has no Description column.
                const own =
                    line.description &&
                    !doc.layout.columns.some(
                        (c) => c.type === 'builtin' && c.key === 'description',
                    );
                const k = doc.kit || {};
                const keys =
                    k.keySpecs && QF.Items
                        ? QF.Items.keySpecs(line.specRows)
                        : '';
                const incl =
                    k.showIncluded && QF.Items && (line.included || []).length
                        ? QF.Items.includedText(line)
                        : '';
                return `<td><b>${esc(line.name)}</b>${line.parent ? '<span class="tag addon">Optional extra</span>' : line.type === 'catalog' ? '<span class="tag">Catalog</span>' : ''}${line.code ? ` <span class="muted">${esc(line.code)}</span>` : ''}${keys ? `<div class="keys">${esc(keys)}</div>` : ''}${own ? `<div class="desc">${esc(line.description)}</div>` : ''}${incl ? `<div class="incl"><b>Included:</b> ${esc(incl)}</div>` : ''}</td>`;
            }
            case 'description':
                return `<td><span class="desc">${esc(line.description)}</span></td>`;
            case 'qty':
                return `<td class="num">${line.qty}${line.unit ? ' ' + esc(line.unit) : ''}</td>`;
            case 'unit_price':
                return `<td class="num">${QF.money(line.price, cur)}</td>`;
            case 'discount':
                return `<td class="num">${line.discount ? line.discount + '%' : '—'}</td>`;
            case 'tax':
                return `<td class="num">${line.tax}%</td>`;
            case 'line_total':
                return `<td class="num"><b>${QF.money(line.lineTotal, cur)}</b></td>`;
            default:
                return '<td></td>';
        }
    };

    /** A line's printable spec rows as a two-column table, with a heading row for each section. */
    const specTable = (rows) => {
        const I = QF.Items;
        const all = (rows || []).filter((r) => String(r.name || '').trim());
        const list = all
            .map((r, i) => ({ r, sec: I.sectionOf(all, i) }))
            .filter(
                (x) => x.r.print !== false && String(x.r.value || '').trim(),
            );
        if (!list.length) return '';
        let last = '';
        return `<table class="spec"><tbody>${list
            .map(({ r, sec }) => {
                const head =
                    sec && sec !== last
                        ? `<tr class="ssec"><td colspan="2">${esc(sec)}</td></tr>`
                        : '';
                last = sec || last;
                return `${head}<tr><td class="k">${esc(r.name)}</td><td>${esc(I.valueText(r))}${r.note ? ` <span class="note">(${esc(r.note)})</span>` : ''}</td></tr>`;
            })
            .join('')}</tbody></table>`;
    };

    const isNum = (col) =>
        col.type === 'builtin' &&
        ['qty', 'unit_price', 'discount', 'tax', 'line_total'].includes(
            col.key,
        );

    /** Comparison tables: a heading block, then the table on its own so it can continue on the next page. */
    const compareHtml = (doc) =>
        (doc.comparisons || [])
            .map((c) => {
                const head = `<tr><th>Parameter</th>${c.lines.map((l) => `<th>Item ${esc(doc.nos[l.uid] || '')}<small>${esc(l.name)}${l.code ? ` (${esc(l.code)})` : ''}</small></th>`).join('')}</tr>`;
                let sec = null;
                const body = c.rows
                    .map((r) => {
                        const s =
                            r.section && r.section !== sec
                                ? `<tr class="ssec"><td colspan="${c.lines.length + 1}">${esc(r.section)}</td></tr>`
                                : '';
                        sec = r.section || sec;
                        return (
                            s +
                            `<tr${r.diff ? ' class="diff"' : ''}><td class="k">${esc(r.name)}</td>${r.values.map((v) => `<td>${v ? esc(v) : '<span class="muted">–</span>'}</td>`).join('')}</tr>`
                        );
                    })
                    .join('');
                return `<div class="cmp-head"><h3>Comparison: ${esc(c.category)}</h3><p>${c.diffs ? `Highlighted rows (${c.diffs}) differ between the options.` : 'The options have the same specifications.'}</p></div><table class="cmp"><thead>${head}</thead><tbody>${body}</tbody></table>`;
            })
            .join('');

    const sections = {
        company_header: (doc) => {
            const p = doc.profile;
            const meta = `<table class="meta-table" style="margin-left:auto;margin-top:6px"><tbody>
                        <tr><td>Number</td><td><b>${esc(doc.number || 'Draft (not saved)')}${doc.rev ? ' · Rev ' + doc.rev : ''}</b></td></tr>
                        <tr><td>Issue date</td><td>${QF.fmtDate(doc.issueDate)}</td></tr>
                        <tr><td>Valid until</td><td>${QF.fmtDate(doc.validUntil)}</td></tr>
                    </tbody></table>`;
            // Your own design usually carries the company name and logo already.
            if (doc.layout.design && !doc.layout.design.showCompany) {
                return `<div class="head" style="align-items:flex-end"><div><h2>${esc(doc.heading)}</h2></div><div style="text-align:right">${meta}</div></div>`;
            }
            return `<div class="head">
                <div>
                    <div class="co">${esc(p.company_name) || '<span class="muted">Company name missing</span>'}</div>
                    <div class="muted" style="white-space:pre-wrap">${esc(p.company_address)}</div>
                    ${p.company_gst ? `<div class="muted">GSTIN: ${esc(p.company_gst)}</div>` : ''}
                    <div style="margin-top:6px">${esc(p.display_name)}${p.designation ? ' · ' + esc(p.designation) : ''}</div>
                    <div class="muted">${[p.contact_email, p.phone].filter(Boolean).map(esc).join(' · ')}</div>
                </div>
                <div style="text-align:right">
                    <h2>${esc(doc.heading)}</h2>
                    ${meta}
                </div>
            </div>`;
        },
        customer_details: (doc) => {
            const c = doc.customer;
            const place = [c.city, c.state].filter(Boolean).join(', ');
            return `<div class="blocks">
                <div class="block"><h4>Quotation for</h4>
                    <div><b>${esc(c.company || c.name) || '<span class="muted">Customer not chosen</span>'}</b></div>
                    ${c.company && c.name ? `<div>${esc(c.name)}</div>` : ''}
                    <div class="muted" style="white-space:pre-wrap">${esc([c.address, place].filter(Boolean).join('\n'))}</div>
                    ${c.gst ? `<div class="muted">GSTIN: ${esc(c.gst)}</div>` : ''}
                </div>
                <div class="block"><h4>Contact</h4>
                    <div>${esc(c.phone) || '<span class="muted">No phone</span>'}</div>
                    <div>${esc(c.email) || '<span class="muted">No email</span>'}</div>
                </div>
            </div>`;
        },
        item_table: (doc) => {
            // A spec column (Model, Power…) that no line fills is left out, so a quotation for
            // bottles or pens does not print empty machine columns.
            const cols = doc.layout.columns.filter(
                (c) =>
                    c.type !== 'field' ||
                    !doc.lines.length ||
                    doc.lines.some(
                        (l) => l.specs && S.value(l.specs[c.fieldId]),
                    ),
            );
            // Product photos: one narrow column at the front, only when a line has a photo.
            const photo = (line) => {
                const src = QF.Img.src(line.image);
                return `<td class="photo">${src ? `<span class="qimg" data-qimg="line" data-uid="${esc(line.uid)}"><img src="${esc(src)}" alt="Photo of ${esc(line.name)}"></span>` : ''}</td>`;
            };
            const head =
                (doc.photos ? '<th class="photo"></th>' : '') +
                cols
                    .map(
                        (c) =>
                            `<th class="${isNum(c) ? 'num' : ''}">${esc(S.columnLabel(c, doc.layout))}</th>`,
                    )
                    .join('');
            // Groups (decision N11): a heading row, the items indented under it, then a subtotal row.
            const gname = {};
            const gimg = {};
            (doc.groups || []).forEach((g) => {
                gname[g.uid] = g.name;
                gimg[g.uid] = g.image;
            });
            const groupRow = (g) => {
                const src = doc.photos && QF.Img.src(gimg[g]);
                const pic = doc.photos
                    ? `<td class="photo">${src ? `<span class="qimg" data-qimg="group" data-uid="${esc(g)}"><img src="${esc(src)}" alt="Picture of ${esc(gname[g] || 'group')}"></span>` : ''}</td>`
                    : '';
                return `<tr class="grp">${pic}<td colspan="${cols.length}">${esc(gname[g] || 'Group')}</td></tr>`;
            };
            const span = cols.length + (doc.photos ? 1 : 0);
            const amountAt = cols.findIndex(
                (c) => c.type === 'builtin' && c.key === 'amount',
            );
            const subRow = (g) => {
                const sum = QF.money(
                    doc.lines
                        .filter((l) => l.group === g)
                        .reduce((a, l) => a + l.lineTotal, 0),
                    doc.currency,
                );
                const label = `${esc(gname[g] || 'Group')} subtotal`;
                if (amountAt < 0)
                    return `<tr class="grp-sub"><td colspan="${span - 1}">${label}</td><td class="num">${sum}</td></tr>`;
                const before = amountAt + (doc.photos ? 1 : 0);
                const after = cols.length - amountAt - 1;
                return `<tr class="grp-sub"><td colspan="${before}">${label}</td><td class="num">${sum}</td>${after ? `<td colspan="${after}"></td>` : ''}</tr>`;
            };
            const rows = doc.lines.length
                ? doc.lines
                      .map((line, i) => {
                          const g =
                              line.group && line.group in gname
                                  ? line.group
                                  : null;
                          const start =
                              g &&
                              !(
                                  doc.lines[i - 1] &&
                                  doc.lines[i - 1].group === g
                              );
                          const end =
                              g &&
                              !(
                                  doc.lines[i + 1] &&
                                  doc.lines[i + 1].group === g
                              );
                          const cls = [
                              g ? 'in-grp' : '',
                              line.parent ? 'addon' : '',
                          ]
                              .filter(Boolean)
                              .join(' ');
                          // Specs "under each item": a small table in a row of its own, right under the line.
                          const under =
                              doc.kit &&
                              doc.kit.specsWhere === 'under' &&
                              QF.Items &&
                              !(doc.compared && doc.compared.has(line.uid))
                                  ? specTable(line.specRows)
                                  : '';
                          return (
                              (start ? groupRow(g) : '') +
                              `<tr${cls ? ` class="${cls}"` : ''}>${doc.photos ? photo(line) : ''}${cols.map((c) => cell(c, line, doc)).join('')}</tr>` +
                              (under
                                  ? `<tr class="spec-under${g ? ' in-grp' : ''}">${doc.photos ? '<td class="photo"></td>' : ''}<td colspan="${cols.length}">${under}</td></tr>`
                                  : '') +
                              (end ? subRow(g) : '')
                          );
                      })
                      .join('')
                : `<tr class="empty-row"><td colspan="${cols.length}">Item lines appear here as you add them.</td></tr>`;
            // Optional extras not chosen, with their prices, when the layout asks (decision A5). Not in the total.
            const offers =
                doc.kit && doc.kit.showOffers && doc.notChosen.length
                    ? `<div class="offers-avail"><h3>Optional extras available</h3><p class="muted" style="margin:2px 0 0">Not included in the total. Ask us to add any of them.</p><table><tbody>${doc.notChosen.map((o) => `<tr><td>Item ${esc(doc.nos[o.line] || '')}</td><td>${esc(o.name)}</td><td class="num" style="text-align:right">${o.qty}${o.unit && o.unit !== 'nos' ? ' ' + esc(o.unit) : ''}</td><td style="text-align:right">${QF.num(o.price) > 0 ? QF.money(o.price, doc.currency) + ' each' : 'Price on request'}</td></tr>`).join('')}</tbody></table></div>`
                    : '';
            return `<table class="items"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>${offers}${compareHtml(doc)}`;
        },
        totals: (doc) => {
            const t = doc.totals;
            const cur = doc.currency;
            const charges = doc.charges
                .map(
                    (c) =>
                        `<div><span>${esc(c.name)}${c.taxable ? ` (+${c.rate}% GST)` : ''}</span><span>${QF.money(c.amount + c.cTax, cur)}</span></div>`,
                )
                .join('');
            return `<div class="totals">
                <div><span class="muted">Subtotal</span><span>${QF.money(t.subtotal, cur)}</span></div>
                ${t.discount ? `<div><span class="muted">Discount</span><span>− ${QF.money(t.discount, cur)}</span></div>` : ''}
                <div><span class="muted">GST</span><span>${QF.money(t.tax, cur)}</span></div>
                ${charges}
                <div class="grand"><span>Grand total</span><span>${QF.money(t.total, cur)}</span></div>
            </div>`;
        },
        images: (doc) => {
            if (!doc.images.length) return '';
            // data-split: on your own format, pictures flow onto the next page one at a time.
            return `<div class="qimages" data-split>${doc.images
                .map(
                    (x) => `<figure>
                <span class="qimg" data-qimg="quotation" data-uid="${esc(x.uid)}"><img src="${esc(QF.Img.src(x.image))}" alt="${esc(x.caption || 'Quotation image')}"></span>
                ${String(x.caption || '').trim() ? `<figcaption>${esc(x.caption)}</figcaption>` : ''}</figure>`,
                )
                .join('')}</div>`;
        },
        // Technical specifications (add item.md, decision A3): one table per item that has specs.
        // data-split: on your own format, the tables flow onto the next page one at a time.
        tech_specs: (doc) => {
            if (!QF.Items || (doc.kit && doc.kit.specsWhere !== 'section'))
                return '';
            const blocks = doc.lines
                .filter((l) => !(doc.compared && doc.compared.has(l.uid)))
                .map((l) => ({ l, t: specTable(l.specRows) }))
                .filter((x) => x.t);
            if (!blocks.length) return '';
            return `<div class="tspecs" data-split><h3>Technical specifications</h3>${blocks.map(({ l, t }) => `<div class="tspec"><h4>Item ${esc(doc.nos[l.uid] || '')}: ${esc(l.name)}${l.code ? ` <span class="muted">(${esc(l.code)})</span>` : ''}</h4>${t}</div>`).join('')}</div>`;
        },
        terms: (doc) => {
            const t = doc.terms;
            const list = [
                ['Payment terms', t.payment],
                ['Delivery', t.delivery],
                ['Warranty', t.warranty],
                [
                    'Validity',
                    `${t.validity_days} days from the issue date (until ${QF.fmtDate(doc.validUntil)}).`,
                ],
                ['Notes', t.notes],
                ['Other terms', t.other],
            ].filter(([, v]) => String(v || '').trim());
            if (!list.length) return '';
            return `<div class="terms" data-split>${list.map(([k, v]) => `<div><h4>${esc(k)}</h4><p>${esc(v)}</p></div>`).join('')}</div>`;
        },
        signature: (doc) => {
            if (!doc.signatureOn) return '';
            const p = doc.profile;
            return `<div class="sign"><div class="box">
                ${doc.signature ? `<img src="${esc(doc.signature)}" alt="Signature">` : '<div style="height:40px"></div>'}
                <div class="line"><b>${esc(p.display_name)}</b><br><span class="muted">${esc(p.designation)}${p.company_name ? ', ' + esc(p.company_name) : ''}</span></div>
            </div></div>`;
        },
    };

    QF.renderDocument = (doc, { watermark = '' } = {}) => {
        if (!doc.layout) {
            return `<div class="qdoc"><p class="muted">No layout. Create one in Manage Quotation → Layouts.</p></div>`;
        }
        // Edited by hand: the typed page (a Word layout carries its edits inside the filled file).
        const hand = QF.manualOf(doc);
        if (hand && hand.kind !== 'word' && hand.html) return hand.html;
        // Word fill-in template: the page fills itself in once it is on screen (word.js).
        if (doc.layout.word && QF.Word) return QF.Word.placeholder(doc);
        const industry = doc.profile.industry || S.state.department.name;
        const on = S.layoutSections(doc.layout).filter(
            (s) => s.on && sections[s.key],
        );
        const title = doc.title
            ? `<div class="qtitle">${esc(doc.title)}</div>`
            : '';
        // The quotation title goes right under the header, or first when there is no header.
        let body = on
            .map(
                (s) =>
                    sections[s.key](doc) +
                    (s.key === 'company_header' ? title : ''),
            )
            .join('');
        if (!on.some((s) => s.key === 'company_header')) body = title + body;
        const design = doc.layout.design;
        if (design && QF.Design) {
            const inks = QF.Design.inks(design.accent);
            const spec = {
                fileId: design.fileId,
                pages: design.pages,
                area: design.area,
            };
            const sheets = (doc.datasheets || []).map((x) => x.file.id);
            return `<div class="qdoc designed" style="--acc:${inks.acc};--ink:${inks.ink}" data-design="${esc(JSON.stringify(spec))}"${sheets.length ? ` data-sheets="${esc(JSON.stringify(sheets))}"` : ''}><div class="dflow">${body}${watermark ? `<div class="watermark">${esc(watermark)}</div>` : ''}</div></div>`;
        }
        return `<div class="qdoc">
            <div class="bar"><span>${esc(industry)}</span><span><b>${esc(doc.layout.title)}</b></span></div>
            ${body}
            ${watermark ? `<div class="watermark">${esc(watermark)}</div>` : ''}
            ${datasheetPages(doc)}
        </div>`;
    };
    /** Datasheet pages after a plain quotation; each starts a new printed page. */
    const datasheetPages = (doc) =>
        doc.datasheets && doc.datasheets.length
            ? `<div class="ds-pages">${doc.datasheets.map((x) => x.file.pages.map((pg, i) => `<div class="ds-pg" data-ds="${esc(x.uid)}"><div class="ds-cap">Datasheet: Item ${esc(doc.nos[x.uid] || '')}, ${esc(x.name)}${x.file.pages.length > 1 ? ` (page ${i + 1} of ${x.file.pages.length})` : ''}</div><img src="${esc(pg.src)}" alt="Datasheet of ${esc(x.name)}, page ${i + 1}"></div>`).join('')).join('')}</div>`
            : '';

    /** Print / "PDF": the same rendered document in a new window. */
    QF.openDocumentWindow = (q, { print = false } = {}) => {
        const doc = QF.buildDocument(q);
        const w = window.open('', '_blank');
        if (!w) {
            QF.toast(
                'Your browser blocked the new window. Allow pop-ups for this page.',
                'error',
            );
            return;
        }
        const title =
            (q.number || 'Quotation') + (q.rev ? ' Rev ' + q.rev : '');
        if (doc.layout && doc.layout.word && QF.Word) {
            QF.Word.openWindow(doc, title, print, w);
            return;
        }
        if (doc.layout && doc.layout.design && QF.Design) {
            // Your own format: exact A4 pages, already split, printed edge to edge.
            const pages = QF.Design.paginatedHtml(QF.renderDocument(doc));
            w.document
                .write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
                <link href="https://fonts.bunny.net/css?family=instrument-sans:400,500,600" rel="stylesheet">
                <style>@page{size:A4;margin:0}body{margin:0;padding:20px 0;background:#e2e8f0}${QF.DOC_CSS}
                .noprint{font-family:system-ui,sans-serif;font-size:13px;color:#475569;width:210mm;margin:0 auto 12px;display:flex;justify-content:space-between;align-items:center;gap:12px}
                .noprint button{background:#2563eb;color:#fff;border:0;border-radius:8px;padding:8px 14px;font:inherit;cursor:pointer}
                @media print{body{background:#fff;padding:0}.noprint{display:none}}</style></head><body>
                <div class="noprint"><span>Printed inside your own format. In the print dialog choose A4 and margins “None”.</span><button onclick="window.print()">Print / Save as PDF</button></div>
                ${pages}
                ${print ? '<script>(document.fonts ? document.fonts.ready : Promise.resolve()).then(function(){setTimeout(function(){window.print()},300)})<\/script>' : ''}
                </body></html>`);
            w.document.close();
            return;
        }
        w.document
            .write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
            <link href="https://fonts.bunny.net/css?family=instrument-sans:400,500,600" rel="stylesheet">
            <style>body{margin:0;padding:24px;background:#f1f5f9}${QF.DOC_CSS} @media print{body{background:#fff;padding:0}.noprint{display:none}}
            .noprint{font-family:system-ui,sans-serif;font-size:13px;color:#475569;max-width:860px;margin:0 auto 12px;display:flex;justify-content:space-between;gap:12px}
            .noprint button{background:#2563eb;color:#fff;border:0;border-radius:8px;padding:8px 14px;font:inherit;cursor:pointer}
            .wrap{max-width:860px;margin:0 auto}</style></head><body>
            <div class="noprint"><span>Prototype: the real app renders this PDF on the server with dompdf, from the same layout.</span><button onclick="window.print()">Print / Save as PDF</button></div>
            <div class="wrap">${QF.renderDocument(doc)}</div>
            ${print ? '<script>setTimeout(function(){window.print()},400)<\/script>' : ''}
            </body></html>`);
        w.document.close();
    };

    // Inject the document CSS once for in-page previews.
    const style = document.createElement('style');
    style.textContent = QF.DOC_CSS;
    document.head.appendChild(style);
})(window.QF);
