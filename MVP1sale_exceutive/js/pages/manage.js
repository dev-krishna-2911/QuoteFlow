/*
 * Manage Quotation (plan 9.2): My Profile, Customers, Items (with spec templates and fields), Layouts.
 * Everything entered here is what Create New Quotation reads.
 */
(function (QF) {
    'use strict';
    QF.pages = QF.pages || {};
    const S = QF.S;
    const L = QF.L;
    const esc = QF.esc;

    const TABS = [
        { key: 'profile', label: 'My Profile', icon: 'user' },
        { key: 'customers', label: 'Customers', icon: 'users' },
        { key: 'items', label: 'Items', icon: 'package' },
        { key: 'layouts', label: 'Layouts', icon: 'layout' },
    ];

    QF.pages.manage = (root, params) => {
        const tab = TABS.some((t) => t.key === params.tab)
            ? params.tab
            : 'profile';
        root.innerHTML = `
            <div class="page-head"><div><h1>Manage Quotation</h1><p>Enter base information once. Create New Quotation reads it as suggestions and filled-in values.</p></div></div>
            <nav class="tabs" aria-label="Manage Quotation sections">${TABS.map((t) => `<a class="tab ${t.key === tab ? 'active' : ''}" href="#/manage/${t.key}" ${t.key === tab ? 'aria-current="page"' : ''}>${QF.icon(t.icon)} ${t.label}</a>`).join('')}</nav>
            <div id="tab-body"></div>`;
        const body = root.querySelector('#tab-body');
        ({
            profile: profileTab,
            customers: customersTab,
            items: itemsTab,
            layouts: layoutsTab,
        })[tab](body);
    };

    /* =====================================================================
     * My Profile
     * ===================================================================== */
    function profileTab(body) {
        let editing = false;
        let draft = null;
        const uid = S.state.salesUserId;

        const kv = (rows) =>
            `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd style="white-space:pre-wrap">${v ? esc(v) : '<span class="muted">Not set</span>'}</dd>`).join('')}</dl>`;
        const input = (key, label, type = 'text', span = '') =>
            `<div class="field ${span}"><label class="label" for="p-${key}">${label}</label><input class="input" id="p-${key}" type="${type}" data-p="${key}" value="${esc(draft[key])}"></div>`;
        const area = (key, label) =>
            `<div class="field span-2"><label class="label" for="p-${key}">${label}</label><textarea class="textarea" id="p-${key}" data-p="${key}">${esc(draft[key])}</textarea></div>`;

        const render = () => {
            const p = editing ? draft : S.profile(uid);
            const checks = [
                ['Your name', p.display_name],
                ['Email', p.contact_email],
                ['Phone', p.phone],
                ['Designation', p.designation],
                ['Company name', p.company_name],
                ['Company address', p.company_address],
                ['GST number', p.company_gst],
                ['Industry', p.industry],
                [
                    'Default terms',
                    p.default_payment_terms && p.default_delivery_terms,
                ],
            ];
            const done = checks.filter(([, v]) =>
                String(v || '').trim(),
            ).length;
            const missing = S.profileMissing(p);
            body.innerHTML = `
            <div class="card">
                <div class="card-head">
                    <div><div class="card-title">My Profile</div><div class="card-desc">Used in the “From” section and the terms of every new quotation. Each quotation keeps its own copy.</div></div>
                    <div class="row">${
                        editing
                            ? `<button class="btn btn-outline" data-act="cancel">Cancel</button><button class="btn btn-primary" data-act="save">${QF.icon('check')} Save changes</button>`
                            : `<button class="btn btn-primary" data-act="edit">${QF.icon('edit')} Edit</button>`
                    }</div>
                </div>
                <div class="row-between">
                    <div class="row"><b class="strong">${done} of ${checks.length} filled</b>${checks
                        .filter(([, v]) => !String(v || '').trim())
                        .map(
                            ([k]) =>
                                `<span class="chip amber">${esc(k)}</span>`,
                        )
                        .join('')}</div>
                </div>
                ${missing.length ? `<div class="alert warn mt-3">${QF.icon('alert')}<div>Missing ${esc(missing.join(', '))}. Quotations will show a heads-up so the header does not print blank.</div></div>` : ''}
                <p class="hint mt-3">This is your quotation profile. Your login name and email are on <a href="#/profile">My Profile (account)</a> and are not changed here (D8).</p>
            </div>
            <div class="grid-2 mt-4" style="align-items:start">
                <section class="card"><div class="card-title" style="margin-bottom:14px">${QF.icon('user')} Salesman</div>
                    ${
                        editing
                            ? `<div class="grid-2">${input('display_name', 'Name on quotations')}${input('designation', 'Designation')}${input('contact_email', 'Email', 'email')}${input('phone', 'Phone', 'tel')}</div>`
                            : kv([
                                  ['Name', p.display_name],
                                  ['Designation', p.designation],
                                  ['Email', p.contact_email],
                                  ['Phone', p.phone],
                              ])
                    }
                </section>
                <section class="card"><div class="card-title" style="margin-bottom:14px">${QF.icon('package')} Company</div>
                    ${
                        editing
                            ? `<div class="grid-2">${input('company_name', 'Company name', 'text', 'span-2')}${area('company_address', 'Address')}${input('company_gst', 'GST number')}${input('industry', 'Industry (top bar)')}</div>`
                            : kv([
                                  ['Company', p.company_name],
                                  ['Address', p.company_address],
                                  ['GST number', p.company_gst],
                                  ['Industry', p.industry],
                              ])
                    }
                    ${editing ? `<p class="hint mt-2">First filled from the company settings made by the Super Admin.</p>` : ''}
                </section>
                <section class="card"><div class="card-title" style="margin-bottom:14px">${QF.icon('note')} Default terms</div>
                    ${
                        editing
                            ? `<div class="grid-2">${area('default_payment_terms', 'Payment terms')}${area('default_delivery_terms', 'Delivery time')}${input('default_validity_days', 'Quotation validity (days)', 'number')}<div></div>${area('default_warranty_terms', 'Warranty')}</div>`
                            : kv([
                                  ['Payment', p.default_payment_terms],
                                  ['Delivery', p.default_delivery_terms],
                                  [
                                      'Validity',
                                      p.default_validity_days
                                          ? p.default_validity_days + ' days'
                                          : '',
                                  ],
                                  ['Warranty', p.default_warranty_terms],
                              ])
                    }
                </section>
                <section class="card"><div class="card-title" style="margin-bottom:14px">${QF.icon('edit')} Signature or stamp <span class="chip">optional</span></div>
                    ${p.signature ? `<img class="sig-img" src="${esc(p.signature)}" alt="Signature">` : '<p class="muted small">No signature or stamp uploaded.</p>'}
                    ${editing ? `<div class="row mt-3"><label class="btn btn-outline btn-sm" for="p-sig">${QF.icon('upload')} Upload image</label><input id="p-sig" type="file" accept="image/png,image/jpeg,image/webp" class="sr-only">${p.signature ? `<button class="btn btn-danger btn-sm" data-act="remove-sig">${QF.icon('trash')} Remove</button>` : ''}</div><p class="hint mt-2">PNG, JPG or WebP. At most 1 MB and 2000 × 2000 pixels.</p>` : ''}
                </section>
            </div>`;
        };

        body.addEventListener('input', (e) => {
            if (e.target.dataset.p) draft[e.target.dataset.p] = e.target.value;
        });
        body.addEventListener('change', (e) => {
            if (e.target.id !== 'p-sig' || !e.target.files[0]) return;
            const file = e.target.files[0];
            if (
                !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
            ) {
                QF.toast('Use a PNG, JPG or WebP image.', 'error');
                return;
            }
            if (file.size > 1024 * 1024) {
                QF.toast('The image is larger than 1 MB.', 'error');
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                    if (img.width > 2000 || img.height > 2000) {
                        QF.toast(
                            'The image is larger than 2000 × 2000 pixels.',
                            'error',
                        );
                        return;
                    }
                    draft.signature = reader.result;
                    render();
                };
                img.onerror = () =>
                    QF.toast('That file is not a readable image.', 'error');
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        });
        body.addEventListener('click', async (e) => {
            const act = (e.target.closest('[data-act]') || {}).dataset?.act;
            if (act === 'edit') {
                editing = true;
                draft = QF.clone(S.profile(uid));
                render();
            }
            if (act === 'cancel') {
                editing = false;
                draft = null;
                render();
            }
            if (act === 'remove-sig') {
                draft.signature = null;
                render();
            }
            if (act === 'save') {
                if (
                    draft.contact_email &&
                    !QF.validEmail(draft.contact_email)
                ) {
                    QF.toast('Enter a valid email address.', 'error');
                    return;
                }
                const days = Number(draft.default_validity_days);
                if (!Number.isInteger(days) || days < 1 || days > 365) {
                    QF.toast(
                        'Validity must be a whole number of days from 1 to 365.',
                        'error',
                    );
                    return;
                }
                const ok = await QF.confirm({
                    title: 'Save your profile?',
                    message:
                        'New quotations will use these details. Quotations you already made keep their own copy and do not change.',
                    confirmText: 'Save profile',
                });
                if (!ok) return;
                draft.default_validity_days = days;
                draft.updated_at = new Date().toISOString();
                S.state.profiles[uid] = draft;
                S.audit('profile.updated', draft.display_name);
                S.save();
                editing = false;
                draft = null;
                render();
                QF.toast('Profile saved.');
            }
        });
        render();
    }

    /* =====================================================================
     * Customers (department-wide, D2)
     * ===================================================================== */
    function customersTab(body) {
        let search = '';
        let filter = 'active';

        const rows = () => {
            const list = S.state.customers
                .filter(
                    (c) =>
                        filter === 'all' ||
                        (filter === 'active'
                            ? !c.archived_at
                            : !!c.archived_at),
                )
                .filter(
                    (c) =>
                        !search ||
                        L.matchScore(search, c.name, [
                            c.company,
                            c.email,
                            QF.digits(c.phone),
                            c.city,
                            c.state,
                        ]).score > 0,
                )
                .sort((a, b) => a.name.localeCompare(b.name));
            if (!list.length)
                return `<tr><td colspan="7"><div class="empty"><span class="strong">No customers found</span>${search ? 'Try a different search.' : 'Add your first customer.'}</div></td></tr>`;
            return list
                .map((c) => {
                    const count = S.quotations().filter(
                        (q) => q.customerId === c.id,
                    ).length;
                    return `<tr class="${c.archived_at ? 'archived' : ''}">
                    <td><div class="strong">${QF.highlight(c.name, search)}</div><div class="small muted">${QF.highlight(c.company, search)}</div></td>
                    <td class="mono">${QF.highlight(c.phone, search)}</td>
                    <td>${c.email ? QF.highlight(c.email, search) : '<span class="muted small">No email</span>'}</td>
                    <td>${esc([c.city, c.state].filter(Boolean).join(', '))}<div class="small muted">${esc(c.gst)}</div></td>
                    <td class="small" style="max-width:220px">${esc(c.notes)}</td>
                    <td class="num">${count}</td>
                    <td class="num"><div class="row" style="justify-content:flex-end">
                        ${
                            c.archived_at
                                ? `${QF.badge('archived')}<button class="btn btn-outline btn-sm" data-act="restore" data-id="${c.id}">${QF.icon('restore')} Restore</button>`
                                : `<a class="btn btn-ghost btn-sm" href="#/quotations/new?customer=${c.id}" title="New quotation for ${esc(c.name)}">${QF.icon('filePlus')}</a>
                               <button class="btn btn-outline btn-sm" data-act="edit" data-id="${c.id}">${QF.icon('edit')} Edit</button>
                               <button class="btn btn-ghost btn-sm" data-act="archive" data-id="${c.id}" title="Archive">${QF.icon('archive')}</button>`
                        }
                    </div></td></tr>`;
                })
                .join('');
        };

        body.innerHTML = `
            <section class="card">
                <div class="card-head">
                    <div><div class="card-title">Customers</div><div class="card-desc">Typed once here, picked on every quotation. Shared by everyone in ${esc(S.state.department.name)}.</div></div>
                    <div class="row">
                        <button class="btn btn-outline" disabled title="Unchanged from today's app (CSV_IMPORT feature)">${QF.icon('upload')} Import CSV</button>
                        <button class="btn btn-outline" data-act="export">${QF.icon('download')} Export CSV</button>
                        <button class="btn btn-primary" data-act="add">${QF.icon('plus')} Add customer</button>
                    </div>
                </div>
                <div class="row" style="margin-bottom:14px">
                    <div class="icon-input" style="flex:1;min-width:220px">${QF.icon('search')}<input class="input" id="c-search" placeholder="Search name, company, phone, email or city"></div>
                    <select class="select" id="c-filter" style="width:180px"><option value="active">Active</option><option value="archived">Archived</option><option value="all">All</option></select>
                </div>
                <div class="table-wrap"><table class="table"><thead><tr><th>Customer</th><th>Phone</th><th>Email</th><th>Location / GST</th><th>Notes</th><th class="num">Quotations</th><th class="num">Actions</th></tr></thead><tbody id="c-rows">${rows()}</tbody></table></div>
            </section>`;
        const refresh = () => {
            body.querySelector('#c-rows').innerHTML = rows();
        };
        body.querySelector('#c-search').addEventListener('input', (e) => {
            search = e.target.value;
            refresh();
        });
        body.querySelector('#c-filter').addEventListener('change', (e) => {
            filter = e.target.value;
            refresh();
        });
        body.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-act]');
            if (!btn) return;
            const c = S.customer(Number(btn.dataset.id));
            if (btn.dataset.act === 'add') customerDialog(null, refresh);
            if (btn.dataset.act === 'edit') customerDialog(c, refresh);
            if (btn.dataset.act === 'export') {
                const csv = QF.csv(
                    [
                        [
                            'Name',
                            'Company',
                            'Phone',
                            'Email',
                            'Address',
                            'City',
                            'State',
                            'GST',
                            'Notes',
                            'Status',
                        ],
                    ].concat(
                        S.state.customers.map((x) => [
                            x.name,
                            x.company,
                            x.phone,
                            x.email,
                            x.address,
                            x.city,
                            x.state,
                            x.gst,
                            x.notes,
                            x.archived_at ? 'Archived' : 'Active',
                        ]),
                    ),
                );
                QF.download('customers.csv', csv, 'text/csv');
            }
            if (btn.dataset.act === 'archive') {
                const ok = await QF.confirm({
                    title: `Archive ${c.name}?`,
                    message:
                        'Archived customers are hidden from search. Old quotations keep their own copy of the customer. You can restore them later.',
                    confirmText: 'Archive',
                    danger: true,
                });
                if (!ok) return;
                c.archived_at = new Date().toISOString();
                S.audit('customer.archived', c.name);
                S.save();
                refresh();
                QF.toast(`${c.name} archived.`);
            }
            if (btn.dataset.act === 'restore') {
                const dup = S.customerByPhone(c.phone, c.id);
                if (dup) {
                    QF.toast(
                        `Cannot restore: ${dup.name} already uses this phone number.`,
                        'error',
                    );
                    return;
                }
                c.archived_at = null;
                S.audit('customer.restored', c.name);
                S.save();
                refresh();
                QF.toast(`${c.name} restored.`);
            }
        });
    }

    function customerDialog(existing, onDone) {
        const c = existing || {
            name: '',
            company: '',
            email: '',
            phone: '',
            address: '',
            city: '',
            state: '',
            gst: '',
            notes: '',
        };
        const f = (key, label, req = false, span = '', type = 'text') =>
            `<div class="field ${span}"><label class="label" for="cd-${key}">${label}${req ? ' <span class="req">*</span>' : ''}</label><input class="input" id="cd-${key}" type="${type}" value="${esc(c[key])}"><p class="error-text hidden" id="cd-${key}-err"></p></div>`;
        QF.modal({
            title: existing ? `Edit ${c.name}` : 'Add customer',
            description:
                'Name and a phone number with 7 to 15 digits are required. Two active customers cannot share a phone number.',
            size: 'lg',
            body: `<div class="grid-2">${f('name', 'Customer name', true)}${f('phone', 'Phone', true, '', 'tel')}${f('company', 'Company')}${f('email', 'Email', false, '', 'email')}${f('address', 'Address', false, 'span-2')}${f('city', 'City')}${f('state', 'State')}${f('gst', 'GST number')}
                   <div class="field span-2"><label class="label" for="cd-notes">Notes</label><textarea class="textarea" id="cd-notes">${esc(c.notes)}</textarea></div></div>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-save>${QF.icon('check')} ${existing ? 'Save changes' : 'Add customer'}</button>`,
            onMount: (el, m) =>
                el
                    .querySelector('[data-save]')
                    .addEventListener('click', async () => {
                        const data = {};
                        [
                            'name',
                            'phone',
                            'company',
                            'email',
                            'address',
                            'city',
                            'state',
                            'gst',
                            'notes',
                        ].forEach((k) => {
                            data[k] = el.querySelector('#cd-' + k).value;
                        });
                        const errors = S.validateCustomer(
                            data,
                            existing ? existing.id : null,
                        );
                        el.querySelectorAll('.error-text').forEach((x) =>
                            x.classList.add('hidden'),
                        );
                        el.querySelectorAll('[aria-invalid]').forEach((x) =>
                            x.removeAttribute('aria-invalid'),
                        );
                        if (Object.keys(errors).length) {
                            Object.entries(errors).forEach(([k, msg]) => {
                                const err = el.querySelector(`#cd-${k}-err`);
                                if (err) {
                                    err.textContent = msg;
                                    err.classList.remove('hidden');
                                }
                                el.querySelector('#cd-' + k).setAttribute(
                                    'aria-invalid',
                                    'true',
                                );
                            });
                            return;
                        }
                        if (existing) {
                            const ok = await QF.confirm({
                                title: 'Save changes?',
                                message:
                                    'New quotations will use the new details. Existing quotations keep their own copy.',
                                confirmText: 'Save changes',
                            });
                            if (!ok) return;
                            Object.keys(data).forEach((k) => {
                                existing[k] = data[k].trim();
                            });
                            S.audit('customer.updated', existing.name);
                        } else {
                            S.createCustomer(data);
                        }
                        S.save();
                        m.close();
                        onDone();
                        QF.toast(
                            existing ? 'Customer updated.' : 'Customer added.',
                        );
                    }),
        });
    }

    /* =====================================================================
     * Items (add item.md): the item master, spec templates, and the
     * Fields and values library that the spec names and layout columns use.
     * ===================================================================== */
    let itemsView = 'items';
    const itemsFilter = {
        q: '',
        category: '',
        type: '',
        incomplete: false,
        archived: false,
    };

    function itemsTab(body) {
        const I = QF.Items;
        const VIEWS = [
            ['items', 'Items', 'package'],
            ['templates', 'Spec templates', 'layers'],
            ['fields', 'Fields and values', 'tag'],
        ];
        let selectedFieldId = S.activeFields()[0]
            ? S.activeFields()[0].id
            : null;
        let showArchivedValues = false;
        let shownIds = []; // the items the list shows right now, for Delete all

        const shell = () => {
            body.innerHTML = `<nav class="subnav mb-3" aria-label="Items sections">${VIEWS.map(([k, label, icon]) => `<button type="button" class="subnav-btn ${k === itemsView ? 'on' : ''}" data-view="${k}" aria-pressed="${k === itemsView}">${QF.icon(icon)} ${label}${k === 'items' ? ` <span class="count">${I.activeItems().length}</span>` : k === 'templates' ? ` <span class="count">${I.templates().length}</span>` : ''}</button>`).join('')}</nav><div id="items-view"></div>`;
            const host = body.querySelector('#items-view');
            if (itemsView === 'items') itemsList(host);
            else if (itemsView === 'templates') templatesList(host);
            else fieldsView(host);
        };

        /* ---- Items list ---- */
        const searchText = (it) =>
            [
                it.name,
                it.templateLabel,
                it.code,
                it.category,
                (it.keywords || []).join(' '),
                (it.specRows || []).map((r) => r.value).join(' '),
            ]
                .filter(Boolean)
                .join(' ');
        const itemsList = (host) => {
            const f = itemsFilter;
            const all = S.state.savedItems.filter((it) =>
                f.archived ? !!it.archived_at : !it.archived_at,
            );
            // Find by spec (add item.md 8.6): "power >= 5 kw", "10 mm", "material ms".
            const sq = I.parseSpecQuery
                ? I.parseSpecQuery(f.q)
                : { filters: [], rest: f.q };
            const words = sq.filters.length ? sq.rest : f.q;
            const list = all
                .filter((it) => sq.filters.every((x) => I.specFilterOk(it, x)))
                .filter(
                    (it) =>
                        !f.category ||
                        QF.norm(it.category) === QF.norm(f.category),
                )
                .filter((it) => !f.type || it.itemType === f.type)
                .filter((it) => !f.incomplete || !I.completeness(it).complete)
                .map((it) => ({
                    it,
                    m: words.trim()
                        ? L.matchScore(words, searchText(it))
                        : { score: 1 },
                }))
                .filter((r) => r.m.score > 0)
                .sort(
                    (a, b) =>
                        (words.trim() ? b.m.score - a.m.score : 0) ||
                        b.it.usage - a.it.usage ||
                        a.it.name.localeCompare(b.it.name),
                )
                .map((r) => r.it);
            shownIds = list.map((it) => it.id);
            const filtered = list.length !== all.length;
            const hadFocus =
                document.activeElement && document.activeElement.id === 'it-q';
            host.innerHTML = `<section class="card">
                <div class="card-head"><div><div class="card-title">Items</div><div class="card-desc">Each product once: its details, a technical specification table, and what comes with it. Picking it on a quotation brings everything along.</div></div>
                    <div class="row" style="flex-wrap:nowrap">${list.length ? `<button class="btn btn-outline text-danger" data-act="delete-all-items" title="${filtered ? 'Delete the items this search and these filters show' : 'Delete every item in this list'}">${QF.icon('trash')} ${filtered ? `Delete ${list.length} shown` : 'Delete all'}</button>` : ''}
                    <button class="btn btn-outline" data-act="import-items" title="Items, Specs and Sub-products sheets in one Excel file">${QF.icon('sheet')} Import from Excel</button>
                    <button class="btn btn-primary" data-act="new-item">${QF.icon('plus')} Add item</button></div></div>
                <div class="row" style="gap:8px;margin-bottom:12px;flex-wrap:wrap">
                    <div class="icon-input" style="flex:1;min-width:220px">${QF.icon('search')}<input class="input" id="it-q" value="${esc(f.q)}" placeholder="Search name, model, keyword, or specs: power >= 5 kw, 10 mm, material ms"></div>
                    <select class="select" id="it-cat" aria-label="Category" style="width:auto"><option value="">All categories</option>${I.categories()
                        .map(
                            (c) =>
                                `<option ${QF.norm(c) === QF.norm(f.category) ? 'selected' : ''}>${esc(c)}</option>`,
                        )
                        .join('')}</select>
                    <select class="select" id="it-type" aria-label="Item type" style="width:auto"><option value="">All types</option>${Object.entries(
                        I.ITEM_TYPES,
                    )
                        .map(
                            ([k, v]) =>
                                `<option value="${k}" ${k === f.type ? 'selected' : ''}>${v}</option>`,
                        )
                        .join('')}</select>
                    <label class="check small"><input type="checkbox" id="it-inc" ${f.incomplete ? 'checked' : ''}> Incomplete only</label>
                    <label class="check small"><input type="checkbox" id="it-arch" ${f.archived ? 'checked' : ''}> Archived</label>
                </div>
                ${sq.filters.length ? `<div class="chips" style="margin:-4px 0 10px"><span class="small muted">Spec filters:</span>${sq.filters.map((x) => `<span class="chip blue">${esc(x.label)}</span>`).join('')}</div>` : ''}
                <div class="table-wrap"><table class="table items-table"><thead><tr><th>Photo</th><th>Item</th><th>Key specs</th><th>Specs</th><th>Comes with</th><th class="num">Price</th><th class="num">Used</th><th class="num">Actions</th></tr></thead><tbody>
                ${list.length ? list.map(itemRow).join('') : `<tr><td colspan="8"><div class="empty">${all.length ? 'No items match these filters.' : f.archived ? 'No archived items.' : 'No items yet. Add the first one.'}</div></td></tr>`}
                </tbody></table></div>
                <p class="small muted mt-2">${list.length} of ${all.length} ${f.archived ? 'archived ' : ''}item${all.length === 1 ? '' : 's'}. Specs = values filled of rows. Sample specs are demo values, not real product data.</p>
            </section>`;
            const q = host.querySelector('#it-q');
            q.addEventListener('input', (e) => {
                f.q = e.target.value;
                itemsList(host);
            });
            if (hadFocus) {
                q.focus();
                q.setSelectionRange(q.value.length, q.value.length);
            }
            host.querySelector('#it-cat').addEventListener('change', (e) => {
                f.category = e.target.value;
                itemsList(host);
            });
            host.querySelector('#it-type').addEventListener('change', (e) => {
                f.type = e.target.value;
                itemsList(host);
            });
            host.querySelector('#it-inc').addEventListener('change', (e) => {
                f.incomplete = e.target.checked;
                itemsList(host);
            });
            host.querySelector('#it-arch').addEventListener('change', (e) => {
                f.archived = e.target.checked;
                itemsList(host);
            });
        };
        const itemRow = (it) => {
            const c = I.completeness(it);
            const inc = (it.subItems || []).filter(
                (x) => x.role === 'included',
            ).length;
            const opt = (it.subItems || []).length - inc;
            const key = I.keySpecs(it.specRows);
            const src = QF.Img.src(it.image);
            return `<tr class="${it.archived_at ? 'archived' : ''}">
                <td>${
                    src
                        ? `<span class="line-photo"><button type="button" class="line-photo-img" data-act="item-photo" data-id="${it.id}" title="Change the photo"><img src="${esc(src)}" alt="Photo of ${esc(it.name)}"></button><button type="button" class="photo-x" data-act="item-photo-remove" data-id="${it.id}" title="Remove the photo" aria-label="Remove the photo of ${esc(it.name)}">${QF.icon('x')}</button></span>`
                        : `<button type="button" class="line-photo add" data-act="item-photo" data-id="${it.id}" title="Add a photo" aria-label="Add a photo for ${esc(it.name)}">${QF.icon('image')}</button>`
                }</td>
                <td style="min-width:220px"><button type="button" class="link-btn strong" data-act="edit-item" data-id="${it.id}" style="text-align:left">${esc(I.label(it))}</button>
                    ${it.isTemplate ? ' <span class="chip blue" title="A named preset from the old item builder">Preset</span>' : ''}${it.sample ? ' <span class="chip amber" title="Sample specs for the prototype, not real product data">Sample</span>' : ''}${it.family ? ' <span class="chip" title="Made as a variant of another item">Variant</span>' : ''}
                    <div class="small muted">${[it.code, it.category, it.itemType !== 'product' ? I.ITEM_TYPES[it.itemType] : ''].filter(Boolean).map(esc).join(' · ') || '&nbsp;'}</div></td>
                <td class="small">${key ? esc(key) : '<span class="muted">—</span>'}</td>
                <td><span class="chip ${c.total && !c.empty.length ? 'green' : c.total ? 'amber' : ''}" title="${c.empty.length ? 'Missing: ' + esc(c.empty.join(', ')) : ''}">${c.filled}/${c.total}</span></td>
                <td class="small">${(it.subItems || []).length ? `${inc} included · ${opt} optional` : '<span class="muted">—</span>'}</td>
                <td class="num">${QF.num(it.price) > 0 ? QF.money(it.price) : '<span class="muted small">On quotation</span>'}${it.fixedPrice ? '<div><span class="chip">fixed</span></div>' : ''}</td>
                <td class="num">${it.usage}</td>
                <td class="num"><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">
                    ${
                        it.archived_at
                            ? `<button class="btn btn-outline btn-sm" data-act="restore-item" data-id="${it.id}">Restore</button>
                    <button class="btn btn-ghost btn-sm text-danger" data-act="delete-item" data-id="${it.id}" title="Delete" aria-label="Delete ${esc(it.name)}">${QF.icon('trash')}</button>`
                            : `<a class="btn btn-primary btn-sm" href="#/quotations/new?item=${it.id}" title="Start a quotation with this item">Use</a>
                    <button class="btn btn-ghost btn-sm" data-act="edit-item" data-id="${it.id}" title="Edit" aria-label="Edit ${esc(it.name)}">${QF.icon('edit')}</button>
                    <button class="btn btn-ghost btn-sm" data-act="dup-item" data-id="${it.id}" title="Duplicate as a variant" aria-label="Duplicate ${esc(it.name)}">${QF.icon('copy')}</button>
                    <button class="btn btn-ghost btn-sm" data-act="archive-item" data-id="${it.id}" title="Archive" aria-label="Archive ${esc(it.name)}">${QF.icon('archive')}</button>
                    <button class="btn btn-ghost btn-sm text-danger" data-act="delete-item" data-id="${it.id}" title="Delete" aria-label="Delete ${esc(it.name)}">${QF.icon('trash')}</button>`
                    }
                </div></td></tr>`;
        };

        /* ---- Spec templates ---- */
        const templatesList = (host) => {
            const list = I.templates();
            host.innerHTML = `<section class="card">
                <div class="card-head"><div><div class="card-title">Spec templates</div><div class="card-desc">The parameters a category always has, without values. Choosing the category on a new item loads them, so only the values are left to fill. Editing a template never changes existing items.</div></div>
                    <button class="btn btn-primary" data-act="new-tpl">${QF.icon('plus')} New template</button></div>
                <div class="table-wrap"><table class="table"><thead><tr><th>Template</th><th>Loads for category</th><th>Parameters</th><th class="num">Items in category</th><th class="num">Actions</th></tr></thead><tbody>
                ${
                    list.length
                        ? list
                              .map(
                                  (t) => `<tr>
                    <td><button type="button" class="link-btn strong" data-act="edit-tpl" data-id="${t.id}">${esc(t.name)}</button></td>
                    <td>${t.category ? esc(t.category) : '<span class="muted small">Not tied to a category</span>'}</td>
                    <td class="small">${esc(
                        t.rows
                            .slice(0, 6)
                            .map((r) => r.name)
                            .join(', '),
                    )}${t.rows.length > 6 ? ` <span class="muted">+${t.rows.length - 6} more</span>` : ''}</td>
                    <td class="num">${t.category ? I.activeItems().filter((x) => QF.norm(x.category) === QF.norm(t.category)).length : '—'}</td>
                    <td class="num"><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">
                        <button class="btn btn-ghost btn-sm" data-act="edit-tpl" data-id="${t.id}" title="Edit" aria-label="Edit ${esc(t.name)}">${QF.icon('edit')}</button>
                        <button class="btn btn-ghost btn-sm" data-act="del-tpl" data-id="${t.id}" title="Delete" aria-label="Delete ${esc(t.name)}">${QF.icon('trash')}</button></div></td></tr>`,
                              )
                              .join('')
                        : '<tr><td colspan="5"><div class="empty">No templates yet. Make one here, or use “Save rows as a template” in an item’s Technical specs.</div></td></tr>'
                }
                </tbody></table></div></section>`;
        };

        /* ---- Fields and values (the library behind spec names and layout columns) ---- */
        const fieldsView = (host) => {
            host.innerHTML = `<p class="small muted" style="margin:0 0 12px">Fields are the parameter names that items share, such as Power or Bed Size. A spec row with a field’s name fills that field’s layout column, and its values are suggested while typing.</p>
                <div class="grid-2" style="align-items:start"><section class="card" id="fields-card"></section><section class="card" id="values-card"></section></div>`;
            renderFields();
            renderValues();
        };
        const renderFields = () => {
            const card = body.querySelector('#fields-card');
            if (!card) return;
            const fields = S.state.fields.filter((f) => !f.archived_at);
            card.innerHTML = `
                <div class="card-head"><div><div class="card-title">Fields</div><div class="card-desc">Properties of a product. Shared by everyone in the department (D4).</div></div>
                    <button class="btn btn-primary btn-sm" data-act="new-field">${QF.icon('plus')} New field</button></div>
                <div class="table-wrap"><table class="table"><thead><tr><th>Field</th><th>Type</th><th>Keywords</th><th class="num">Values</th></tr></thead><tbody>
                ${fields
                    .map(
                        (
                            f,
                        ) => `<tr class="clickable" data-field="${f.id}" style="${f.id === selectedFieldId ? 'background:var(--blue-50)' : ''}">
                    <td><b class="strong">${esc(f.name)}</b>${f.unit ? ` <span class="muted small">(${esc(f.unit)})</span>` : ''}</td>
                    <td><span class="chip">${esc(f.type)}</span></td>
                    <td><div class="chips">${f.keywords
                        .slice(0, 4)
                        .map((k) => `<span class="chip">${esc(k)}</span>`)
                        .join(
                            '',
                        )}${f.keywords.length > 4 ? `<span class="small muted">+${f.keywords.length - 4}</span>` : ''}</div></td>
                    <td class="num">${S.fieldValues(f.id).length}</td></tr>`,
                    )
                    .join('')}
                </tbody></table></div>`;
        };

        const renderValues = () => {
            const card = body.querySelector('#values-card');
            if (!card) return;
            const f = S.field(selectedFieldId);
            if (!f) {
                card.innerHTML =
                    '<div class="empty">Choose a field to see its values.</div>';
                return;
            }
            const values = S.fieldValues(f.id, true)
                .filter((v) => showArchivedValues || !v.archived_at)
                .sort((a, b) => b.usage - a.usage);
            card.innerHTML = `
                <div class="card-head"><div><div class="card-title">Values of ${esc(f.name)}</div><div class="card-desc">Most used first. Keywords help a value show up (typing “ms” finds Mild steel).</div></div>
                    <div class="row"><button class="btn btn-outline btn-sm" data-act="edit-field">${QF.icon('edit')} Edit field</button><button class="btn btn-ghost btn-sm" data-act="archive-field" title="Archive field">${QF.icon('archive')}</button></div></div>
                <div class="row" style="align-items:flex-end;margin-bottom:12px">
                    <div class="field" style="flex:1;min-width:140px"><label class="label small" for="nv-value">New value${f.unit ? ' (' + esc(f.unit) + ')' : ''}</label><input class="input sm" id="nv-value" ${f.type === 'number' ? 'inputmode="decimal"' : ''} placeholder="${f.type === 'number' ? 'Numbers only' : 'e.g. Galvanised steel'}"></div>
                    <div class="field" style="flex:1;min-width:140px"><label class="label small" for="nv-keys">Keywords (comma separated)</label><input class="input sm" id="nv-keys" placeholder="gi, galvanized"></div>
                    <button class="btn btn-primary btn-sm" data-act="add-value">${QF.icon('plus')} Add</button>
                </div>
                <div class="table-wrap"><table class="table"><thead><tr><th>Value</th><th>Keywords</th><th class="num">Used</th><th>Last used</th><th class="num"></th></tr></thead><tbody>
                ${
                    values.length
                        ? values
                              .map(
                                  (
                                      v,
                                  ) => `<tr class="${v.archived_at ? 'archived' : ''}"><td><b>${esc(v.value)}</b>${f.unit ? ' ' + esc(f.unit) : ''}</td>
                    <td><div class="chips">${v.keywords.map((k) => `<span class="chip">${esc(k)}</span>`).join('') || '<span class="muted small">—</span>'}</div></td>
                    <td class="num">${v.usage}</td><td class="small muted">${v.lastUsed ? QF.ago(v.lastUsed) : '—'}</td>
                    <td class="num"><div class="row" style="justify-content:flex-end">${v.archived_at ? `<button class="btn btn-outline btn-sm" data-act="restore-value" data-id="${v.id}">Restore</button>` : `<button class="btn btn-ghost btn-sm" data-act="keywords-value" data-id="${v.id}" title="Edit keywords">${QF.icon('tag')}</button><button class="btn btn-ghost btn-sm" data-act="archive-value" data-id="${v.id}" title="Archive">${QF.icon('archive')}</button>`}</div></td></tr>`,
                              )
                              .join('')
                        : '<tr><td colspan="5"><div class="empty">No values yet.</div></td></tr>'
                }
                </tbody></table></div>
                <label class="check mt-3"><input type="checkbox" id="show-arch" ${showArchivedValues ? 'checked' : ''}> Show archived values</label>`;
            const addValue = () => {
                const res = L.addValue(
                    f.id,
                    card.querySelector('#nv-value').value,
                    L.parseKeywords(card.querySelector('#nv-keys').value),
                );
                if (res.error) {
                    QF.toast(res.error, 'error');
                    return;
                }
                QF.toast(
                    res.existed
                        ? `“${res.value.value}” already exists (same value, ignoring capitals).`
                        : `“${res.value.value}” added to ${f.name}.`,
                    res.existed ? 'info' : 'success',
                );
                renderValues();
                renderFields();
            };
            card.querySelector('[data-act="add-value"]').addEventListener(
                'click',
                addValue,
            );
            card.querySelector('#nv-value').addEventListener('keydown', (e) => {
                if (e.key === 'Enter') addValue();
            });
            card.querySelector('#show-arch').addEventListener('change', (e) => {
                showArchivedValues = e.target.checked;
                renderValues();
            });
        };

        const item = (id) =>
            S.state.savedItems.find((x) => x.id === Number(id));
        /** Deletes items. Other items that had them as sub-products keep a typed line; quotations keep their copy. Undo puts everything back. */
        const removeItems = (ids, message, ms = 8000) => {
            const set = new Set(ids.map(Number));
            const before = QF.clone(S.state.savedItems);
            S.state.savedItems.forEach((x) => {
                if (set.has(x.id)) return;
                (x.subItems || []).forEach((sub) => {
                    if (
                        !(
                            sub.ref &&
                            sub.ref.kind === 'item' &&
                            set.has(sub.ref.id)
                        )
                    )
                        return;
                    const it = item(sub.ref.id);
                    Object.assign(sub, {
                        ref: null,
                        name: it.name,
                        price: QF.num(it.price),
                        tax: QF.num(it.tax, 18),
                        unit: sub.unit || it.unit || 'nos',
                    });
                });
            });
            const names = before
                .filter((x) => set.has(x.id))
                .map((x) => x.name);
            S.state.savedItems = S.state.savedItems.filter(
                (x) => !set.has(x.id),
            );
            S.audit(
                names.length === 1
                    ? 'library.item_deleted'
                    : 'library.items_deleted',
                names.length === 1 ? names[0] : `${names.length} items`,
            );
            S.save();
            shell();
            QF.toast(message, 'info', {
                ms,
                action: {
                    label: 'Undo',
                    run: () => {
                        S.state.savedItems = before;
                        S.audit(
                            'library.items_restored',
                            names.length === 1
                                ? names[0]
                                : `${names.length} items`,
                        );
                        S.save();
                        shell();
                    },
                },
            });
        };
        /** A unique "(copy)" name, so the duplicate can be saved straight away. */
        const copyName = (name) => {
            let n = `${name} (copy)`;
            for (
                let k = 2;
                S.state.savedItems.some(
                    (x) => !x.archived_at && QF.norm(x.name) === QF.norm(n),
                );
                k++
            )
                n = `${name} (copy ${k})`;
            return n;
        };

        body.addEventListener('click', async (e) => {
            const view = e.target.closest('[data-view]');
            if (view) {
                itemsView = view.dataset.view;
                shell();
                return;
            }
            const row = e.target.closest('[data-field]');
            if (row) {
                selectedFieldId = Number(row.dataset.field);
                renderFields();
                renderValues();
                return;
            }
            const btn = e.target.closest('[data-act]');
            if (!btn || btn.disabled) return;
            const act = btn.dataset.act;
            const f = S.field(selectedFieldId);
            /* Items */
            if (act === 'new-item') I.openEditor(null, { onSaved: shell });
            if (act === 'import-items') I.importDialog(shell);
            if (act === 'edit-item')
                I.openEditor(item(btn.dataset.id), { onSaved: shell });
            if (act === 'dup-item') {
                const it = item(btn.dataset.id);
                const copy = Object.assign(QF.clone(it), {
                    id: S.next('item'),
                    name: copyName(it.name),
                    code: '',
                    templateLabel: '',
                    isTemplate: false,
                    usage: 0,
                    lastUsed: null,
                    created_by: S.me().id,
                    version: 1,
                    updated_at: new Date().toISOString(),
                    family: it.family || it.id,
                });
                delete copy.sample;
                copy.subItems = copy.subItems.map((x) =>
                    Object.assign(x, { uid: QF.uid('s') }),
                );
                copy.specRows = copy.specRows.map((r) =>
                    Object.assign(r, { uid: QF.uid('r') }),
                );
                S.state.savedItems.push(copy);
                S.audit('library.item_variant_created', copy.name);
                S.save();
                shell();
                QF.toast(
                    'Duplicated as a variant. Change what is different, such as the name and power.',
                );
                I.openEditor(copy, { onSaved: shell });
            }
            if (act === 'archive-item') {
                const it = item(btn.dataset.id);
                const parents = I.activeItems().filter((x) =>
                    (x.subItems || []).some(
                        (s) =>
                            s.ref &&
                            s.ref.kind === 'item' &&
                            s.ref.id === it.id,
                    ),
                );
                const ok = await QF.confirm({
                    title: 'Archive this item?',
                    message: `${esc(I.label(it))} will no longer be suggested. Quotations that used it are not changed.${
                        parents.length
                            ? ` It is a sub-product of ${parents.length} item${parents.length === 1 ? '' : 's'} (${esc(
                                  parents
                                      .slice(0, 3)
                                      .map((x) => x.name)
                                      .join(', '),
                              )}); there it shows as archived and is left off new quotations.`
                            : ''
                    }`,
                    confirmText: 'Archive',
                    danger: true,
                });
                if (!ok) return;
                it.archived_at = new Date().toISOString();
                S.audit('library.item_archived', it.name);
                S.save();
                shell();
                QF.toast(`${it.name} archived.`, 'info', {
                    ms: 8000,
                    action: {
                        label: 'Undo',
                        run: () => {
                            it.archived_at = null;
                            S.save();
                            shell();
                        },
                    },
                });
            }
            if (act === 'delete-item') {
                const it = item(btn.dataset.id);
                const parents = S.state.savedItems.filter(
                    (x) =>
                        x.id !== it.id &&
                        (x.subItems || []).some(
                            (s) =>
                                s.ref &&
                                s.ref.kind === 'item' &&
                                s.ref.id === it.id,
                        ),
                );
                const used = I.usedIn(it.id).length;
                const ok = await QF.confirm({
                    title: 'Delete this item?',
                    message:
                        `${esc(I.label(it))} is removed from Items with its specs and sub-products.` +
                        (used
                            ? ` Quotations that used it (${used}) keep their own copy and do not change.`
                            : '') +
                        (parents.length
                            ? ` It is a sub-product of ${esc(
                                  parents
                                      .slice(0, 3)
                                      .map((x) => x.name)
                                      .join(', '),
                              )}${parents.length > 3 ? ` and ${parents.length - 3} more` : ''}; there it stays as a typed line with the same name and price.`
                            : '') +
                        ' To only hide it from search, archive it instead.',
                    confirmText: 'Delete',
                    danger: true,
                });
                if (!ok) return;
                removeItems([it.id], `${it.name} deleted.`);
            }
            if (act === 'delete-all-items') {
                const ids = shownIds.slice();
                if (!ids.length) return;
                const gone = ids.map(item).filter(Boolean);
                const everything =
                    gone.length ===
                    S.state.savedItems.filter((x) =>
                        itemsFilter.archived ? !!x.archived_at : !x.archived_at,
                    ).length;
                const set = new Set(ids);
                const keptParents = S.state.savedItems.filter(
                    (x) =>
                        !set.has(x.id) &&
                        (x.subItems || []).some(
                            (s) =>
                                s.ref &&
                                s.ref.kind === 'item' &&
                                set.has(s.ref.id),
                        ),
                );
                const used = S.quotations().filter((q) =>
                    (q.lines || []).some((l) => set.has(l.savedItemId)),
                ).length;
                const ok = await QF.confirm({
                    title: everything
                        ? `Delete all ${gone.length} item${gone.length === 1 ? '' : 's'}?`
                        : `Delete the ${gone.length} item${gone.length === 1 ? '' : 's'} shown?`,
                    message:
                        (everything
                            ? `Every ${itemsFilter.archived ? 'archived ' : ''}item in this list is removed from Items, with its specs and sub-products.`
                            : `Only the items this search and these filters show are removed: ${esc(
                                  gone
                                      .slice(0, 3)
                                      .map((x) => x.name)
                                      .join(', '),
                              )}${gone.length > 3 ? ` and ${gone.length - 3} more` : ''}.`) +
                        (used
                            ? ` Quotations that used them (${used}) keep their own copy and do not change.`
                            : '') +
                        (keptParents.length
                            ? ` ${keptParents.length} other item${keptParents.length === 1 ? ' has' : 's have'} some of them as sub-products; there they stay as typed lines with the same name and price.`
                            : '') +
                        ' You can undo for 10 seconds.',
                    confirmText: `Delete ${gone.length}`,
                    danger: true,
                });
                if (!ok) return;
                removeItems(
                    ids,
                    `${gone.length} item${gone.length === 1 ? '' : 's'} deleted.`,
                    10000,
                );
            }
            if (act === 'restore-item') {
                const it = item(btn.dataset.id);
                if (
                    I.activeItems().some(
                        (x) => QF.norm(x.name) === QF.norm(it.name),
                    )
                ) {
                    QF.toast(
                        `Another active item is already called “${it.name}”. Rename that one first.`,
                        'error',
                    );
                    return;
                }
                it.archived_at = null;
                S.save();
                shell();
                QF.toast(`${it.name} restored.`);
            }
            // The item's photo comes along when the item is added to a quotation. Quotations already made keep theirs.
            if (act === 'item-photo') {
                const it = item(btn.dataset.id);
                const res = await QF.Img.pick({
                    title: `Photo for ${I.label(it)}`,
                    description:
                        'Added with this item to new quotations, at the left of the item row. Quotations already made keep their own photo.',
                    sampleLabel: String(I.label(it)).split(/[,–]/)[0].trim(),
                });
                if (!res) return;
                it.image = res.id;
                S.save();
                shell();
                QF.toast('Photo saved with the item.');
            }
            if (act === 'item-photo-remove') {
                const it = item(btn.dataset.id);
                const prev = it.image;
                it.image = null;
                S.save();
                shell();
                QF.toast(
                    'Photo removed from the item. Quotations keep theirs.',
                    'info',
                    {
                        ms: 8000,
                        action: {
                            label: 'Undo',
                            run: () => {
                                it.image = prev;
                                S.save();
                                shell();
                            },
                        },
                    },
                );
            }
            /* Spec templates */
            if (act === 'new-tpl') I.templateDialog(null, shell);
            if (act === 'edit-tpl')
                I.templateDialog(
                    I.templates().find((t) => t.id === Number(btn.dataset.id)),
                    shell,
                );
            if (act === 'del-tpl') {
                const list = S.state.specTemplates;
                const i = list.findIndex(
                    (t) => t.id === Number(btn.dataset.id),
                );
                if (i < 0) return;
                const [gone] = list.splice(i, 1);
                S.audit('library.spec_template_deleted', gone.name);
                S.save();
                shell();
                QF.toast(
                    `Template “${gone.name}” deleted. Items made from it keep their rows.`,
                    'info',
                    {
                        ms: 8000,
                        action: {
                            label: 'Undo',
                            run: () => {
                                list.splice(i, 0, gone);
                                S.save();
                                shell();
                            },
                        },
                    },
                );
            }
            /* Fields and values */
            if (act === 'new-field')
                fieldDialog(null, (nf) => {
                    selectedFieldId = nf.id;
                    renderFields();
                    renderValues();
                });
            if (act === 'edit-field')
                fieldDialog(f, () => {
                    renderFields();
                    renderValues();
                });
            if (act === 'archive-field') {
                const ok = await QF.confirm({
                    title: `Archive the field ${f.name}?`,
                    message:
                        'It stops being suggested. Old quotations and saved items keep the values they already have.',
                    confirmText: 'Archive field',
                    danger: true,
                });
                if (!ok) return;
                f.archived_at = new Date().toISOString();
                S.audit('library.field_archived', f.name);
                S.save();
                selectedFieldId = S.activeFields()[0]
                    ? S.activeFields()[0].id
                    : null;
                renderFields();
                renderValues();
                QF.toast(`${f.name} archived.`);
            }
            if (act === 'archive-value' || act === 'restore-value') {
                const v = S.value(btn.dataset.id);
                v.archived_at =
                    act === 'archive-value' ? new Date().toISOString() : null;
                S.save();
                renderValues();
                renderFields();
                QF.toast(
                    act === 'archive-value'
                        ? `“${v.value}” archived. It is no longer suggested.`
                        : `“${v.value}” restored.`,
                );
            }
            if (act === 'keywords-value') {
                const v = S.value(btn.dataset.id);
                const text = await QF.promptText({
                    title: `Keywords for ${v.value}`,
                    message:
                        'Comma separated. Typing any of these finds the value.',
                    label: 'Keywords',
                    value: v.keywords.join(', '),
                    required: false,
                });
                if (text === null) return;
                v.keywords = L.parseKeywords(text);
                S.save();
                renderValues();
            }
        });

        shell();
    }

    /** Create or edit a field (name, type, unit, keywords). */
    function fieldDialog(existing, onDone, presetName = '') {
        const f = existing || {
            name: presetName,
            type: 'dropdown',
            unit: '',
            keywords: [],
        };
        const hasValues =
            existing && S.fieldValues(existing.id, true).length > 0;
        QF.modal({
            title: existing ? `Edit field ${f.name}` : 'Create new field',
            description:
                'From now on it is suggested like any other field, to everyone in the department.',
            body: `<div class="stack">
                <div class="field"><label class="label" for="fd-name">Name <span class="req">*</span></label><input class="input" id="fd-name" value="${esc(f.name)}" placeholder="e.g. Assist Gas"></div>
                <div class="grid-2">
                    <div class="field"><label class="label" for="fd-type">Type</label><select class="select" id="fd-type" ${hasValues ? 'disabled title="Type cannot change once the field has values"' : ''}>
                        ${['dropdown', 'number', 'text'].map((t) => `<option value="${t}" ${t === f.type ? 'selected' : ''}>${t[0].toUpperCase() + t.slice(1)}</option>`).join('')}</select></div>
                    <div class="field"><label class="label" for="fd-unit">Unit (numbers only)</label><input class="input" id="fd-unit" value="${esc(f.unit)}" placeholder="kW, mm, bar" ${f.type === 'number' ? '' : 'disabled'}></div>
                </div>
                <div class="field"><label class="label" for="fd-keys">Keywords (comma separated)</label><input class="input" id="fd-keys" value="${esc(f.keywords.join(', '))}" placeholder="gas, assist, o2, n2"><p class="hint">Other words that should find this field. Up to 20.</p></div>
                <p class="error-text hidden" id="fd-err"></p>
            </div>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-save>${existing ? 'Save field' : 'Create field'}</button>`,
            onMount: (el, m) => {
                el.querySelector('#fd-type').addEventListener('change', (e) => {
                    el.querySelector('#fd-unit').disabled =
                        e.target.value !== 'number';
                });
                el.querySelector('[data-save]').addEventListener(
                    'click',
                    () => {
                        const name = el.querySelector('#fd-name').value;
                        const type = el.querySelector('#fd-type').value;
                        const unit = el.querySelector('#fd-unit').value;
                        const keywords = L.parseKeywords(
                            el.querySelector('#fd-keys').value,
                        );
                        const err = el.querySelector('#fd-err');
                        if (existing) {
                            const clean = name.replace(/\s+/g, ' ').trim();
                            if (!clean) {
                                err.textContent = 'Field name is required.';
                                err.classList.remove('hidden');
                                return;
                            }
                            if (
                                S.activeFields().some(
                                    (x) =>
                                        x.id !== existing.id &&
                                        QF.norm(x.name) === QF.norm(clean),
                                )
                            ) {
                                err.textContent = `A field called “${clean}” already exists.`;
                                err.classList.remove('hidden');
                                return;
                            }
                            Object.assign(existing, {
                                name: clean,
                                type: hasValues ? existing.type : type,
                                unit:
                                    (hasValues ? existing.type : type) ===
                                    'number'
                                        ? unit.trim()
                                        : '',
                                keywords,
                            });
                            S.audit('library.field_updated', clean);
                            S.save();
                            m.close();
                            onDone(existing);
                            QF.toast('Field saved.');
                            return;
                        }
                        const res = L.addField({ name, type, unit, keywords });
                        if (res.error) {
                            err.textContent = res.error;
                            err.classList.remove('hidden');
                            return;
                        }
                        m.close();
                        onDone(res.field);
                        QF.toast(`Field “${res.field.name}” created.`);
                    },
                );
            },
        });
    }

    /* =====================================================================
     * Layouts (plan 6)
     * ===================================================================== */
    /** Sample quotation used to preview a layout before it is saved. */
    QF.sampleQuotation = (layoutSnap) => {
        const q = S.blankQuotation();
        q.number = 'QTN-SAMPLE-PREVIEW';
        q.layout = layoutSnap;
        const c = S.activeCustomers()[0];
        if (c) q.customer = S.customerSnapshot(c);
        // An item with specs and sub-products first, so the preview shows how they print.
        const active = S.state.savedItems.filter((i) => !i.archived_at);
        const kit = active.find(
            (i) => (i.specRows || []).length && (i.subItems || []).length,
        );
        const picks = (kit ? [kit] : [])
            .concat(active.filter((i) => i !== kit))
            .slice(0, 2);
        q.lines = [];
        picks.forEach((i, n) => {
            const line = {
                uid: 's' + n,
                type: 'custom',
                productId: null,
                savedItemId: i.id,
                name: i.name,
                description: i.description,
                specs: QF.clone(i.specs),
                qty: 1,
                price: QF.num(i.price) > 0 ? i.price : n ? 950000 : 4250000,
                discount: n ? 5 : 0,
                tax: i.tax,
                nameEdited: true,
            };
            if (QF.Items && (i.specRows || []).length)
                Object.assign(line, QF.Items.kitFields(i));
            q.lines.push(line);
            (line.offers || [])
                .filter((o) => o.defaultOn)
                .forEach((o) =>
                    q.lines.push(
                        Object.assign(QF.Items.offerLine(line, o), {
                            uid: 's' + n + o.uid,
                        }),
                    ),
                );
        });
        const p = S.state.catalog[3];
        if (p)
            q.lines.push({
                uid: 's9',
                type: 'catalog',
                productId: p.id,
                name: p.name,
                description: '',
                specs: {},
                qty: 2,
                price: p.price,
                discount: 0,
                tax: p.tax,
            });
        return q;
    };

    function layoutsTab(body) {
        const render = () => {
            const active = S.activeLayouts();
            const archived = S.state.layouts.filter((l) => l.archived_at);
            body.innerHTML = `
                <section class="card">
                    <div class="card-head"><div><div class="card-title">Layouts</div><div class="card-desc">Design a quotation layout once and reuse it, upload your own format (PDF or image) and the quotation is printed inside it, or use your own Word quotation as a fill-in template. The default layout is applied to every new quotation automatically.</div></div>
                        <div class="row"><button class="btn btn-outline" data-act="upload">${QF.icon('upload')} Upload my format</button><button class="btn btn-outline" data-act="word">${QF.icon('file')} Word template</button><button class="btn btn-primary" data-act="new">${QF.icon('plus')} New layout</button></div></div>
                    ${
                        active.length
                            ? `<div class="layout-cards">${active
                                  .map(
                                      (l) => `
                        <div class="layout-option ${l.isDefault ? 'current' : ''}">
                            <div class="row-between"><div class="row"><b class="strong">${esc(l.title)}</b>${l.isDefault ? '<span class="chip blue">Default</span>' : ''}</div><span class="small muted">v${l.version} · ${esc(S.userName(l.created_by))}</span></div>
                            ${QF.designSummary(l)}
                            <div class="small muted mt-2">Sections, in order</div>
                            <div class="chips mt-1">${l.sections
                                .filter((s) => s.on)
                                .map(
                                    (s, i) =>
                                        `<span class="chip">${i + 1}. ${esc(s.key === 'company_header' && l.design && !l.design.showCompany ? 'Heading, number and dates' : QF.SECTION_LABELS[s.key])}</span>`,
                                )
                                .join('')}</div>
                            <div class="small muted mt-2">Item table columns</div>
                            <div class="chips mt-1">${l.columns.map((c) => `<span class="chip">${esc(S.columnLabel(c))}</span>`).join('')}</div>
                            <div class="row mt-3">
                                <button class="btn btn-outline btn-sm" data-act="edit" data-id="${l.id}">${QF.icon('edit')} Edit</button>
                                <button class="btn btn-ghost btn-sm" data-act="preview" data-id="${l.id}">${QF.icon('eye')} Preview</button>
                                <button class="btn btn-ghost btn-sm" data-act="duplicate" data-id="${l.id}">${QF.icon('copy')} Duplicate</button>
                                ${l.isDefault ? '' : `<button class="btn btn-ghost btn-sm" data-act="default" data-id="${l.id}">${QF.icon('star')} Set as default</button>`}
                                <button class="btn btn-ghost btn-sm" data-act="archive" data-id="${l.id}" title="Delete (archive)">${QF.icon('trash')}</button>
                            </div>
                        </div>`,
                                  )
                                  .join('')}</div>`
                            : `<div class="empty"><span class="strong">No layouts</span>New quotations need a layout. Create one to start.</div>`
                    }
                </section>
                ${
                    archived.length
                        ? `<section class="card mt-4"><div class="card-title" style="margin-bottom:10px">Deleted layouts (archived)</div><p class="small muted" style="margin-bottom:10px">Quotations made with these keep their own copy. Restore one to use it again.</p>
                    <div class="chips">${archived.map((l) => `<span class="chip">${esc(l.title)} <button class="btn btn-ghost btn-sm" data-act="restore" data-id="${l.id}" style="height:22px">Restore</button></span>`).join('')}</div></section>`
                        : ''
                }`;
        };

        body.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-act]');
            if (!btn) return;
            const l = btn.dataset.id ? S.layout(btn.dataset.id) : null;
            const act = btn.dataset.act;
            if (act === 'new') layoutEditor(null, render);
            if (act === 'upload') layoutEditor(null, render, { upload: true });
            if (act === 'edit') {
                if (l.word) QF.Word.editor(l, render);
                else layoutEditor(l, render);
            }
            if (act === 'word') QF.Word.editor(null, render);
            if (act === 'preview') {
                QF.modal({
                    title: `Preview: ${l.title}`,
                    description: 'With sample data.',
                    size: 'lg',
                    body: `<div class="preview-box">${QF.renderDocument(QF.buildDocument(QF.sampleQuotation(S.layoutSnapshot(l))))}</div>`,
                });
            }
            if (act === 'duplicate') {
                let title = l.title + ' (copy)';
                let n = 2;
                while (
                    S.activeLayouts().some(
                        (x) => QF.norm(x.title) === QF.norm(title),
                    )
                )
                    title = `${l.title} (copy ${n++})`;
                S.state.layouts.push(
                    Object.assign(QF.clone(l), {
                        id: S.next('layout'),
                        title,
                        isDefault: false,
                        version: 1,
                        created_by: S.me().id,
                        updated_at: new Date().toISOString(),
                    }),
                );
                S.audit('layout.duplicated', title);
                S.save();
                render();
                QF.toast(`“${title}” created.`);
            }
            if (act === 'default') {
                S.state.layouts.forEach((x) => {
                    x.isDefault = x.id === l.id;
                });
                S.audit('layout.default_set', l.title);
                S.save();
                render();
                QF.toast(`${l.title} is now the default for new quotations.`);
            }
            if (act === 'archive') {
                const ok = await QF.confirm({
                    title: `Delete ${l.title}?`,
                    message:
                        'The layout is archived, not erased. Every quotation keeps its own copy of the layout it was made with, so nothing changes on old quotations.' +
                        (l.isDefault
                            ? ' Another active layout becomes the default.'
                            : ''),
                    confirmText: 'Delete layout',
                    danger: true,
                });
                if (!ok) return;
                l.archived_at = new Date().toISOString();
                let msg = `${l.title} deleted.`;
                if (l.isDefault) {
                    l.isDefault = false;
                    const next = S.activeLayouts()[0];
                    if (next) {
                        next.isDefault = true;
                        msg += ` ${next.title} is now the default.`;
                    } else
                        msg +=
                            ' There are no layouts left; create one for new quotations.';
                }
                S.audit('layout.archived', l.title);
                S.save();
                render();
                QF.toast(msg);
            }
            if (act === 'restore') {
                if (
                    S.activeLayouts().some(
                        (x) => QF.norm(x.title) === QF.norm(l.title),
                    )
                ) {
                    QF.toast(
                        'An active layout already has this title. Rename that one first.',
                        'error',
                    );
                    return;
                }
                l.archived_at = null;
                if (!S.activeLayouts().some((x) => x.isDefault))
                    l.isDefault = true;
                S.save();
                render();
                QF.toast(`${l.title} restored.`);
            }
        });
        render();
    }

    /** One-line summary of a layout's own format, with a thumbnail of page 1. */
    QF.designSummary = (l) => {
        if (l && l.word) {
            const f = QF.Design.file(l.word.fileId);
            const a = f ? QF.Word.analyse(f) : null;
            return `<div class="design-sum"><span class="word-badge">W</span>
                <div style="min-width:0"><div class="small strong">Word fill-in template</div>
                    <div class="small muted text-ellipsis">${esc(l.word.fileName)}${a ? ` · ${a.tags.length} markers` : ''}</div>
                    ${f ? '<div class="small muted">Download Word on each quotation; PDF and link show a browser copy.</div>' : '<div class="small" style="color:var(--red-700)">The file is missing in this browser. Edit the layout and upload it again.</div>'}
                </div></div>`;
        }
        const d = l && l.design;
        if (!d) return '';
        const f = QF.Design.file(d.fileId);
        const added = d.pages.filter((u) => u === 'after').length;
        return `<div class="design-sum">
            ${f ? `<img src="${f.pages[0].src}" alt="">` : `<div class="design-sum-missing">${QF.icon('alert')}</div>`}
            <div style="min-width:0"><div class="small strong">Your own format</div>
                <div class="small muted text-ellipsis">${esc(d.fileName)} · ${d.pageCount} page${d.pageCount === 1 ? '' : 's'}</div>
                <div class="small muted">Writing area ${esc(d.area.top)} mm from top, ${esc(d.area.bottom)} mm from bottom${added ? ` · ${added} page${added === 1 ? '' : 's'} added after` : ''}</div>
                ${f ? '' : '<div class="small" style="color:var(--red-700)">The file is missing in this browser. Edit the layout and upload it again.</div>'}
            </div></div>`;
    };

    const titleFromFile = (name) => {
        const t = String(name || '')
            .replace(/\.(pdf|png|jpe?g|webp)$/i, '')
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 60);
        return t ? t[0].toUpperCase() + t.slice(1) : 'My format';
    };

    function layoutEditor(existing, onDone, opts = {}) {
        const Dz = QF.Design;
        const allSections = Object.keys(QF.SECTION_LABELS);
        const draft = existing
            ? QF.clone(existing)
            : {
                  title: '',
                  heading: 'QUOTATION',
                  design: null,
                  isDefault: S.activeLayouts().length === 0,
                  sections: allSections.map((key) => ({ key, on: true })),
                  columns: [
                      { type: 'builtin', key: 'name' },
                      { type: 'builtin', key: 'qty' },
                      { type: 'builtin', key: 'unit_price' },
                      { type: 'builtin', key: 'tax' },
                      { type: 'builtin', key: 'line_total' },
                  ],
                  specsWhere: 'section',
                  keySpecs: true,
                  showIncluded: true,
                  showOffers: false,
              };
        if (draft.heading === undefined) draft.heading = 'QUOTATION';
        if (!draft.specsWhere) draft.specsWhere = 'section';
        let busy = '';
        let showArea = true;
        const colKey = (c) =>
            c.type === 'field' ? 'f' + c.fieldId : 'b' + c.key;
        const available = () => {
            const used = draft.columns.map(colKey);
            const builtins = Object.keys(QF.BUILTIN_COLUMNS)
                .filter((k) => !used.includes('b' + k))
                .map((k) => ({ type: 'builtin', key: k }));
            const fields = S.activeFields()
                .filter((f) => !used.includes('f' + f.id))
                .map((f) => ({ type: 'field', fieldId: f.id }));
            return builtins.concat(fields);
        };
        const errors = () => {
            const list = [];
            const t = draft.title.replace(/\s+/g, ' ').trim();
            if (!t) list.push('Give the layout a title.');
            else if (
                S.activeLayouts().some(
                    (x) =>
                        (!existing || x.id !== existing.id) &&
                        QF.norm(x.title) === QF.norm(t),
                )
            )
                list.push(`Another layout is already called “${t}”.`);
            if (!draft.sections.some((s) => s.key === 'item_table' && s.on))
                list.push('A layout must include the Item table.');
            if (!draft.columns.length) list.push('Choose at least one column.');
            if (draft.columns.length > 12) list.push('Use at most 12 columns.');
            if (busy) list.push('Wait until the file has been read.');
            return list.concat(Dz.validate(draft.design));
        };

        const fileInput =
            '<input type="file" id="le-file" class="sr-only" accept="application/pdf,image/png,image/jpeg,image/webp,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document">';
        const designHtml = () => {
            if (busy)
                return `<div class="design-drop busy" aria-live="polite"><span class="spin" aria-hidden="true"></span><b>${esc(busy)}</b><span class="small muted">This can take a few seconds for a large PDF.</span></div>`;
            const d = draft.design;
            if (!d) {
                return `<div class="design-drop" id="le-drop">
                    <span class="design-drop-icon">${QF.icon('upload')}</span>
                    <b class="strong">Use your own quotation format</b>
                    <span class="small muted">Upload your letterhead or quotation design as a PDF, PNG or JPG. The quotation is printed inside it, on A4 pages.</span>
                    <div class="row" style="justify-content:center"><label class="btn btn-primary btn-sm" for="le-file">${QF.icon('upload')} Choose file</label><button type="button" class="btn btn-ghost btn-sm" data-sample>Try a sample design</button></div>
                    <span class="hint">Or drop the file here. Up to 15 MB; the first ${Dz.MAX_PAGES} pages are used. Leave this empty for a plain page.</span>
                    <span class="hint">Have your quotation in Word? Drop the .docx here to use it as a fill-in template, or <button type="button" class="link-btn" data-word-starter>start from our Word template</button>.</span>
                    ${fileInput}</div>`;
            }
            const f = Dz.file(d.fileId);
            const pages = f
                ? f.pages
                      .map(
                          (
                              pg,
                              i,
                          ) => `<div class="design-page ${['skip'].includes(d.pages[i]) ? 'off' : ''}">
                    <img src="${pg.src}" alt="Page ${i + 1} of your design">
                    <label class="small strong" for="le-use-${i}">Page ${i + 1}</label>
                    <select class="select sm" id="le-use-${i}" data-use="${i}">${Object.entries(
                        Dz.USES,
                    )
                        .map(
                            ([k, v]) =>
                                `<option value="${k}" ${d.pages[i] === k ? 'selected' : ''}>${esc(v)}</option>`,
                        )
                        .join('')}</select></div>`,
                      )
                      .join('')
                : `<div class="alert warn">${QF.icon('alert')}<div>The design file is missing in this browser. Use <b>Replace</b> to upload it again.</div></div>`;
            const num = (k, label) =>
                `<div class="field"><label class="label small" for="le-a-${k}">${label}</label><input class="input sm" type="number" min="0" max="200" step="1" id="le-a-${k}" data-area="${k}" value="${esc(d.area[k])}"></div>`;
            const palette = (d.palette || [])
                .concat([Dz.DEFAULT_ACCENT, '#1d4ed8', '#b91c1c'])
                .filter((c, i, arr) => arr.indexOf(c) === i)
                .slice(0, 7);
            return `<div class="design-box">
                <div class="row-between" style="align-items:flex-start">
                    <div style="min-width:0"><div class="strong">Your own format</div><div class="small muted text-ellipsis">${esc(d.fileName)} · ${d.pageCount} page${d.pageCount === 1 ? '' : 's'}${d.total > d.pageCount ? ` (first ${d.pageCount} of ${d.total} used)` : ''}</div></div>
                    <div class="row" style="flex-wrap:nowrap"><label class="btn btn-outline btn-sm" for="le-file">${QF.icon('upload')} Replace</label><button type="button" class="btn btn-ghost btn-sm" data-design-remove>${QF.icon('trash')} Remove</button></div>
                </div>
                ${fileInput}
                <div class="design-pages mt-2">${pages}</div>
                <div class="row-between mt-3" style="align-items:flex-end">
                    <div><div class="label">Writing area</div><div class="hint">Millimetres from the edge of the page. Keep it clear of your header and footer.</div></div>
                    <button type="button" class="btn btn-outline btn-sm" data-detect>${QF.icon('refresh')} Detect again</button>
                </div>
                <div class="area-grid mt-2">${num('top', 'Top')}${num('bottom', 'Bottom')}${num('left', 'Left')}${num('right', 'Right')}</div>
                <label class="check mt-2"><input type="checkbox" id="le-showarea" ${showArea ? 'checked' : ''}> Show the writing area in the preview</label>
                <label class="check"><input type="checkbox" id="le-showco" ${d.showCompany ? 'checked' : ''}> Also print our company name and address (leave off when your design has them)</label>
                <div class="mt-2"><div class="label small">Colour for headings and table lines</div>
                    <div class="swatches mt-1">${palette.map((c) => `<button type="button" class="swatch ${c === d.accent ? 'on' : ''}" data-accent="${c}" style="background:${c}" aria-label="Use colour ${c}" title="${c}"></button>`).join('')}
                        <input type="color" id="le-accent" value="${esc(d.accent)}" aria-label="Pick another colour"></div>
                    <p class="hint mt-1">The first colours are taken from your design.</p></div>
            </div>`;
        };

        QF.modal({
            title: existing
                ? `Edit layout: ${existing.title}`
                : opts.upload
                  ? 'Upload my quotation format'
                  : 'New layout',
            description:
                'Give it a title, choose a page design if you have one, then the sections and columns. The preview uses sample data.',
            size: 'xl',
            body: `<div class="grid-2" style="align-items:start;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)"><div class="stack" id="le-form"></div><div class="le-preview-col"><div class="label small" style="margin-bottom:6px" id="le-preview-label">Preview</div><div class="preview-box" id="le-preview"></div></div></div>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-save>${QF.icon('check')} ${existing ? 'Save layout' : 'Create layout'}</button>`,
            onMount: (el, m) => {
                const form = el.querySelector('#le-form');
                const renderErrors = () => {
                    const errs = errors();
                    const box = form.querySelector('#le-errs');
                    if (box)
                        box.innerHTML = errs.length
                            ? `<div class="alert warn">${QF.icon('alert')}<div><ul style="margin:0">${errs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`
                            : '';
                };
                const renderPreview = () => {
                    const snap = S.layoutSnapshot(
                        Object.assign({}, draft, {
                            title: draft.title.trim() || 'Untitled layout',
                        }),
                    );
                    const box = el.querySelector('#le-preview');
                    box.classList.toggle(
                        'show-area',
                        !!draft.design && showArea,
                    );
                    box.innerHTML = QF.renderDocument(
                        QF.buildDocument(QF.sampleQuotation(snap)),
                    );
                    const doc = box.querySelector('.qdoc');
                    if (doc && doc.matches('.designed:not([data-paged])'))
                        QF.Design.paginate(doc);
                    el.querySelector('#le-preview-label').textContent =
                        draft.design
                            ? `Preview on your design${doc && doc.dataset.pageCount ? ` · ${doc.dataset.pageCount} page${doc.dataset.pageCount === '1' ? '' : 's'}` : ''}`
                            : 'Preview';
                    renderErrors();
                };
                const renderForm = () => {
                    const avail = available();
                    form.innerHTML = `
                        <div class="field"><label class="label" for="le-title">Title <span class="req">*</span></label><input class="input" id="le-title" value="${esc(draft.title)}" maxlength="80" placeholder="${opts.upload || draft.design ? 'e.g. Lumen letterhead' : 'e.g. Standard Laser Quotation'}"></div>
                        <div><div class="label" style="margin-bottom:6px">Page design</div><div id="le-design">${designHtml()}</div></div>
                        <div class="field"><label class="label" for="le-heading">Heading printed on the quotation</label><input class="input" id="le-heading" value="${esc(draft.heading)}" maxlength="40" placeholder="QUOTATION"><p class="hint">For example QUOTATION, OFFER or TECHNO-COMMERCIAL OFFER. Each quotation can also have its own title.</p></div>
                        <label class="check"><input type="checkbox" id="le-default" ${draft.isDefault ? 'checked' : ''}> Use as the default for new quotations</label>
                        <div><div class="label" style="margin-bottom:6px">Sections and order</div><div class="order-list">
                        ${draft.sections
                            .map(
                                (s, i) => `<div class="order-item">
                            <input type="checkbox" data-sec="${i}" ${s.on ? 'checked' : ''} ${s.key === 'item_table' ? 'disabled title="Required"' : ''} aria-label="${esc(QF.SECTION_LABELS[s.key])}" style="width:16px;height:16px;accent-color:var(--blue-600)">
                            <span class="grow">${esc(s.key === 'company_header' && draft.design && !draft.design.showCompany ? 'Heading, number and dates' : QF.SECTION_LABELS[s.key])}${s.key === 'item_table' ? ' <span class="chip">required</span>' : ''}</span>
                            <button class="btn btn-ghost btn-icon" data-sup="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${QF.icon('arrowUp')}</button>
                            <button class="btn btn-ghost btn-icon" data-sdown="${i}" ${i === draft.sections.length - 1 ? 'disabled' : ''} aria-label="Move down">${QF.icon('arrowDown')}</button></div>`,
                            )
                            .join('')}
                        </div></div>
                        <div><div class="label" style="margin-bottom:6px">Item table columns (${draft.columns.length})</div><div class="order-list">
                        ${draft.columns
                            .map(
                                (
                                    c,
                                    i,
                                ) => `<div class="order-item"><span class="grow">${esc(S.columnLabel(c))} ${c.type === 'field' ? '<span class="chip blue">field</span>' : ''}</span>
                            <button class="btn btn-ghost btn-icon" data-cup="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${QF.icon('arrowUp')}</button>
                            <button class="btn btn-ghost btn-icon" data-cdown="${i}" ${i === draft.columns.length - 1 ? 'disabled' : ''} aria-label="Move down">${QF.icon('arrowDown')}</button>
                            <button class="btn btn-ghost btn-icon" data-cdel="${i}" aria-label="Remove column">${QF.icon('x')}</button></div>`,
                            )
                            .join('')}
                        </div>
                        ${avail.length ? `<div class="row mt-2"><select class="select sm" id="le-add" style="flex:1"><option value="">Add a column…</option>${avail.map((c) => `<option value="${colKey(c)}">${esc(S.columnLabel(c))}${c.type === 'field' ? ' (field)' : ''}</option>`).join('')}</select></div>` : ''}
                        <p class="hint mt-2">Item lines on a quotation offer only the field columns chosen here.</p></div>
                        <div><div class="label" style="margin-bottom:6px">Technical specs and what comes with an item</div>
                            <div class="field"><label class="label small" for="le-specs-where">Where the spec tables print</label><select class="select sm" id="le-specs-where">${Object.entries(
                                QF.Items.SPECS_WHERE,
                            )
                                .map(
                                    ([k, v]) =>
                                        `<option value="${k}" ${k === draft.specsWhere ? 'selected' : ''}>${esc(v)}</option>`,
                                )
                                .join('')}</select>
                                <p class="hint">“In their own section” uses the Technical specifications section above; turn that section off and choose “Not printed” to leave specs out.</p></div>
                            <label class="check"><input type="checkbox" id="le-keyspecs" ${draft.keySpecs !== false ? 'checked' : ''}> Key specs on the item line (e.g. 6 kW · 1500 x 3000 mm)</label>
                            <label class="check"><input type="checkbox" id="le-included" ${draft.showIncluded !== false ? 'checked' : ''}> “Included:” list under each item</label>
                            <label class="check"><input type="checkbox" id="le-offers" ${draft.showOffers ? 'checked' : ''}> List optional extras the customer did not choose, with their prices</label></div>
                        <div id="le-errs"></div>`;
                    renderPreview();
                };

                /** Reads a file (or makes the sample) and sets the design up from it. */
                const useFile = async (getFile, label) => {
                    busy = label;
                    renderForm();
                    try {
                        const f = await getFile();
                        const r = await Dz.fromFile(f);
                        draft.design = r.design;
                        if (!draft.title.trim())
                            draft.title =
                                f.kind === 'sample'
                                    ? 'Sample letterhead'
                                    : titleFromFile(f.name);
                        busy = '';
                        renderForm();
                        const a = r.design.area;
                        QF.toast(
                            r.found
                                ? `Writing area found: ${a.top} mm from the top and ${a.bottom} mm from the bottom. Check the preview and adjust if needed.`
                                : 'No clear empty area was found, so standard margins are used. Adjust the writing area to fit your design.',
                            r.found ? 'success' : 'info',
                        );
                        if (f.total > f.pages.length)
                            QF.toast(
                                `Only the first ${f.pages.length} of ${f.total} pages are used.`,
                                'info',
                            );
                    } catch (e) {
                        busy = '';
                        renderForm();
                        QF.toast(
                            e && e.message && !/^[a-z-]+$/.test(e.message)
                                ? e.message
                                : 'The file could not be read.',
                            'error',
                        );
                    }
                };
                const takeFile = (file) => {
                    if (!file) return;
                    // A Word file becomes a fill-in template, which has its own editor.
                    if (
                        /\.docx?$/i.test(file.name) ||
                        /wordprocessingml|msword/.test(file.type)
                    ) {
                        if (draft.design) {
                            QF.toast(
                                'A Word file cannot be a page background. Use a PDF or image here, or start a Word template.',
                                'error',
                            );
                            return;
                        }
                        m.close();
                        QF.Word.editor(null, onDone, { file });
                        return;
                    }
                    useFile(
                        () => Dz.read(file),
                        /\.pdf$/i.test(file.name) ||
                            file.type === 'application/pdf'
                            ? 'Reading your PDF…'
                            : 'Reading your image…',
                    );
                };

                form.addEventListener('input', (e) => {
                    const t = e.target;
                    if (t.id === 'le-title') {
                        draft.title = t.value;
                        renderPreview();
                    }
                    if (t.id === 'le-heading') {
                        draft.heading = t.value;
                        renderPreview();
                    }
                    if (t.dataset.area && draft.design) {
                        draft.design.area[t.dataset.area] =
                            t.value === ''
                                ? ''
                                : Math.max(0, Math.round(Number(t.value)));
                        renderPreview();
                    }
                    if (t.id === 'le-accent' && draft.design) {
                        draft.design.accent = t.value;
                        renderPreview();
                    }
                });
                form.addEventListener('change', (e) => {
                    const t = e.target;
                    if (t.id === 'le-file') {
                        takeFile(t.files[0]);
                        return;
                    }
                    if (
                        t.id === 'le-title' ||
                        t.id === 'le-heading' ||
                        t.dataset.area
                    )
                        return;
                    if (t.id === 'le-showarea') {
                        showArea = t.checked;
                        renderPreview();
                        return;
                    }
                    if (t.id === 'le-showco')
                        draft.design.showCompany = t.checked;
                    if (t.id === 'le-accent') draft.design.accent = t.value;
                    if (t.dataset.use !== undefined)
                        draft.design.pages[Number(t.dataset.use)] = t.value;
                    if (t.id === 'le-default') draft.isDefault = t.checked;
                    if (t.id === 'le-specs-where') draft.specsWhere = t.value;
                    if (t.id === 'le-keyspecs') draft.keySpecs = t.checked;
                    if (t.id === 'le-included') draft.showIncluded = t.checked;
                    if (t.id === 'le-offers') draft.showOffers = t.checked;
                    if (t.dataset.sec !== undefined)
                        draft.sections[Number(t.dataset.sec)].on = t.checked;
                    if (t.id === 'le-add' && t.value) {
                        const v = t.value;
                        draft.columns.push(
                            v[0] === 'f'
                                ? { type: 'field', fieldId: Number(v.slice(1)) }
                                : { type: 'builtin', key: v.slice(1) },
                        );
                    }
                    renderForm();
                });
                form.addEventListener('click', async (e) => {
                    const b = e.target.closest('button');
                    if (!b) return;
                    if (b.hasAttribute('data-word-starter')) {
                        m.close();
                        QF.Word.editor(null, onDone, { starter: true });
                        return;
                    }
                    if (b.hasAttribute('data-sample')) {
                        useFile(() => Dz.sample(), 'Making a sample design…');
                        return;
                    }
                    if (b.hasAttribute('data-design-remove')) {
                        draft.design = null;
                        renderForm();
                        QF.toast(
                            'Design removed. The layout prints on a plain page.',
                            'info',
                        );
                        return;
                    }
                    if (b.dataset.accent) {
                        draft.design.accent = b.dataset.accent;
                        renderForm();
                        return;
                    }
                    if (b.hasAttribute('data-detect')) {
                        const f = Dz.file(draft.design.fileId);
                        if (!f) return;
                        const r = await Dz.analyse(
                            f.pages[
                                draft.design.pages.indexOf('first') >= 0
                                    ? draft.design.pages.indexOf('first')
                                    : 0
                            ],
                        );
                        draft.design.area = r.area;
                        renderForm();
                        QF.toast(
                            r.found
                                ? 'Writing area detected again from your design.'
                                : 'No clear empty area was found; standard margins are set.',
                            r.found ? 'success' : 'info',
                        );
                        return;
                    }
                    const move = (arr, i, d) => {
                        const [x] = arr.splice(i, 1);
                        arr.splice(i + d, 0, x);
                    };
                    if (b.dataset.sup !== undefined)
                        move(draft.sections, Number(b.dataset.sup), -1);
                    else if (b.dataset.sdown !== undefined)
                        move(draft.sections, Number(b.dataset.sdown), 1);
                    else if (b.dataset.cup !== undefined)
                        move(draft.columns, Number(b.dataset.cup), -1);
                    else if (b.dataset.cdown !== undefined)
                        move(draft.columns, Number(b.dataset.cdown), 1);
                    else if (b.dataset.cdel !== undefined)
                        draft.columns.splice(Number(b.dataset.cdel), 1);
                    else return;
                    renderForm();
                });
                // Drag a file onto the drop zone.
                form.addEventListener('dragover', (e) => {
                    const zone = e.target.closest('#le-drop');
                    if (!zone) return;
                    e.preventDefault();
                    zone.classList.add('over');
                });
                form.addEventListener('dragleave', (e) => {
                    const zone = e.target.closest('#le-drop');
                    if (zone && !zone.contains(e.relatedTarget))
                        zone.classList.remove('over');
                });
                form.addEventListener('drop', (e) => {
                    if (!e.target.closest('#le-drop')) return;
                    e.preventDefault();
                    takeFile(e.dataTransfer.files[0]);
                });

                el.querySelector('[data-save]').addEventListener(
                    'click',
                    async () => {
                        const errs = errors();
                        if (errs.length) {
                            renderErrors();
                            QF.toast(errs[0], 'error');
                            return;
                        }
                        const ok = await QF.confirm({
                            title: existing
                                ? 'Save changes to this layout?'
                                : 'Create this layout?',
                            message: existing
                                ? 'Quotations already made keep their own copy. Draft quotations using it can pull in the change with “Re-apply latest version”.'
                                : 'It becomes available in Change layout on every quotation.',
                            confirmText: existing
                                ? 'Save layout'
                                : 'Create layout',
                        });
                        if (!ok) return;
                        if (
                            draft.design &&
                            !Dz.commitFile(draft.design.fileId)
                        ) {
                            QF.toast(
                                'This browser has no room left for the design. Use a smaller file or fewer pages. (Only the prototype keeps files in the browser; the real app stores them on the server.)',
                                'error',
                            );
                            return;
                        }
                        draft.title = draft.title.replace(/\s+/g, ' ').trim();
                        draft.heading =
                            String(draft.heading || '')
                                .replace(/\s+/g, ' ')
                                .trim() || 'QUOTATION';
                        if (draft.isDefault)
                            S.state.layouts.forEach((x) => {
                                x.isDefault = false;
                            });
                        if (existing) {
                            Object.assign(existing, draft, {
                                version: existing.version + 1,
                                updated_at: new Date().toISOString(),
                            });
                            if (!S.activeLayouts().some((x) => x.isDefault))
                                existing.isDefault = true;
                            S.audit('layout.updated', existing.title);
                        } else {
                            S.state.layouts.push(
                                Object.assign(
                                    {
                                        id: S.next('layout'),
                                        version: 1,
                                        created_by: S.me().id,
                                        archived_at: null,
                                        updated_at: new Date().toISOString(),
                                    },
                                    draft,
                                ),
                            );
                            if (!S.activeLayouts().some((x) => x.isDefault))
                                S.state.layouts[
                                    S.state.layouts.length - 1
                                ].isDefault = true;
                            S.audit('layout.created', draft.title);
                        }
                        S.save();
                        Dz.gc();
                        m.close();
                        onDone();
                        QF.toast(
                            existing
                                ? `Layout saved (version ${existing.version}).`
                                : `Layout “${draft.title}” created.${draft.design ? ' Choose it with Change layout on a quotation, or set it as the default.' : ''}`,
                        );
                    },
                );
                renderForm();
                if (opts.upload) form.querySelector('#le-file').click();
            },
        });
    }
})(window.QF);
