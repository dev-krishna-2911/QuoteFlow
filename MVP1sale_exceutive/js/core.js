/* Core helpers: escaping, formatting, icons, toasts, modals, autocomplete. */
window.QF = window.QF || {};

(function (QF) {
    'use strict';

    const ESC = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    };
    QF.esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

    QF.uid = (prefix = 'u') => prefix + Math.random().toString(36).slice(2, 10);
    QF.clone = (value) => JSON.parse(JSON.stringify(value));

    /** Lowercase, trimmed, single-spaced. "Mild  Steel " and "MILD STEEL" become the same. */
    QF.norm = (value) =>
        String(value ?? '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
    QF.digits = (value) => String(value ?? '').replace(/\D/g, '');
    QF.validPhone = (value) => {
        const d = QF.digits(value);
        return d.length >= 7 && d.length <= 15;
    };
    QF.validEmail = (value) =>
        /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value ?? '').trim());
    QF.num = (value, fallback = 0) => {
        const n = parseFloat(value);
        return Number.isFinite(n) ? n : fallback;
    };

    const moneyFormatters = {};
    QF.money = (value, currency = 'INR') => {
        if (!moneyFormatters[currency]) {
            moneyFormatters[currency] = new Intl.NumberFormat(
                currency === 'INR' ? 'en-IN' : 'en-US',
                {
                    style: 'currency',
                    currency,
                    maximumFractionDigits: 2,
                    minimumFractionDigits: 2,
                },
            );
        }
        return moneyFormatters[currency].format(Number(value) || 0);
    };

    QF.today = () => new Date().toISOString().slice(0, 10);
    QF.addDays = (iso, days) => {
        const d = new Date(iso + 'T00:00:00');
        d.setDate(d.getDate() + Number(days || 0));
        return d.toISOString().slice(0, 10);
    };
    QF.fmtDate = (iso) => {
        if (!iso) return '—';
        const d = new Date(String(iso).length <= 10 ? iso + 'T00:00:00' : iso);
        return d.toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
        });
    };
    QF.fmtDateTime = (iso) => {
        if (!iso) return '—';
        return new Date(iso).toLocaleString('en-GB', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
        });
    };
    QF.ago = (iso) => {
        if (!iso) return '';
        const s = Math.max(
            0,
            Math.round((Date.now() - new Date(iso).getTime()) / 1000),
        );
        if (s < 10) return 'just now';
        if (s < 60) return s + ' seconds ago';
        const m = Math.round(s / 60);
        if (m < 60) return m + (m === 1 ? ' minute ago' : ' minutes ago');
        const h = Math.round(m / 60);
        if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
        const d = Math.round(h / 24);
        return d + (d === 1 ? ' day ago' : ' days ago');
    };
    QF.initials = (name) =>
        String(name || '?')
            .split(/\s+/)
            .map((p) => p[0])
            .slice(0, 2)
            .join('')
            .toUpperCase();
    QF.isPast = (iso) => !!iso && iso < QF.today();

    /* ---------- Icons (lucide-style strokes) ---------- */
    const ICONS = {
        dashboard:
            '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
        filePlus:
            '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M12 18v-6"/><path d="M9 15h6"/>',
        sliders:
            '<path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M1 14h6"/><path d="M9 8h6"/><path d="M17 16h6"/>',
        inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
        calendar:
            '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
        chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
        user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
        plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
        search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
        copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
        trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
        printer:
            '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
        file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/>',
        download:
            '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
        link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
        unlink: '<path d="m18.84 12.25 1.72-1.71h-.02a5 5 0 1 0-7.07-7.07l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71"/><path d="M8 2v3"/><path d="M2 8h3"/><path d="M16 22v-3"/><path d="M22 16h-3"/>',
        send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
        check: '<path d="M20 6 9 17l-5-5"/>',
        x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
        edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
        layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/>',
        arrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
        arrowUp: '<path d="m18 15-6-6-6 6"/>',
        arrowDown: '<path d="m6 9 6 6 6-6"/>',
        lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
        mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
        alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
        info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
        checkCircle:
            '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
        clipboard:
            '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6"/><path d="M9 16h6"/>',
        archive:
            '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
        restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
        eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
        star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
        phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
        note: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M14 2v6h6"/>',
        menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
        logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
        refresh:
            '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
        chevronDown: '<path d="m6 9 6 6 6-6"/>',
        undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
        image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
        sheet: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h8M12 11v8"/>',
        layers: '<path d="m12 2 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
        redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
        handEdit:
            '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
        package:
            '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
        tag: '<path d="M12 2H2v10l9.29 9.29a1 1 0 0 0 1.41 0l8.59-8.59a1 1 0 0 0 0-1.41z"/><circle cx="7" cy="7" r="1.5"/>',
        more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
        history:
            '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
        upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
        message:
            '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
        trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0z"/><path d="M12 15v7"/>',
    };
    QF.icon = (name, cls = '') =>
        `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

    QF.logo = (size = 36) =>
        `<svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="11" fill="#2563EB"/><circle cx="19" cy="19" r="8" fill="none" stroke="#FFFFFF" stroke-width="3"/><line x1="23.5" y1="23.5" x2="29" y2="29" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/></svg>`;

    /* ---------- Status badges ---------- */
    QF.STATUS_LABELS = {
        draft: 'Draft',
        pending_approval: 'Pending Approval',
        approved: 'Approved',
        rejected: 'Rejected',
        sent: 'Sent',
        accepted: 'Accepted',
        new: 'New',
        complete: 'Complete',
        follow_up: 'Follow-up',
        won: 'Won',
        lost: 'Lost',
        active: 'Active',
        archived: 'Archived',
        overdue: 'Overdue',
    };
    QF.badge = (status, label) =>
        `<span class="badge b-${QF.esc(status)}">${QF.esc(label || QF.STATUS_LABELS[status] || status)}</span>`;

    /* ---------- Toasts ---------- */
    /** opts.action = { label, run }: a button in the message, such as Undo. opts.ms: how long it stays. */
    QF.toast = (message, type = 'success', opts = {}) => {
        let host = document.querySelector('.toasts');
        if (!host) {
            host = document.createElement('div');
            host.className = 'toasts';
            host.setAttribute('role', 'status');
            host.setAttribute('aria-live', 'polite');
            document.body.appendChild(host);
        }
        const el = document.createElement('div');
        el.className = 'toast ' + type;
        el.innerHTML =
            QF.icon(
                type === 'error'
                    ? 'alert'
                    : type === 'info'
                      ? 'info'
                      : 'checkCircle',
            ) + `<div>${QF.esc(message)}</div>`;
        if (opts.action) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'toast-action';
            b.textContent = opts.action.label;
            b.addEventListener('click', () => {
                el.remove();
                opts.action.run();
            });
            el.appendChild(b);
        }
        host.appendChild(el);
        setTimeout(
            () => el.remove(),
            opts.ms || (type === 'error' ? 6000 : 3800),
        );
    };

    /* ---------- Modals ---------- */
    /**
     * QF.modal({ title, description, body, footer, size, drawer, onMount, onClose })
     * Returns { el, close }. Buttons with data-close close the modal.
     */
    QF.modal = (opts) => {
        QF.closeMenus();
        const overlay = document.createElement('div');
        overlay.className = 'overlay' + (opts.drawer ? ' drawer-mode' : '');
        overlay.innerHTML = `
            <div class="${opts.drawer ? 'drawer' : 'modal ' + (opts.size || '')}" role="dialog" aria-modal="true" aria-label="${QF.esc(opts.title)}">
                <div class="modal-head">
                    <div><h3>${QF.esc(opts.title)}</h3>${opts.description ? `<p>${opts.description}</p>` : ''}</div>
                    <button type="button" class="btn btn-ghost btn-icon" data-close aria-label="Close">${QF.icon('x')}</button>
                </div>
                <div class="modal-body">${opts.body || ''}</div>
                ${opts.footer ? `<div class="modal-foot">${opts.footer}</div>` : ''}
            </div>`;
        const previousFocus = document.activeElement;
        let closed = false;
        const close = () => {
            if (closed) return;
            closed = true;
            overlay.remove();
            document.removeEventListener('keydown', onKey);
            if (opts.onClose) opts.onClose();
            if (
                previousFocus &&
                previousFocus.focus &&
                document.contains(previousFocus)
            )
                previousFocus.focus();
        };
        const onKey = (e) => {
            if (e.key === 'Escape' && !document.querySelector('.ac-menu'))
                close();
        };
        overlay.addEventListener('mousedown', (e) => {
            if (e.target === overlay) close();
        });
        overlay.addEventListener('click', (e) => {
            if (e.target.closest('[data-close]')) close();
        });
        document.addEventListener('keydown', onKey);
        document.body.appendChild(overlay);
        const handle = { el: overlay, close };
        if (opts.onMount) opts.onMount(overlay, handle);
        const first = overlay.querySelector(
            '[autofocus], .modal-body input:not([type=hidden]):not([disabled]), .modal-body textarea, .modal-body select',
        );
        if (first) setTimeout(() => first.focus(), 30);
        return handle;
    };

    QF.confirm = ({
        title,
        message,
        confirmText = 'Confirm',
        danger = false,
    }) =>
        new Promise((resolve) => {
            let answered = false;
            const m = QF.modal({
                title,
                body: `<p class="muted">${message}</p>`,
                footer: `<button class="btn btn-outline" data-close>Cancel</button>
                     <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok autofocus>${QF.esc(confirmText)}</button>`,
                onMount: (el) =>
                    el
                        .querySelector('[data-ok]')
                        .addEventListener('click', () => {
                            answered = true;
                            m.close();
                            resolve(true);
                        }),
                onClose: () => {
                    if (!answered) resolve(false);
                },
            });
        });

    QF.promptText = ({
        title,
        message = '',
        label,
        value = '',
        placeholder = '',
        multiline = false,
        required = true,
        confirmText = 'Save',
    }) =>
        new Promise((resolve) => {
            let answered = false;
            const input = multiline
                ? `<textarea class="textarea" id="qf-prompt" placeholder="${QF.esc(placeholder)}">${QF.esc(value)}</textarea>`
                : `<input class="input" id="qf-prompt" value="${QF.esc(value)}" placeholder="${QF.esc(placeholder)}">`;
            const m = QF.modal({
                title,
                body: `${message ? `<p class="muted" style="margin-bottom:12px">${message}</p>` : ''}
                   <div class="field"><label class="label" for="qf-prompt">${QF.esc(label)}${required ? ' <span class="req">*</span>' : ''}</label>${input}
                   <p class="error-text hidden" id="qf-prompt-err">This is required.</p></div>`,
                footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-ok>${QF.esc(confirmText)}</button>`,
                onMount: (el) => {
                    const field = el.querySelector('#qf-prompt');
                    const submit = () => {
                        const v = field.value.trim();
                        if (required && !v) {
                            el.querySelector('#qf-prompt-err').classList.remove(
                                'hidden',
                            );
                            field.setAttribute('aria-invalid', 'true');
                            return;
                        }
                        answered = true;
                        m.close();
                        resolve(v);
                    };
                    el.querySelector('[data-ok]').addEventListener(
                        'click',
                        submit,
                    );
                    if (!multiline)
                        field.addEventListener('keydown', (e) => {
                            if (e.key === 'Enter') submit();
                        });
                },
                onClose: () => {
                    if (!answered) resolve(null);
                },
            });
        });

    /* ---------- Autocomplete ---------- */
    let openMenu = null;
    QF.closeMenus = () => {
        if (openMenu) {
            openMenu.remove();
            openMenu = null;
        }
    };
    document.addEventListener('mousedown', (e) => {
        if (
            openMenu &&
            !openMenu.contains(e.target) &&
            !(e.target.dataset && e.target.dataset.acOwner === '1')
        )
            QF.closeMenus();
    });
    window.addEventListener('resize', () => QF.closeMenus());

    QF.highlight = (text, q) => {
        const t = String(text ?? '');
        const nq = QF.norm(q);
        if (!nq) return QF.esc(t);
        const idx = t.toLowerCase().indexOf(nq);
        if (idx < 0) return QF.esc(t);
        return (
            QF.esc(t.slice(0, idx)) +
            '<mark>' +
            QF.esc(t.slice(idx, idx + nq.length)) +
            '</mark>' +
            QF.esc(t.slice(idx + nq.length))
        );
    };

    /**
     * Attach a suggestion menu to an input.
     * source(q) -> [{ html, onPick, create?: bool, header?: string }]
     * The menu opens on focus and input, supports arrow keys, Enter and Escape.
     */
    QF.autocomplete = (
        input,
        { source, minChars = 0, onEnterNoMatch, quiet = false } = {},
    ) => {
        if (!input || input.dataset.acBound) return;
        input.dataset.acBound = '1';
        input.dataset.acOwner = '1';
        input.setAttribute('autocomplete', 'off');
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-expanded', 'false');
        let items = [];
        let active = -1;

        const render = () => {
            const q = input.value;
            if (q.trim().length < minChars) {
                QF.closeMenus();
                input.setAttribute('aria-expanded', 'false');
                return;
            }
            items = source(q) || [];
            QF.closeMenus();
            // quiet: no list at all when there is nothing to suggest.
            if (quiet && !items.some((i) => !i.header && !i.empty)) {
                input.setAttribute('aria-expanded', 'false');
                return;
            }
            const menu = document.createElement('div');
            menu.className = 'ac-menu';
            menu.setAttribute('role', 'listbox');
            const r = input.getBoundingClientRect();
            menu.style.left = r.left + window.scrollX + 'px';
            menu.style.top = r.bottom + window.scrollY + 4 + 'px';
            menu.style.minWidth = Math.max(r.width, 240) + 'px';
            menu.style.maxWidth = Math.max(r.width, 420) + 'px';
            let html = '';
            let pickIndex = 0;
            items.forEach((item) => {
                if (item.header) {
                    html += `<div class="ac-head">${QF.esc(item.header)}</div>`;
                    return;
                }
                if (item.empty) {
                    html += `<div class="ac-empty">${item.html}</div>`;
                    return;
                }
                item._i = pickIndex++;
                html += `<div class="ac-item ${item.create ? 'create' : ''}" role="option" data-i="${item._i}">${item.html}</div>`;
            });
            if (!html) html = '<div class="ac-empty">No suggestions</div>';
            menu.innerHTML = html;
            menu.addEventListener('mousedown', (e) => {
                const el = e.target.closest('.ac-item');
                if (!el) return;
                e.preventDefault();
                pick(Number(el.dataset.i));
            });
            document.body.appendChild(menu);
            openMenu = menu;
            active = -1;
            input.setAttribute('aria-expanded', 'true');
        };
        const pickable = () => items.filter((i) => !i.header && !i.empty);
        const pick = (i) => {
            const item = pickable().find((x) => x._i === i);
            QF.closeMenus();
            input.setAttribute('aria-expanded', 'false');
            if (item && item.onPick) item.onPick();
        };
        const move = (delta) => {
            if (!openMenu) return render();
            const list = pickable();
            if (!list.length) return;
            active = (active + delta + list.length) % list.length;
            openMenu
                .querySelectorAll('.ac-item')
                .forEach((el) =>
                    el.classList.toggle(
                        'active',
                        Number(el.dataset.i) === active,
                    ),
                );
            const el = openMenu.querySelector(`.ac-item[data-i="${active}"]`);
            if (el) el.scrollIntoView({ block: 'nearest' });
        };

        input.addEventListener('focus', render);
        input.addEventListener('input', render);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                move(1);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                move(-1);
            } else if (e.key === 'Enter') {
                if (openMenu && active >= 0) {
                    e.preventDefault();
                    pick(active);
                } else if (openMenu && pickable().length === 1) {
                    e.preventDefault();
                    pick(pickable()[0]._i);
                } else if (onEnterNoMatch) {
                    e.preventDefault();
                    onEnterNoMatch(input.value);
                }
            } else if (e.key === 'Escape') {
                QF.closeMenus();
            } else if (e.key === 'Tab') {
                QF.closeMenus();
            }
        });
    };

    QF.download = (filename, content, mime = 'text/plain') => {
        const blob = new Blob([content], { type: mime });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            URL.revokeObjectURL(a.href);
            a.remove();
        }, 500);
    };

    QF.csv = (rows) =>
        rows
            .map((r) =>
                r
                    .map((v) => {
                        let s = String(v ?? '');
                        if (/^[=+\-@]/.test(s)) s = "'" + s; // spreadsheet formula injection guard
                        return /[",\n]/.test(s)
                            ? '"' + s.replace(/"/g, '""') + '"'
                            : s;
                    })
                    .join(','),
            )
            .join('\n');

    QF.debounce = (fn, ms) => {
        let t;
        const wrapped = (...args) => {
            clearTimeout(t);
            t = setTimeout(() => fn(...args), ms);
        };
        wrapped.cancel = () => clearTimeout(t);
        return wrapped;
    };
})(window.QF);
