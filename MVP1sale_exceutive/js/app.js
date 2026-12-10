/* Shell (sidebar per D9, topbar) and the hash router. */
(function (QF) {
    'use strict';
    const S = QF.S;
    const esc = QF.esc;

    const MANAGE_TABS = {
        profile: 'My Profile',
        customers: 'Customers',
        items: 'Items',
        layouts: 'Layouts',
    };

    /* Route table: [pattern, page, param names, options] */
    const ROUTES = [
        [/^\/?$/, 'dashboard', []],
        [/^\/quotations\/(new)$/, 'builder', ['id']],
        [/^\/quotations\/(\d+)(?:\/edit)?$/, 'builder', ['id']],
        [/^\/manage\/?$/, null, [], { redirect: '#/manage/profile' }],
        [/^\/manage\/(\w+)$/, 'manage', ['tab']],
        [/^\/leads$/, 'leads', []],
        [/^\/followups$/, 'followups', []],
        [/^\/reports$/, 'reports', []],
        [/^\/account$/, 'account', []],
        // D9: the old Customers and Products & Services pages redirect into Manage Quotation.
        [/^\/customers\/?$/, null, [], { redirect: '#/manage/customers' }],
        [/^\/products\/?$/, null, [], { redirect: '#/manage/items' }],
        // There is no quotations index page in the real app either; the list is on the dashboard.
        [/^\/quotations\/?$/, null, [], { redirect: '#/' }],
        [/^\/q\/([\w-]+)$/, 'public', ['token'], { bare: true }],
    ];

    const NAV = [
        { key: 'dashboard', href: '#/', label: 'Dashboard', icon: 'dashboard' },
        {
            key: 'create',
            href: '#/quotations/new',
            label: 'Create New Quotation',
            icon: 'filePlus',
            sales: true,
        },
        {
            key: 'manage',
            href: '#/manage/profile',
            label: 'Manage Quotation',
            icon: 'sliders',
            isNew: true,
            sales: true,
        },
        {
            key: 'leads',
            href: '#/leads',
            label: 'Leads',
            icon: 'inbox',
            isNew: true,
        },
        {
            key: 'followups',
            href: '#/followups',
            label: 'Follow-ups',
            icon: 'calendar',
        },
        { key: 'reports', href: '#/reports', label: 'Reports', icon: 'chart' },
        {
            key: 'account',
            href: '#/account',
            label: 'My Profile',
            icon: 'user',
        },
    ];

    const app = { current: null, skipGuard: false, route: null };
    QF.app = app;

    function parse(hash) {
        const raw = (hash || '').replace(/^#/, '') || '/';
        const [path, qs = ''] = raw.split('?');
        const query = {};
        new URLSearchParams(qs).forEach((v, k) => {
            query[k] = v;
        });
        for (const [re, page, names, opts = {}] of ROUTES) {
            const m = path.match(re);
            if (!m) continue;
            const params = {};
            names.forEach((n, i) => {
                params[n] = m[i + 1];
            });
            return { path, page, params, query, opts };
        }
        return { path, page: 'notfound', params: {}, query, opts: {} };
    }

    function navKey(r) {
        if (r.page === 'builder')
            return r.params.id === 'new' ? 'create' : 'dashboard';
        return r.page;
    }

    function crumbs(r) {
        const parts = [];
        if (r.page === 'dashboard') parts.push('Dashboard');
        else if (r.page === 'builder') {
            if (r.params.id === 'new') parts.push('Create New Quotation');
            else {
                const q = S.quotation(r.params.id);
                parts.push(
                    '<a href="#/">Dashboard</a>',
                    q ? esc(S.displayNumber(q)) : 'Quotation',
                );
            }
        } else if (r.page === 'manage')
            parts.push(
                'Manage Quotation',
                esc(MANAGE_TABS[r.params.tab] || 'My Profile'),
            );
        else {
            const item = NAV.find((n) => n.key === r.page);
            parts.push(item ? item.label : 'Not found');
        }
        return parts
            .map((p, i) => (i === parts.length - 1 ? `<b>${p}</b>` : p))
            .join(`<span aria-hidden="true">/</span>`);
    }

    function overdueCount() {
        return S.state.leads.filter(
            (l) =>
                !l.archived_at &&
                l.nextFollowUp &&
                QF.isPast(l.nextFollowUp) &&
                !['won', 'lost'].includes(l.status),
        ).length;
    }

    function shellHtml() {
        const me = S.me();
        const approver = S.isApproverMode();
        const overdue = overdueCount();
        return `<div class="shell">
            <aside class="sidebar" id="sidebar">
                <div class="brand">${QF.logo(36)}<div><div class="brand-name">QuoteFlow</div><div class="brand-sub">${approver ? 'Department Admin' : 'Sales Executive'}</div></div></div>
                <nav class="nav" aria-label="Main">
                    <div class="nav-label">${esc(S.state.department.name)}</div>
                    <ul>${NAV.filter((n) => !(approver && n.sales))
                        .map(
                            (n) =>
                                `<li><a href="${n.href}" data-nav="${n.key}">${QF.icon(n.icon)}<span>${n.label}</span>${n.isNew ? '<span class="new-pill">New</span>' : ''}${n.key === 'followups' && overdue ? `<span class="new-pill" style="background:rgba(239,68,68,.2);color:#fca5a5" title="Overdue follow-ups">${overdue}</span>` : ''}</a></li>`,
                        )
                        .join('')}</ul>
                </nav>
                <div class="sidebar-foot">
                    <div class="user-chip"><span class="avatar">${esc(QF.initials(me.name))}</span><div style="min-width:0"><div class="n">${esc(me.name)}</div><div class="e">${esc(me.role)}</div></div></div>
                    <button class="sidebar-btn" id="reset-demo">${QF.icon('refresh')} Reset demo data</button>
                    <button class="sidebar-btn" disabled title="Not part of the prototype" style="opacity:.5;cursor:not-allowed">${QF.icon('logout')} Log out</button>
                </div>
            </aside>
            <div class="main">
                <header class="topbar">
                    <div class="row" style="flex-wrap:nowrap;min-width:0">
                        <button class="btn btn-ghost btn-icon menu-btn" id="menu-btn" aria-label="Open menu">${QF.icon('menu')}</button>
                        <nav class="crumbs" id="crumbs" aria-label="Breadcrumb"></nav>
                    </div>
                    <div class="topbar-right">
                        <span class="proto-tag">Prototype · demo data</span>
                        <label class="small muted" for="view-as">View as</label>
                        <select class="select sm" id="view-as" style="width:auto">
                            <option value="sales" ${approver ? '' : 'selected'}>${esc(S.salesUser().name)} (Sales Executive)</option>
                            <option value="approver" ${approver ? 'selected' : ''}>${esc(S.user(S.state.approverUserId).name)} (Approver)</option>
                        </select>
                    </div>
                </header>
                <main class="content" id="content"></main>
            </div>
        </div>`;
    }

    function mountShell() {
        const rootEl = document.getElementById('app');
        rootEl.innerHTML = shellHtml();
        rootEl
            .querySelector('#menu-btn')
            .addEventListener('click', () =>
                rootEl.querySelector('#sidebar').classList.toggle('open'),
            );
        rootEl.querySelector('#sidebar').addEventListener('click', (e) => {
            if (e.target.closest('a'))
                rootEl.querySelector('#sidebar').classList.remove('open');
        });
        rootEl.querySelector('#view-as').addEventListener('change', (e) => {
            if (QF.builder && QF.builder.work) QF.builder.autosave();
            S.state.actingAs = e.target.value;
            S.save();
            QF.toast(
                e.target.value === 'approver'
                    ? `Now viewing as ${S.me().name}, a department approver. Open a Pending Approval quotation to approve it or return it.`
                    : `Back to ${S.me().name}, Sales Executive.`,
                'info',
            );
            app.shellMounted = false;
            render(true);
        });
        rootEl
            .querySelector('#reset-demo')
            .addEventListener('click', async () => {
                const ok = await QF.confirm({
                    title: 'Reset demo data?',
                    message:
                        'Everything you created or changed in this prototype is replaced by the original temporary data.',
                    confirmText: 'Reset',
                    danger: true,
                });
                if (!ok) return;
                if (QF.builder) {
                    QF.builder.dirty = false;
                    QF.builder.work = null;
                }
                S.reset();
                if (QF.Design) QF.Design.clearFiles();
                if (QF.Img) QF.Img.clear();
                app.shellMounted = false;
                app.go('#/', true);
                QF.toast('Demo data reset.');
            });
        app.shellMounted = true;
    }

    function render(force) {
        const r = parse(location.hash);
        if (r.opts.redirect) {
            location.replace(location.href.split('#')[0] + r.opts.redirect);
            return;
        }
        document.querySelectorAll('.overlay').forEach((o) => o.remove());
        QF.closeMenus();
        app.route = r;
        app.current = location.hash;
        const rootEl = document.getElementById('app');
        const page = document.createElement('div');

        if (r.opts.bare) {
            app.shellMounted = false;
            rootEl.innerHTML = '';
            rootEl.appendChild(page);
            document.title = 'Quotation · QuoteFlow';
            QF.pages.public(page, r.params, r.query);
            return;
        }
        if (!app.shellMounted || force) mountShell();
        // Refresh the overdue badge and the active link without rebuilding the shell.
        const fresh = document.createElement('div');
        fresh.innerHTML = shellHtml();
        rootEl.querySelector('.nav').replaceWith(fresh.querySelector('.nav'));
        const key = navKey(r);
        rootEl.querySelectorAll('[data-nav]').forEach((a) => {
            const on = a.dataset.nav === key;
            a.classList.toggle('active', on);
            if (on) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        });
        rootEl.querySelector('#crumbs').innerHTML = crumbs(r);
        const content = rootEl.querySelector('#content');
        content.innerHTML = '';
        content.appendChild(page);
        window.scrollTo(0, 0);

        if (r.page === 'notfound' || !QF.pages[r.page]) {
            page.innerHTML = `<div class="card empty"><span class="strong">Page not found</span>${esc(r.path)} is not a page in this prototype. <a href="#/">Back to dashboard</a></div>`;
            document.title = 'Not found · QuoteFlow';
            return;
        }
        if (QF.builder && r.page !== 'builder') QF.builder.work = null;
        QF.pages[r.page](page, r.params, r.query);
        const crumbText = rootEl
            .querySelector('#crumbs')
            .textContent.replace(/\//g, ' · ');
        document.title = crumbText + ' · QuoteFlow';
    }

    /** Leave guard: an unsaved quotation that cannot auto-save yet asks before it is dropped. */
    async function onHashChange() {
        if (app.skipGuard) {
            app.skipGuard = false;
            render();
            return;
        }
        const leavingBuilder =
            app.route &&
            app.route.page === 'builder' &&
            QF.builder &&
            QF.builder.work;
        if (leavingBuilder) {
            const target = location.hash;
            const answer = QF.builder.beforeLeave();
            // Saving a new draft rewrites the URL to its id; keep going where the user clicked.
            if (answer !== 'confirm' && location.hash !== target)
                history.replaceState(null, '', target);
            if (answer === 'confirm') {
                history.replaceState(null, '', app.current); // stay put while asking
                const ok = await QF.confirm({
                    title: 'Leave without saving?',
                    message:
                        'This quotation is not saved yet. It needs a customer name, a valid phone number and at least one item before it can auto-save.',
                    confirmText: 'Leave and drop it',
                    danger: true,
                });
                if (!ok) return;
                QF.builder.dirty = false;
                app.go(target, true);
                return;
            }
        }
        render();
    }

    /** Navigate; force skips the leave guard. Re-renders when the hash is unchanged (e.g. New → New). */
    app.go = (hash, force) => {
        if (
            location.hash === hash ||
            (hash === '#/' && (location.hash === '' || location.hash === '#'))
        ) {
            if (
                force ||
                !(
                    QF.builder &&
                    QF.builder.work &&
                    QF.builder.beforeLeave() === 'confirm'
                )
            )
                render();
            return;
        }
        if (force) app.skipGuard = true;
        location.hash = hash;
    };

    /** After the builder rewrites the URL (new → saved id) keep the router and breadcrumbs in step. */
    app.syncHash = () => {
        app.current = location.hash;
        app.route = parse(location.hash);
        const c = document.getElementById('crumbs');
        if (c) c.innerHTML = crumbs(app.route);
    };

    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('beforeunload', () => {
        if (QF.builder && QF.builder.work) QF.builder.autosave();
    });

    S.load();
    if (QF.Design) QF.Design.gc(); // drop design files nothing uses any more
    if (QF.Img) QF.Img.gc(); // and pictures nothing uses any more
    render();
})(window.QF);
