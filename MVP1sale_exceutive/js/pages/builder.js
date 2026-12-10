/*
 * Create New Quotation (plan 9.1). The main reference page of the module.
 * Left: the form, driven by the quotation's layout. Right: live preview, activity.
 */
(function (QF) {
    'use strict';
    QF.pages = QF.pages || {};
    const S = QF.S;
    const L = QF.L;
    const esc = QF.esc;

    const B = {
        work: null,
        root: null,
        dirty: false,
        savedAt: null,
        saveText: '',
        saveKind: 'idle',
    };
    QF.builder = B;

    const blankLine = () => ({
        uid: QF.uid('l'),
        type: 'custom',
        productId: null,
        savedItemId: null,
        name: '',
        description: '',
        specs: {},
        qty: 1,
        price: '',
        discount: 0,
        tax: 18,
        nameEdited: false,
        image: null,
    });
    const blankCharge = () => ({
        uid: QF.uid('c'),
        name: '',
        amount: '',
        taxable: false,
        rate: 18,
    });
    // Locked by its status or by an approver viewing it; also while the page is edited by hand,
    // so the form and the typed page cannot disagree.
    const statusLocked = () =>
        !B.work || S.isLocked(B.work) || S.isApproverMode();
    const handEdited = () =>
        !!(
            B.work &&
            QF.manualOf({ manual: B.work.manual, layout: B.work.layout })
        );
    const locked = () => statusLocked() || handEdited();
    const hasContent = (q) =>
        !!(
            String(q.customer.name).trim() ||
            String(q.customer.phone).trim() ||
            q.lines.some(L.isLineUsed)
        );
    const fieldColumns = () =>
        B.work.layout
            ? B.work.layout.columns.filter((c) => c.type === 'field')
            : [];
    const hasColumn = (key) =>
        !!(
            B.work.layout &&
            B.work.layout.columns.some(
                (c) => c.type === 'builtin' && c.key === key,
            )
        );
    const sectionOn = (key) =>
        !B.work.layout || S.sectionOn(B.work.layout, key);

    /* Groups (newquotation.md, decision N11): "Phones" is only a heading; the lines inside carry
       line.group = its uid, sit next to each other, and all count in the total. */
    const groups = () => (B.work.groups = B.work.groups || []);
    const groupByUid = (uid) => groups().find((g) => g.uid === uid) || null;
    /** Lines worth keeping when lines are re-placed: filled ones, and empty ones waiting inside a group. */
    const keptLines = () =>
        B.work.lines.filter((l) => L.isLineUsed(l) || l.group);
    /** A group with no lines goes away; a line whose group is gone is a normal line again. */
    const pruneGroups = () => {
        const q = B.work;
        q.lines.forEach((l) => {
            if (l.group && !groupByUid(l.group)) delete l.group;
        });
        q.groups = groups().filter((g) =>
            q.lines.some((l) => l.group === g.uid),
        );
    };

    /* Kits (add item.md section 7): a library item brings its spec table, an "Included" list and its
       optional extras. A chosen extra is a real priced line with line.parent = the main line's uid;
       it always sits right after its main line, in the same group, and is numbered 1.1, 1.2… */
    const I = QF.Items;
    const kids = (uid) => B.work.lines.filter((l) => l.parent === uid);
    const offerOf = (kid) => {
        const m = lineByUid(kid.parent);
        return m && (m.offers || []).find((o) => o.uid === kid.offer);
    };
    const syncKits = () => {
        const lines = B.work.lines;
        // Add-ons whose main line is gone, or no longer offers them, go too.
        const keep = lines.filter(
            (l) =>
                !l.parent ||
                lines.some(
                    (m) =>
                        m.uid === l.parent &&
                        !m.parent &&
                        (m.offers || []).some((o) => o.uid === l.offer),
                ),
        );
        // A line just picked from the library gets its extras that are ticked by default.
        keep.filter((m) => m.offersPending).forEach((m) => {
            delete m.offersPending;
            (m.offers || [])
                .filter(
                    (o) =>
                        o.defaultOn &&
                        !keep.some(
                            (k) => k.parent === m.uid && k.offer === o.uid,
                        ),
                )
                .forEach((o) => keep.push(I.offerLine(m, o)));
        });
        const ordered = [];
        keep.filter((l) => !l.parent).forEach((m) => {
            ordered.push(m);
            keep.filter((k) => k.parent === m.uid).forEach((k) => {
                if (m.group) k.group = m.group;
                else delete k.group;
                const o = (m.offers || []).find((x) => x.uid === k.offer);
                if (o && o.follows) k.qty = I.kitQty(o, m.qty);
                ordered.push(k);
            });
        });
        lines.splice(0, lines.length, ...ordered);
    };
    /** A typed main quantity carries to its add-ons that follow it, in place (no redraw while typing). */
    const syncKidQty = (main) =>
        kids(main.uid).forEach((k) => {
            const o = offerOf(k);
            if (!o || !o.follows) return;
            k.qty = I.kitQty(o, main.qty);
            const box = B.root.querySelector(`[data-bind="line:${k.uid}:qty"]`);
            if (box) box.value = k.qty;
        });

    const ensureBlank = () => {
        if (locked()) return;
        syncKits();
        const lines = B.work.lines;
        if (!lines.length || L.isLineUsed(lines[lines.length - 1]))
            lines.push(blankLine());
    };

    /* ---------- Opening ---------- */
    QF.pages.builder = (root, params, query) => {
        B.root = root;
        B.dirty = false;
        B.savedAt = null;
        // View state only (never saved): which parts are expanded.
        B.open = {};
        B.custMode = 'summary';
        B.termsOpen = false;
        B.reqEdit = false;
        if (params.id === 'new') {
            const leadId = query.lead ? Number(query.lead) : null;
            B.work = S.blankQuotation({ leadId });
            if (leadId) prefillFromLead(S.lead(leadId));
            if (query.customer) {
                const c = S.customer(Number(query.customer));
                if (c && !c.archived_at) {
                    B.work.customerId = c.id;
                    B.work.customer = S.customerSnapshot(c);
                }
            }
            if (query.item) {
                const item = S.state.savedItems.find(
                    (i) => i.id === Number(query.item),
                );
                if (item) {
                    const line = blankLine();
                    B.work.lines.push(line);
                    applySaved(line, item);
                }
            }
            B.saveText =
                'Not saved yet: needs a customer name, phone and one item';
        } else {
            const q = S.quotation(params.id);
            if (!q) {
                root.innerHTML = `<div class="card empty"><span class="strong">Quotation not found</span>It may have been deleted. <a href="#/">Back to dashboard</a></div>`;
                B.work = null;
                return;
            }
            B.work = QF.clone(q);
            B.savedAt = q.updated_at;
            B.saveText = 'Saved ' + QF.ago(q.updated_at);
            B.saveKind = 'ok';
        }
        ensureBlank();
        bindEvents(root);
        render();
        if (query.paste && !locked()) pasteMessage();
    };

    function prefillFromLead(lead) {
        if (!lead) return;
        const c = S.customer(lead.customerId);
        if (c) {
            B.work.customerId = c.id;
            B.work.customer = S.customerSnapshot(c);
        }
        // The lead's words become the requirement the salesman checks against (not printed).
        B.work.requirement = lead.text;
        B.work.requirementSource = {
            kind: 'lead',
            leadId: lead.id,
            source: lead.source,
            at: lead.created_at,
        };
        const parsed = L.parseMessage(lead.text);
        if (parsed.lines.length) {
            parsed.lines.forEach((l) => B.work.lines.push(buildLine(l)));
            return;
        }
        const line = blankLine();
        line.specs = QF.clone(lead.matched || {});
        line.name = L.composeName(line.specs);
        B.work.lines.push(line);
    }

    /* ---------- Rendering ---------- */
    function render() {
        const q = B.work;
        if (!q) return;
        const me = S.me();
        const scrollY = window.scrollY;
        const title = q.id
            ? q.status === 'draft'
                ? 'Edit Quotation'
                : 'Quotation'
            : 'Create New Quotation';
        B.root.innerHTML = `
            <div class="page-head">
                <div>
                    <h1>${esc(title)}</h1>
                    <p>Three steps: customer, items, terms. Keep the customer’s requirement on the right in view and tick it off as you go.</p>
                </div>
                <div class="page-actions">
                    <button class="btn btn-outline" data-act="import-file" ${locked() ? 'disabled title="Locked: the form cannot change now"' : 'title="Upload a CSV or Excel file, or paste rows copied from a spreadsheet. Its items wait under Add in one click."'}>${QF.icon('upload')} Import from file</button>
                    <button class="btn btn-outline" data-act="change-layout" ${statusLocked() ? 'disabled title="Locked: use Edit first"' : handEdited() ? 'disabled title="Edited by hand: go back to the form first"' : ''}>${QF.icon('layout')} Change layout</button>
                </div>
            </div>
            ${q.returnComment && q.status === 'draft' ? `<div class="alert warn" style="margin-bottom:16px">${QF.icon('message')}<div><b>Returned by ${esc(S.userName(q.returnedBy))}</b> ${esc(QF.ago(q.returnedAt))}: “${esc(q.returnComment)}”</div></div>` : ''}
            ${lockBanner(me)}
            <div class="action-bar" id="action-bar">${actionBar()}</div>
            <div id="word-help">${wordHelp()}</div>
            <div class="builder">
                <fieldset class="lockable" ${locked() ? 'disabled' : ''}>
                    <div class="stack">
                        ${!q.layout ? `<div class="alert warn">${QF.icon('alert')}<div>There are no layouts yet. <a href="#/manage/layouts">Create one in Manage Quotation → Layouts</a>.</div></div>` : ''}
                        <section class="card title-card" id="card-title">${titleCard()}</section>
                        <section class="card" id="card-customer">${customerCard()}</section>
                        <section class="card" id="card-items">${itemsCard()}</section>
                        <section class="card" id="card-charges">${chargesCard()}</section>
                        ${sectionOn('terms') ? `<section class="card" id="card-terms">${termsCard()}</section>` : ''}
                        ${sectionOn('company_header') || sectionOn('signature') ? `<section class="card" id="card-from">${fromCard()}</section>` : ''}
                        <section class="card" id="checks"></section>
                    </div>
                </fieldset>
                <aside class="builder-side">
                    <section class="card req-panel" id="req"></section>
                    <section class="card">
                        <details class="preview-details" data-open-key="preview" ${B.open.preview === false ? '' : 'open'}>
                            <summary><span class="card-title">Live preview</span><span class="card-desc">· ${esc(q.layout ? q.layout.title : 'no layout')}</span></summary>
                            <div class="row preview-tools">${handButton()}<button type="button" class="btn btn-outline btn-sm" data-act="pdf" title="Open full size">${QF.icon('eye')} Full size</button></div>
                            <div class="preview-box" id="preview"></div>
                        </details>
                    </section>
                    <section class="card" id="activity">${activityCard()}</section>
                </aside>
            </div>`;
        bindAutocompletes();
        updateLive();
        window.scrollTo(0, scrollY);
    }

    /* Edit manually: type anything straight on the page (next to Full size). */
    function handButton() {
        const q = B.work;
        if (statusLocked() || !q.layout) return '';
        if (!q.id)
            return `<button type="button" class="btn btn-outline btn-sm" disabled title="Saved first: add the customer name, phone and one item">${QF.icon('handEdit')} Edit manually</button>`;
        return `<button type="button" class="btn btn-outline btn-sm" data-act="hand-edit" title="Type anything on the page itself">${QF.icon('handEdit')} Edit manually</button>`;
    }

    /* A Word layout whose file has its own placeholders: offer to convert it, or the steps to do it in Word. */
    function wordHelp() {
        const q = B.work;
        if (
            !q.layout ||
            !q.layout.word ||
            !QF.Word ||
            locked() ||
            S.isApproverMode()
        )
            return '';
        const live = S.layout(q.layoutId);
        if (!QF.Word.needsHelp(q.layout.word.fileId)) return '';
        if (
            live &&
            live.word &&
            live.word.fileId !== q.layout.word.fileId &&
            !QF.Word.needsHelp(live.word.fileId)
        ) {
            return `<div class="alert info" style="margin-bottom:16px">${QF.icon('info')}<div>The Word layout “${esc(live.title)}” has been converted so it fills itself. This quotation still uses the old copy.
                <div class="row mt-2"><button type="button" class="btn btn-primary btn-sm" data-act="word-reapply">${QF.icon('refresh')} Use the converted layout</button></div></div></div>`;
        }
        if (!window.PizZip)
            QF.Word.load().then(
                () => {
                    const el = B.root && B.root.querySelector('#word-help');
                    if (el && B.work === q) el.innerHTML = wordHelp();
                },
                () => {},
            );
        return `<div style="margin-bottom:16px">${QF.Word.helpBox(q.layout.word.fileId, 'builder')}</div>`;
    }

    function lockBanner(me) {
        const q = B.work;
        const hand = handEdited()
            ? `<div class="alert warn hand-banner" style="margin-bottom:16px">${QF.icon('handEdit')}<div>
            <b>Edited by hand</b> ${esc(QF.ago(q.manual.at))}${q.manual.by && q.manual.by !== me.id ? ' by ' + esc(S.userName(q.manual.by)) : ''}. Print, PDF, the link${q.layout && q.layout.word ? ', Download Word' : ''} and the preview show the typed page, which can differ from the form, totals included.
            ${
                statusLocked()
                    ? ''
                    : `The form is locked so the two can’t disagree.
            <div class="row mt-2"><button type="button" class="btn btn-primary btn-sm" data-act="hand-edit">${QF.icon('handEdit')} Edit manually</button><button type="button" class="btn btn-outline btn-sm" data-act="hand-drop">${QF.icon('refresh')} Back to the form</button></div>`
            }
        </div></div>`
            : '';
        return hand + lockBannerStatus(me);
    }
    function lockBannerStatus(me) {
        const q = B.work;
        if (S.isApproverMode()) {
            const canAct =
                q.status === 'pending_approval' &&
                me.canApprove &&
                me.id !== q.created_by;
            return `<div class="alert info" style="margin-bottom:16px">${QF.icon('info')}<div>You are viewing as <b>${esc(me.name)}</b> (approver). ${canAct ? 'Use <b>Approve</b> or <b>Return with comment</b> in the action bar.' : 'Approvers review quotations; they do not edit them.'}</div></div>`;
        }
        if (S.isLocked(q)) {
            const what = {
                pending_approval: 'waiting for approval',
                approved: 'approved',
                sent: 'sent to the customer',
                accepted: 'accepted by the customer',
            }[q.status];
            const how =
                q.status === 'sent'
                    ? 'Use <b>Edit</b> to start a new revision; this version is kept.'
                    : q.status === 'accepted'
                      ? 'Accepted quotations cannot be changed.'
                      : 'Use <b>Edit</b> to move it back to Draft.';
            return `<div class="alert info locked-note" style="margin-bottom:16px">${QF.icon('lock')}<div>This quotation is ${what}, so the form, <b>+ Add item</b> and <b>Change layout</b> are locked. ${how}</div></div>`;
        }
        return '';
    }

    function actionBar() {
        const q = B.work;
        const me = S.me();
        const approver = S.isApproverMode();
        const saved = !!q.id;
        const checks = L.checks(q);
        const linkActive =
            q.link && !q.link.revoked_at && !QF.isPast(q.link.expires_at);
        const btn = (act, icon, label, cls = 'btn-outline', extra = '') =>
            `<button class="btn ${cls} btn-sm" data-act="${act}" ${extra}>${QF.icon(icon)} ${label}</button>`;
        const item = (act, icon, label, extra = '') =>
            `<button type="button" data-act="${act}" ${extra}>${QF.icon(icon)} ${label}</button>`;
        const menu = (key, icon, label, items, cls = 'btn-outline') =>
            `<details class="line-menu act-menu" data-menu="${key}"><summary class="btn ${cls} btn-sm">${icon ? QF.icon(icon) + ' ' : ''}${label} ${QF.icon('chevronDown', 'caret')}</summary><div class="menu">${items.join('')}</div></details>`;
        const left = [
            btn('back', 'arrowLeft', 'Back to dashboard', 'btn-ghost'),
        ];
        const a = [];
        if (saved) {
            const out = [
                item('print', 'printer', 'Print'),
                item('pdf', 'file', 'View PDF'),
                item('download', 'download', 'Download PDF'),
            ];
            if (q.layout && q.layout.word)
                out.push(item('download-word', 'download', 'Download Word'));
            a.push(menu('out', 'printer', 'Print and download', out));
        }
        if (
            !approver &&
            ['pending_approval', 'approved', 'sent'].includes(q.status)
        )
            a.push(btn('edit', 'edit', 'Edit'));
        if (
            saved &&
            !approver &&
            ['approved', 'sent', 'accepted'].includes(q.status)
        ) {
            a.push(
                linkActive
                    ? btn('revoke-link', 'unlink', 'Revoke link', 'btn-danger')
                    : btn('generate-link', 'link', 'Generate link'),
            );
        }
        if (!approver && q.status === 'draft')
            a.push(btn('submit', 'send', 'Submit for approval', 'btn-primary'));
        if (approver && q.status === 'pending_approval') {
            if (me.id === q.created_by)
                a.push(
                    '<span class="chip amber">You created this quotation, so you cannot approve it.</span>',
                );
            else
                a.push(
                    btn('approve', 'check', 'Approve', 'btn-success'),
                    btn(
                        'return',
                        'message',
                        'Return with comment',
                        'btn-danger',
                    ),
                );
        }
        if (!approver && q.status === 'approved')
            a.push(btn('send', 'mail', 'Send to customer', 'btn-primary'));
        if (!approver && q.status === 'sent')
            a.push(btn('accept', 'trophy', 'Customer accepted'));
        if (!approver) {
            const more = [item('new', 'plus', 'New quotation')];
            if (q.status === 'draft')
                more.push(
                    saved
                        ? item(
                              'delete',
                              'trash',
                              'Delete draft',
                              'class="danger"',
                          )
                        : item('discard', 'trash', 'Discard', 'class="danger"'),
                );
            a.splice(
                a.length -
                    (a.length && /btn-primary|btn-success/.test(a[a.length - 1])
                        ? 1
                        : 0),
                0,
                menu('more', 'more', 'More', more),
            );
        }

        const meta = [
            `<b class="qno">${esc(S.displayNumber(q))}</b>`,
            QF.badge(q.status),
            `<span>${QF.icon('tag')} ${esc(q.profile.industry || S.state.department.name)}</span>`,
            `<span>Layout: <b>${esc(q.layout ? q.layout.title : 'None')}</b></span>`,
            `<span>Issued <b>${QF.fmtDate(q.issueDate)}</b></span>`,
            `<span>Valid until <b>${QF.fmtDate(S.validUntil(q))}</b></span>`,
            handEdited()
                ? `<span class="chip amber">${QF.icon('handEdit')} Edited by hand</span>`
                : '',
            linkActive
                ? `<span class="chip blue">${QF.icon('link')} Link valid until ${QF.fmtDate(q.link.expires_at)}</span>`
                : '',
            checks.blocking.length && q.status === 'draft' && !approver
                ? `<span class="chip amber">${checks.blocking.length} to fix before submitting</span>`
                : '',
            `<span class="save-state ${B.saveKind}" id="save-state"><span class="dot"></span><span>${esc(B.saveText)}</span></span>`,
        ];
        return `<div class="meta">${meta.join('')}</div><div class="actions"><div class="row">${left.join('')}</div><div class="row">${a.join('')}</div></div>`;
    }

    /* Quotation title: optional, printed under the heading. One click takes a suggestion from the items. */
    function titleCard() {
        const q = B.work;
        const heading =
            (q.layout && String(q.layout.heading || '').trim()) || 'QUOTATION';
        return `<div class="field">
            <label class="label" for="q-title">Quotation title <span class="small muted" style="font-weight:400">optional · printed under “${esc(heading)}”</span></label>
            <input class="input" id="q-title" maxlength="120" value="${esc(q.title || '')}" placeholder="e.g. Quotation for Future X fiber laser cutting machine">
            <div id="title-suggest">${titleSuggest()}</div>
        </div>`;
    }
    function titleSuggest() {
        const q = B.work;
        if (String(q.title || '').trim() || locked()) return '';
        const used = q.lines.filter(
            (l) => L.isLineUsed(l) && String(l.name || '').trim(),
        );
        if (!used.length) return '';
        const more = used.length - 1;
        const text =
            `Quotation for ${used[0].name.trim()}${more ? ` and ${more} more item${more === 1 ? '' : 's'}` : ''}`.slice(
                0,
                120,
            );
        return `<button type="button" class="chip-btn mt-2" data-act="use-title" data-title="${esc(text)}">${QF.icon('plus')} Use “${esc(text)}”</button>`;
    }

    /* From + signature: one compact card at the bottom. Rarely changed, so it starts as one line. */
    function fromCard() {
        const q = B.work;
        const p = q.profile;
        const missing = S.profileMissing(p);
        const input = (key, label, span = '') =>
            `<div class="field ${span}"><label class="label">${label}</label><input class="input" data-bind="profile.${key}" value="${esc(p[key])}"></div>`;
        return `
            <div class="card-head">
                <div><div class="card-title">From and signature</div><div class="card-desc">From My Profile. <a href="#/manage/profile">Change your saved profile</a></div></div>
                <div class="row">
                    <label class="switch" title="Hides every picture on the quotation: product photos, group pictures and images. Nothing is deleted."><input type="checkbox" data-toggle="hideImages" ${q.hideImages ? 'checked' : ''}> Hide all images</label>
                    ${sectionOn('signature') ? `<label class="switch"><input type="checkbox" data-toggle="signatureOn" ${q.signatureOn ? 'checked' : ''}> Print signature</label>` : ''}
                    <label class="switch"><input type="checkbox" data-toggle="profileEdited" ${q.profileEdited ? 'checked' : ''}> Edit for this quotation</label>
                </div>
            </div>
            ${missing.length ? `<div class="alert warn" style="margin-bottom:12px">${QF.icon('alert')}<div>Your profile is missing ${esc(missing.join(', '))}, so the quotation header would print blank.</div></div>` : ''}
            ${
                q.profileEdited
                    ? `
                <div class="grid-2">
                    ${input('display_name', 'Name')}${input('designation', 'Designation')}
                    ${input('contact_email', 'Email')}${input('phone', 'Phone')}
                    ${input('company_name', 'Company name')}${input('company_gst', 'GST number')}
                    ${input('company_address', 'Company address', 'span-2')}
                    ${input('industry', 'Industry (top bar)')}
                </div>
                <p class="hint mt-2">Changes here apply to this quotation only. Your saved profile is not changed.</p>`
                    : `<div class="from-line"><span class="avatar">${esc(QF.initials(p.display_name))}</span><div style="min-width:0">
                    <div class="strong">${esc(p.display_name) || '—'}${p.designation ? ' · ' + esc(p.designation) : ''}</div>
                    <div class="small muted clip">${esc([p.company_name, p.contact_email, p.phone].filter(Boolean).join(' · ')) || '—'}</div></div>
                    ${sectionOn('signature') && q.signatureOn && !p.signature ? '<span class="chip">No signature image: name prints instead</span>' : ''}</div>`
            }`;
    }

    function customerHead() {
        const q = B.work;
        let tag = '';
        if (q.customerId)
            tag = `<span class="chip green">${QF.icon('check')} Saved customer</span>`;
        else if (String(q.customer.name).trim())
            tag = `<span class="chip amber">New: saved to Customers automatically</span>`;
        return `<div><div class="card-title"><span class="step">1</span> Customer</div><div class="card-desc">Search a saved customer, or type a new one.</div></div><div class="row">${tag}</div>`;
    }

    function customerCard() {
        const q = B.work;
        const c = q.customer;
        const f = (key, label, req = false, span = '', type = 'text') =>
            `<div class="field ${span}"><label class="label">${label}${req ? ' <span class="req">*</span>' : ''}</label><input class="input" type="${type}" data-bind="customer.${key}" value="${esc(c[key])}"></div>`;
        const head = `<div class="card-head" id="cust-head">${customerHead()}</div>
            ${!sectionOn('customer_details') ? `<div class="alert info" style="margin-bottom:12px">${QF.icon('info')}<div>This layout does not print customer details. They are still needed to send the quotation.</div></div>` : ''}`;
        // A chosen customer is one line; open it only to change something for this quotation.
        if (q.customerId && B.custMode === 'summary') {
            return `${head}
                <div class="cust-summary">
                    <span class="avatar">${esc(QF.initials(c.name))}</span>
                    <div style="min-width:0;flex:1">
                        <div class="strong">${esc(c.name)}${c.company ? ` <span class="muted">· ${esc(c.company)}</span>` : ''}</div>
                        <div class="small muted clip">${esc([c.phone, c.email, [c.city, c.state].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</div>
                    </div>
                    <div class="row" style="flex-wrap:nowrap">
                        <button type="button" class="btn btn-ghost btn-sm" data-act="cust-edit">${QF.icon('edit')} Edit</button>
                        <button type="button" class="btn btn-outline btn-sm" data-act="clear-customer">Change</button>
                    </div>
                </div>`;
        }
        const moreKey = 'cust-more';
        const moreOpen =
            moreKey in B.open
                ? B.open[moreKey]
                : !!(c.address || c.city || c.state || c.gst);
        return `${head}
            <div class="icon-input" style="margin-bottom:14px">${QF.icon('search')}<input class="input" id="cust-search" placeholder="Search saved customers by name, company, phone or email"></div>
            <div class="grid-2">
                ${f('name', 'Customer name', true)}${f('phone', 'Phone', true, '', 'tel')}
                ${f('company', 'Company')}${f('email', 'Email', false, '', 'email')}
            </div>
            <details class="more mt-3" data-open-key="${moreKey}" ${moreOpen ? 'open' : ''}>
                <summary>Address and GST</summary>
                <div class="grid-2 mt-2">
                    ${f('address', 'Address', false, 'span-2')}
                    ${f('city', 'City')}${f('state', 'State')}
                    ${f('gst', 'GST number')}
                </div>
            </details>
            ${q.customerId ? `<div class="row-between mt-2"><p class="hint">Edits here change this quotation only. The saved customer is not changed.</p><button type="button" class="btn btn-ghost btn-sm" data-act="cust-done">Done</button></div>` : ''}`;
    }

    /** The file's items that are not on the quotation yet (a removed line brings its chip back). */
    const chipsLeft = () => {
        const f = B.work.fileItems;
        if (!f || !f.items) return [];
        const used = new Set(
            B.work.lines.map((l) => l.fileItem).filter(Boolean),
        );
        return f.items.filter((c) => !used.has(c.uid));
    };

    /** "Add in one click" shows only what the imported document holds (newquotation.md, decision N7). */
    function fileChipsHtml() {
        const f = B.work.fileItems;
        if (!f || !f.items || !f.items.length) {
            return locked()
                ? ''
                : `<div class="freq"><span class="label small">Add in one click:</span><span class="hint">Import the customer’s CSV or Excel file and its items show up here.</span>
                <button type="button" class="btn btn-ghost btn-sm" data-act="import-file">${QF.icon('sheet')} Import from file</button></div>`;
        }
        const left = chipsLeft();
        const clear = locked()
            ? ''
            : `<button type="button" class="btn btn-ghost btn-sm" data-act="clear-file-items" title="Take this list away. Lines already added stay.">${QF.icon('x')} Clear list</button>`;
        if (!left.length)
            return `<div class="freq"><span class="label small">Add in one click:</span><span class="hint">All ${f.items.length} item${f.items.length === 1 ? '' : 's'} from ${esc(f.name)} are on the quotation.</span>${clear}</div>`;
        const chip = (c) => {
            const pic = c.data.imageId && QF.Img.src(c.data.imageId);
            const price =
                c.data.price > 0 ? ` · ${QF.money(c.data.price)}` : '';
            return `<button type="button" class="chip-btn file-chip" data-act="add-file-item" data-chip="${c.uid}" title="Add ${esc(c.label)}${price ? '' : ' (no price in the file)'}" ${locked() ? 'disabled' : ''}>
                ${pic ? `<img class="chip-pic" src="${esc(pic)}" alt="">` : QF.icon('plus')} ${c.qty} × ${esc(c.label)}${esc(price)}</button>`;
        };
        return `<div class="freq"><span class="label small" title="From ${esc(f.name)}">Add in one click · ${esc(f.name)}:</span>${left.map(chip).join('')}
            ${left.length > 1 && !locked() ? `<button type="button" class="btn btn-ghost btn-sm" data-act="add-all-file-items">${QF.icon('plus')} Add all ${left.length}</button>` : ''}${clear}</div>`;
    }

    function itemsCard() {
        return `
            <div class="card-head">
                <div><div class="card-title"><span class="step">2</span> Items</div><div class="card-desc">Type any item: a bottle, a pen, a machine, a service. A new empty line appears as you fill one. <b>Add group</b> puts items under one heading, such as Phones → MI phone, Redmi phone. Items from an imported file wait below for one click.</div></div>
                <div class="row">
                    <button type="button" class="btn btn-ghost btn-sm" data-act="new-lib-item" title="Add a product to the Items library, with its specs and sub-products, and put it on this quotation">${QF.icon('package')} New library item</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-act="import-file" title="Fill item lines from a CSV or Excel file, or rows copied from a spreadsheet">${QF.icon('sheet')} Import from file</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-act="add-group" title="A heading such as Phones, with items inside it, each with its own price">${QF.icon('layers')} Add group</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-act="repeat-items" title="Add the items of an earlier quotation">${QF.icon('history')} Repeat past items</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-act="bulk-lines" title="Set discount or GST on every line at once">${QF.icon('sliders')} All lines</button>
                </div>
            </div>
            <div id="freq">${fileChipsHtml()}</div>
            <div id="lines">${linesHtml()}</div>
            <datalist id="unit-list">${['nos', 'set', 'pcs', 'kg', 'm', 'sq m', 'hours', 'days', 'visit', 'lot', 'job'].map((u) => `<option value="${u}">`).join('')}</datalist>`;
    }

    function priceHint(line) {
        if (line.type === 'catalog' || !L.isLineUsed(line)) return '';
        const h = L.priceHistory(line, B.work.customerId);
        const pick = h.forCustomer || h.latest;
        if (!pick || QF.num(line.price) === pick.price) return '';
        const who = h.forCustomer
            ? 'to this customer'
            : `to ${esc(pick.customer)}`;
        return `<div class="price-hint">${QF.icon('history')}<span>Last quoted ${who}: <b>${QF.money(pick.price)}</b>${pick.discount ? ` with ${pick.discount}% off` : ''} · ${QF.fmtDate(pick.at)} · ${esc(pick.number)}</span>
            <button type="button" class="btn btn-ghost btn-sm" data-act="use-price" data-uid="${line.uid}" data-price="${pick.price}">Use this price</button></div>`;
    }

    /**
     * One line = what the customer reads: name, qty, price, discount, amount.
     * Fields (Model, Power…), GST and the item name sit under "Details".
     */
    /** How many product photos are on the quotation, with one click to remove them all (decision N3). */
    function photoBar() {
        const n =
            B.work.lines.filter((l) => L.isLineUsed(l) && QF.Img.get(l.image))
                .length + groups().filter((g) => QF.Img.get(g.image)).length;
        if (!n || locked()) return '';
        if (B.work.hideImages)
            return `<div class="photo-bar">${QF.icon('image')}<span>${n} picture${n === 1 ? ' is' : 's are'} hidden on the quotation. Switch off <b>Hide all images</b> under From and signature to print ${n === 1 ? 'it' : 'them'}.</span></div>`;
        return `<div class="photo-bar">${QF.icon('image')}<span>${n} product photo${n === 1 ? '' : 's'} on this quotation, printed at the left of the item or group row.</span>
            <button type="button" class="btn btn-ghost btn-sm" data-act="remove-all-photos" title="Take every product photo off this quotation">${QF.icon('trash')} Remove all product photos</button></div>`;
    }

    /** The product photo sits at the front of the line, as it prints (decision N2). */
    function linePhoto(line, i) {
        const src = QF.Img.src(line.image);
        if (src) {
            return `<span class="line-photo">
                <button type="button" class="line-photo-img" data-act="change-photo" data-uid="${line.uid}" title="Change the photo" aria-label="Change the photo of item ${i + 1}"><img src="${esc(src)}" alt=""></button>
                ${locked() ? '' : `<button type="button" class="photo-x" data-act="remove-photo" data-uid="${line.uid}" title="Remove this photo" aria-label="Remove the photo of item ${i + 1}">${QF.icon('x')}</button>`}</span>`;
        }
        return locked()
            ? ''
            : `<button type="button" class="line-photo add" data-act="add-photo" data-uid="${line.uid}" title="Add a product photo" aria-label="Add a photo for item ${i + 1}">${QF.icon('image')}</button>`;
    }

    /**
     * One generic line for anything sold: a bottle, a pen, a machine, a service.
     * Name, qty, unit, price, discount and amount; description and GST under Details.
     * Typing a name suggests saved items and catalog products, but nothing is required.
     */
    function linesHtml() {
        const lines = B.work.lines;
        B.labels = I.lineLabels(lines);
        return (
            photoBar() +
            compareBar() +
            lines
                .map((line, i) => {
                    const g = line.group ? groupByUid(line.group) : null;
                    const first =
                        g && !(lines[i - 1] && lines[i - 1].group === g.uid);
                    const last =
                        g && !(lines[i + 1] && lines[i + 1].group === g.uid);
                    return (
                        (first ? groupHead(g) : '') +
                        lineHtml(line, i, lines, g) +
                        (last ? groupFoot(g) : '')
                    );
                })
                .join('')
        );
    }

    function groupHead(g) {
        const n = B.work.lines.filter(
            (l) => l.group === g.uid && L.isLineUsed(l),
        ).length;
        return `<div class="group-head" data-group="${g.uid}">
            <span class="group-icon">${QF.icon('layers')}</span>
            ${groupPhoto(g)}
            <input class="input sm group-name" data-bind="group:${g.uid}:name" value="${esc(g.name)}" maxlength="120" placeholder="Group name, e.g. Phones" aria-label="Group name">
            <span class="group-sub"><span class="sub" id="gc-${g.uid}">${n} item${n === 1 ? '' : 's'} · subtotal</span> <b id="gt-${g.uid}">—</b></span>
            ${
                locked()
                    ? ''
                    : `<details class="line-menu"><summary class="btn btn-ghost btn-icon" aria-label="Group actions" title="Group actions">${QF.icon('more')}</summary>
                <div class="menu">
                    <button type="button" data-act="ungroup" data-group="${g.uid}">${QF.icon('x')} Ungroup: keep the items</button>
                    <button type="button" data-act="remove-group" data-group="${g.uid}">${QF.icon('trash')} Remove the group and its items</button>
                </div></details>`
            }
        </div>`;
    }

    /** The group picture sits at the front of the heading, as it prints in the heading row (decision N12). */
    function groupPhoto(g) {
        const src = QF.Img.src(g.image);
        if (src) {
            return `<span class="line-photo">
                <button type="button" class="line-photo-img" data-act="group-photo" data-group="${g.uid}" title="Change the group picture" aria-label="Change the picture of ${esc(g.name || 'the group')}"><img src="${esc(src)}" alt=""></button>
                ${locked() ? '' : `<button type="button" class="photo-x" data-act="remove-group-photo" data-group="${g.uid}" title="Remove this picture" aria-label="Remove the picture of ${esc(g.name || 'the group')}">${QF.icon('x')}</button>`}</span>`;
        }
        return locked()
            ? ''
            : `<button type="button" class="line-photo add" data-act="group-photo" data-group="${g.uid}" title="Add a picture for this group" aria-label="Add a picture for ${esc(g.name || 'the group')}">${QF.icon('image')}</button>`;
    }

    function groupFoot(g) {
        return locked()
            ? '<div class="group-foot"></div>'
            : `<div class="group-foot"><button type="button" class="btn btn-ghost btn-sm" data-act="group-add-item" data-group="${g.uid}">${QF.icon('plus')} Add item inside ${esc(g.name || 'this group')}</button></div>`;
    }

    function lineHtml(line, i, lines, g) {
        {
            const used = L.isLineUsed(line);
            const catalog = line.type === 'catalog';
            const maxDisc = L.lineMaxDiscount(line);
            const key = 'line:' + line.uid;
            const open = key in B.open ? B.open[key] : false;
            // Values from a saved item or a pasted message are kept and shown, never asked for.
            const specChips = Object.entries(line.specs || {})
                .map(([fid, vid]) => {
                    const f = S.field(fid);
                    const v = S.value(vid);
                    return v
                        ? `<span class="chip">${esc(v.value)}${f && f.unit ? ' ' + esc(f.unit) : ''}</span>`
                        : '';
                })
                .join('');
            const no = (B.labels || {})[line.uid] || String(i + 1);
            const child = !!line.parent;
            const fixed = !!line.fixedPrice;
            const followQty = child && (offerOf(line) || {}).follows;
            const menu =
                used && !child
                    ? `<details class="line-menu"><summary class="btn btn-ghost btn-icon" aria-label="More actions for item ${no}" title="More actions">${QF.icon('more')}</summary>
                <div class="menu">
                    <button type="button" data-act="move-up" data-uid="${line.uid}" ${canMove(i, -1) ? '' : 'disabled'}>${QF.icon('arrowUp')} Move up</button>
                    <button type="button" data-act="move-down" data-uid="${line.uid}" ${canMove(i, 1) ? '' : 'disabled'}>${QF.icon('arrowDown')} Move down</button>
                    <button type="button" data-act="dup-line" data-uid="${line.uid}">${QF.icon('copy')} Duplicate</button>
                    ${g ? '' : `<button type="button" data-act="make-group" data-uid="${line.uid}">${QF.icon('layers')} Add items inside (make a group)</button>`}
                    ${catalog ? '' : line.savedItemId && I.item(line.savedItemId) ? `<button type="button" data-act="open-lib-item" data-uid="${line.uid}">${QF.icon('edit')} Open in Items</button>` : `<button type="button" data-act="save-item" data-uid="${line.uid}">${QF.icon('star')} Save to Items for reuse</button>`}
                </div></details>`
                    : '';
            const removeBtn =
                used || g
                    ? `<button type="button" class="btn btn-ghost btn-icon" data-act="remove-line" data-uid="${line.uid}" title="${child ? 'Take this optional extra off' : 'Remove'}" aria-label="Remove item ${no}">${QF.icon(child ? 'x' : 'trash')}</button>`
                    : '';
            return `
            <div class="line ${used ? '' : 'blank'} ${g ? 'in-group' : ''} ${child ? 'kit-child' : ''}" data-line="${line.uid}">
                <div class="line-head">
                    <span class="line-no">${no}</span>
                    ${used ? linePhoto(line, i) : ''}
                    <input class="input sm line-name-input" data-bind="line:${line.uid}:name" data-namesuggest="${line.uid}" value="${esc(line.name)}" maxlength="200"
                        placeholder="${used ? 'Item name' : g ? `Item inside ${esc(g.name || 'the group')}, e.g. MI phone` : 'Item name: anything, e.g. Glass bottle 500 ml, ball pen, laser machine'}" aria-label="Name of item ${i + 1}" ${catalog ? 'readonly title="Catalog name is fixed by the department"' : ''}>
                    ${child ? '<span class="chip green" title="An optional extra the customer chose, priced on its own line">Optional extra</span>' : ''}
                    ${catalog ? `<span class="chip blue" title="Price and GST come from the department catalog">Catalog · max ${maxDisc}% off</span>` : ''}
                    ${fixed && !catalog ? `<span class="chip blue" title="Fixed price from Items; discount capped">Fixed price · max ${maxDisc}% off</span>` : ''}
                    ${menu}${removeBtn}
                </div>
                <div class="money-grid with-unit">
                    <div class="field"><label class="label small">Qty</label><input class="input sm" type="number" min="1" step="1" data-bind="line:${line.uid}:qty" value="${esc(line.qty)}" ${followQty ? 'readonly title="Follows the quantity of the main item"' : ''}></div>
                    <div class="field"><label class="label small" title="A word such as pcs, kg or hours. The number goes in Qty.">Unit</label><input class="input sm" list="unit-list" maxlength="20" data-bind="line:${line.uid}:unit" value="${esc(line.unit || '')}" placeholder="nos"></div>
                    <div class="field"><label class="label small">Unit price (₹)</label><input class="input sm" type="number" min="0" step="0.01" data-bind="line:${line.uid}:price" value="${esc(line.price)}" ${catalog ? 'readonly title="Catalog price is fixed by the department"' : fixed ? 'readonly title="Fixed price, set in Items"' : ''}></div>
                    <div class="field"><label class="label small">Disc. %</label><input class="input sm" type="number" min="0" max="${maxDisc}" step="0.01" data-bind="line:${line.uid}:discount" value="${esc(line.discount)}"></div>
                    <div class="field"><label class="label small" style="text-align:right">Amount</label><div class="line-total" id="lt-${line.uid}">—</div></div>
                </div>${fixed ? '' : priceHint(line)}${used && I.hasKit(line) ? kitHtml(line) : ''}
                <details class="line-details" data-open-key="${key}" ${open ? 'open' : ''}>
                    <summary><span>Details</span><span class="chips">${specChips}<span class="chip">GST ${esc(line.tax)}%</span></span></summary>
                    <div class="grid-2 mt-2">
                        <div class="field"><label class="label small">Description</label><input class="input sm" data-bind="line:${line.uid}:description" value="${esc(line.description)}" maxlength="500" placeholder="Optional: size, colour, what is included"></div>
                        <div class="field" style="max-width:140px"><label class="label small">GST %</label><input class="input sm" type="number" min="0" max="100" step="0.01" data-bind="line:${line.uid}:tax" value="${esc(line.tax)}" ${catalog ? 'readonly' : ''}></div>
                    </div>
                </details>
            </div>`;
        }
    }

    /** "Print a comparison": offered when 2 or more items of one category have specs. Per quotation. */
    function compareBar() {
        const groups = I.compareGroups
            ? I.compareGroups(B.work.lines.filter(L.isLineUsed))
            : [];
        if (!groups.length) return '';
        const what = groups
            .map((g) => `${g.lines.length} × ${esc(g.category)}`)
            .join(', ');
        return `<label class="compare-bar ${B.work.compare ? 'on' : ''}"><input type="checkbox" data-toggle="compare" ${B.work.compare ? 'checked' : ''} ${locked() ? 'disabled' : ''}>
            ${QF.icon('layers')}<span><b>Print a comparison table</b> of ${what}: parameters down, models across, differences highlighted. Their specs then print only in the comparison.</span></label>`;
    }

    /** Under a library item: its spec table, what is included, its optional extras, and a notice when Items changed it. */
    function kitHtml(line) {
        const rows = (line.specRows || []).filter((r) =>
            String(r.name || '').trim(),
        );
        const changed = I.changedRows(line).length;
        const empty = rows.filter((r) => !String(r.value || '').trim()).length;
        const key = I.keySpecs(line.specRows);
        const ro = locked();
        const it = line.savedItemId ? I.item(line.savedItemId) : null;
        const newer =
            !ro &&
            it &&
            !it.archived_at &&
            line.itemVersion &&
            (it.version || 1) > line.itemVersion &&
            line.keepVersion !== it.version;
        const chosen = (o) => kids(line.uid).some((k) => k.offer === o.uid);
        return `<div class="kit">
            ${
                newer
                    ? `<div class="kit-notice">${QF.icon('info')}<span>${esc(it.name)} was updated in Items (version ${it.version}; this line has version ${line.itemVersion}).</span>
                <button type="button" class="btn btn-outline btn-sm" data-act="kit-update" data-uid="${line.uid}">Update this line</button>
                <button type="button" class="btn btn-ghost btn-sm" data-act="kit-keep" data-uid="${line.uid}">Keep as is</button></div>`
                    : ''
            }
            <div class="kit-row">
                <button type="button" class="btn btn-outline btn-sm" data-act="line-specs" data-uid="${line.uid}" title="${ro ? 'See' : 'See or change'} the technical specs of this line">${QF.icon('sliders')} Specs (${rows.length})${changed ? ` <span class="spec-changed" title="${changed} changed from the standard">●</span>` : ''}</button>
                <span class="small muted kit-key">${key ? esc(key) : rows.length ? 'No key specs marked' : 'No specs yet'}${empty ? ` · <span class="text-amber">${empty} empty</span>` : ''}${changed ? ` · ${changed} changed` : ''}</span>
            </div>
            ${
                !line.parent && ((line.included || []).length || !ro)
                    ? `<div class="kit-row"><span class="kit-label">Included</span><span class="chips">
                ${(line.included || []).map((x) => `<span class="chip kit-inc" title="${esc(I.SUB_LABELS[x.label] || '')}${x.note ? ': ' + esc(x.note) : ''}">${esc(x.name)} × ${I.kitQty(x, line.qty)}${ro ? '' : `<button type="button" class="chip-x" data-act="inc-remove" data-uid="${line.uid}" data-inc="${x.uid}" aria-label="Take ${esc(x.name)} off this quotation">${QF.icon('x')}</button>`}</span>`).join('') || '<span class="small muted">Nothing listed</span>'}
                ${ro ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-act="inc-add" data-uid="${line.uid}">${QF.icon('plus')} add</button>`}</span></div>`
                    : ''
            }
            ${
                line.datasheet &&
                I.datasheetFile &&
                I.datasheetFile(line.datasheet)
                    ? `<div class="kit-row"><span class="kit-label">Datasheet</span>
                <label class="check small"><input type="checkbox" data-act="datasheet-toggle" data-uid="${line.uid}" ${line.datasheetOn ? 'checked' : ''} ${ro ? 'disabled' : ''}> Print the datasheet after the quotation (${I.datasheetFile(line.datasheet).pages.length} page${I.datasheetFile(line.datasheet).pages.length === 1 ? '' : 's'})</label></div>`
                    : ''
            }
            ${
                (line.offers || []).length
                    ? `<div class="kit-row"><span class="kit-label">Optional extras</span><span class="kit-offers">
                ${line.offers
                    .map(
                        (
                            o,
                        ) => `<label class="kit-offer ${chosen(o) ? 'on' : ''}"><input type="checkbox" data-act="offer-toggle" data-uid="${line.uid}" data-offer="${o.uid}" ${chosen(o) ? 'checked' : ''} ${ro ? 'disabled' : ''}>
                    <span>${esc(o.name)}</span><span class="muted">${QF.num(o.price) > 0 ? QF.money(o.price) : 'price on quotation'} × ${I.kitQty(o, line.qty)}</span></label>`,
                    )
                    .join('')}
                </span></div>`
                    : ''
            }
        </div>`;
    }

    /** Move only next to a filled line of the same group, so a group always stays together. An add-on moves with its main line. */
    function canMove(i, dir) {
        const lines = B.work.lines;
        const a = lines[i];
        if (!a || a.parent) return false;
        const tops = lines.filter((l) => !l.parent);
        const b = tops[tops.indexOf(a) + dir];
        return !!(
            b &&
            L.isLineUsed(b) &&
            (a.group || null) === (b.group || null)
        );
    }

    function chargesCard() {
        const rows = B.work.charges
            .map(
                (c) => `
            <div class="row" style="align-items:flex-end;margin-bottom:8px" data-charge="${c.uid}">
                <div class="field" style="flex:2;min-width:160px"><label class="label small">Charge</label><input class="input sm" data-bind="charge:${c.uid}:name" value="${esc(c.name)}" placeholder="e.g. Freight"></div>
                <div class="field" style="flex:1;min-width:110px"><label class="label small">Amount (₹)</label><input class="input sm" type="number" min="0" data-bind="charge:${c.uid}:amount" value="${esc(c.amount)}"></div>
                <label class="check" style="height:36px"><input type="checkbox" data-bind="charge:${c.uid}:taxable" ${c.taxable ? 'checked' : ''}> Taxable</label>
                <div class="field" style="width:90px"><label class="label small">GST %</label><input class="input sm" type="number" min="0" max="100" data-bind="charge:${c.uid}:rate" value="${esc(c.rate)}" ${c.taxable ? '' : 'disabled'}></div>
                <button type="button" class="btn btn-ghost btn-icon" data-act="remove-charge" data-uid="${c.uid}" aria-label="Remove charge">${QF.icon('trash')}</button>
            </div>`,
            )
            .join('');
        return `<div class="card-head" style="margin-bottom:${rows ? 12 : 0}px">
                    <div><div class="card-title">Freight and other charges</div><div class="card-desc">${rows ? 'Added on top of the items.' : 'Optional: freight, packing, insurance.'}</div></div>
                    <button type="button" class="btn btn-ghost btn-sm" data-act="add-charge">${QF.icon('plus')} Add charge</button>
                </div>${rows}`;
    }

    /** One-click wording for the terms people retype most. Editable after clicking. */
    const TERM_PRESETS = {
        payment: [
            '100% advance with purchase order.',
            '50% advance with purchase order, balance before dispatch.',
            '30% advance, 70% against proforma invoice before dispatch.',
            '30 days credit from the invoice date.',
        ],
        delivery: [
            'Ex-stock, subject to prior sale.',
            '2 to 3 weeks from purchase order and advance payment.',
            '4 to 6 weeks from purchase order and advance payment.',
            '8 to 10 weeks from purchase order and advance payment.',
        ],
        warranty: [
            '12 months against manufacturing defects. Laser source as per manufacturer warranty.',
            '24 months comprehensive warranty, consumables excluded.',
            '12 months on the machine; consumables and wear parts are not covered.',
        ],
        validity_days: [7, 15, 30, 45],
    };
    const presetLabel = (key, v) =>
        key === 'validity_days'
            ? `${v} days`
            : String(v).replace(/\.$/, '').slice(0, 42) +
              (String(v).length > 43 ? '…' : '');

    /* Terms start as a short summary (they are usually your defaults); "Change" opens the editor. */
    function termsCard() {
        const q = B.work;
        const t = q.terms;
        const head = (btn) =>
            `<div class="card-head"><div><div class="card-title"><span class="step">3</span> Terms</div><div class="card-desc">${B.termsOpen ? 'Click a ready answer or type your own. Changes apply to this quotation only.' : 'Your default terms. Change them for this quotation if needed.'}</div></div>${btn}</div>`;
        if (!B.termsOpen) {
            const row = (k, v) =>
                `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="muted">Not set</span>'}</dd>`;
            return `${head(locked() ? '' : `<button type="button" class="btn btn-outline btn-sm" data-act="terms-open">${QF.icon('edit')} Change</button>`)}
                <dl class="kv">
                    ${row('Payment', t.payment)}${row('Delivery', t.delivery)}${row('Warranty', t.warranty)}
                    <dt>Valid for</dt><dd>${esc(t.validity_days)} days <span class="muted">(until ${QF.fmtDate(S.validUntil(q))})</span></dd>
                    ${t.notes ? row('Notes', t.notes) : ''}${t.other ? row('Other terms', t.other) : ''}
                </dl>`;
        }
        const presets = (key) =>
            `<div class="presets">${TERM_PRESETS[key].map((v, i) => `<button type="button" class="chip-btn ${String(t[key]) === String(v) ? 'on' : ''}" data-act="term-preset" data-key="${key}" data-i="${i}" title="${esc(v)}">${esc(presetLabel(key, v))}</button>`).join('')}</div>`;
        const area = (key, label) =>
            `<div class="field"><label class="label">${label}</label>${TERM_PRESETS[key] ? presets(key) : ''}<textarea class="textarea" rows="2" data-bind="terms.${key}">${esc(t[key])}</textarea></div>`;
        return `${head(`<div class="row"><button type="button" class="btn btn-ghost btn-sm" data-act="save-default-terms" title="Use these terms on every new quotation">${QF.icon('star')} Save as my default</button><button type="button" class="btn btn-primary btn-sm" data-act="terms-close">${QF.icon('check')} Done</button></div>`)}
            <div class="stack">
                ${area('payment', 'Payment terms')}${area('delivery', 'Delivery time')}${area('warranty', 'Warranty')}
                <div class="field"><label class="label">Validity (days)</label>${presets('validity_days')}<input class="input" style="max-width:220px" type="number" min="1" max="365" data-bind="terms.validity_days" value="${esc(t.validity_days)}"></div>
                ${area('notes', 'Notes (printed)')}${area('other', 'Other terms and conditions')}
            </div>`;
    }

    /* ---------- Customer requirement: what was asked, and is it all on the quotation? ---------- */
    const SOURCE_LABEL = {
        phone: 'Phone call',
        whatsapp: 'WhatsApp',
        email: 'Email',
        walk_in: 'Walk-in',
        website: 'Website',
    };

    function requirementCard() {
        const q = B.work;
        const canEdit = !locked();
        const text = String(q.requirement || '').trim();
        const src = q.requirementSource || {};
        const head = `<div class="card-head" style="margin-bottom:10px"><div><div class="card-title">${QF.icon('clipboard')} Customer requirement</div>
            <div class="card-desc">What the customer asked for. Not printed.</div></div>
            ${canEdit && text && !B.reqEdit ? `<button type="button" class="btn btn-ghost btn-sm" data-act="req-edit">${QF.icon('edit')} Edit</button>` : ''}</div>`;

        if (B.reqEdit && canEdit) {
            return `${head}<textarea class="textarea" id="req-input" rows="6" maxlength="4000" placeholder="Type or paste what the customer asked for, one product per line.">${esc(q.requirement || '')}</textarea>
                <div class="row mt-2" style="justify-content:flex-end"><button type="button" class="btn btn-primary btn-sm" data-act="req-done">${QF.icon('check')} Done</button></div>`;
        }
        if (!text) {
            return `${head}<div class="req-empty">
                <p class="small">${canEdit ? 'Paste the customer’s message to fill the quotation and get a checklist of everything they asked for.' : 'No requirement was recorded for this quotation.'}</p>
                ${
                    canEdit
                        ? `<div class="row mt-2"><button type="button" class="btn btn-primary btn-sm" data-act="paste-message">${QF.icon('clipboard')} Paste customer message</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-act="req-edit">Type it instead</button></div>`
                        : ''
                }</div>`;
        }
        const check = L.requirementCheck(q);
        const from =
            src.kind === 'lead'
                ? `<a class="chip blue" href="#/leads?open=${src.leadId}">${QF.icon('inbox')} Lead · ${esc(SOURCE_LABEL[src.source] || 'Lead')} · ${QF.fmtDate(src.at)}</a>`
                : src.kind === 'paste'
                  ? `<span class="chip">${QF.icon('clipboard')} Pasted message · ${QF.fmtDate(src.at)}</span>`
                  : src.kind === 'file'
                    ? `<span class="chip">${QF.icon('sheet')} File · ${esc(src.name || '')} · ${QF.fmtDate(src.at)}</span>`
                    : '<span class="chip">Typed by the salesman</span>';
        const icon = { ok: 'checkCircle', check: 'alert', missing: 'x' };
        const pts = check.points
            .map(
                (x) => `<li class="req-pt ${x.status}">
                <span class="req-ic">${QF.icon(icon[x.status])}</span>
                <div style="min-width:0;flex:1">
                    <div class="small strong">${esc(x.label)}</div>
                    ${x.status === 'missing' ? '<div class="small">Not on the quotation yet.</div>' : `<div class="small muted">Item ${x.index}: ${esc(x.line.name)} · qty ${esc(x.line.qty)}</div>`}
                    ${x.issues.map((t) => `<div class="small req-issue">${esc(t)}</div>`).join('')}
                    ${(x.notes || []).map((t) => `<div class="small req-note">${QF.icon('check')} ${esc(t)}</div>`).join('')}
                </div>
                ${x.status === 'missing' && canEdit ? `<button type="button" class="btn btn-outline btn-sm" data-act="req-add" data-pt="${check.points.indexOf(x)}">${QF.icon('plus')} Add it</button>` : ''}
            </li>`,
            )
            .join('');
        const total = check.points.length;
        return `${head}
            <div class="row" style="margin-bottom:8px">${from}</div>
            <div class="req-text">${esc(text)}</div>
            ${
                total
                    ? `<div class="req-progress mt-3"><div class="row-between small"><b>${check.done} of ${total} on the quotation</b>${check.done === total ? `<span class="chip green">${QF.icon('check')} All covered</span>` : ''}</div>
                <div class="bar"><span style="width:${Math.round((check.done / total) * 100)}%"></span></div></div>
                <ul class="req-list mt-2">${pts}</ul>`
                    : '<p class="small muted mt-2">No product could be read from this text, so there is nothing to tick off. Check it by eye.</p>'
            }
            ${check.extras.length ? `<p class="small muted mt-2">${QF.icon('info')} Not asked for: ${check.extras.map((e) => `Item ${e.index} (${esc(e.line.name)})`).join(', ')}. Fine if you are suggesting it.</p>` : ''}
            ${canEdit ? `<div class="row mt-3"><button type="button" class="btn btn-ghost btn-sm" data-act="paste-message">${QF.icon('clipboard')} Paste another message</button></div>` : ''}`;
    }

    function activityCard() {
        const q = B.work;
        const versions = q.id ? S.versions(q) : [];
        const emails = (q.emails || []).slice().reverse();
        return `<div class="card-title" style="margin-bottom:10px">${QF.icon('history')} Activity</div>
            ${versions.length > 1 ? `<div class="mt-1"><div class="label small">Versions</div><div class="chips mt-1">${versions.map((v) => `<a class="chip ${v.id === q.id ? 'blue' : ''}" href="#/quotations/${v.id}">${v.rev ? 'Rev ' + v.rev : 'Original'} · ${esc(QF.STATUS_LABELS[v.status])}</a>`).join('')}</div></div>` : ''}
            <div class="mt-3"><div class="label small">Email history</div>
                ${emails.length ? `<ul class="timeline mt-2">${emails.map((e) => `<li><span class="dot">${QF.icon('mail')}</span><div><div class="small"><b>${e.kind === 'customer' ? 'To customer' : 'Approval request'}</b> → ${esc(e.toName || e.to)} <span class="muted">(${esc(e.to)})</span></div><div class="small muted">${QF.fmtDateTime(e.at)} · ${e.attach === 'link' ? '15-day link' : 'PDF attached'} · ${esc(S.userName(e.by))}</div>${e.message ? `<div class="small mt-1">“${esc(e.message)}”</div>` : ''}</div></li>`).join('')}</ul>` : '<p class="small muted mt-1">No emails sent yet.</p>'}
            </div>
            <div class="mt-3"><div class="label small">History</div>
                ${
                    (q.history || []).length
                        ? `<ul class="timeline mt-2">${q.history
                              .slice()
                              .reverse()
                              .slice(0, 8)
                              .map(
                                  (h) =>
                                      `<li><span class="dot">${QF.icon('history')}</span><div><div class="small">${esc(h.text)}</div><div class="small muted">${QF.fmtDateTime(h.at)}</div></div></li>`,
                              )
                              .join('')}</ul>`
                        : '<p class="small muted mt-1">Nothing yet.</p>'
                }
            </div>`;
    }

    /* ---------- Live updates (no full re-render, so typing keeps focus) ---------- */
    function updateLive() {
        const q = B.work;
        const calc = L.calc(q);
        const cur = S.state.department.currency;
        const preview = B.root.querySelector('#preview');
        if (preview) {
            preview.innerHTML = QF.renderDocument(QF.buildDocument(q), {
                watermark:
                    q.status === 'draft'
                        ? 'Draft preview: totals are an estimate until the server recalculates on save.'
                        : '',
            });
            // One-click remove on the preview too. Only here: Print, PDF and the link never get the button.
            if (!locked()) {
                preview.querySelectorAll('.qimg[data-qimg]').forEach((pic) => {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'qimg-x';
                    b.dataset.act =
                        { line: 'remove-photo', group: 'remove-group-photo' }[
                            pic.dataset.qimg
                        ] || 'remove-qimage';
                    b.dataset.uid = pic.dataset.uid;
                    b.dataset.group = pic.dataset.uid;
                    b.title = 'Remove this picture from the quotation';
                    b.setAttribute('aria-label', b.title);
                    b.innerHTML = QF.icon('x');
                    pic.appendChild(b);
                });
            }
        }
        const byUid = {};
        calc.lines.forEach((l) => {
            byUid[l.uid] = l;
        });
        q.lines.forEach((l) => {
            const el = B.root.querySelector('#lt-' + l.uid);
            if (el)
                el.textContent = byUid[l.uid]
                    ? QF.money(byUid[l.uid].lineTotal, cur)
                    : '—';
        });
        (q.groups || []).forEach((g) => {
            const el = B.root.querySelector('#gt-' + g.uid);
            const inside = calc.lines.filter((l) => l.group === g.uid);
            if (el)
                el.textContent = QF.money(
                    inside.reduce((a, l) => a + l.lineTotal, 0),
                    cur,
                );
            const count = B.root.querySelector('#gc-' + g.uid);
            if (count)
                count.textContent = `${inside.length} item${inside.length === 1 ? '' : 's'} · subtotal`;
        });
        const sugEl = B.root.querySelector('#title-suggest');
        if (sugEl) {
            const html = titleSuggest();
            if (
                sugEl.innerHTML !== html &&
                !sugEl.contains(document.activeElement)
            )
                sugEl.innerHTML = html;
        }
        const reqEl = B.root.querySelector('#req');
        if (reqEl && !(B.reqEdit && reqEl.contains(document.activeElement)))
            reqEl.innerHTML = requirementCard();
        const checksEl = B.root.querySelector('#checks');
        if (checksEl) {
            const c = L.checks(q);
            checksEl.innerHTML = `<div class="card-title" style="margin-bottom:10px">Checks</div>
                ${c.blocking.length ? `<div class="alert error">${QF.icon('alert')}<div><b>Fix before submitting or sending:</b><ul>${c.blocking.map((b) => `<li>${esc(b.text)}</li>`).join('')}</ul></div></div>` : `<div class="alert success">${QF.icon('checkCircle')}<div>Ready to submit for approval.</div></div>`}
                ${c.warnings.length ? `<div class="alert warn mt-2">${QF.icon('info')}<div><b>Heads-up (not blocking):</b><ul>${c.warnings.map((w) => `<li>${esc(w.text)}</li>`).join('')}</ul></div></div>` : ''}`;
        }
        // Inline invalid markers for values that are typed but wrong.
        const phone = B.root.querySelector('[data-bind="customer.phone"]');
        if (phone)
            phone.setAttribute(
                'aria-invalid',
                String(!!q.customer.phone && !QF.validPhone(q.customer.phone)),
            );
        const email = B.root.querySelector('[data-bind="customer.email"]');
        if (email)
            email.setAttribute(
                'aria-invalid',
                String(!!q.customer.email && !QF.validEmail(q.customer.email)),
            );
        refreshActionBar();
    }

    function refreshActionBar() {
        const bar = B.root.querySelector('#action-bar');
        if (!bar) return;
        const focused =
            document.activeElement && bar.contains(document.activeElement)
                ? document.activeElement.dataset.act
                : null;
        const open = Array.from(
            bar.querySelectorAll('details[data-menu][open]'),
        ).map((d) => d.dataset.menu);
        bar.innerHTML = actionBar();
        open.forEach((k) => {
            const d = bar.querySelector(`details[data-menu="${k}"]`);
            if (d) d.open = true;
        });
        if (focused) {
            const el = bar.querySelector(`[data-act="${focused}"]`);
            if (el) el.focus();
        }
    }

    /** Re-renders one part of the page while keeping the caret where it was. */
    function rerender(selector, html) {
        const el = B.root.querySelector(selector);
        if (!el) return;
        const active = document.activeElement;
        let key = null,
            attr = null,
            start = null,
            end = null;
        if (active && el.contains(active)) {
            for (const a of ['data-bind', 'data-spec']) {
                if (active.hasAttribute(a)) {
                    attr = a;
                    key = active.getAttribute(a);
                    break;
                }
            }
            try {
                start = active.selectionStart;
                end = active.selectionEnd;
            } catch (e) {
                /* number inputs */
            }
        }
        el.innerHTML = html;
        bindAutocompletes();
        if (attr) {
            const again = el.querySelector(`[${attr}="${CSS.escape(key)}"]`);
            if (again) {
                again.focus();
                try {
                    if (start !== null) again.setSelectionRange(start, end);
                } catch (e) {
                    /* ignore */
                }
            }
        }
    }
    const rerenderLines = () => {
        pruneGroups();
        ensureBlank();
        rerender('#lines', linesHtml());
        rerender('#freq', fileChipsHtml());
        updateLive();
    };

    /* ---------- Change handling and auto-save ---------- */
    const scheduleSave = QF.debounce(() => B.autosave(), 1200);

    function setSave(kind, text) {
        B.saveKind = kind;
        B.saveText = text;
        const el = B.root && B.root.querySelector('#save-state');
        if (el) {
            el.className = 'save-state ' + kind;
            el.lastElementChild.textContent = text;
        }
    }

    B.changed = () => {
        if (locked()) return;
        B.dirty = true;
        if (L.canAutosave(B.work)) {
            setSave('busy', 'Saving…');
            scheduleSave();
        } else {
            scheduleSave.cancel();
            setSave(
                'idle',
                B.work.id
                    ? 'Not saved: needs customer name, valid phone and one item'
                    : 'Not saved yet: needs a customer name, phone and one item',
            );
        }
    };

    B.autosave = () => {
        if (!B.work || !B.dirty || locked() || !L.canAutosave(B.work))
            return false;
        const wasNew = !B.work.id;
        const hadCustomer = !!B.work.customerId;
        S.persistQuotation(B.work);
        B.dirty = false;
        B.savedAt = B.work.updated_at;
        setSave('ok', 'Auto-saved just now');
        if (wasNew) {
            history.replaceState(null, '', '#/quotations/' + B.work.id);
            QF.app.syncHash();
            QF.toast(`Draft ${B.work.number} saved.`);
        }
        if (B.work._quickAdded) {
            QF.toast(`${B.work._quickAdded} was added to Customers.`, 'info');
            delete B.work._quickAdded;
        }
        if (!hadCustomer && B.work.customerId)
            rerender('#cust-head', customerHead());
        refreshActionBar();
        const act = B.root.querySelector('#activity');
        if (act) act.innerHTML = activityCard();
        return true;
    };

    /** Called by the router before leaving. true = fine to leave, 'confirm' = ask first. */
    B.beforeLeave = () => {
        if (!B.work || !B.dirty || locked()) return true;
        if (B.autosave()) return true;
        return hasContent(B.work) ? 'confirm' : true;
    };

    setInterval(() => {
        if (
            B.savedAt &&
            B.saveKind === 'ok' &&
            document.querySelector('#save-state')
        )
            setSave('ok', 'Auto-saved ' + QF.ago(B.savedAt));
    }, 20000);

    /* ---------- Item helpers ---------- */
    const lineByUid = (uid) => B.work.lines.find((l) => l.uid === uid);

    function applySaved(line, item, silent = false) {
        Object.assign(line, {
            type: 'custom',
            productId: null,
            savedItemId: item.id,
            name: item.name,
            description: item.description,
            specs: QF.clone(item.specs),
            qty: item.qty,
            price: item.price,
            discount: item.discount,
            tax: item.tax,
            nameEdited: true,
            image: item.image && QF.Img.get(item.image) ? item.image : null,
        });
        // The kit is a snapshot (decision A10). Old add-ons go; the ones ticked by default come when the line is placed.
        if (B.work) dropKids(line.uid);
        Object.assign(line, I.kitFields(item), { offersPending: true });
        if (line.fixedPrice)
            line.discount = Math.min(QF.num(line.discount), line.maxDiscount);
        item.usage += 1;
        item.lastUsed = new Date().toISOString();
        S.save();
        // Price memory: an item without a fixed price takes the last price it was quoted at.
        if (!(QF.num(line.price) > 0) && B.work) {
            const h = L.priceHistory(line, B.work.customerId);
            const pick = h.forCustomer || h.latest;
            if (pick) {
                line.price = pick.price;
                if (!silent)
                    QF.toast(
                        `Price ${QF.money(pick.price)} filled from ${pick.number} (${pick.customer}). Change it if needed.`,
                        'info',
                    );
            }
        }
    }
    function dropKids(uid) {
        const lines = B.work.lines;
        lines.splice(0, lines.length, ...lines.filter((l) => l.parent !== uid));
    }
    function applyCatalog(line, p) {
        if (B.work) dropKids(line.uid);
        I.clearKit(line);
        Object.assign(line, {
            type: 'catalog',
            productId: p.id,
            savedItemId: null,
            name: p.name,
            description: '',
            specs: {},
            qty: 1,
            price: p.price,
            discount: 0,
            tax: p.tax,
            nameEdited: true,
            image: null,
        });
    }
    async function pickInto(uid, apply) {
        const line = lineByUid(uid);
        if (!line) return;
        if (
            QF.num(line.price) > 0 ||
            line.productId ||
            Object.keys(line.specs || {}).length
        ) {
            const ok = await QF.confirm({
                title: 'Replace this line?',
                message:
                    'Item ' +
                    (B.work.lines.indexOf(line) + 1) +
                    ' already has content. Replace it with the item you picked?',
                confirmText: 'Replace',
            });
            if (!ok) return;
        }
        apply(line);
        rerenderLines();
        B.changed();
    }

    function bindAutocompletes() {
        const custInput = B.root.querySelector('#cust-search');
        QF.autocomplete(custInput, {
            source: (text) => {
                if (text.trim().length < 2)
                    return [{ empty: true, html: 'Type at least 2 letters.' }];
                const hits = S.activeCustomers()
                    .map((c) => ({
                        c,
                        m: L.matchScore(text, c.name, [
                            c.company,
                            c.email,
                            QF.digits(c.phone),
                            c.city,
                        ]),
                    }))
                    .filter((x) => x.m.score > 0)
                    .sort((a, b) => b.m.score - a.m.score)
                    .slice(0, 8);
                if (!hits.length) {
                    return [
                        {
                            empty: true,
                            html: `No saved customer matches “${esc(text)}”.`,
                        },
                        {
                            create: true,
                            html: `${QF.icon('plus')} Type this customer by hand`,
                            onPick: () => {
                                B.work.customerId = null;
                                B.work.customer = {
                                    name: /\d/.test(text) ? '' : text.trim(),
                                    company: '',
                                    email: '',
                                    phone: /\d{5,}/.test(text)
                                        ? text.trim()
                                        : '',
                                    address: '',
                                    city: '',
                                    state: '',
                                    gst: '',
                                };
                                custInput.value = '';
                                rerender('#card-customer', customerCard());
                                const target = B.root.querySelector(
                                    B.work.customer.name
                                        ? '[data-bind="customer.phone"]'
                                        : '[data-bind="customer.name"]',
                                );
                                if (target) target.focus();
                                updateLive();
                                B.changed();
                            },
                        },
                    ];
                }
                return hits.map(({ c }) => ({
                    html: `<div><div>${QF.highlight(c.name, text)}${c.company ? ` <span class="sub">· ${QF.highlight(c.company, text)}</span>` : ''}</div><div class="sub">${esc(c.phone)}${c.city ? ' · ' + esc(c.city) : ''}</div></div>`,
                    onPick: () => {
                        B.work.customerId = c.id;
                        B.work.customer = S.customerSnapshot(c);
                        B.custMode = 'summary';
                        custInput.value = '';
                        rerender('#card-customer', customerCard());
                        updateLive();
                        B.changed();
                        QF.toast(`${c.name}'s details filled in.`, 'info');
                    },
                }));
            },
        });

        B.root.querySelectorAll('[data-namesuggest]').forEach((input) => {
            const uid = input.dataset.namesuggest;
            if (input.readOnly) return;
            QF.autocomplete(input, {
                minChars: 2,
                quiet: true,
                source: (text) => {
                    const { saved, catalog, filters } = L.searchItems(text);
                    const out = [];
                    if (filters && filters.length)
                        out.push({
                            header: `Items with ${filters.map((f) => f.label).join(' · ')}`,
                        });
                    else if (saved.length) out.push({ header: 'Items' });
                    if (filters && filters.length && !saved.length)
                        out.push({
                            empty: true,
                            html: `No item has ${esc(filters.map((f) => f.label).join(' and '))}.`,
                        });
                    saved.forEach(({ i }) => {
                        const ks = I.keySpecs(i.specRows);
                        const inc = (i.subItems || []).filter(
                            (x) => x.role === 'included',
                        ).length;
                        const opt = (i.subItems || []).length - inc;
                        out.push({
                            html: `<div><div>${i.isTemplate ? `<b>${QF.highlight(i.templateLabel, text)}</b> <span class="chip">Preset</span>` : QF.highlight(i.name, text)}${i.code ? ` <span class="sub">${esc(i.code)}</span>` : ''}</div>${ks ? `<div class="sub">${esc(ks)}</div>` : ''}<div class="sub">${i.isTemplate ? esc(i.name) + ' · ' : ''}${QF.num(i.price) > 0 ? QF.money(i.price) : 'Price on quotation'}${inc || opt ? ` · ${inc} included · ${opt} optional` : ''} · used ${i.usage}×</div></div>`,
                            onPick: () =>
                                pickInto(uid, (line) => applySaved(line, i)),
                        });
                    });
                    if (catalog.length)
                        out.push({
                            header: 'Department catalog (fixed price)',
                        });
                    catalog.forEach(({ p }) =>
                        out.push({
                            html: `<div><div>${QF.highlight(p.name, text)}</div><div class="sub">${esc(p.sku)} · ${QF.money(p.price)} · GST ${p.tax}%</div></div>`,
                            onPick: () =>
                                pickInto(uid, (line) => applyCatalog(line, p)),
                        }),
                    );
                    if (saved.length || catalog.length)
                        out.push({
                            create: true,
                            html: `${QF.icon('plus')} New library item “${esc(text.trim())}”, with specs and sub-products`,
                            onPick: () => newLibraryItem(text.trim(), uid),
                        });
                    return out;
                },
            });
        });

        B.root.querySelectorAll('[data-spec]').forEach((input) => {
            const [uid, fid] = input.dataset.spec.split(':');
            const fieldId = Number(fid);
            QF.autocomplete(input, {
                source: (text) => {
                    const line = lineByUid(uid);
                    if (!line) return [];
                    const current = line.specs[fieldId]
                        ? S.value(line.specs[fieldId])
                        : null;
                    const q = current && text === current.value ? '' : text;
                    const others = Object.entries(line.specs)
                        .filter(([f]) => Number(f) !== fieldId)
                        .map(([, v]) => v);
                    const results = L.searchValues(fieldId, q, others);
                    const field = S.field(fieldId);
                    const out = results.map((r) => {
                        const notes = [];
                        if (r.linked)
                            notes.push('used with your other choices');
                        if (r.last) notes.push('your last choice');
                        if (r.m.via) notes.push(`matches “${r.m.via}”`);
                        return {
                            html: `<div><div>${QF.highlight(r.v.value, q)}${field.unit ? ' ' + esc(field.unit) : ''}</div>${notes.length ? `<div class="sub">${esc(notes.join(' · '))}</div>` : ''}</div><span class="sub">${r.v.usage}×</span>`,
                            onPick: () => pickValue(uid, fieldId, r.v.id),
                        };
                    });
                    const typed = q.trim();
                    if (typed && !L.findValue(fieldId, typed)) {
                        out.push({
                            create: true,
                            html: `${QF.icon('plus')} Add “${esc(typed)}” as a new value`,
                            onPick: () => {
                                const res = L.addValue(fieldId, typed);
                                if (res.error) {
                                    QF.toast(res.error, 'error');
                                    return;
                                }
                                QF.toast(
                                    `“${res.value.value}” saved to ${field.name}. It will be suggested from now on.`,
                                );
                                pickValue(uid, fieldId, res.value.id);
                            },
                        });
                    }
                    if (!out.length)
                        out.push({
                            empty: true,
                            html: 'No saved values yet. Type one to add it.',
                        });
                    return out;
                },
            });
        });
    }

    function pickValue(uid, fieldId, valueId) {
        const line = lineByUid(uid);
        if (!line) return;
        line.specs[fieldId] = valueId;
        L.recordPick(valueId, Object.values(line.specs));
        if (!line.nameEdited) line.name = L.composeName(line.specs);
        rerenderLines();
        B.changed();
        // Move to the next field box on the same line for fast entry.
        const boxes = [...B.root.querySelectorAll(`[data-spec^="${uid}:"]`)];
        const idx = boxes.findIndex(
            (b) => b.dataset.spec === `${uid}:${fieldId}`,
        );
        const next =
            boxes[idx + 1] ||
            B.root.querySelector(`[data-bind="line:${uid}:price"]`);
        if (next) next.focus();
    }

    /**
     * The Unit box sits next to Qty, so a quantity typed there by mistake ("34") would print as
     * "1 34" and leave the total at qty 1. A unit is a word (pcs, kg, hours), never a bare number:
     * the number is moved to Qty.
     */
    function fixUnit(uid) {
        const line = lineByUid(uid);
        if (!line) return;
        const unit = String(line.unit || '').trim();
        if (!/^\d+([.,]\d+)?$/.test(unit)) {
            line.unit = unit;
            return;
        }
        const n = Math.floor(Number(unit.replace(',', '.')));
        line.unit = '';
        const moved = n >= 1 && Math.floor(QF.num(line.qty)) <= 1;
        if (moved) line.qty = n;
        // In place, not a redraw: the salesman is already moving to the next box.
        const box = (k) =>
            B.root.querySelector(`[data-bind="line:${uid}:${k}"]`);
        if (box('unit')) box('unit').value = '';
        if (box('qty')) box('qty').value = line.qty;
        updateLive();
        B.changed();
        QF.toast(
            moved
                ? `${n} moved to Qty. The unit is a word, such as pcs, kg or hours.`
                : 'The unit is a word, such as pcs, kg or hours. Put the number in Qty.',
            'info',
        );
    }

    /* ---------- Events ---------- */
    function setByBind(bind, el) {
        const q = B.work;
        const value = el.type === 'checkbox' ? el.checked : el.value;
        const parts = bind.split(':');
        if (parts[0] === 'line') {
            const line = lineByUid(parts[1]);
            if (!line) return null;
            line[parts[2]] = value;
            if (parts[2] === 'name')
                line.nameEdited = String(value).trim() !== '';
            return 'line';
        }
        if (parts[0] === 'group') {
            const g = groupByUid(parts[1]);
            if (!g) return null;
            g.name = String(value).slice(0, 120);
            return 'group';
        }
        if (parts[0] === 'charge') {
            const c = q.charges.find((x) => x.uid === parts[1]);
            if (!c) return null;
            c[parts[2]] = value;
            return parts[2] === 'taxable' ? 'charge-structure' : 'charge';
        }
        const [obj, key] = bind.split('.');
        q[obj][key] = value;
        if (
            obj === 'customer' &&
            q.customerId &&
            ['name', 'phone'].includes(key)
        ) {
            // Still the saved customer, with a value changed for this quotation only.
        }
        return obj;
    }

    function bindEvents(root) {
        root.addEventListener('input', (e) => {
            const el = e.target;
            if (el.id === 'q-title') {
                B.work.title = el.value;
                updateLive();
                B.changed();
                return;
            }
            if (el.dataset && el.dataset.qcap) {
                const x = (B.work.images || []).find(
                    (i) => i.uid === el.dataset.qcap,
                );
                if (x) x.caption = el.value.slice(0, 120);
                updateLive();
                B.changed();
                return;
            }
            if (el.id === 'req-input') {
                B.work.requirement = el.value;
                if (!B.work.requirementSource)
                    B.work.requirementSource = {
                        kind: 'typed',
                        at: new Date().toISOString(),
                    };
                updateLive();
                B.changed();
                return;
            }
            if (!el.dataset || !el.dataset.bind || el.type === 'checkbox')
                return;
            const kind = setByBind(el.dataset.bind, el);
            if (kind === 'line') {
                const line = lineByUid(el.dataset.bind.split(':')[1]);
                if (
                    line &&
                    el.dataset.bind.endsWith(':qty') &&
                    !line.parent &&
                    I.hasKit(line)
                ) {
                    syncKidQty(line);
                    const k = B.root.querySelector(
                        `[data-line="${line.uid}"] .kit`,
                    );
                    if (k) k.outerHTML = kitHtml(line);
                }
                const last = B.work.lines[B.work.lines.length - 1];
                if (line === last && L.isLineUsed(line)) {
                    rerenderLines();
                    B.changed();
                    return;
                }
                const box = el.closest('.line');
                if (box) box.classList.toggle('blank', !L.isLineUsed(line));
            }
            if (
                kind === 'customer' &&
                el.dataset.bind === 'customer.name' &&
                !B.work.customerId
            )
                rerender('#cust-head', customerHead());
            updateLive();
            B.changed();
        });

        root.addEventListener('change', (e) => {
            const el = e.target;
            if (el.dataset.bind && /^line:[^:]+:unit$/.test(el.dataset.bind))
                fixUnit(el.dataset.bind.split(':')[1]);
            if (el.dataset.bind && el.type === 'checkbox') {
                const kind = setByBind(el.dataset.bind, el);
                if (kind === 'charge-structure')
                    rerender('#card-charges', chargesCard());
                updateLive();
                B.changed();
            }
            if (el.dataset.toggle === 'profileEdited')
                toggleProfileEdit(el.checked);
            if (el.dataset.toggle === 'signatureOn') {
                B.work.signatureOn = el.checked;
                updateLive();
                B.changed();
            }
            if (el.dataset.toggle === 'compare') {
                B.work.compare = el.checked;
                rerenderLines();
                B.changed();
                QF.toast(
                    el.checked
                        ? 'The comparison table is in the preview, after the item table.'
                        : 'Comparison table removed. Each item’s specs print on their own again.',
                    'info',
                );
            }
            if (el.dataset.toggle === 'hideImages') {
                B.work.hideImages = el.checked;
                rerenderLines();
                B.changed();
                QF.toast(
                    el.checked
                        ? 'All images are hidden on the quotation. They are kept: switch it off to show them again.'
                        : 'Images are shown on the quotation again.',
                    'info',
                );
            }
        });

        // Remember what the salesman expanded, so a redraw does not fold it away.
        root.addEventListener(
            'toggle',
            (e) => {
                const d = e.target;
                if (d.dataset && d.dataset.openKey)
                    B.open[d.dataset.openKey] = d.open;
            },
            true,
        );
        root.addEventListener('mousedown', (e) => {
            root.querySelectorAll('details.line-menu[open]').forEach((d) => {
                if (!d.contains(e.target)) d.open = false;
            });
        });

        // Spec boxes: clearing the text removes the value; other text snaps back to the chosen value.
        root.addEventListener('focusout', (e) => {
            const el = e.target;
            if (!el.dataset || !el.dataset.spec) return;
            setTimeout(() => {
                if (document.activeElement === el) return;
                const [uid, fid] = el.dataset.spec.split(':');
                const line = lineByUid(uid);
                if (!line) return;
                const current = line.specs[fid]
                    ? S.value(line.specs[fid])
                    : null;
                if (!el.value.trim() && current) {
                    delete line.specs[fid];
                    if (!line.nameEdited) line.name = L.composeName(line.specs);
                    rerenderLines();
                    B.changed();
                } else {
                    el.value = current ? current.value : '';
                }
            }, 150);
        });

        root.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-act]');
            if (!btn || btn.disabled) return;
            const inMenu = btn.closest('details.act-menu');
            if (inMenu) inMenu.open = false;
            const act = btn.dataset.act;
            const handler = ACTIONS[act];
            if (handler) {
                e.preventDefault();
                await handler(btn);
            }
        });
    }

    async function toggleProfileEdit(on) {
        if (on) {
            B.work.profileEdited = true;
            rerender('#card-from', fromCard());
            return;
        }
        const ok = await QF.confirm({
            title: 'Use your saved profile again?',
            message:
                'Changes you made to the From section on this quotation will be replaced by your saved profile.',
            confirmText: 'Use saved profile',
        });
        if (ok) {
            B.work.profileEdited = false;
            B.work.profile = S.profileSnapshot(B.work.created_by);
            updateLive();
            B.changed();
        }
        rerender('#card-from', fromCard());
    }

    /** Runs fn on the stored quotation (after saving), then reloads the page state from it. */
    function mutateStored(fn) {
        B.autosave();
        const stored = S.quotation(B.work.id);
        try {
            fn(stored);
        } catch (err) {
            QF.toast(err.message, 'error');
            return false;
        }
        S.save();
        B.work = QF.clone(stored);
        B.dirty = false;
        B.savedAt = stored.updated_at;
        B.saveKind = 'ok';
        B.saveText = 'Saved just now';
        ensureBlank();
        render();
        return true;
    }

    function showProblems(blocking, what) {
        QF.modal({
            title: `Fix these before you ${what}`,
            description: 'The same list is shown live in the Checks card.',
            body: `<ul class="timeline">${blocking.map((b, i) => `<li><span class="dot" style="background:var(--red-50);color:var(--red-600)">${QF.icon('alert')}</span><div class="row-between" style="flex:1"><span>${esc(b.text)}</span><button class="btn btn-outline btn-sm" data-goto="${i}">Go to field</button></div></li>`).join('')}</ul>`,
            footer: '<button class="btn btn-primary" data-close>OK</button>',
            onMount: (el, m) =>
                el.addEventListener('click', (e) => {
                    const g = e.target.closest('[data-goto]');
                    if (!g) return;
                    const target = blocking[Number(g.dataset.goto)].target;
                    m.close();
                    if (
                        target.startsWith('customer.') &&
                        B.custMode === 'summary' &&
                        B.work.customerId
                    ) {
                        B.custMode = 'edit';
                        rerender('#card-customer', customerCard());
                    }
                    if (target.startsWith('terms.') && !B.termsOpen) {
                        B.termsOpen = true;
                        rerender('#card-terms', termsCard());
                    }
                    const field =
                        target === 'items'
                            ? B.root.querySelector(
                                  '.line.blank [data-namesuggest]',
                              ) || B.root.querySelector('[data-namesuggest]')
                            : B.root.querySelector(`[data-bind="${target}"]`);
                    if (field) {
                        const d = field.closest('details');
                        if (d) d.open = true;
                        field.scrollIntoView({ block: 'center' });
                        field.focus();
                    }
                }),
        });
    }

    function emailDialog(kind) {
        const q = B.work;
        const approvers = S.approvers(q.created_by);
        const isApproval = kind === 'approval';
        S.state.lastApprover = S.state.lastApprover || {};
        const remembered = S.state.lastApprover[q.created_by];
        const lastApprover = approvers.some((u) => u.id === remembered)
            ? remembered
            : null;
        const defaultMsg = isApproval
            ? `Please review ${q.number} for ${q.customer.company || q.customer.name}.`
            : `Dear ${q.customer.name || 'Sir/Madam'},\n\nPlease find our quotation ${q.number} attached. It is valid until ${QF.fmtDate(S.validUntil(q))}.\n\nRegards,\n${q.profile.display_name}`;
        const toField = isApproval
            ? `<div class="field"><label class="label" for="em-to">To (approver) <span class="req">*</span></label>
                <select class="select" id="em-to"><option value="">Choose an approver</option>${approvers.map((u) => `<option value="${u.id}" ${lastApprover === u.id ? 'selected' : ''}>${esc(u.name)} · ${esc(u.email)}</option>`).join('')}</select>
                <p class="hint">${lastApprover ? 'Your last approver is chosen for you. ' : ''}Only active users in ${esc(S.state.department.name)} with approval permission. You cannot choose yourself (D3, D13).</p></div>`
            : `<div class="field"><label class="label" for="em-to">To (customer email) <span class="req">*</span></label><input class="input" id="em-to" type="email" value="${esc(q.customer.email)}"><p class="error-text hidden" id="em-to-err"></p></div>`;
        const m = QF.modal({
            title: isApproval ? 'Submit for approval' : 'Send to customer',
            description: isApproval
                ? 'The approver gets an email with a link, logs in, and approves or returns it with a comment.'
                : 'The customer gets an email with the PDF or a 15-day link. Status becomes Sent.',
            body: `<div class="stack">${toField}
                <div class="field"><label class="label" for="em-msg">Description</label><textarea class="textarea" id="em-msg" maxlength="2000" rows="5">${esc(defaultMsg)}</textarea></div>
                <div class="field"><span class="label">Attach</span><div class="row">
                    <label class="check"><input type="radio" name="em-att" value="pdf" checked> Quotation PDF</label>
                    <label class="check"><input type="radio" name="em-att" value="link"> 15-day link</label></div></div>
                <div class="alert info">${QF.icon('info')}<div>Prototype: the email is recorded in the history but not sent. In the real app it is queued; today the server's mail setting only writes to the log file.</div></div>
            </div>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-send>${QF.icon('send')} Send</button>`,
            onMount: (el) => {
                const sendBtn = el.querySelector('[data-send]');
                sendBtn.addEventListener('click', () => {
                    const toEl = el.querySelector('#em-to');
                    const message = el.querySelector('#em-msg').value.trim();
                    const attach = el.querySelector(
                        'input[name="em-att"]:checked',
                    ).value;
                    let to, toName;
                    if (isApproval) {
                        const u = approvers.find(
                            (x) => x.id === Number(toEl.value),
                        );
                        if (!u) {
                            toEl.setAttribute('aria-invalid', 'true');
                            toEl.focus();
                            return;
                        }
                        to = u.email;
                        toName = u.name;
                        S.state.lastApprover[q.created_by] = u.id;
                    } else {
                        to = toEl.value.trim();
                        if (!QF.validEmail(to)) {
                            const err = el.querySelector('#em-to-err');
                            err.textContent = 'Enter a valid email address.';
                            err.classList.remove('hidden');
                            toEl.setAttribute('aria-invalid', 'true');
                            return;
                        }
                        toName = q.customer.name;
                    }
                    // Lock on first click: a double click cannot send twice.
                    sendBtn.disabled = true;
                    sendBtn.innerHTML = 'Sending…';
                    setTimeout(() => {
                        const ok = mutateStored((stored) => {
                            S.transition(
                                stored,
                                isApproval ? 'submit' : 'send',
                                isApproval
                                    ? `Submitted for approval to ${toName}`
                                    : `Sent to customer by email (${to})`,
                            );
                            stored.emails.push({
                                id: S.next('email'),
                                kind: isApproval
                                    ? 'approval_request'
                                    : 'customer',
                                to,
                                toName,
                                message,
                                attach,
                                at: new Date().toISOString(),
                                status: 'sent',
                                by: S.me().id,
                            });
                            if (attach === 'link' && !isApproval)
                                stored.link = newLink();
                            stored.returnComment = null;
                            if (!isApproval && stored.leadId)
                                S.leadActivity(
                                    stored.leadId,
                                    'quotation_version',
                                    `${S.displayNumber(stored)} emailed to the customer.`,
                                );
                        });
                        m.close();
                        if (ok)
                            QF.toast(
                                isApproval
                                    ? `Sent to ${toName} for approval. Status: Pending Approval.`
                                    : `Emailed to ${to}. Status: Sent.`,
                            );
                    }, 500);
                });
            },
        });
    }

    const newLink = () => {
        const chars =
            'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
        let t = '';
        for (let i = 0; i < 24; i++)
            t += chars[Math.floor(Math.random() * chars.length)];
        return {
            token: t,
            created_at: new Date().toISOString(),
            expires_at: QF.addDays(QF.today(), 15),
            revoked_at: null,
        };
    };
    QF.newLink = newLink;
    QF.publicUrl = (token) => location.href.split('#')[0] + '#/q/' + token;

    function layoutDialog() {
        const q = B.work;
        const layouts = S.activeLayouts();
        const option = (l) => {
            const current = l.id === q.layoutId;
            const newer = current && l.version > q.layoutVersion;
            return `<div class="layout-option ${current ? 'current' : ''}">
                <div class="row-between"><div class="row"><b class="strong">${esc(l.title)}</b>${l.isDefault ? '<span class="chip blue">Default</span>' : ''}${current ? '<span class="chip green">Current</span>' : ''}${newer ? `<span class="chip amber">Edited since applied (v${l.version})</span>` : ''}</div><span class="small muted">v${l.version}</span></div>
                ${QF.designSummary ? QF.designSummary(l) : ''}
                <div class="small muted mt-2">Sections</div><div class="chips mt-1">${l.sections
                    .filter((s) => s.on)
                    .map(
                        (s) =>
                            `<span class="chip">${esc(QF.SECTION_LABELS[s.key])}</span>`,
                    )
                    .join('')}</div>
                <div class="small muted mt-2">Columns</div><div class="chips mt-1">${l.columns.map((c) => `<span class="chip">${esc(S.columnLabel(c))}</span>`).join('')}</div>
                <div class="row mt-3">
                    <button class="btn btn-outline btn-sm" data-preview="${l.id}">${QF.icon('eye')} Preview with this quotation</button>
                    <button class="btn btn-primary btn-sm" data-use="${l.id}">${current ? QF.icon('refresh') + ' Re-apply latest version' : QF.icon('check') + ' Use this layout'}</button>
                </div></div>`;
        };
        QF.modal({
            title: 'Change layout',
            description:
                'Everything you entered is kept. Only what is shown changes. Fields hidden by a layout come back when you switch again.',
            size: 'xl',
            body: layouts.length
                ? `<div class="grid-2" style="align-items:start"><div class="stack">${layouts.map(option).join('')}</div><div><div class="label small" style="margin-bottom:6px" id="lp-title">Preview</div><div class="preview-box" id="lp-preview"><p class="muted small">Choose “Preview with this quotation” to see your quotation in that layout before applying it.</p></div></div></div>`
                : `<div class="empty"><span class="strong">No layouts yet</span>Create one in <a href="#/manage/layouts" data-close>Manage Quotation → Layouts</a>.</div>`,
            onMount: (el, m) =>
                el.addEventListener('click', (e) => {
                    const p = e.target.closest('[data-preview]');
                    const u = e.target.closest('[data-use]');
                    if (p) {
                        const l = S.layout(p.dataset.preview);
                        const doc = QF.buildDocument(
                            Object.assign({}, q, {
                                layout: S.layoutSnapshot(l),
                            }),
                        );
                        el.querySelector('#lp-title').textContent =
                            'Preview: ' + l.title;
                        el.querySelector('#lp-preview').innerHTML =
                            QF.renderDocument(doc);
                    }
                    if (u) {
                        const l = S.layout(u.dataset.use);
                        const reapply = l.id === q.layoutId;
                        q.layoutId = l.id;
                        q.layout = S.layoutSnapshot(l);
                        q.layoutVersion = l.version;
                        q.history.push({
                            at: new Date().toISOString(),
                            text: reapply
                                ? `Layout “${l.title}” re-applied (v${l.version})`
                                : `Layout changed to “${l.title}”`,
                        });
                        m.close();
                        B.dirty = true;
                        render();
                        B.changed();
                        QF.toast(
                            reapply
                                ? 'Latest version of the layout applied.'
                                : `Layout changed to ${l.title}.`,
                        );
                    }
                }),
        });
    }

    /* ---------- Less manual work ---------- */

    const emptyCustomer = () => ({
        name: '',
        company: '',
        email: '',
        phone: '',
        address: '',
        city: '',
        state: '',
        gst: '',
    });
    const addHistory = (text) => {
        (B.work.history = B.work.history || []).push({
            at: new Date().toISOString(),
            text,
        });
    };

    /** Builds an item line from one parsed point: catalog product, saved item, or fields. */
    function buildLine(l, qty) {
        const line = blankLine();
        if (l.product) {
            applyCatalog(line, l.product);
            line.qty = qty || l.qty || 1;
            return line;
        }
        if (l.item) applySaved(line, l.item, true);
        const specs = Object.assign({}, line.specs, l.specs);
        l.newValues.forEach((nv) => {
            const r = L.addValue(nv.fieldId, nv.newValue);
            if (r.value) specs[nv.fieldId] = r.value.id;
        });
        line.specs = specs;
        Object.values(specs).forEach((id) =>
            L.recordPick(id, Object.values(specs)),
        );
        if (!l.item) line.name = L.composeName(specs);
        line.qty = qty || l.qty || 1;
        if (!(QF.num(line.price) > 0)) {
            const h = L.priceHistory(line, B.work.customerId);
            const p = h.forCustomer || h.latest;
            if (p) line.price = p.price;
        }
        return line;
    }

    /** Saves the pasted message as a lead and links it to this quotation (plan: "Save query"). */
    function saveAsLead(text, lines, source) {
        const q = B.work;
        let customerId = q.customerId;
        if (!customerId) {
            if (
                !String(q.customer.name).trim() ||
                !QF.validPhone(q.customer.phone)
            ) {
                QF.toast(
                    'Lead not saved: it needs the customer’s name and a valid phone.',
                    'error',
                );
                return;
            }
            const existing = S.customerByPhone(q.customer.phone);
            customerId = existing
                ? existing.id
                : S.createCustomer(q.customer).id;
            q.customerId = customerId;
        }
        const lead = {
            id: S.next('lead'),
            customerId,
            ownerId: S.state.salesUserId,
            text,
            matched: lines[0] ? QF.clone(lines[0].specs) : {},
            source,
            status: 'new',
            lostReason: '',
            nextFollowUp: null,
            followNote: '',
            created_at: new Date().toISOString(),
            archived_at: null,
            activities: [],
        };
        S.state.leads.push(lead);
        S.leadActivity(
            lead.id,
            'note',
            'Saved from a pasted message on Create New Quotation.',
        );
        S.audit('lead.created', text.slice(0, 40));
        q.leadId = lead.id;
        q.requirementSource = {
            kind: 'lead',
            leadId: lead.id,
            source,
            at: lead.created_at,
        };
        S.save();
        QF.toast(
            'Also saved as a lead. It is linked to this quotation.',
            'info',
        );
    }

    /** Replace the blank lines at the end with new ones, then redraw. */
    function placeLines(newLines) {
        B.work.lines = keptLines().concat(newLines);
        ensureBlank();
        B.dirty = true;
        render();
        B.changed();
    }

    /** Paste a whole WhatsApp/email message: customer + every product, in one step. */
    function pasteMessage() {
        let parsed = null;
        QF.modal({
            title: 'Paste customer message',
            description:
                'Paste a WhatsApp message, an email or your call notes. The customer and each product are found for you; untick anything you do not want.',
            size: 'lg',
            body: `<div class="stack">
                <textarea class="textarea" id="pm-text" rows="7" maxlength="4000" placeholder="Hi, Meera from Apex Precision Engineering, +91 20 4455 6677.&#10;We need:&#10;- 2 nos Future X 6 kW for 10 mm MS&#10;- 1 Hertz handheld welder for SS&#10;Please send your best price."></textarea>
                <p class="hint">It recognises phone numbers, emails, saved company names, models, machine types, kW, mm, materials and quantities such as “2 nos” or “qty 3”. One product per line works best.</p>
                <div id="pm-out"></div>
            </div>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-fill disabled>${QF.icon('check')} Fill quotation</button>`,
            onMount: (el, m) => {
                const out = el.querySelector('#pm-out');
                const fillBtn = el.querySelector('[data-fill]');
                const q = B.work;
                const hasCustomer = !!(
                    q.customerId || String(q.customer.name).trim()
                );

                const read = () => {
                    const text = el.querySelector('#pm-text').value;
                    if (text.trim().length < 3) {
                        out.innerHTML = '';
                        fillBtn.disabled = true;
                        return;
                    }
                    parsed = L.parseMessage(text);
                    const c = parsed.customer;
                    const custId = c ? c.id : q.customerId;
                    let cust;
                    if (c) {
                        cust = `<label class="check"><input type="checkbox" id="pm-cust" ${hasCustomer ? '' : 'checked'}> Use saved customer <b>${esc(c.name)}</b>${c.company ? ' · ' + esc(c.company) : ''} <span class="muted">(${esc(c.phone)})</span></label>`;
                    } else if (parsed.phone || parsed.email) {
                        cust = `<div class="row"><label class="check"><input type="checkbox" id="pm-cust" ${hasCustomer ? '' : 'checked'}> New customer</label>
                            <input class="input sm" id="pm-name" placeholder="Customer name" style="max-width:220px"><span class="small muted">${esc([parsed.phone, parsed.email].filter(Boolean).join(' · '))}</span></div>`;
                    } else {
                        cust = `<p class="small muted">No phone number, email or saved company found.${hasCustomer ? ' The customer already on the quotation stays.' : ' Choose the customer on the form afterwards.'}</p>`;
                    }
                    const rows = parsed.lines
                        .map((l, i) => {
                            const probe = {
                                uid: 'probe',
                                savedItemId: l.item ? l.item.id : null,
                                productId: null,
                                specs: Object.assign(
                                    {},
                                    l.item ? l.item.specs : {},
                                    l.specs,
                                ),
                            };
                            const h = L.priceHistory(probe, custId);
                            const known = l.product
                                ? {
                                      price: l.product.price,
                                      from: 'catalog (fixed)',
                                  }
                                : l.item && QF.num(l.item.price) > 0
                                  ? { price: l.item.price, from: 'saved item' }
                                  : h.forCustomer || h.latest
                                    ? {
                                          price: (h.forCustomer || h.latest)
                                              .price,
                                          from: 'last quotation',
                                      }
                                    : null;
                            const chips = Object.values(l.specs)
                                .map(
                                    (id) =>
                                        `<span class="chip blue">${esc(S.valueLabel(id))}</span>`,
                                )
                                .concat(
                                    l.newValues.map(
                                        (nv) =>
                                            `<span class="chip amber">${esc(nv.newValue)} ${esc((S.field(nv.fieldId) || {}).unit || '')} · new</span>`,
                                    ),
                                )
                                .join('');
                            return `<tr><td><input type="checkbox" checked data-pl="${i}" aria-label="Use line ${i + 1}"></td>
                            <td><div class="strong">${esc(l.product ? l.product.name : l.item ? l.item.name : L.composeName(l.specs) || 'Item')}</div>${l.product ? '<span class="chip blue">Catalog</span>' : ''}<div class="chips mt-1">${chips}</div><div class="small muted mt-1">“${esc(l.text.slice(0, 90))}”</div></td>
                            <td><input class="input sm" type="number" min="1" style="width:70px" data-pq="${i}" value="${l.qty}" aria-label="Quantity"></td>
                            <td class="small">${known ? `${QF.money(known.price)}<div class="muted">from ${known.from}</div>` : '<span class="chip amber">Price needed</span>'}</td></tr>`;
                        })
                        .join('');
                    out.innerHTML = `<div class="label small">Customer</div><div class="mt-1">${cust}</div>
                        <div class="label small mt-3">Items found</div>
                        ${
                            parsed.lines.length
                                ? `<div class="table-wrap mt-1"><table class="table"><thead><tr><th></th><th>Item</th><th>Qty</th><th>Price</th></tr></thead><tbody>${rows}</tbody></table></div>`
                                : `<div class="alert warn mt-1">${QF.icon('info')}<div>No product found. Mention a model (Future X, Hertz, REX…) or a machine type (cutting, welding, engraving).</div></div>`
                        }
                        <div class="stack mt-3">
                            ${
                                q.leadId
                                    ? ''
                                    : `<div class="row"><label class="check"><input type="checkbox" id="pm-lead"> Also save it as a lead</label><select class="select sm" id="pm-source" style="width:auto" aria-label="Lead source">${Object.entries(
                                          SOURCE_LABEL,
                                      )
                                          .map(
                                              ([k, v]) =>
                                                  `<option value="${k}">${v}</option>`,
                                          )
                                          .join('')}</select></div>`
                            }
                            <label class="check"><input type="checkbox" id="pm-notes"> Also print the message in Notes</label>
                        </div>`;
                    fillBtn.disabled =
                        !parsed.lines.length && !el.querySelector('#pm-cust');
                };
                el.querySelector('#pm-text').addEventListener(
                    'input',
                    QF.debounce(read, 350),
                );

                fillBtn.addEventListener('click', () => {
                    if (!parsed) return;
                    const custBox = el.querySelector('#pm-cust');
                    if (custBox && custBox.checked) {
                        if (parsed.customer) {
                            B.custMode = 'summary';
                            q.customerId = parsed.customer.id;
                            q.customer = S.customerSnapshot(parsed.customer);
                        } else {
                            const name = el
                                .querySelector('#pm-name')
                                .value.trim();
                            if (!name) {
                                const n = el.querySelector('#pm-name');
                                n.setAttribute('aria-invalid', 'true');
                                n.focus();
                                QF.toast(
                                    'Type the customer’s name, or untick New customer.',
                                    'error',
                                );
                                return;
                            }
                            q.customerId = null;
                            q.customer = Object.assign(emptyCustomer(), {
                                name,
                                phone: parsed.phone,
                                email: parsed.email,
                            });
                        }
                    }
                    const newLines = [];
                    parsed.lines.forEach((l, i) => {
                        const cb = out.querySelector(`[data-pl="${i}"]`);
                        if (!cb || !cb.checked) return;
                        newLines.push(
                            buildLine(
                                l,
                                Math.max(
                                    1,
                                    Math.floor(
                                        QF.num(
                                            out.querySelector(
                                                `[data-pq="${i}"]`,
                                            ).value,
                                        ),
                                    ) || 1,
                                ),
                            ),
                        );
                    });
                    // The message stays on screen as the requirement to check against.
                    const pasted = el.querySelector('#pm-text').value.trim();
                    q.requirement =
                        q.requirement &&
                        q.requirement.trim() &&
                        q.requirement.trim() !== pasted
                            ? q.requirement.trim() + '\n\n' + pasted
                            : pasted;
                    if (!q.requirementSource)
                        q.requirementSource = {
                            kind: 'paste',
                            at: new Date().toISOString(),
                        };
                    if (
                        el.querySelector('#pm-lead') &&
                        el.querySelector('#pm-lead').checked
                    )
                        saveAsLead(
                            pasted,
                            newLines,
                            el.querySelector('#pm-source').value,
                        );
                    if (
                        el.querySelector('#pm-notes') &&
                        el.querySelector('#pm-notes').checked
                    ) {
                        q.terms.notes =
                            (q.terms.notes ? q.terms.notes + '\n' : '') +
                            'Customer requirement: ' +
                            el.querySelector('#pm-text').value.trim();
                    }
                    if (newLines.length)
                        addHistory(
                            `${newLines.length} item${newLines.length === 1 ? '' : 's'} filled from a pasted message`,
                        );
                    m.close();
                    placeLines(newLines);
                    const unpriced = newLines.filter(
                        (l) => !(QF.num(l.price) > 0),
                    ).length;
                    QF.toast(
                        `Filled ${newLines.length} item${newLines.length === 1 ? '' : 's'}${custBox && custBox.checked ? ' and the customer' : ''}.${unpriced ? ` Add the price on ${unpriced} line${unpriced === 1 ? '' : 's'}.` : ''}`,
                        unpriced ? 'info' : 'success',
                    );
                    if (unpriced) {
                        const first = newLines.find(
                            (l) => !(QF.num(l.price) > 0),
                        );
                        const box = B.root.querySelector(
                            `[data-bind="line:${first.uid}:price"]`,
                        );
                        if (box) {
                            box.scrollIntoView({ block: 'center' });
                            box.focus();
                        }
                    }
                });
            },
        });
    }

    /** Repeat orders: add the items (and prices) of an earlier quotation. */
    function repeatDialog() {
        const q = B.work;
        const list = S.quotations().filter(
            (x) => x.id !== q.id && x.lines.some(L.isLineUsed),
        );
        const mine = (x) =>
            q.customerId && x.customerId === q.customerId ? 1 : 0;
        const rowsHtml = (term) => {
            const t = term.trim();
            const rows = list
                .filter(
                    (x) =>
                        !t ||
                        L.matchScore(
                            t,
                            x.number,
                            [x.customer.name, x.customer.company].concat(
                                x.lines.map((l) => l.name),
                            ),
                        ).score > 0,
                )
                .sort(
                    (a, b) =>
                        mine(b) - mine(a) ||
                        (b.updated_at || '').localeCompare(a.updated_at || ''),
                )
                .slice(0, 12);
            if (!rows.length)
                return '<div class="empty">No quotation matches.</div>';
            return rows
                .map((x) => {
                    const used = x.lines.filter(L.isLineUsed);
                    return `<div class="repeat-row">
                    <div style="min-width:0;flex:1">
                        <div class="row"><b class="strong">${esc(S.displayNumber(x))}</b>${QF.badge(x.status)}${mine(x) ? '<span class="chip green">This customer</span>' : ''}</div>
                        <div class="small mt-1">${esc(x.customer.company || x.customer.name)} · ${QF.fmtDate(x.issueDate)} · ${QF.money(L.calc(x).total)}</div>
                        <div class="small muted mt-1 clip">${used.map((l) => esc(`${l.qty} × ${l.name}`)).join(' · ')}</div>
                    </div>
                    <button type="button" class="btn btn-outline btn-sm" data-repeat="${x.id}">${QF.icon('plus')} Add ${used.length} item${used.length === 1 ? '' : 's'}</button>
                </div>`;
                })
                .join('');
        };
        QF.modal({
            title: 'Repeat items from a past quotation',
            description:
                'Adds those items with the prices quoted then. Items already on this quotation stay. If no customer is chosen yet, that customer is filled too.',
            size: 'lg',
            body: `<div class="icon-input">${QF.icon('search')}<input class="input" id="rp-search" placeholder="Search by customer, number or item"></div><div id="rp-list" class="mt-3">${rowsHtml('')}</div>`,
            onMount: (el, m) => {
                el.querySelector('#rp-search').addEventListener(
                    'input',
                    (e) => {
                        el.querySelector('#rp-list').innerHTML = rowsHtml(
                            e.target.value,
                        );
                    },
                );
                el.addEventListener('click', (e) => {
                    const b = e.target.closest('[data-repeat]');
                    if (!b) return;
                    const src = S.quotation(b.dataset.repeat);
                    const lines = src.lines.filter(L.isLineUsed).map((l) => {
                        const c = QF.clone(l);
                        c.uid = QF.uid('l');
                        if (c.type === 'catalog') {
                            const p = S.state.catalog.find(
                                (x) => x.id === c.productId,
                            );
                            if (p) {
                                c.price = p.price;
                                c.tax = p.tax;
                                c.discount = Math.min(
                                    QF.num(c.discount),
                                    L.lineMaxDiscount(c),
                                );
                            }
                        }
                        return c;
                    });
                    let customerToo = false;
                    if (!q.customerId && !String(q.customer.name).trim()) {
                        const live = src.customerId
                            ? S.customer(src.customerId)
                            : null;
                        if (live && !live.archived_at) {
                            q.customerId = live.id;
                            q.customer = S.customerSnapshot(live);
                            B.custMode = 'summary';
                        } else
                            q.customer = Object.assign(
                                emptyCustomer(),
                                QF.clone(src.customer),
                            );
                        customerToo = true;
                    }
                    addHistory(
                        `${lines.length} item${lines.length === 1 ? '' : 's'} repeated from ${S.displayNumber(src)}`,
                    );
                    m.close();
                    placeLines(lines);
                    QF.toast(
                        `Added ${lines.length} item${lines.length === 1 ? '' : 's'} from ${S.displayNumber(src)}${customerToo ? ' with its customer' : ''}. Check the prices are still right.`,
                    );
                });
            },
        });
    }

    /** One discount or GST for every line (plan D12 shortcut). */
    function bulkDialog() {
        const used = B.work.lines.filter(L.isLineUsed);
        if (!used.length) {
            QF.toast('Add an item first.', 'info');
            return;
        }
        QF.modal({
            title: 'Set for all lines',
            description: `Applies to all ${used.length} item line${used.length === 1 ? '' : 's'}. Leave a box empty to keep each line as it is.`,
            body: `<div class="grid-2">
                <div class="field"><label class="label" for="bk-disc">Discount %</label><input class="input" id="bk-disc" type="number" min="0" max="100" step="0.01" placeholder="e.g. 5"></div>
                <div class="field"><label class="label" for="bk-tax">GST %</label><input class="input" id="bk-tax" type="number" min="0" max="100" step="0.01" placeholder="e.g. 18"></div>
            </div><p class="hint mt-2">Catalog lines keep their fixed GST, and their discount stops at the catalog limit.</p>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-apply>${QF.icon('check')} Apply to all lines</button>`,
            onMount: (el, m) =>
                el
                    .querySelector('[data-apply]')
                    .addEventListener('click', () => {
                        const d = el.querySelector('#bk-disc').value.trim();
                        const t = el.querySelector('#bk-tax').value.trim();
                        const bad = [d, t].some(
                            (v) =>
                                v !== '' &&
                                !(Number(v) >= 0 && Number(v) <= 100),
                        );
                        if (bad) {
                            QF.toast('Use numbers from 0 to 100.', 'error');
                            return;
                        }
                        if (d === '' && t === '') {
                            m.close();
                            return;
                        }
                        let capped = 0;
                        used.forEach((line) => {
                            if (d !== '') {
                                const max = L.lineMaxDiscount(line);
                                line.discount = Math.min(Number(d), max);
                                if (Number(d) > max) capped += 1;
                            }
                            if (t !== '' && line.type !== 'catalog')
                                line.tax = Number(t);
                        });
                        m.close();
                        rerenderLines();
                        B.changed();
                        QF.toast(
                            `Updated ${used.length} line${used.length === 1 ? '' : 's'}.${capped ? ` ${capped} catalog line${capped === 1 ? ' was' : 's were'} capped at the allowed discount.` : ''}`,
                        );
                    }),
        });
    }

    function moveLine(uid, dir) {
        const lines = B.work.lines;
        const i = lines.findIndex((l) => l.uid === uid);
        if (i < 0 || !canMove(i, dir)) return;
        // Swap whole blocks (a line with its add-ons).
        const tops = lines.filter((l) => !l.parent);
        const k = tops.indexOf(lines[i]);
        [tops[k], tops[k + dir]] = [tops[k + dir], tops[k]];
        const all = lines.slice();
        lines.splice(
            0,
            lines.length,
            ...tops.flatMap((t) =>
                [t].concat(all.filter((l) => l.parent === t.uid)),
            ),
        );
        rerenderLines();
        B.changed();
        const btn = B.root.querySelector(
            `[data-act="${dir < 0 ? 'move-up' : 'move-down'}"][data-uid="${uid}"]`,
        );
        if (btn && !btn.disabled) btn.focus();
    }

    /** "Save to Items": the Add item editor opens filled from the line, so specs and sub-products can be added too. */
    function saveLineAsItem(uid) {
        const line = lineByUid(uid);
        if (!line || !String(line.name).trim()) {
            QF.toast('Give the line a name first.', 'info');
            return;
        }
        const preset = {
            name: line.name,
            description: line.description || '',
            specs: QF.clone(line.specs || {}),
            price: QF.num(line.price) || '',
            tax: QF.num(line.tax, 18),
            image: line.image || null,
            unit: line.unit || 'nos',
            subItems: (line.included || []).map((x) => ({
                uid: QF.uid('s'),
                ref: null,
                name: x.name,
                role: 'included',
                label: x.label || 'accessory',
                qty: x.perQty,
                follows: x.follows,
                defaultOn: false,
                price: 0,
                tax: 18,
                unit: x.unit || 'nos',
                note: x.note || '',
            })),
        };
        if (line.specRows)
            preset.specRows = line.specRows.map((r) => {
                const x = Object.assign({}, r);
                delete x.std;
                return x;
            });
        I.openEditor(null, {
            preset,
            onSaved: (it) => {
                const again = lineByUid(uid);
                if (!again) return;
                again.savedItemId = it.id;
                Object.assign(again, {
                    specRows: I.lineSpecRows(it),
                    itemVersion: it.version,
                    code: it.code || '',
                });
                S.audit('item.saved_from_quotation', it.name);
                rerenderLines();
                B.changed();
            },
        });
    }

    /** A new library item from the Create page; once saved it goes on the quotation (on the line it was typed in, if that line is still empty-ish). */
    function newLibraryItem(name = '', uid = null) {
        if (locked()) return;
        I.openEditor(null, {
            presetName: name,
            onSaved: (it) => {
                if (!B.work || locked()) return;
                let line = uid ? lineByUid(uid) : null;
                if (
                    line &&
                    (line.parent ||
                        line.productId ||
                        line.savedItemId ||
                        QF.num(line.price) > 0)
                )
                    line = null;
                if (!line)
                    line = B.work.lines.find(
                        (l) => !L.isLineUsed(l) && !l.parent,
                    );
                if (!line) {
                    line = blankLine();
                    B.work.lines.push(line);
                }
                applySaved(line, it);
                rerenderLines();
                B.changed();
                QF.toast(
                    `${it.name} added as Item ${(B.labels || {})[line.uid] || ''}.${QF.num(line.price) > 0 ? '' : ' Type the price.'}`,
                );
            },
        });
    }

    /** The line's spec table in a panel. Changes stay on this quotation; "Save to item" writes them back. */
    function openLineSpecs(uid) {
        const line = lineByUid(uid);
        if (!line) return;
        const it = line.savedItemId ? I.item(line.savedItemId) : null;
        I.specPanel(line, {
            title: `Technical specs · Item ${(B.labels || {})[uid] || ''}: ${line.name}`,
            readOnly: locked(),
            onApply: (rows) => {
                const again = lineByUid(uid);
                if (!again || locked()) return;
                again.specRows = rows;
                // Layout columns read field values: keep them in step with rows named like a field.
                const mapped = I.specsFromRows(rows);
                again.specs = Object.assign({}, again.specs);
                S.activeFields().forEach((f) => {
                    if (!rows.some((r) => QF.norm(r.name) === QF.norm(f.name)))
                        return;
                    if (mapped[f.id]) again.specs[f.id] = mapped[f.id];
                    else delete again.specs[f.id];
                });
                rerenderLines();
                B.changed();
                const n = I.changedRows(again).length;
                QF.toast(
                    n
                        ? `Specs applied. ${n} value${n === 1 ? '' : 's'} differ from the standard; the approver sees this.`
                        : 'Specs applied.',
                );
            },
            // Decision A7: a fixed-price item is changed only by someone who can approve.
            onSaveToItem:
                it && !it.archived_at && !(it.fixedPrice && !S.me().canApprove)
                    ? (rows) => {
                          it.specRows = rows.map((r) => {
                              const x = Object.assign({}, r);
                              delete x.std;
                              return x;
                          });
                          it.specs = I.specsFromRows(it.specRows);
                          it.version = (it.version || 1) + 1;
                          it.updated_at = new Date().toISOString();
                          it.updated_by = S.me().id;
                          S.audit('library.item_updated', it.name);
                          S.save();
                          const again = lineByUid(uid);
                          if (again) {
                              again.specRows = I.lineSpecRows(it);
                              again.itemVersion = it.version;
                          }
                          rerenderLines();
                          B.changed();
                          QF.toast(
                              `${it.name} saved (version ${it.version}). New quotations start with these values.`,
                          );
                      }
                    : null,
        });
    }

    /** "Update this line": the line takes the item's current specs, included list, extras, name and price; qty and discount stay. */
    async function updateKit(uid) {
        const line = lineByUid(uid);
        const it = line && line.savedItemId ? I.item(line.savedItemId) : null;
        if (!line || !it || locked()) return;
        const changed = I.changedRows(line).length;
        if (changed) {
            const ok = await QF.confirm({
                title: 'Update this line from Items?',
                message: `${changed} spec value${changed === 1 ? '' : 's'} changed on this quotation will go back to the item’s values.`,
                confirmText: 'Update',
            });
            if (!ok || locked() || !lineByUid(uid)) return;
        }
        if (line.parent) {
            // An optional extra's line: only its specs and details follow the item. Price and quantity stay; no sub-products of its own.
            Object.assign(line, {
                specRows: I.lineSpecRows(it),
                specs: QF.clone(it.specs || {}),
                itemVersion: it.version || 1,
                keepVersion: null,
                code: it.code || '',
                hsn: it.hsn || '',
                category: it.category || '',
            });
            rerenderLines();
            B.changed();
            QF.toast(
                `Item ${(B.labels || {})[uid] || ''} now has the specs of ${it.name} (version ${it.version}).`,
            );
            return;
        }
        const keepPrice = line.price;
        const keepDiscount = line.discount;
        const keepSheet = line.datasheetOn && line.datasheet === it.datasheet;
        Object.assign(line, I.kitFields(it), {
            name: it.name,
            description: it.description,
            specs: QF.clone(it.specs || {}),
            tax: it.tax,
            nameEdited: true,
        });
        line.price = QF.num(it.price) > 0 ? it.price : keepPrice;
        line.discount = line.fixedPrice
            ? Math.min(QF.num(keepDiscount), line.maxDiscount)
            : keepDiscount;
        line.datasheetOn = !!keepSheet;
        rerenderLines();
        B.changed();
        QF.toast(
            `Item ${(B.labels || {})[uid] || ''} now matches ${it.name} (version ${it.version}).`,
        );
    }

    function toggleOffer(uid, offerUid, on) {
        const line = lineByUid(uid);
        if (!line || locked()) return;
        const o = (line.offers || []).find((x) => x.uid === offerUid);
        if (!o) return;
        const lines = B.work.lines;
        if (on && !kids(uid).some((k) => k.offer === offerUid)) {
            lines.splice(
                lines.indexOf(line) + 1 + kids(uid).length,
                0,
                I.offerLine(line, o),
            );
        } else if (!on) {
            lines.splice(
                0,
                lines.length,
                ...lines.filter(
                    (k) => !(k.parent === uid && k.offer === offerUid),
                ),
            );
        }
        rerenderLines();
        B.changed();
        if (on && !(QF.num(o.price) > 0))
            QF.toast(`${o.name} added. Type its price.`, 'info');
    }

    /* ---------- Pictures (newquotation.md, section 4) ---------- */
    async function pickPhoto(uid) {
        const line = lineByUid(uid);
        if (!line || locked()) return;
        const item = line.savedItemId
            ? S.state.savedItems.find(
                  (i) => i.id === line.savedItemId && !i.archived_at,
              )
            : null;
        const n = B.work.lines.indexOf(line) + 1;
        const res = await QF.Img.pick({
            title: line.image
                ? 'Change the product photo'
                : 'Add a product photo',
            description: `Item ${n}: ${esc(line.name || 'unnamed item')}. It prints at the left of the item row. PNG, JPG or WebP, up to 5 MB.`,
            sampleLabel: String(line.name || 'Laser machine')
                .split(/[,–]/)[0]
                .trim(),
            item,
        });
        const again = lineByUid(uid);
        if (!res || !again || locked()) return;
        again.image = res.id;
        if (res.saveToItem && item) {
            item.image = res.id;
            S.save();
        }
        rerenderLines();
        B.changed();
        QF.toast(
            res.saveToItem && item
                ? 'Photo added. The saved item uses it too.'
                : 'Photo added.',
        );
    }

    /** One click, no "Are you sure?": Undo instead (decision N3). The library photo is never touched. */
    function removePhotos(uids, gids = []) {
        if (locked()) return;
        const work = B.work;
        // A picture sits on a line or on a group heading; both come off and go back the same way.
        const holder = (x) => (x.group ? groupByUid(x.uid) : lineByUid(x.uid));
        const removed = uids
            .map(lineByUid)
            .filter((l) => l && l.image)
            .map((l) => ({ uid: l.uid, image: l.image }))
            .concat(
                gids
                    .map(groupByUid)
                    .filter((g) => g && g.image)
                    .map((g) => ({ uid: g.uid, image: g.image, group: true })),
            );
        if (!removed.length) return;
        removed.forEach((x) => {
            holder(x).image = null;
        });
        rerenderLines();
        B.changed();
        QF.toast(
            removed.length === 1
                ? 'Photo removed from this quotation.'
                : `${removed.length} product photos removed from this quotation.`,
            'info',
            {
                ms: 8000,
                action: {
                    label: 'Undo',
                    run: () => {
                        if (B.work !== work || locked()) return;
                        removed.forEach((x) => {
                            const h = holder(x);
                            if (h) h.image = x.image;
                        });
                        rerenderLines();
                        B.changed();
                        QF.toast(
                            removed.length === 1
                                ? 'Photo put back.'
                                : 'Photos put back.',
                        );
                    },
                },
            },
        );
    }

    async function pickGroupPhoto(gid) {
        const g = groupByUid(gid);
        if (!g || locked()) return;
        const res = await QF.Img.pick({
            title: g.image ? 'Change the group picture' : 'Add a group picture',
            description: `Group: ${esc(g.name || 'unnamed')}. It prints at the left of the group heading, above the items inside it. PNG, JPG or WebP, up to 5 MB.`,
            sampleLabel: String(g.name || 'Group').slice(0, 30),
        });
        const again = groupByUid(gid);
        if (!res || !again || locked()) return;
        again.image = res.id;
        rerenderLines();
        B.changed();
        QF.toast('Group picture added.');
    }

    function removeQuotationImage(uid) {
        if (locked()) return;
        const work = B.work;
        const list = work.images || [];
        const at = list.findIndex((x) => x.uid === uid);
        if (at < 0) return;
        const [x] = list.splice(at, 1);
        updateLive();
        B.changed();
        QF.toast('Image removed from this quotation.', 'info', {
            ms: 8000,
            action: {
                label: 'Undo',
                run: () => {
                    if (B.work !== work || locked()) return;
                    work.images.splice(Math.min(at, work.images.length), 0, x);
                    updateLive();
                    B.changed();
                    QF.toast('Image put back.');
                },
            },
        });
    }

    /* ---------- Import from file (newquotation.md, section 2) ---------- */
    /** The file's rows become "Add in one click" chips; nothing is added until a chip is clicked (decision N7). */
    function importFile() {
        if (locked()) return;
        QF.Import.dialog({
            q: B.work,
            onApply: (res) => {
                const q = B.work;
                if (res.customer) {
                    if (res.customer.saved) {
                        B.custMode = 'summary';
                        q.customerId = res.customer.saved.id;
                        q.customer = S.customerSnapshot(res.customer.saved);
                    } else {
                        B.custMode = 'edit';
                        q.customerId = null;
                        q.customer = Object.assign(
                            emptyCustomer(),
                            res.customer.typed,
                        );
                    }
                }
                // Plain data only: the catalog row, saved item and new field values are looked up when the chip is clicked.
                const items = res.rows.map(({ r, qty }) => {
                    const free =
                        !r.product &&
                        !r.item &&
                        !Object.keys(r.specs || {}).length &&
                        !(r.newValues || []).length;
                    return {
                        uid: QF.uid('f'),
                        qty,
                        label: String(
                            r.product
                                ? r.product.name
                                : r.item
                                  ? r.item.isTemplate
                                      ? r.item.templateLabel
                                      : r.item.name
                                  : r.name || r.label || 'Item',
                        ).slice(0, 80),
                        data: {
                            productId: r.product ? r.product.id : null,
                            itemId: r.item ? r.item.id : null,
                            specs: QF.clone(r.specs || {}),
                            newValues: QF.clone(r.newValues || []),
                            name: r.name || r.label || '',
                            price: QF.num(r.price),
                            tax: QF.num(r.tax, 18),
                            discount: QF.num(r.discount),
                            description: r.description || '',
                            imageId: r.imageId || null,
                            unit: r.unit || '',
                            free,
                        },
                    };
                });
                q.fileItems = {
                    name: res.fileName,
                    at: new Date().toISOString(),
                    items,
                };
                if (res.keepRequirement) {
                    const text = res.rows
                        .map(
                            ({ r, qty }) =>
                                `${qty} ${r.unit || 'nos'} ${[
                                    r.product
                                        ? r.product.name
                                        : r.name || r.label,
                                ]
                                    .concat(
                                        Object.values(r.specs).map((id) =>
                                            S.valueLabel(id),
                                        ),
                                        r.newValues.map(
                                            (nv) =>
                                                nv.newValue +
                                                ((S.field(nv.fieldId) || {})
                                                    .unit
                                                    ? ' ' +
                                                      S.field(nv.fieldId).unit
                                                    : ''),
                                        ),
                                    )
                                    .filter(Boolean)
                                    .join(' ')}`,
                        )
                        .join('\n');
                    q.requirement =
                        q.requirement && q.requirement.trim()
                            ? q.requirement.trim() + '\n\n' + text
                            : text;
                    if (!q.requirementSource)
                        q.requirementSource = {
                            kind: 'file',
                            name: res.fileName,
                            at: new Date().toISOString(),
                        };
                }
                addHistory(
                    `${items.length} item${items.length === 1 ? '' : 's'} from ${res.fileName} ready to add in one click`,
                );
                B.dirty = true;
                render();
                B.changed();
                const pics = items.filter((c) => c.data.imageId).length;
                QF.toast(
                    `${items.length} item${items.length === 1 ? '' : 's'} from ${res.fileName} are under “Add in one click”${pics ? `, ${pics} with a photo` : ''}${res.customer ? '. The customer is filled in' : ''}. Click one to add it.`,
                );
                const freq = B.root.querySelector('#freq');
                if (freq) freq.scrollIntoView({ block: 'center' });
            },
        });
    }

    /** Builds the quotation line for one chip. */
    function lineFromChip(c) {
        const d = c.data;
        const product = d.productId
            ? S.state.catalog.find((p) => p.id === d.productId)
            : null;
        const item = d.itemId
            ? S.state.savedItems.find(
                  (i) => i.id === d.itemId && !i.archived_at,
              )
            : null;
        let line;
        if (
            !product &&
            !item &&
            (d.free || (!Object.keys(d.specs).length && !d.newValues.length))
        ) {
            line = blankLine();
            line.free = true;
            line.name = d.name || c.label;
            line.nameEdited = true;
            line.qty = c.qty;
            if (d.price > 0) line.price = d.price;
            line.tax = d.tax;
        } else {
            line = buildLine(
                { product, item, specs: d.specs, newValues: d.newValues },
                c.qty,
            );
            if (!product) {
                // A saved item keeps its own name; a new line takes the name from the file.
                if (!item && d.name) {
                    line.name = d.name;
                    line.nameEdited = true;
                }
                if (d.price > 0) line.price = d.price;
                line.tax = d.tax;
            }
        }
        line.discount = Math.min(d.discount, L.lineMaxDiscount(line));
        if (d.description) line.description = d.description;
        if (d.unit) line.unit = d.unit;
        if (d.imageId && QF.Img.get(d.imageId)) line.image = d.imageId;
        line.fileItem = c.uid;
        return line;
    }

    function addFromChips(uids) {
        if (locked()) return;
        const left = chipsLeft().filter((c) => uids.includes(c.uid));
        if (!left.length) return;
        const used = B.work.lines.filter(L.isLineUsed);
        const room = QF.Import.MAX_LINES - used.length;
        if (room <= 0) {
            QF.toast(
                `A quotation holds at most ${QF.Import.MAX_LINES} lines.`,
                'error',
            );
            return;
        }
        const lines = left.slice(0, room).map(lineFromChip);
        B.work.lines = keptLines().concat(lines);
        rerenderLines();
        B.changed();
        const unpriced = lines.filter((l) => !(QF.num(l.price) > 0));
        const first = unpriced[0] || lines[0];
        const box = B.root.querySelector(
            `[data-bind="line:${first.uid}:${unpriced.length ? 'price' : 'qty'}"]`,
        );
        if (box) {
            box.scrollIntoView({ block: 'center' });
            box.focus();
            box.select && box.select();
        }
        const n = B.work.lines.indexOf(lines[0]) + 1;
        const more =
            left.length > lines.length
                ? ` ${left.length - lines.length} did not fit: a quotation holds at most ${QF.Import.MAX_LINES} lines.`
                : '';
        QF.toast(
            `${lines.length === 1 ? `${lines[0].name || 'Item'} added as Item ${n}` : `${lines.length} items added`}.${unpriced.length ? ` Type the price on ${unpriced.length === 1 ? 'it' : unpriced.length + ' lines'}.` : ''}${more}`,
            more || unpriced.length ? 'info' : 'success',
        );
    }

    function clearFileItems() {
        if (locked() || !B.work.fileItems) return;
        const work = B.work;
        const saved = work.fileItems;
        work.fileItems = null;
        rerender('#freq', fileChipsHtml());
        B.changed();
        QF.toast('List cleared. Lines already added stay.', 'info', {
            ms: 8000,
            action: {
                label: 'Undo',
                run: () => {
                    if (B.work !== work || locked()) return;
                    work.fileItems = saved;
                    rerender('#freq', fileChipsHtml());
                    B.changed();
                },
            },
        });
    }

    /* ---------- Groups (decision N11) ---------- */
    const focusName = (uid) => {
        const box = B.root.querySelector(`[data-bind="line:${uid}:name"]`);
        if (box) {
            box.scrollIntoView({ block: 'center' });
            box.focus();
        }
    };
    const roomForLine = () => {
        if (B.work.lines.filter(L.isLineUsed).length < QF.Import.MAX_LINES)
            return true;
        QF.toast(
            `A quotation holds at most ${QF.Import.MAX_LINES} lines.`,
            'error',
        );
        return false;
    };

    /** A new group at the end, with one empty line inside it. */
    async function addGroup() {
        if (locked() || !roomForLine()) return;
        const name = await QF.promptText({
            title: 'Add a group',
            message:
                'A heading with items inside it. Each item keeps its own qty, unit, price, discount and GST, and all of them count in the total. The quotation prints the heading, the items under it, and a subtotal.',
            label: 'Group name',
            placeholder: 'e.g. Phones',
            confirmText: 'Add group',
        });
        if (!name || locked()) return;
        const g = { uid: QF.uid('g'), name: name.trim().slice(0, 120) };
        groups().push(g);
        const line = blankLine();
        line.group = g.uid;
        B.work.lines = keptLines().concat([line]);
        rerenderLines();
        B.changed();
        focusName(line.uid);
    }

    /**
     * From a line's menu: "Phones" typed as a line becomes the heading, and an empty line opens inside it.
     * A line that already has a price or a product stays as the first item inside, under a heading of its name.
     */
    function makeGroup(uid) {
        const line = lineByUid(uid);
        if (!line || locked() || line.group) return;
        const g = {
            uid: QF.uid('g'),
            name:
                String(line.name || '')
                    .trim()
                    .slice(0, 120) || 'Group',
        };
        groups().push(g);
        const priced =
            QF.num(line.price) > 0 ||
            line.productId ||
            line.savedItemId ||
            Object.keys(line.specs || {}).length;
        let target = line;
        if (priced) {
            line.group = g.uid;
            target = blankLine();
            target.group = g.uid;
            B.work.lines.splice(B.work.lines.indexOf(line) + 1, 0, target);
        } else {
            Object.assign(line, {
                name: '',
                nameEdited: false,
                description: '',
                group: g.uid,
            });
        }
        rerenderLines();
        B.changed();
        focusName(target.uid);
        QF.toast(`“${g.name}” is now a group. Type the items inside it.`);
    }

    function addInsideGroup(gid) {
        if (locked() || !groupByUid(gid) || !roomForLine()) return;
        const lines = B.work.lines;
        let at = -1;
        lines.forEach((l, i) => {
            if (l.group === gid) at = i;
        });
        const lastLine = lines[at];
        if (lastLine && !L.isLineUsed(lastLine)) {
            focusName(lastLine.uid);
            return;
        } // one empty line at a time
        const line = blankLine();
        line.group = gid;
        lines.splice(at + 1, 0, line);
        rerenderLines();
        B.changed();
        focusName(line.uid);
    }

    function ungroup(gid) {
        if (locked()) return;
        const work = B.work;
        const g = groupByUid(gid);
        if (!g) return;
        const members = work.lines.filter((l) => l.group === gid);
        members.forEach((l) => {
            delete l.group;
        });
        work.groups = groups().filter((x) => x !== g);
        rerenderLines();
        B.changed();
        QF.toast(
            `Group “${g.name}” removed. Its items stay on the quotation.`,
            'info',
            {
                ms: 8000,
                action: {
                    label: 'Undo',
                    run: () => {
                        if (B.work !== work || locked()) return;
                        work.groups.push(g);
                        members.forEach((l) => {
                            if (work.lines.includes(l)) l.group = gid;
                        });
                        rerenderLines();
                        B.changed();
                    },
                },
            },
        );
    }

    /** One click, with Undo instead of "Are you sure?". */
    function removeGroup(gid) {
        if (locked()) return;
        const work = B.work;
        const g = groupByUid(gid);
        if (!g) return;
        const before = work.lines.slice();
        const beforeGroups = work.groups.slice();
        const n = work.lines.filter(
            (l) => l.group === gid && L.isLineUsed(l),
        ).length;
        work.lines = work.lines.filter((l) => l.group !== gid);
        work.groups = groups().filter((x) => x !== g);
        rerenderLines();
        B.changed();
        QF.toast(
            `Group “${g.name}” and its ${n} item${n === 1 ? '' : 's'} removed.`,
            'info',
            {
                ms: 8000,
                action: {
                    label: 'Undo',
                    run: () => {
                        if (B.work !== work || locked()) return;
                        work.lines = before;
                        work.groups = beforeGroups;
                        rerenderLines();
                        B.changed();
                        QF.toast('Group put back.');
                    },
                },
            },
        );
    }

    const ACTIONS = {
        back: () => {
            location.hash = '#/';
        },
        'import-file': () => importFile(),
        'add-file-item': (btn) => addFromChips([btn.dataset.chip]),
        'add-all-file-items': () => addFromChips(chipsLeft().map((c) => c.uid)),
        'clear-file-items': () => clearFileItems(),
        'add-group': () => addGroup(),
        'make-group': (btn) => makeGroup(btn.dataset.uid),
        'group-add-item': (btn) => addInsideGroup(btn.dataset.group),
        ungroup: (btn) => ungroup(btn.dataset.group),
        'remove-group': (btn) => removeGroup(btn.dataset.group),
        'add-photo': (btn) => pickPhoto(btn.dataset.uid),
        'change-photo': (btn) => pickPhoto(btn.dataset.uid),
        'remove-photo': (btn) => removePhotos([btn.dataset.uid]),
        'remove-all-photos': () =>
            removePhotos(
                B.work.lines.filter((l) => l.image).map((l) => l.uid),
                groups()
                    .filter((g) => g.image)
                    .map((g) => g.uid),
            ),
        'group-photo': (btn) => pickGroupPhoto(btn.dataset.group),
        'remove-group-photo': (btn) => removePhotos([], [btn.dataset.group]),
        'remove-qimage': (btn) => removeQuotationImage(btn.dataset.uid),
        'paste-message': () => pasteMessage(),
        'cust-edit': () => {
            B.custMode = 'edit';
            rerender('#card-customer', customerCard());
            const n = B.root.querySelector('[data-bind="customer.name"]');
            if (n) n.focus();
        },
        'cust-done': () => {
            B.custMode = 'summary';
            rerender('#card-customer', customerCard());
        },
        'terms-open': () => {
            B.termsOpen = true;
            rerender('#card-terms', termsCard());
        },
        'terms-close': () => {
            B.termsOpen = false;
            rerender('#card-terms', termsCard());
        },
        'req-edit': () => {
            B.reqEdit = true;
            const el = B.root.querySelector('#req');
            el.innerHTML = requirementCard();
            const t = el.querySelector('#req-input');
            if (t) {
                t.focus();
                t.setSelectionRange(t.value.length, t.value.length);
            }
        },
        'req-done': () => {
            B.reqEdit = false;
            B.root.querySelector('#req').innerHTML = requirementCard();
        },
        'req-add': (btn) => {
            const check = L.requirementCheck(B.work);
            const pt = check && check.points[Number(btn.dataset.pt)];
            if (!pt) return;
            const line = buildLine(pt.point);
            placeLines([line]);
            QF.toast(
                `Added “${line.name}” as Item ${B.work.lines.indexOf(line) + 1}.${QF.num(line.price) > 0 ? '' : ' Type the price.'}`,
            );
            const box = B.root.querySelector(
                `[data-bind="line:${line.uid}:${QF.num(line.price) > 0 ? 'qty' : 'price'}"]`,
            );
            if (box) {
                box.scrollIntoView({ block: 'center' });
                box.focus();
            }
        },
        'repeat-items': () => repeatDialog(),
        'bulk-lines': () => bulkDialog(),
        'move-up': (btn) => moveLine(btn.dataset.uid, -1),
        'move-down': (btn) => moveLine(btn.dataset.uid, 1),
        'save-item': (btn) => saveLineAsItem(btn.dataset.uid),
        'add-item': (btn) => {
            const item = S.state.savedItems.find(
                (i) => i.id === Number(btn.dataset.item),
            );
            if (!item) return;
            let line = B.work.lines.find((l) => !L.isLineUsed(l));
            if (!line) {
                line = blankLine();
                B.work.lines.push(line);
            }
            applySaved(line, item);
            rerenderLines();
            B.changed();
            const target = B.root.querySelector(
                `[data-bind="line:${line.uid}:${QF.num(line.price) > 0 ? 'qty' : 'price'}"]`,
            );
            if (target) {
                target.focus();
                target.select && target.select();
            }
            QF.toast(
                `${item.isTemplate ? item.templateLabel : item.name} added as Item ${B.work.lines.indexOf(line) + 1}.${QF.num(line.price) > 0 ? '' : ' Type the price.'}`,
            );
        },
        'download-word': () => QF.Word.downloadQuotation(B.work),
        'hand-edit': () => {
            if (statusLocked() || !B.work.id) return;
            if (B.dirty) B.autosave();
            QF.HandEdit.open(B.work, {
                onSave: (manual) => {
                    const q = B.work;
                    const had = handEdited();
                    if (!manual) {
                        if (!had) return;
                        delete q.manual;
                        addHistory(
                            'Hand edits removed: nothing typed differs from the form',
                        );
                    } else {
                        q.manual = manual;
                        addHistory(
                            had
                                ? 'Page edited by hand again'
                                : 'Page edited by hand',
                        );
                    }
                    S.persistQuotation(q);
                    B.dirty = false;
                    B.savedAt = q.updated_at;
                    B.saveText = 'Saved just now';
                    B.saveKind = 'ok';
                    ensureBlank();
                    render();
                    QF.toast(
                        manual
                            ? `Saved. Print, PDF, the link${q.layout && q.layout.word ? ', Download Word' : ''} and the preview now show the page as you typed it.`
                            : 'Nothing typed differs from the form, so the form is back in use.',
                    );
                },
                onDrop: () => ACTIONS['hand-drop-now'](),
            });
        },
        'hand-drop': async () => {
            const ok = await QF.confirm({
                title: 'Back to the form?',
                message:
                    'Your hand edits are removed and the page is made from the form again. You can then change items, prices and everything else in the form.',
                confirmText: 'Remove hand edits',
                danger: true,
            });
            if (ok) ACTIONS['hand-drop-now']();
        },
        'hand-drop-now': () => {
            const q = B.work;
            delete q.manual;
            addHistory('Hand edits removed; back to the form');
            S.persistQuotation(q);
            B.dirty = false;
            B.savedAt = q.updated_at;
            ensureBlank();
            render();
            QF.toast('Hand edits removed. The form is back in use.');
        },
        'word-guide': () => QF.Word.guideDialog(B.work.layout.word.fileId),
        'word-reapply': () => {
            const q = B.work;
            const l = S.layout(q.layoutId);
            if (!l) return;
            q.layout = S.layoutSnapshot(l);
            q.layoutVersion = l.version;
            q.history.push({
                at: new Date().toISOString(),
                text: `Layout “${l.title}” re-applied (v${l.version})`,
            });
            render();
            B.changed();
            QF.toast(
                'The converted Word layout is applied. Check the preview.',
            );
        },
        'word-autofill': () => {
            const q = B.work;
            const l = S.layout(q.layoutId);
            const oldId = q.layout.word.fileId;
            QF.Word.convertDialog(
                oldId,
                (nf) => {
                    if (!QF.Design.commitFile(nf.id)) {
                        QF.toast(
                            'This browser has no room left for the converted file.',
                            'error',
                        );
                        return;
                    }
                    const word = {
                        fileId: nf.id,
                        fileName: nf.name,
                        size: nf.size,
                    };
                    const derived = QF.Word.derive(QF.Word.analyse(nf));
                    // The layout is shared: it gets the converted file as a new version.
                    if (l && l.word && l.word.fileId === oldId) {
                        Object.assign(l, { word }, derived, {
                            version: l.version + 1,
                            updated_at: new Date().toISOString(),
                        });
                        S.audit(
                            'layout.updated',
                            l.title + ' (Word file converted)',
                        );
                    }
                    if (l && l.word && l.word.fileId === nf.id) {
                        q.layout = S.layoutSnapshot(l);
                        q.layoutVersion = l.version;
                    } else
                        q.layout = Object.assign(
                            QF.clone(q.layout),
                            { word },
                            derived,
                        );
                    q.history.push({
                        at: new Date().toISOString(),
                        text: `Word file “${q.layout.title}” converted so it fills itself`,
                    });
                    S.save();
                    QF.Design.gc();
                    render();
                    B.changed();
                    QF.toast(
                        'Done. Your Word file now fills in with this quotation. Check the preview.',
                    );
                },
                {
                    note: l
                        ? `This updates the layout “${l.title}” for everyone in your department. Quotations already made keep their own copy.`
                        : '',
                },
            );
        },
        'use-title': (btn) => {
            B.work.title = btn.dataset.title;
            rerender('#card-title', titleCard());
            updateLive();
            B.changed();
            QF.toast('Title added. Change it if needed.');
        },
        'use-price': (btn) => {
            const line = lineByUid(btn.dataset.uid);
            if (!line) return;
            line.price = Number(btn.dataset.price);
            rerenderLines();
            B.changed();
        },
        'term-preset': (btn) => {
            const key = btn.dataset.key;
            B.work.terms[key] = TERM_PRESETS[key][Number(btn.dataset.i)];
            rerender('#card-terms', termsCard());
            updateLive();
            B.changed();
        },
        'save-default-terms': async () => {
            const t = B.work.terms;
            const ok = await QF.confirm({
                title: 'Save as your default terms?',
                message:
                    'Every new quotation will start with these payment, delivery, warranty and validity terms. Quotations already made are not changed.',
                confirmText: 'Save as default',
            });
            if (!ok) return;
            const p = S.profile(B.work.created_by);
            p.default_payment_terms = t.payment;
            p.default_delivery_terms = t.delivery;
            p.default_warranty_terms = t.warranty;
            p.default_validity_days = Math.max(
                1,
                Math.floor(QF.num(t.validity_days)) || 15,
            );
            p.updated_at = new Date().toISOString();
            S.audit('profile.default_terms_updated', '');
            S.save();
            QF.toast('Saved. New quotations start with these terms.');
        },
        'change-layout': () => layoutDialog(),
        'add-line': () => {
            const line = blankLine();
            B.work.lines.push(line);
            rerender('#lines', linesHtml());
            updateLive();
            const el = B.root.querySelector(`[data-namesuggest="${line.uid}"]`);
            if (el) el.focus();
        },
        'dup-line': (btn) => {
            const idx = B.work.lines.findIndex(
                (l) => l.uid === btn.dataset.uid,
            );
            if (idx < 0 || !L.isLineUsed(B.work.lines[idx])) {
                QF.toast('Fill the line before duplicating it.', 'info');
                return;
            }
            const src = B.work.lines[idx];
            const copy = QF.clone(src);
            copy.uid = QF.uid('l');
            delete copy.fileItem; // removing the original still brings its chip back
            // Its chosen optional extras come along, under the copy.
            const addOns = kids(src.uid).map((k) =>
                Object.assign(QF.clone(k), {
                    uid: QF.uid('l'),
                    parent: copy.uid,
                }),
            );
            B.work.lines.splice(
                idx + 1 + kids(src.uid).length,
                0,
                copy,
                ...addOns,
            );
            rerenderLines();
            B.changed();
            QF.toast(
                `Item ${B.labels[src.uid]} duplicated as Item ${B.labels[copy.uid]}${addOns.length ? `, with its ${addOns.length} optional extra${addOns.length === 1 ? '' : 's'}` : ''}.`,
            );
        },
        'remove-line': async (btn) => {
            const idx = B.work.lines.findIndex(
                (l) => l.uid === btn.dataset.uid,
            );
            if (idx < 0) return;
            const line = B.work.lines[idx];
            // An optional extra comes off in one click, like unticking it.
            if (line.parent) {
                toggleOffer(line.parent, line.offer, false);
                return;
            }
            const addOns = kids(line.uid);
            if (L.isLineUsed(line)) {
                const ok = await QF.confirm({
                    title: `Remove Item ${(B.labels || {})[line.uid] || idx + 1}?`,
                    message: `This line has content. It will be removed from the quotation${addOns.length ? `, with its ${addOns.length} optional extra${addOns.length === 1 ? '' : 's'}` : ''}.`,
                    confirmText: 'Remove',
                    danger: true,
                });
                if (!ok) return;
            }
            const work = B.work;
            const lines = work.lines;
            const before = lines.slice();
            const beforeGroups = (work.groups || []).slice();
            lines.splice(
                0,
                lines.length,
                ...lines.filter((l) => l !== line && l.parent !== line.uid),
            );
            rerenderLines();
            B.changed();
            if (L.isLineUsed(line)) {
                QF.toast(
                    `${line.name || 'Item'} removed${addOns.length ? ` with its ${addOns.length} optional extra${addOns.length === 1 ? '' : 's'}` : ''}.`,
                    'info',
                    {
                        ms: 8000,
                        action: {
                            label: 'Undo',
                            run: () => {
                                if (B.work !== work || locked()) return;
                                work.lines.splice(
                                    0,
                                    work.lines.length,
                                    ...before,
                                );
                                work.groups = beforeGroups;
                                rerenderLines();
                                B.changed();
                            },
                        },
                    },
                );
            }
        },
        'new-lib-item': () => newLibraryItem(),
        'open-lib-item': (btn) => {
            const line = lineByUid(btn.dataset.uid);
            const it = line && I.item(line.savedItemId);
            if (it) I.openEditor(it, { onSaved: () => rerenderLines() });
        },
        'line-specs': (btn) => openLineSpecs(btn.dataset.uid),
        'kit-update': (btn) => updateKit(btn.dataset.uid),
        'kit-keep': (btn) => {
            const line = lineByUid(btn.dataset.uid);
            const it = line && I.item(line.savedItemId);
            if (!it || locked()) return;
            line.keepVersion = it.version;
            rerenderLines();
            B.changed();
        },
        'offer-toggle': (btn) =>
            toggleOffer(btn.dataset.uid, btn.dataset.offer, btn.checked),
        'datasheet-toggle': (btn) => {
            const line = lineByUid(btn.dataset.uid);
            if (!line || locked()) return;
            line.datasheetOn = btn.checked;
            rerenderLines();
            B.changed();
        },
        'inc-remove': (btn) => {
            const line = lineByUid(btn.dataset.uid);
            if (!line || locked()) return;
            const i = (line.included || []).findIndex(
                (x) => x.uid === btn.dataset.inc,
            );
            if (i < 0) return;
            const [gone] = line.included.splice(i, 1);
            rerenderLines();
            B.changed();
            QF.toast(
                `${gone.name} is no longer listed as included on this quotation.`,
                'info',
                {
                    ms: 8000,
                    action: {
                        label: 'Undo',
                        run: () => {
                            const l = lineByUid(line.uid);
                            if (!l || locked()) return;
                            l.included.splice(i, 0, gone);
                            rerenderLines();
                            B.changed();
                        },
                    },
                },
            );
        },
        'inc-add': async (btn) => {
            const line = lineByUid(btn.dataset.uid);
            if (!line || locked()) return;
            const name = await QF.promptText({
                title: 'Add to Included',
                message:
                    'Something supplied with this item at no extra price, on this quotation only. It prints in the “Included” list.',
                label: 'Name',
                placeholder: 'e.g. Spare nozzle set',
                confirmText: 'Add',
            });
            if (!name || locked() || !lineByUid(line.uid)) return;
            (line.included = line.included || []).push({
                uid: QF.uid('s'),
                name: name.trim().slice(0, 200),
                perQty: 1,
                follows: false,
                unit: '',
                label: 'accessory',
                note: '',
            });
            rerenderLines();
            B.changed();
        },
        'add-charge': () => {
            B.work.charges.push(blankCharge());
            rerender('#card-charges', chargesCard());
        },
        'remove-charge': (btn) => {
            B.work.charges = B.work.charges.filter(
                (c) => c.uid !== btn.dataset.uid,
            );
            rerender('#card-charges', chargesCard());
            updateLive();
            B.changed();
        },
        'clear-customer': () => {
            B.custMode = 'edit';
            B.work.customerId = null;
            B.work.customer = {
                name: '',
                company: '',
                email: '',
                phone: '',
                address: '',
                city: '',
                state: '',
                gst: '',
            };
            rerender('#card-customer', customerCard());
            updateLive();
            B.changed();
        },
        print: () => {
            B.autosave();
            QF.openDocumentWindow(B.work, { print: true });
        },
        pdf: () => {
            B.autosave();
            QF.openDocumentWindow(B.work);
        },
        download: () => {
            B.autosave();
            QF.openDocumentWindow(B.work, { print: true });
            QF.toast(
                'Choose “Save as PDF” in the print window. The real app downloads a server-made PDF.',
                'info',
            );
        },
        'generate-link': () => {
            let token;
            mutateStored((stored) => {
                stored.link = newLink();
                token = stored.link.token;
                stored.history.push({
                    at: new Date().toISOString(),
                    text: 'Secure link generated (valid 15 days)',
                });
                S.audit('quotation.link_created', stored.number);
            });
            const url = QF.publicUrl(token);
            QF.modal({
                title: 'Secure link created',
                description: `Valid until ${QF.fmtDate(B.work.link.expires_at)}. You can revoke it at any time.`,
                body: `<div class="field"><label class="label" for="link-url">Link</label><input class="input mono" id="link-url" readonly value="${esc(url)}"></div>
                       <p class="hint mt-2">In the real app this full link is shown only once; the server stores only a SHA-256 hash of the token.</p>`,
                footer: `<a class="btn btn-outline" href="${esc(url)}" target="_blank" rel="noopener">${QF.icon('eye')} Open as customer</a><button class="btn btn-primary" data-copy>${QF.icon('copy')} Copy link</button>`,
                onMount: (el) =>
                    el
                        .querySelector('[data-copy]')
                        .addEventListener('click', () => {
                            const input = el.querySelector('#link-url');
                            input.select();
                            (navigator.clipboard
                                ? navigator.clipboard.writeText(url)
                                : Promise.reject()
                            )
                                .then(() => QF.toast('Link copied.'))
                                .catch(() => {
                                    document.execCommand('copy');
                                    QF.toast('Link copied.');
                                });
                        }),
            });
        },
        'revoke-link': async () => {
            const ok = await QF.confirm({
                title: 'Revoke the link?',
                message:
                    'The customer will see “This link has expired” instead of the quotation. You can generate a new link later.',
                confirmText: 'Revoke link',
                danger: true,
            });
            if (!ok) return;
            mutateStored((stored) => {
                stored.link.revoked_at = new Date().toISOString();
                stored.history.push({
                    at: stored.link.revoked_at,
                    text: 'Secure link revoked',
                });
            });
            QF.toast('Link revoked.');
        },
        submit: () => {
            if (B.dirty) B.autosave();
            const c = L.checks(B.work);
            if (c.blocking.length) {
                showProblems(c.blocking, 'submit for approval');
                return;
            }
            emailDialog('approval');
        },
        send: () => {
            const c = L.checks(B.work);
            const blocking = c.blocking.slice();
            if (!QF.validEmail(B.work.customer.email))
                blocking.push({
                    text: 'Customer email is needed to send the quotation.',
                    target: 'customer.email',
                });
            if (blocking.length) {
                showProblems(blocking, 'send to the customer');
                return;
            }
            emailDialog('customer');
        },
        approve: async () => {
            const ok = await QF.confirm({
                title: 'Approve this quotation?',
                message: `${esc(B.work.number)} for ${esc(B.work.customer.company || B.work.customer.name)}, total ${QF.money(L.calc(B.work).total)}. The salesman can then send it to the customer.`,
                confirmText: 'Approve',
            });
            if (!ok) return;
            if (
                mutateStored((stored) =>
                    S.transition(
                        stored,
                        'approve',
                        `Approved by ${S.me().name}`,
                    ),
                )
            )
                QF.toast('Quotation approved.');
        },
        return: async () => {
            const comment = await QF.promptText({
                title: 'Return with comment',
                message:
                    'The quotation goes back to Draft and your comment is shown at the top of it.',
                label: 'Comment for the salesman',
                multiline: true,
                confirmText: 'Return to salesman',
            });
            if (!comment) return;
            if (
                mutateStored((stored) => {
                    S.transition(
                        stored,
                        'return',
                        `Returned by ${S.me().name}: ${comment}`,
                    );
                    stored.returnComment = comment;
                    stored.returnedBy = S.me().id;
                    stored.returnedAt = new Date().toISOString();
                })
            )
                QF.toast('Returned to the salesman with your comment.');
        },
        accept: async () => {
            const ok = await QF.confirm({
                title: 'Mark as accepted?',
                message:
                    'Use this when the customer has accepted the quotation. The lead moves to Won.',
                confirmText: 'Customer accepted',
            });
            if (!ok) return;
            if (
                mutateStored((stored) =>
                    S.transition(stored, 'accept', 'Customer accepted'),
                )
            )
                QF.toast('Marked as accepted. Lead moved to Won.');
        },
        edit: async () => {
            const q = B.work;
            if (q.status === 'sent') {
                const versions = S.versions(q);
                const open = versions.find((v) => v.status === 'draft');
                if (!open) {
                    const ok = await QF.confirm({
                        title: 'Create a new revision?',
                        message: `This quotation was already sent. Editing creates Rev ${versions[versions.length - 1].rev + 1} as a new draft. The sent version is kept unchanged.`,
                        confirmText: 'Create revision',
                    });
                    if (!ok) return;
                }
                const res = S.reviseOrOpen(S.quotation(q.id));
                QF.toast(
                    res.created
                        ? `Revision ${res.quotation.rev} created as a draft.`
                        : `Opened the revision already in progress (Rev ${res.quotation.rev}).`,
                    'info',
                );
                location.hash = '#/quotations/' + res.quotation.id;
                return;
            }
            const msg =
                q.status === 'pending_approval'
                    ? 'This withdraws it from approval and moves it back to Draft.'
                    : 'The approval is cleared and it moves back to Draft. It will need approval again.';
            const ok = await QF.confirm({
                title: 'Edit this quotation?',
                message: msg,
                confirmText: 'Move to Draft',
            });
            if (!ok) return;
            if (
                mutateStored((stored) =>
                    S.transition(stored, 'unlock', 'Reopened for editing'),
                )
            )
                QF.toast('Back to Draft. You can edit it now.');
        },
        new: async () => {
            if (!B.work.id && hasContent(B.work) && !L.canAutosave(B.work)) {
                const ok = await QF.confirm({
                    title: 'Drop this unsaved quotation?',
                    message:
                        'It cannot be auto-saved yet because it needs a customer name, a valid phone and one item.',
                    confirmText: 'Drop it',
                    danger: true,
                });
                if (!ok) return;
                B.dirty = false;
            } else {
                B.autosave();
            }
            QF.app.go('#/quotations/new', true);
        },
        discard: async () => {
            if (hasContent(B.work)) {
                const ok = await QF.confirm({
                    title: 'Discard this quotation?',
                    message: 'Everything you typed will be cleared.',
                    confirmText: 'Discard',
                    danger: true,
                });
                if (!ok) return;
            }
            B.dirty = false;
            QF.app.go('#/quotations/new', true);
        },
        delete: async () => {
            const ok = await QF.confirm({
                title: 'Delete this draft?',
                message: `${esc(S.displayNumber(B.work))} will be deleted. Only drafts can be deleted.`,
                confirmText: 'Delete draft',
                danger: true,
            });
            if (!ok) return;
            S.deleteQuotation(S.quotation(B.work.id));
            B.dirty = false;
            B.work = null;
            QF.toast('Draft deleted.');
            location.hash = '#/';
        },
    };
})(window.QF);
