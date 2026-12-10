/* Follow-ups, Reports, My Profile (login account) and the public customer link. */
(function (QF) {
    'use strict';
    QF.pages = QF.pages || {};
    const S = QF.S;
    const L = QF.L;
    const esc = QF.esc;

    /* ---------- Follow-ups: leads with a next follow-up date ---------- */
    QF.pages.followups = (root) => {
        const render = () => {
            const list = S.state.leads
                .filter(
                    (l) =>
                        !l.archived_at &&
                        l.nextFollowUp &&
                        !['won', 'lost'].includes(l.status),
                )
                .sort((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp));
            const today = QF.today();
            const groups = [
                [
                    'Overdue',
                    list.filter((l) => l.nextFollowUp < today),
                    'alert',
                ],
                [
                    'Today',
                    list.filter((l) => l.nextFollowUp === today),
                    'calendar',
                ],
                [
                    'Upcoming',
                    list.filter((l) => l.nextFollowUp > today),
                    'history',
                ],
            ];
            const row = (l) => {
                const c = S.customer(l.customerId) || {};
                return `<tr>
                    <td><b class="strong">${esc(c.company || c.name)}</b><div class="small muted">${esc(c.phone || '')}</div></td>
                    <td style="max-width:340px"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.text)}</div>${l.followNote ? `<div class="small muted">${esc(l.followNote)}</div>` : ''}</td>
                    <td>${QF.badge(l.status)}</td>
                    <td class="small">${l.nextFollowUp < today ? QF.badge('overdue', QF.fmtDate(l.nextFollowUp)) : QF.fmtDate(l.nextFollowUp)}</td>
                    <td class="small">${esc(S.userName(l.ownerId))}</td>
                    <td class="num"><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">
                        <a class="btn btn-outline btn-sm" href="#/leads?open=${l.id}">Open lead</a>
                        <button class="btn btn-ghost btn-sm" data-done="${l.id}">${QF.icon('check')} Done</button></div></td></tr>`;
            };
            root.innerHTML = `
                <div class="page-head"><div><h1>Follow-ups</h1><p>Leads with a follow-up date. Set or change the date from a lead.</p></div></div>
                ${groups
                    .map(
                        ([
                            title,
                            items,
                            icon,
                        ]) => `<section class="card" style="margin-bottom:16px">
                    <div class="card-head"><div><div class="card-title">${QF.icon(icon)} ${title} <span class="chip">${items.length}</span></div></div></div>
                    ${items.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Customer</th><th>Requirement and note</th><th>Lead status</th><th>Date</th><th>Salesman</th><th></th></tr></thead><tbody>${items.map(row).join('')}</tbody></table></div>` : '<div class="empty">Nothing here.</div>'}
                </section>`,
                    )
                    .join('')}`;
        };
        root.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-done]');
            if (!btn) return;
            const lead = S.lead(btn.dataset.done);
            S.leadActivity(
                lead.id,
                'note',
                `Follow-up done${lead.followNote ? ': ' + lead.followNote : ''}.`,
            );
            lead.nextFollowUp = null;
            lead.followNote = '';
            S.save();
            QF.toast('Follow-up marked done.');
            render();
        });
        render();
    };

    /* ---------- Reports: simple summaries of the demo data ---------- */
    QF.pages.reports = (root) => {
        const qs = S.quotations();
        const latestOnly = qs.filter(
            (q) =>
                !qs.some((o) => S.rootId(o) === S.rootId(q) && o.rev > q.rev),
        );
        const statuses = [
            'draft',
            'pending_approval',
            'approved',
            'sent',
            'accepted',
        ];
        const byStatus = statuses.map((s) => {
            const list = latestOnly.filter((q) => q.status === s);
            return {
                s,
                n: list.length,
                value: list.reduce((sum, q) => sum + L.calc(q).total, 0),
            };
        });
        const leads = S.state.leads.filter((l) => !l.archived_at);
        const sources = Object.keys(QF.SOURCES)
            .map((k) => {
                const list = leads.filter((l) => l.source === k);
                return {
                    k,
                    n: list.length,
                    won: list.filter((l) => l.status === 'won').length,
                };
            })
            .filter((r) => r.n);
        const people = S.state.users
            .filter((u) => !u.canApprove)
            .map((u) => {
                const mine = latestOnly.filter((q) => q.created_by === u.id);
                return {
                    u,
                    n: mine.length,
                    sent: mine.filter((q) =>
                        ['sent', 'accepted'].includes(q.status),
                    ).length,
                    won: mine.filter((q) => q.status === 'accepted').length,
                    value: mine
                        .filter((q) => q.status === 'accepted')
                        .reduce((s, q) => s + L.calc(q).total, 0),
                };
            });
        const decided = leads.filter((l) => ['won', 'lost'].includes(l.status));
        const winRate = decided.length
            ? Math.round(
                  (leads.filter((l) => l.status === 'won').length /
                      decided.length) *
                      100,
              ) + '%'
            : '—';
        const pipeline = byStatus
            .filter((r) =>
                ['pending_approval', 'approved', 'sent'].includes(r.s),
            )
            .reduce((s, r) => s + r.value, 0);

        root.innerHTML = `
            <div class="page-head"><div><h1>Reports</h1><p>Summaries of the department’s quotations and leads. Revisions count once, using the latest version.</p></div>
                <div class="page-actions"><button class="btn btn-outline" data-export>${QF.icon('download')} Export CSV</button></div></div>
            <div class="grid-4" style="margin-bottom:16px">
                ${QF.statCard('Quotations', latestOnly.length, `${qs.length} including revisions`, 'file', 'blue')}
                ${QF.statCard('Open pipeline', QF.money(pipeline), 'Pending, approved and sent', 'chart', 'indigo')}
                ${QF.statCard('Accepted value', QF.money(byStatus[4].value), `${byStatus[4].n} accepted`, 'trophy', 'green')}
                ${QF.statCard('Lead win rate', winRate, `${decided.length} leads won or lost`, 'inbox', 'amber')}
            </div>
            <div class="grid-2">
                <section class="card"><div class="card-head"><div><div class="card-title">Quotations by status</div></div></div>
                    <div class="table-wrap"><table class="table"><thead><tr><th>Status</th><th class="num">Count</th><th class="num">Value</th></tr></thead><tbody>
                    ${byStatus.map((r) => `<tr><td>${QF.badge(r.s)}</td><td class="num">${r.n}</td><td class="num">${QF.money(r.value)}</td></tr>`).join('')}</tbody></table></div></section>
                <section class="card"><div class="card-head"><div><div class="card-title">Leads by source</div></div></div>
                    <div class="table-wrap"><table class="table"><thead><tr><th>Source</th><th class="num">Leads</th><th class="num">Won</th></tr></thead><tbody>
                    ${sources.map((r) => `<tr><td>${esc(QF.SOURCES[r.k])}</td><td class="num">${r.n}</td><td class="num">${r.won}</td></tr>`).join('')}</tbody></table></div></section>
            </div>
            <section class="card mt-4"><div class="card-head"><div><div class="card-title">By salesman</div><div class="card-desc">Everyone in the department; the real report respects the same department scope.</div></div></div>
                <div class="table-wrap"><table class="table"><thead><tr><th>Salesman</th><th class="num">Quotations</th><th class="num">Sent</th><th class="num">Accepted</th><th class="num">Accepted value</th></tr></thead><tbody>
                ${people.map((r) => `<tr><td>${esc(r.u.name)}</td><td class="num">${r.n}</td><td class="num">${r.sent}</td><td class="num">${r.won}</td><td class="num">${QF.money(r.value)}</td></tr>`).join('')}</tbody></table></div></section>`;
        root.querySelector('[data-export]').addEventListener('click', () => {
            const rows = [
                [
                    'Number',
                    'Customer',
                    'Status',
                    'Salesman',
                    'Total (INR)',
                    'Updated',
                ],
            ].concat(
                latestOnly.map((q) => [
                    S.displayNumber(q),
                    q.customer.company || q.customer.name,
                    QF.STATUS_LABELS[q.status],
                    S.userName(q.created_by),
                    L.calc(q).total.toFixed(2),
                    q.updated_at.slice(0, 10),
                ]),
            );
            QF.download('quotations-report.csv', QF.csv(rows), 'text/csv');
        });
    };

    /* ---------- My Profile: the login account (separate from the quotation profile, D8) ---------- */
    QF.pages.account = (root) => {
        const u = S.me();
        root.innerHTML = `
            <div class="page-head"><div><h1>My Profile</h1><p>Your login account. Changing it never changes what is printed on quotations.</p></div></div>
            <div class="grid-2">
                <section class="card"><div class="card-head"><div><div class="card-title">${QF.icon('user')} Login account</div><div class="card-desc">Managed as in the existing app (name, email, password, two-factor).</div></div></div>
                    <dl class="kv"><dt>Name</dt><dd>${esc(u.name)}</dd><dt>Login email</dt><dd>${esc(u.email)}</dd><dt>Role</dt><dd>${esc(u.role)}</dd><dt>Department</dt><dd>${esc(S.state.department.name)} (${esc(S.state.department.code)})</dd></dl>
                    <div class="alert info mt-3">${QF.icon('lock')}<div>Password and two-factor settings are unchanged by this module and are not part of the prototype.</div></div></section>
                <section class="card"><div class="card-head"><div><div class="card-title">${QF.icon('file')} Quotation details</div><div class="card-desc">Display name, designation, contact email, company, GST, default terms and signature.</div></div></div>
                    <p class="small">These are what customers see on quotations. They live in <b>Manage Quotation → My Profile</b>, so a salesman can show a different contact email without touching their login.</p>
                    ${S.isApproverMode() ? '' : `<a class="btn btn-primary mt-3" href="#/manage/profile">${QF.icon('edit')} Edit quotation details</a>`}</section>
            </div>`;
    };

    /* ---------- Public customer link: #/q/:token (no app shell) ---------- */
    QF.pages.public = (root, params) => {
        const token = params.token;
        const q = S.state.quotations.find(
            (x) => !x.deleted && x.link && x.link.token === token,
        );
        const dead = !q || q.link.revoked_at || q.link.expires_at < QF.today();
        if (dead) {
            root.innerHTML = `<div class="public-wrap"><div class="card expired-card">
                <div style="display:flex;justify-content:center;margin-bottom:12px">${QF.logo(44)}</div>
                <h1 style="font-size:20px;margin:0 0 6px">This quotation link is not available</h1>
                <p class="muted">The link has expired or was withdrawn. Please contact the person who sent it for a new link.</p>
                <p class="hint mt-3">Prototype note: the real app answers 404 here and does not say which of the two happened.</p>
                <a class="btn btn-outline mt-3" href="#/">Back to the prototype</a></div></div>`;
            return;
        }
        q.link.views = (q.link.views || 0) + 1;
        q.link.last_viewed_at = new Date().toISOString();
        S.save();
        root.innerHTML = `<div class="public-wrap"><div class="public-inner">
            <div class="row-between" style="margin-bottom:14px">
                <div class="row">${QF.logo(32)}<div><div class="strong">Quotation ${esc(S.displayNumber(q))}</div><div class="small muted">Link valid until ${QF.fmtDate(q.link.expires_at)}</div></div></div>
                <div class="row"><button class="btn btn-outline btn-sm" data-print>${QF.icon('printer')} Print</button><button class="btn btn-primary btn-sm" data-pdf>${QF.icon('download')} Download PDF</button></div>
            </div>
            ${QF.renderDocument(QF.buildDocument(q))}
            <p class="hint mt-3" style="text-align:center">Prototype: this is the customer’s view. No sign-in is needed; the real link stores only a hash of the token and expires after 15 days.</p>
        </div></div>`;
        root.querySelector('[data-print]').addEventListener('click', () =>
            QF.openDocumentWindow(q, { print: true }),
        );
        root.querySelector('[data-pdf]').addEventListener('click', () =>
            QF.openDocumentWindow(q),
        );
    };
})(window.QF);
