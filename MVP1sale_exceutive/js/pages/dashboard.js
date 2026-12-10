/* Dashboard: quotation list (as today), revision numbers and a leads count (plan 9.4). */
(function (QF) {
    'use strict';
    QF.pages = QF.pages || {};
    const S = QF.S;
    const L = QF.L;
    const esc = QF.esc;

    QF.statCard = (label, value, hint, icon, accent, href) => `
        <${href ? `a href="${href}" style="text-decoration:none"` : 'div'} class="card stat">
            <div><div class="k">${esc(label)}</div><div class="v">${esc(value)}</div>${hint ? `<div class="h">${esc(hint)}</div>` : ''}</div>
            <div class="ic ic-${accent}">${QF.icon(icon, 'lg')}</div>
        </${href ? 'a' : 'div'}>`;

    QF.pages.dashboard = (root) => {
        const me = S.me();
        const approver = S.isApproverMode();
        let search = '';
        let status = '';
        const all = S.quotations();
        const count = (st) => all.filter((q) => q.status === st).length;
        const monthStart = QF.today().slice(0, 8) + '01';
        const sentThisMonth = all.filter((q) =>
            q.emails.some(
                (e) => e.kind === 'customer' && e.at.slice(0, 10) >= monthStart,
            ),
        ).length;
        const newLeads = S.state.leads.filter(
            (l) => l.status === 'new' && !l.archived_at,
        ).length;
        const waiting = all.filter(
            (q) => q.status === 'pending_approval' && q.created_by !== me.id,
        );
        const lastDraft =
            all
                .filter(
                    (q) =>
                        q.status === 'draft' &&
                        q.created_by === S.state.salesUserId,
                )
                .sort((a, b) =>
                    (b.updated_at || '').localeCompare(a.updated_at || ''),
                )[0] || null;

        const rows = () => {
            const list = all
                .filter((q) => !status || q.status === status)
                .filter(
                    (q) =>
                        !search ||
                        L.matchScore(search, q.number, [
                            q.customer.name,
                            q.customer.company,
                            q.title || '',
                        ]).score > 0,
                )
                .sort((a, b) =>
                    (b.updated_at || '').localeCompare(a.updated_at || ''),
                );
            if (!list.length)
                return `<tr><td colspan="7"><div class="empty"><span class="strong">No quotations found</span>Try another search or status.</div></td></tr>`;
            return list
                .map(
                    (q) => `<tr class="clickable" data-open="${q.id}">
                <td><b class="strong">${esc(q.number)}</b>${q.rev ? ` <span class="chip blue">Rev ${q.rev}</span>` : ''}${q.leadId ? ' <span class="chip">Lead</span>' : ''}${q.manual ? ' <span class="chip amber" title="The page was typed by hand and can differ from the form, totals included">Edited by hand</span>' : ''}${q.title ? `<div class="small muted text-ellipsis" style="max-width:280px" title="${esc(q.title)}">${esc(q.title)}</div>` : ''}</td>
                <td>${esc(q.customer.company || q.customer.name)}<div class="small muted">${esc(q.customer.company ? q.customer.name : '')}</div></td>
                <td>${QF.badge(q.status)}</td>
                <td class="small">${esc(q.layout ? q.layout.title : '—')}</td>
                <td class="small">${esc(S.userName(q.created_by))}</td>
                <td class="num"><b>${QF.money(L.calc(q).total)}</b></td>
                <td class="small muted">${QF.ago(q.updated_at)}</td></tr>`,
                )
                .join('');
        };

        root.innerHTML = `
            <div class="page-head">
                <div><h1>Dashboard</h1><p>${approver ? `Signed in as ${esc(me.name)}, ${esc(me.role)}.` : `Welcome back, ${esc(me.name.split(' ')[0])}. Quotations for ${esc(S.state.department.name)}.`}</p></div>
                ${
                    approver
                        ? ''
                        : `<div class="page-actions dash-quick">
                    ${lastDraft ? `<a class="btn btn-outline" href="#/quotations/${lastDraft.id}" title="${esc(lastDraft.number)}">${QF.icon('edit')} Continue draft: ${esc(lastDraft.customer.company || lastDraft.customer.name)}</a>` : ''}
                    <a class="btn btn-outline" href="#/quotations/new?paste=1">${QF.icon('clipboard')} Paste customer message</a>
                    <a class="btn btn-primary" href="#/quotations/new">${QF.icon('filePlus')} Create New Quotation</a></div>`
                }
            </div>
            ${
                approver
                    ? `<section class="card" style="margin-bottom:16px">
                <div class="card-head"><div><div class="card-title">${QF.icon('checkCircle')} Waiting for your approval</div><div class="card-desc">You get an email for each request; open the quotation to Approve or Return it with a comment.</div></div></div>
                ${
                    waiting.length
                        ? `<div class="table-wrap"><table class="table"><thead><tr><th>Quotation</th><th>Customer</th><th>Requested by</th><th class="num">Total</th><th></th></tr></thead><tbody>
                    ${waiting.map((q) => `<tr class="clickable" data-open="${q.id}"><td><b>${esc(S.displayNumber(q))}</b></td><td>${esc(q.customer.company || q.customer.name)}</td><td>${esc(S.userName(q.created_by))}</td><td class="num">${QF.money(L.calc(q).total)}</td><td class="num"><span class="btn btn-primary btn-sm">Review</span></td></tr>`).join('')}
                </tbody></table></div>`
                        : '<div class="empty">Nothing waiting. All caught up.</div>'
                }
            </section>`
                    : ''
            }
            <div class="grid-4" style="margin-bottom:16px">
                ${QF.statCard('Drafts', count('draft'), 'Not yet submitted', 'file', 'slate')}
                ${QF.statCard('Pending approval', count('pending_approval'), 'With an approver', 'history', 'amber')}
                ${QF.statCard('Approved', count('approved'), 'Ready to send', 'checkCircle', 'blue')}
                ${QF.statCard('Leads to quote', newLeads, `${sentThisMonth} sent this month`, 'inbox', 'indigo', '#/leads')}
            </div>
            <section class="card">
                <div class="card-head"><div><div class="card-title">Quotations</div><div class="card-desc">Every version is listed; revisions show “Rev n”.</div></div></div>
                <div class="row" style="margin-bottom:14px">
                    <div class="icon-input" style="flex:1;min-width:220px">${QF.icon('search')}<input class="input" id="d-search" placeholder="Search by number, customer or title"></div>
                    <select class="select" id="d-status" style="width:200px"><option value="">All statuses</option>${['draft', 'pending_approval', 'approved', 'sent', 'accepted'].map((s) => `<option value="${s}">${QF.STATUS_LABELS[s]}</option>`).join('')}</select>
                </div>
                <div class="table-wrap"><table class="table"><thead><tr><th>Number</th><th>Customer</th><th>Status</th><th>Layout</th><th>Salesman</th><th class="num">Total</th><th>Updated</th></tr></thead><tbody id="d-rows">${rows()}</tbody></table></div>
            </section>`;
        root.querySelector('#d-search').addEventListener('input', (e) => {
            search = e.target.value;
            root.querySelector('#d-rows').innerHTML = rows();
        });
        root.querySelector('#d-status').addEventListener('change', (e) => {
            status = e.target.value;
            root.querySelector('#d-rows').innerHTML = rows();
        });
        root.addEventListener('click', (e) => {
            const tr = e.target.closest('[data-open]');
            if (tr) location.hash = '#/quotations/' + tr.dataset.open;
        });
    };
})(window.QF);
