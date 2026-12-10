/* Leads (plan 9.3, PDF section 9): saved queries and their quotation status. */
(function (QF) {
    'use strict';
    QF.pages = QF.pages || {};
    const S = QF.S;
    const L = QF.L;
    const esc = QF.esc;

    const SOURCES = {
        phone: 'Phone',
        whatsapp: 'WhatsApp',
        email: 'Email',
        walk_in: 'Walk-in',
        website: 'Website',
    };
    const ACT_ICONS = {
        call: 'phone',
        email: 'mail',
        note: 'note',
        quotation_version: 'file',
        status_change: 'refresh',
    };
    QF.SOURCES = SOURCES;

    const latestQuotation = (lead) => {
        const qs = S.leadQuotations(lead.id);
        return qs[qs.length - 1] || null;
    };
    const customerLabel = (lead) => {
        const c = S.customer(lead.customerId);
        return c ? c.company || c.name : 'Unknown customer';
    };

    QF.pages.leads = (root, params, query) => {
        const f = {
            search: '',
            status: '',
            source: '',
            owner: String(S.state.salesUserId),
            from: '',
            to: '',
        };

        const filtered = () =>
            S.state.leads
                .filter((l) => !l.archived_at)
                .filter((l) => !f.status || l.status === f.status)
                .filter((l) => !f.source || l.source === f.source)
                .filter((l) => !f.owner || String(l.ownerId) === f.owner)
                .filter((l) => !f.from || l.created_at.slice(0, 10) >= f.from)
                .filter((l) => !f.to || l.created_at.slice(0, 10) <= f.to)
                .filter((l) => {
                    if (!f.search) return true;
                    const c = S.customer(l.customerId) || {};
                    return (
                        L.matchScore(f.search, l.text, [
                            c.name,
                            c.company,
                            c.phone,
                        ]).score > 0
                    );
                })
                .sort((a, b) => b.created_at.localeCompare(a.created_at));

        const actionFor = (lead) => {
            if (lead.status === 'new')
                return `<button class="btn btn-primary btn-sm" data-act="create" data-id="${lead.id}">${QF.icon('filePlus')} Create quotation</button>`;
            if (lead.status === 'draft')
                return `<button class="btn btn-outline btn-sm" data-act="open-latest" data-id="${lead.id}">${QF.icon('edit')} Open draft</button>`;
            if (
                ['complete', 'follow_up', 'won'].includes(lead.status) &&
                latestQuotation(lead)
            ) {
                return `<div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><button class="btn btn-outline btn-sm" data-act="open-latest" data-id="${lead.id}">View</button>${lead.status !== 'won' ? `<button class="btn btn-ghost btn-sm" data-act="revise" data-id="${lead.id}">Revise</button>` : ''}</div>`;
            }
            return '';
        };

        const rows = () => {
            const list = filtered();
            if (!list.length)
                return `<tr><td colspan="7"><div class="empty"><span class="strong">No leads match</span>Change the filters, or save a new query.</div></td></tr>`;
            return list
                .map((l) => {
                    const overdue =
                        l.nextFollowUp &&
                        QF.isPast(l.nextFollowUp) &&
                        !['won', 'lost'].includes(l.status);
                    return `<tr class="clickable" data-lead="${l.id}">
                    <td><b class="strong">${esc(customerLabel(l))}</b><div class="small muted">${esc(S.userName(l.ownerId))}</div></td>
                    <td style="max-width:320px"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${QF.highlight(l.text, f.search)}</div></td>
                    <td><span class="chip">${esc(SOURCES[l.source])}</span></td>
                    <td class="small">${QF.fmtDate(l.created_at)}</td>
                    <td>${QF.badge(l.status)}</td>
                    <td>${l.nextFollowUp ? (overdue ? QF.badge('overdue', 'Overdue · ' + QF.fmtDate(l.nextFollowUp)) : `<span class="small">${QF.fmtDate(l.nextFollowUp)}</span>`) : '<span class="muted small">—</span>'}</td>
                    <td class="num">${actionFor(l)}</td></tr>`;
                })
                .join('');
        };

        const counts = () => {
            const active = S.state.leads.filter((l) => !l.archived_at);
            const monthStart = QF.today().slice(0, 8) + '01';
            const sent = S.quotations().filter((q) =>
                q.emails.some(
                    (e) =>
                        e.kind === 'customer' &&
                        e.at.slice(0, 10) >= monthStart,
                ),
            ).length;
            const wonMonth = active.filter(
                (l) =>
                    l.status === 'won' &&
                    l.activities.some(
                        (a) =>
                            a.type === 'status_change' &&
                            a.at.slice(0, 10) >= monthStart,
                    ),
            ).length;
            return `<div class="grid-4" style="margin-bottom:16px">
                ${QF.statCard('New leads', active.filter((l) => l.status === 'new').length, 'No quotation yet', 'inbox', 'blue')}
                ${QF.statCard('Drafts waiting to be sent', active.filter((l) => l.status === 'draft').length, 'Quotation made, not emailed', 'file', 'amber')}
                ${QF.statCard('Sent this month', sent, 'Quotations emailed to customers', 'send', 'indigo')}
                ${QF.statCard('Won this month', wonMonth, `${active.filter((l) => l.status === 'won').length} won in total`, 'trophy', 'green')}
            </div>`;
        };

        const render = () => {
            root.innerHTML = `
                <div class="page-head"><div><h1>Leads</h1><p>Every saved customer requirement, and which quotations still have to be made and sent.</p></div>
                    <div class="page-actions"><button class="btn btn-primary" data-act="new-lead">${QF.icon('plus')} New lead</button></div></div>
                <div id="counts">${counts()}</div>
                <section class="card">
                    <div class="row" style="margin-bottom:14px">
                        <div class="icon-input" style="flex:2;min-width:220px">${QF.icon('search')}<input class="input" id="lf-search" placeholder="Search customer or requirement"></div>
                        <select class="select" id="lf-status" style="flex:1;min-width:140px"><option value="">All statuses</option>${['new', 'draft', 'complete', 'follow_up', 'won', 'lost'].map((s) => `<option value="${s}">${QF.STATUS_LABELS[s]}</option>`).join('')}</select>
                        <select class="select" id="lf-source" style="flex:1;min-width:130px"><option value="">All sources</option>${Object.entries(
                            SOURCES,
                        )
                            .map(
                                ([k, v]) =>
                                    `<option value="${k}">${v}</option>`,
                            )
                            .join('')}</select>
                        <select class="select" id="lf-owner" style="flex:1;min-width:150px"><option value="">All salesmen</option>${S.state.users
                            .filter((u) => !u.canApprove)
                            .map(
                                (u) =>
                                    `<option value="${u.id}" ${String(u.id) === f.owner ? 'selected' : ''}>${u.id === S.state.salesUserId ? 'Mine' : esc(u.name)}</option>`,
                            )
                            .join('')}</select>
                        <input class="input" type="date" id="lf-from" style="width:150px" aria-label="From date">
                        <input class="input" type="date" id="lf-to" style="width:150px" aria-label="To date">
                    </div>
                    <p class="hint" style="margin-bottom:10px">Leads are visible to everyone in the department; the Salesman filter starts on “Mine”.</p>
                    <div class="table-wrap"><table class="table"><thead><tr><th>Customer</th><th>Requirement</th><th>Source</th><th>Date</th><th>Status</th><th>Next follow-up</th><th class="num">Action</th></tr></thead><tbody id="lf-rows">${rows()}</tbody></table></div>
                </section>`;
            const refresh = () => {
                root.querySelector('#lf-rows').innerHTML = rows();
            };
            const bind = (id, key, ev = 'change') =>
                root.querySelector(id).addEventListener(ev, (e) => {
                    f[key] = e.target.value;
                    refresh();
                });
            bind('#lf-search', 'search', 'input');
            bind('#lf-status', 'status');
            bind('#lf-source', 'source');
            bind('#lf-owner', 'owner');
            bind('#lf-from', 'from');
            bind('#lf-to', 'to');
        };
        QF.leadsRefresh = () => {
            const rowsEl = root.querySelector('#lf-rows');
            if (rowsEl) rowsEl.innerHTML = rows();
            const c = root.querySelector('#counts');
            if (c) c.innerHTML = counts();
        };

        root.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-act]');
            if (btn) {
                e.stopPropagation();
                leadAction(btn.dataset.act, S.lead(btn.dataset.id));
                return;
            }
            const tr = e.target.closest('[data-lead]');
            if (tr) openLead(S.lead(tr.dataset.lead));
        });

        render();
        if (query.open && S.lead(query.open)) openLead(S.lead(query.open));
    };

    async function leadAction(act, lead) {
        if (act === 'new-lead') return newLeadDialog();
        if (!lead) return;
        if (act === 'create') {
            location.hash = '#/quotations/new?lead=' + lead.id;
            return;
        }
        if (act === 'open-latest') {
            const q = latestQuotation(lead);
            if (q) location.hash = '#/quotations/' + q.id;
            return;
        }
        if (act === 'revise') {
            const q = latestQuotation(lead);
            if (!q) return;
            if (q.status !== 'sent') {
                location.hash = '#/quotations/' + q.id;
                return;
            }
            const ok = await QF.confirm({
                title: 'Revise this quotation?',
                message: `A new revision of ${esc(S.displayNumber(q))} is created as a draft. The sent version is kept.`,
                confirmText: 'Create revision',
            });
            if (!ok) return;
            const res = S.reviseOrOpen(q);
            location.hash = '#/quotations/' + res.quotation.id;
        }
    }

    function openLead(lead) {
        const render = (el) => {
            const c = S.customer(lead.customerId) || {};
            const qs = S.leadQuotations(lead.id);
            const overdue =
                lead.nextFollowUp &&
                QF.isPast(lead.nextFollowUp) &&
                !['won', 'lost'].includes(lead.status);
            el.querySelector('.modal-body').innerHTML = `
                <div class="row-between"><div class="row">${QF.badge(lead.status)}<span class="chip">${esc(SOURCES[lead.source])}</span><span class="small muted">Saved ${QF.fmtDate(lead.created_at)} by ${esc(S.userName(lead.ownerId))}</span></div></div>
                <div class="card mt-3" style="padding:14px"><div class="label small">Customer</div><div class="strong mt-1">${esc(c.company || c.name)}</div><div class="small">${esc(c.company ? c.name : '')}</div><div class="small muted">${esc([c.phone, c.email].filter(Boolean).join(' · '))}</div></div>
                <div class="mt-3"><div class="label small">Requirement</div><p class="mt-1" style="white-space:pre-wrap">${esc(lead.text)}</p>
                    <div class="chips mt-2">${
                        Object.values(lead.matched || {})
                            .map(
                                (id) =>
                                    `<span class="chip blue">${esc(S.valueLabel(id))}</span>`,
                            )
                            .join('') ||
                        '<span class="small muted">No fields matched.</span>'
                    }</div></div>
                <div class="row mt-3">
                    ${lead.status === 'new' ? `<a class="btn btn-primary btn-sm" href="#/quotations/new?lead=${lead.id}" data-close>${QF.icon('filePlus')} Create quotation</a>` : ''}
                    ${qs.length ? `<a class="btn btn-outline btn-sm" href="#/quotations/${qs[qs.length - 1].id}" data-close>${QF.icon('eye')} Open latest quotation</a>` : ''}
                    ${['complete', 'draft', 'new'].includes(lead.status) ? `<button class="btn btn-outline btn-sm" data-status="follow_up">Follow-up</button>` : ''}
                    ${lead.status !== 'won' ? `<button class="btn btn-success btn-sm" data-status="won">${QF.icon('trophy')} Won</button>` : ''}
                    ${lead.status !== 'lost' ? `<button class="btn btn-danger btn-sm" data-status="lost">Lost</button>` : ''}
                </div>
                ${lead.status === 'lost' && lead.lostReason ? `<div class="alert error mt-3">${QF.icon('info')}<div>Lost: ${esc(lead.lostReason)}</div></div>` : ''}
                <hr class="sep">
                <div class="label">Follow-up ${overdue ? QF.badge('overdue') : ''}</div>
                <div class="grid-2 mt-2"><div class="field"><label class="label small" for="ld-date">Next follow-up date</label><input class="input" type="date" id="ld-date" value="${esc(lead.nextFollowUp || '')}"></div>
                    <div class="field"><label class="label small" for="ld-note">Note</label><input class="input" id="ld-note" value="${esc(lead.followNote)}" placeholder="What to do next"></div></div>
                <div class="row mt-2"><button class="btn btn-outline btn-sm" data-save-follow>${QF.icon('calendar')} Save follow-up</button>${lead.nextFollowUp ? `<button class="btn btn-ghost btn-sm" data-done-follow>${QF.icon('check')} Mark done</button>` : ''}</div>
                <hr class="sep">
                <div class="label">Quotations</div>
                ${qs.length ? `<div class="chips mt-2">${qs.map((q) => `<a class="chip" href="#/quotations/${q.id}" data-close>${esc(S.displayNumber(q))} · ${esc(QF.STATUS_LABELS[q.status])}</a>`).join('')}</div>` : '<p class="small muted mt-1">No quotation yet.</p>'}
                <hr class="sep">
                <div class="label">Activity</div>
                <div class="row mt-2" style="flex-wrap:nowrap"><select class="select sm" id="ld-type" style="width:120px"><option value="call">Call</option><option value="email">Email</option><option value="note">Note</option></select>
                    <input class="input sm" id="ld-act" placeholder="What happened?" style="flex:1"><button class="btn btn-outline btn-sm" data-add-act>Add</button></div>
                <ul class="timeline" style="margin-top:14px">${lead.activities
                    .slice()
                    .reverse()
                    .map(
                        (a) =>
                            `<li><span class="dot">${QF.icon(ACT_ICONS[a.type] || 'note')}</span><div><div class="small">${esc(a.body)}</div><div class="small muted">${QF.fmtDateTime(a.at)} · ${esc(S.userName(a.by))}</div></div></li>`,
                    )
                    .join('')}</ul>`;
        };
        QF.modal({
            title: 'Lead: ' + customerLabel(lead),
            drawer: true,
            onMount: (el) => {
                render(el);
                el.addEventListener('click', async (e) => {
                    const statusBtn = e.target.closest('[data-status]');
                    if (statusBtn) {
                        const to = statusBtn.dataset.status;
                        let reason = '';
                        if (to === 'lost') {
                            reason = await QF.promptText({
                                title: 'Why was this lead lost?',
                                label: 'Reason',
                                placeholder:
                                    'e.g. Price too high, bought elsewhere',
                            });
                            if (!reason) return;
                        }
                        lead.status = to;
                        lead.lostReason = reason;
                        S.leadActivity(
                            lead.id,
                            'status_change',
                            `Marked as ${QF.STATUS_LABELS[to]}${reason ? ': ' + reason : ''}.`,
                        );
                        S.audit('lead.status_changed', to);
                        S.save();
                        render(el);
                        QF.leadsRefresh && QF.leadsRefresh();
                        QF.toast(`Lead marked as ${QF.STATUS_LABELS[to]}.`);
                    }
                    if (e.target.closest('[data-save-follow]')) {
                        lead.nextFollowUp =
                            el.querySelector('#ld-date').value || null;
                        lead.followNote = el
                            .querySelector('#ld-note')
                            .value.trim();
                        if (lead.nextFollowUp)
                            S.leadActivity(
                                lead.id,
                                'note',
                                `Follow-up set for ${QF.fmtDate(lead.nextFollowUp)}${lead.followNote ? ': ' + lead.followNote : ''}.`,
                            );
                        S.save();
                        render(el);
                        QF.leadsRefresh && QF.leadsRefresh();
                        QF.toast('Follow-up saved.');
                    }
                    if (e.target.closest('[data-done-follow]')) {
                        S.leadActivity(
                            lead.id,
                            'note',
                            `Follow-up done${lead.followNote ? ': ' + lead.followNote : ''}.`,
                        );
                        lead.nextFollowUp = null;
                        lead.followNote = '';
                        S.save();
                        render(el);
                        QF.leadsRefresh && QF.leadsRefresh();
                    }
                    if (e.target.closest('[data-add-act]')) {
                        const body = el.querySelector('#ld-act').value.trim();
                        if (!body) {
                            el.querySelector('#ld-act').focus();
                            return;
                        }
                        S.leadActivity(
                            lead.id,
                            el.querySelector('#ld-type').value,
                            body,
                        );
                        S.save();
                        render(el);
                    }
                });
            },
        });
    }

    function newLeadDialog() {
        let customerId = null;
        let matched = {};
        QF.modal({
            title: 'New lead',
            description:
                'Save the customer’s requirement in your own words. It appears on Leads until a quotation is made and sent.',
            size: 'lg',
            body: `<div class="stack">
                <div class="field"><label class="label" for="nl-name">Customer <span class="req">*</span></label>
                    <div id="nl-cust-picked" class="hidden"></div>
                    <div id="nl-fields">
                        <div class="grid-2">
                            <div class="field"><label class="label small" for="nl-name">Name <span class="req">*</span></label><input class="input" id="nl-name" placeholder="Customer or contact name"></div>
                            <div class="field"><label class="label small" for="nl-phone">Phone <span class="req">*</span></label><input class="input" id="nl-phone" type="tel" placeholder="+91 98765 43210"></div>
                            <div class="field"><label class="label small" for="nl-company">Company</label><input class="input" id="nl-company"></div>
                            <div class="field"><label class="label small" for="nl-email">Email</label><input class="input" id="nl-email" type="email"></div>
                        </div>
                        <div id="nl-dup"></div>
                        <p class="hint mt-2">Saved customers appear as you type a name or phone. Pick one to use it, or keep typing for a new customer. A new one is added to Customers when you save the lead.</p>
                    </div>
                </div>
                <div class="field"><label class="label" for="nl-text">Requirement <span class="req">*</span></label><textarea class="textarea" id="nl-text" maxlength="2000" placeholder="Customer needs a 5 kW laser machine that cuts 5 mm mild steel"></textarea>
                    <div class="row mt-1"><button class="btn btn-outline btn-sm" data-find>${QF.icon('search')} Find fields in the text</button><div class="chips" id="nl-matched"></div></div></div>
                <div class="grid-2">
                    <div class="field"><label class="label" for="nl-source">Source</label><select class="select" id="nl-source">${Object.entries(
                        SOURCES,
                    )
                        .map(([k, v]) => `<option value="${k}">${v}</option>`)
                        .join('')}</select></div>
                    <div class="field"><label class="label" for="nl-follow">Next follow-up (optional)</label><input class="input" type="date" id="nl-follow"></div>
                </div>
                <p class="error-text hidden" id="nl-err"></p>
            </div>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-save>${QF.icon('check')} Save lead</button>`,
            onMount: (el, m) => {
                const $ = (sel) => el.querySelector(sel);
                const picked = $('#nl-cust-picked');
                const FIELDS = [
                    '#nl-name',
                    '#nl-phone',
                    '#nl-company',
                    '#nl-email',
                ];
                const pickCustomer = (c) => {
                    customerId = c.id;
                    QF.closeMenus();
                    const place = [
                        c.address,
                        [c.city, c.state].filter(Boolean).join(', '),
                    ]
                        .filter(Boolean)
                        .join(', ');
                    picked.innerHTML = `<div class="cust-summary">
                        <span class="avatar">${esc(QF.initials(c.name))}</span>
                        <div style="min-width:0;flex:1">
                            <div class="strong">${esc(c.name)}${c.company ? ` <span class="muted">· ${esc(c.company)}</span>` : ''} <span class="chip green">${QF.icon('check')} Saved customer</span></div>
                            <div class="small muted">${esc([c.phone, c.email].filter(Boolean).join(' · '))}</div>
                            ${place || c.gst ? `<div class="small muted">${esc([place, c.gst ? 'GSTIN ' + c.gst : ''].filter(Boolean).join(' · '))}</div>` : ''}
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" data-change-cust>Change</button></div>`;
                    picked.classList.remove('hidden');
                    $('#nl-fields').classList.add('hidden');
                    $('#nl-err').classList.add('hidden');
                    $('#nl-text').focus();
                };
                const unpick = () => {
                    customerId = null;
                    picked.classList.add('hidden');
                    $('#nl-fields').classList.remove('hidden');
                    FIELDS.forEach((k) => {
                        $(k).value = '';
                    });
                    $('#nl-dup').innerHTML = '';
                    $('#nl-name').focus();
                };
                // The phone is how customers are told apart: a known number offers that customer instead.
                const checkDup = () => {
                    const dup = QF.validPhone($('#nl-phone').value)
                        ? S.customerByPhone($('#nl-phone').value)
                        : null;
                    $('#nl-dup').innerHTML = dup
                        ? `<div class="alert info mt-2">${QF.icon('info')}<div>This phone belongs to a saved customer, <b>${esc(dup.name)}</b>${dup.company ? ' · ' + esc(dup.company) : ''}.
                        <div class="mt-1"><button type="button" class="btn btn-primary btn-sm" data-use-dup="${dup.id}">${QF.icon('check')} Use ${esc(dup.name)}</button></div></div></div>`
                        : '';
                };
                $('#nl-phone').addEventListener('input', checkDup);
                el.addEventListener('click', (e) => {
                    if (e.target.closest('[data-change-cust]')) unpick();
                    const use = e.target.closest('[data-use-dup]');
                    if (use)
                        pickCustomer(S.customer(Number(use.dataset.useDup)));
                });

                // Saved customers show only while what is typed matches one; otherwise nothing pops up.
                const row = (c, text) => ({
                    html: `<div><div>${QF.highlight(c.name, text)} <span class="sub">${esc(c.company)}</span></div><div class="sub">${esc([c.phone, c.email, c.city].filter(Boolean).join(' · '))}</div></div>`,
                    onPick: () => pickCustomer(c),
                });
                const listOf = (hits, text) =>
                    hits.length
                        ? [{ header: 'Saved customer: pick to use' }].concat(
                              hits.map((c) => row(c, text)),
                          )
                        : [];
                QF.autocomplete($('#nl-name'), {
                    quiet: true,
                    minChars: 2,
                    source: (text) =>
                        listOf(
                            S.activeCustomers()
                                .filter(
                                    (c) =>
                                        L.matchScore(text.trim(), c.name, [
                                            c.company,
                                        ]).score > 0,
                                )
                                .slice(0, 5),
                            text.trim(),
                        ),
                });
                QF.autocomplete($('#nl-company'), {
                    quiet: true,
                    minChars: 2,
                    source: (text) =>
                        listOf(
                            S.activeCustomers()
                                .filter(
                                    (c) =>
                                        c.company &&
                                        L.matchScore(text.trim(), c.company, [])
                                            .score > 0,
                                )
                                .slice(0, 5),
                            '',
                        ),
                });
                QF.autocomplete($('#nl-phone'), {
                    quiet: true,
                    minChars: 4,
                    source: (text) => {
                        const d = QF.digits(text);
                        if (d.length < 4) return [];
                        return listOf(
                            S.activeCustomers()
                                .filter((c) => QF.digits(c.phone).includes(d))
                                .slice(0, 5),
                            '',
                        );
                    },
                });
                // Preview only: new values are added to the library when the lead is saved, not here.
                el.querySelector('[data-find]').addEventListener(
                    'click',
                    () => {
                        const res = L.parseQuickPaste(
                            el.querySelector('#nl-text').value,
                        );
                        el.querySelector('#nl-matched').innerHTML =
                            res
                                .map((r) =>
                                    r.valueId
                                        ? `<span class="chip blue">${esc(S.valueLabel(r.valueId))}</span>`
                                        : `<span class="chip amber" title="Added to ${esc((S.field(r.fieldId) || {}).name)} when you save">${esc(r.newValue)}${(S.field(r.fieldId) || {}).unit ? ' ' + esc(S.field(r.fieldId).unit) : ''} · new</span>`,
                                )
                                .join('') ||
                            '<span class="small muted">Nothing matched.</span>';
                    },
                );
                el.querySelector('[data-save]').addEventListener(
                    'click',
                    () => {
                        const err = el.querySelector('#nl-err');
                        const text = el.querySelector('#nl-text').value.trim();
                        const fail = (msg) => {
                            err.textContent = msg;
                            err.classList.remove('hidden');
                        };
                        let newCustomer = null;
                        if (!customerId) {
                            newCustomer = {
                                name: el.querySelector('#nl-name').value,
                                phone: el.querySelector('#nl-phone').value,
                                company: el.querySelector('#nl-company').value,
                                email: el.querySelector('#nl-email').value,
                            };
                            const errors = S.validateCustomer(newCustomer);
                            if (Object.keys(errors).length) {
                                const first = Object.keys(errors)[0];
                                const input = $('#nl-' + first);
                                if (input) input.focus();
                                return fail(Object.values(errors)[0]);
                            }
                        }
                        if (text.length < 3)
                            return fail(
                                'Write the requirement (at least 3 characters).',
                            );
                        if (newCustomer)
                            customerId = S.createCustomer(newCustomer).id;
                        matched = {};
                        L.parseQuickPaste(text).forEach((r) => {
                            let id = r.valueId;
                            if (!id) {
                                const a = L.addValue(r.fieldId, r.newValue);
                                if (a.value) id = a.value.id;
                            }
                            if (id) matched[r.fieldId] = id;
                        });
                        const lead = {
                            id: S.next('lead'),
                            customerId,
                            ownerId: S.state.salesUserId,
                            text,
                            matched,
                            source: el.querySelector('#nl-source').value,
                            status: 'new',
                            lostReason: '',
                            nextFollowUp:
                                el.querySelector('#nl-follow').value || null,
                            followNote: '',
                            created_at: new Date().toISOString(),
                            archived_at: null,
                            activities: [],
                        };
                        S.state.leads.push(lead);
                        S.leadActivity(lead.id, 'note', 'Lead saved.');
                        S.audit('lead.created', text.slice(0, 40));
                        S.save();
                        m.close();
                        QF.leadsRefresh && QF.leadsRefresh();
                        QF.toast(
                            'Lead saved. Use “Create quotation” when you are ready.',
                        );
                    },
                );
            },
        });
    }
    QF.newLeadDialog = newLeadDialog;
})(window.QF);
