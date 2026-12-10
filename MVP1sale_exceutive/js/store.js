/*
 * State, persistence and the rules the real server would enforce
 * (workflow transitions, snapshots, numbering, lead status sync).
 */
(function (QF) {
    'use strict';

    const KEY = 'quoteflow-mvp1-sales-executive';
    const S = {};
    QF.S = S;

    S.load = () => {
        try {
            const raw = localStorage.getItem(KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.version === QF.seed().version) {
                    S.state = parsed;
                    const firstItems = !parsed.itemsV2;
                    upgrade();
                    if (firstItems) S.save(); // the Items upgrade (add item.md) is kept, so it runs once
                    return;
                }
            }
        } catch (e) {
            /* fall through to seed */
        }
        S.state = QF.seed();
        upgrade();
        S.save();
    };
    /** Data saved before a feature existed gets its safe default (no version bump, so nothing is lost). */
    const upgrade = () => {
        S.state.layouts.forEach((l) => {
            l.sections = S.layoutSections(l);
            // Add item (add item.md 7.6): where the technical specs print, and what prints with a kit.
            if (!l.specsWhere) l.specsWhere = 'section';
            if (l.keySpecs === undefined) l.keySpecs = true;
            if (l.showIncluded === undefined) l.showIncluded = true;
            if (l.showOffers === undefined) l.showOffers = false;
        });
        if (!S.state.importMaps) S.state.importMaps = {};
        if (QF.Items) QF.Items.upgrade(S.state);
    };
    S.save = () => {
        try {
            localStorage.setItem(KEY, JSON.stringify(S.state));
        } catch (e) {
            QF.toast('Could not save to this browser: ' + e.message, 'error');
        }
    };
    S.reset = () => {
        S.state = QF.seed();
        S.save();
    };
    S.next = (kind) => {
        S.state.seq[kind] = (S.state.seq[kind] || 100) + 1;
        return S.state.seq[kind];
    };

    /* ---------- People ---------- */
    S.user = (id) => S.state.users.find((u) => u.id === id);
    S.userName = (id) => (S.user(id) || {}).name || 'Unknown';
    S.isApproverMode = () => S.state.actingAs === 'approver';
    S.me = () =>
        S.user(
            S.isApproverMode() ? S.state.approverUserId : S.state.salesUserId,
        );
    S.salesUser = () => S.user(S.state.salesUserId);
    /** D3 + D13: active department users with approval permission, never the quotation's creator. */
    S.approvers = (excludeUserId) =>
        S.state.users.filter((u) => u.canApprove && u.id !== excludeUserId);

    /* ---------- Profile ---------- */
    S.profile = (userId = S.state.salesUserId) => {
        if (!S.state.profiles[userId]) {
            const u = S.user(userId);
            const c = S.state.platformCompany;
            S.state.profiles[userId] = {
                display_name: u.name,
                designation: '',
                contact_email: u.email,
                phone: '',
                company_name: c.name,
                company_address: c.address,
                company_gst: c.gst,
                industry: S.state.department.name,
                signature: null,
                default_payment_terms: '',
                default_delivery_terms: '',
                default_validity_days: 15,
                default_warranty_terms: '',
                updated_at: new Date().toISOString(),
            };
            S.save();
        }
        return S.state.profiles[userId];
    };
    S.profileSnapshot = (userId) => {
        const p = QF.clone(S.profile(userId));
        delete p.updated_at;
        return p;
    };
    S.profileMissing = (p) => {
        const missing = [];
        if (!String(p.company_name || '').trim()) missing.push('company name');
        if (!String(p.display_name || '').trim()) missing.push('your name');
        if (!String(p.contact_email || '').trim()) missing.push('email');
        return missing;
    };

    /* ---------- Customers ---------- */
    S.customer = (id) => S.state.customers.find((c) => c.id === id);
    S.activeCustomers = () => S.state.customers.filter((c) => !c.archived_at);
    S.customerByPhone = (phone, exceptId = null) => {
        const d = QF.digits(phone);
        if (!d) return null;
        return (
            S.activeCustomers().find(
                (c) => c.id !== exceptId && QF.digits(c.phone) === d,
            ) || null
        );
    };
    S.customerSnapshot = (c) => ({
        name: c.name,
        company: c.company,
        email: c.email,
        phone: c.phone,
        address: c.address,
        city: c.city,
        state: c.state,
        gst: c.gst,
    });
    S.validateCustomer = (data, exceptId = null) => {
        const errors = {};
        if (!String(data.name || '').trim())
            errors.name = 'Customer name is required.';
        if (!String(data.phone || '').trim())
            errors.phone = 'Phone is required.';
        else if (!QF.validPhone(data.phone))
            errors.phone = 'Phone must have 7 to 15 digits.';
        else {
            const dup = S.customerByPhone(data.phone, exceptId);
            if (dup)
                errors.phone = `Already used by ${dup.name}${dup.company ? ' (' + dup.company + ')' : ''}.`;
        }
        if (String(data.email || '').trim() && !QF.validEmail(data.email))
            errors.email = 'Enter a valid email address.';
        return errors;
    };
    S.createCustomer = (data) => {
        const c = {
            id: S.next('customer'),
            name: data.name.trim(),
            company: (data.company || '').trim(),
            email: (data.email || '').trim(),
            phone: (data.phone || '').trim(),
            address: (data.address || '').trim(),
            city: (data.city || '').trim(),
            state: (data.state || '').trim(),
            gst: (data.gst || '').trim(),
            notes: (data.notes || '').trim(),
            archived_at: null,
            created_by: S.state.salesUserId,
            created_at: new Date().toISOString(),
        };
        S.state.customers.push(c);
        S.audit('customer.created', c.name);
        return c;
    };

    /* ---------- Library ---------- */
    S.field = (id) => S.state.fields.find((f) => f.id === Number(id));
    S.value = (id) => S.state.values.find((v) => v.id === Number(id));
    S.activeFields = () => S.state.fields.filter((f) => !f.archived_at);
    S.fieldValues = (fieldId, includeArchived = false) =>
        S.state.values.filter(
            (v) =>
                v.fieldId === Number(fieldId) &&
                (includeArchived || !v.archived_at),
        );
    S.valueLabel = (valueId) => {
        const v = S.value(valueId);
        if (!v) return '';
        const f = S.field(v.fieldId);
        return f && f.unit ? `${v.value} ${f.unit}` : v.value;
    };

    /* ---------- Layouts ---------- */
    S.layout = (id) => S.state.layouts.find((l) => l.id === Number(id));
    S.activeLayouts = () => S.state.layouts.filter((l) => !l.archived_at);
    S.defaultLayout = () =>
        S.activeLayouts().find((l) => l.isDefault) ||
        S.activeLayouts()[0] ||
        null;
    S.layoutSnapshot = (layout) => {
        const snap = QF.clone(layout);
        snap.fieldNames = {};
        layout.columns
            .filter((c) => c.type === 'field')
            .forEach((c) => {
                const f = S.field(c.fieldId);
                snap.fieldNames[c.fieldId] = f
                    ? { name: f.name, unit: f.unit }
                    : { name: 'Field', unit: '' };
            });
        return snap;
    };
    QF.SECTION_LABELS = {
        company_header: 'Company header',
        customer_details: 'Customer details',
        item_table: 'Item table',
        totals: 'Totals',
        images: 'Images',
        tech_specs: 'Technical specifications',
        terms: 'Terms',
        signature: 'Signature',
    };
    /**
     * A layout made before a section existed gets it in a sensible place:
     * Images after the totals (or the item table), Technical specifications after the images.
     */
    S.layoutSections = (layout) => {
        const out = ((layout && layout.sections) || []).slice();
        const after = (keys) => {
            for (const k of keys) {
                const i = out.findIndex((s) => s.key === k);
                if (i >= 0) return i + 1;
            }
            return out.length;
        };
        if (!out.some((s) => s.key === 'images'))
            out.splice(after(['totals', 'item_table']), 0, {
                key: 'images',
                on: true,
            });
        if (!out.some((s) => s.key === 'tech_specs'))
            out.splice(after(['images', 'totals', 'item_table']), 0, {
                key: 'tech_specs',
                on: true,
            });
        return out;
    };
    QF.BUILTIN_COLUMNS = {
        name: 'Item',
        description: 'Description',
        qty: 'Qty',
        unit_price: 'Unit price',
        discount: 'Discount %',
        tax: 'GST %',
        line_total: 'Amount',
    };
    S.columnLabel = (col, layoutSnap) => {
        if (col.type === 'builtin')
            return QF.BUILTIN_COLUMNS[col.key] || col.key;
        const f =
            (layoutSnap &&
                layoutSnap.fieldNames &&
                layoutSnap.fieldNames[col.fieldId]) ||
            S.field(col.fieldId);
        if (!f) return 'Field';
        return f.unit ? `${f.name} (${f.unit})` : f.name;
    };
    S.sectionOn = (layoutSnap, key) =>
        !!(
            layoutSnap &&
            S.layoutSections(layoutSnap).find((s) => s.key === key && s.on)
        );

    /* ---------- Quotations ---------- */
    S.quotation = (id) =>
        S.state.quotations.find((q) => q.id === Number(id) && !q.deleted);
    S.quotations = () => S.state.quotations.filter((q) => !q.deleted);
    S.isLocked = (q) =>
        ['pending_approval', 'approved', 'sent', 'accepted'].includes(q.status);
    S.displayNumber = (q) =>
        q.number
            ? q.number + (q.rev ? ` · Rev ${q.rev}` : '')
            : 'Not saved yet';
    S.newNumber = () => {
        const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        let code = '';
        for (let i = 0; i < 6; i++)
            code += letters[Math.floor(Math.random() * letters.length)];
        return 'QTN-' + QF.today().replace(/-/g, '') + '-' + code;
    };
    S.rootId = (q) => q.revisionOf || q.id;
    S.versions = (q) =>
        S.quotations()
            .filter((x) => S.rootId(x) === S.rootId(q))
            .sort((a, b) => a.rev - b.rev);

    S.blankQuotation = ({ leadId = null } = {}) => {
        const me = S.salesUser();
        const profile = S.profileSnapshot(me.id);
        const layout = S.defaultLayout();
        return {
            id: null,
            number: null,
            rev: 0,
            revisionOf: null,
            status: 'draft',
            leadId,
            title: '',
            customerId: null,
            customer: {
                name: '',
                company: '',
                email: '',
                phone: '',
                address: '',
                city: '',
                state: '',
                gst: '',
            },
            profile,
            profileEdited: false,
            layoutId: layout ? layout.id : null,
            layout: layout ? S.layoutSnapshot(layout) : null,
            layoutVersion: layout ? layout.version : 0,
            lines: [],
            charges: [],
            images: [],
            terms: {
                payment: profile.default_payment_terms,
                delivery: profile.default_delivery_terms,
                warranty: profile.default_warranty_terms,
                validity_days: Number(profile.default_validity_days) || 15,
                notes: '',
                other: '',
            },
            signatureOn: true,
            issueDate: QF.today(),
            returnComment: null,
            returnedBy: null,
            returnedAt: null,
            emails: [],
            link: null,
            created_by: me.id,
            history: [],
            deleted: false,
            created_at: null,
            updated_at: null,
        };
    };

    S.validUntil = (q) =>
        QF.addDays(q.issueDate, Number(q.terms.validity_days) || 0);

    /** Saves a working copy. A hand-typed customer is quick-added (D11), matched by phone first. */
    S.persistQuotation = (work) => {
        const now = new Date().toISOString();
        if (
            !work.customerId &&
            QF.validPhone(work.customer.phone) &&
            String(work.customer.name).trim()
        ) {
            const existing = S.customerByPhone(work.customer.phone);
            if (existing) {
                work.customerId = existing.id;
            } else {
                const c = S.createCustomer(
                    Object.assign({}, work.customer, {
                        notes: 'Added from a quotation.',
                    }),
                );
                work.customerId = c.id;
                work._quickAdded = c.name;
            }
        }
        const isNew = !work.id;
        if (isNew) {
            work.id = S.next('quotation');
            work.number = S.newNumber();
            work.created_at = now;
            work.history = [{ at: now, text: 'Draft created' }];
        }
        work.updated_at = now;
        const stored = QF.clone(work);
        delete stored._quickAdded;
        const idx = S.state.quotations.findIndex((q) => q.id === stored.id);
        if (idx >= 0) S.state.quotations[idx] = stored;
        else S.state.quotations.push(stored);
        if (isNew) S.audit('quotation.created', stored.number);
        if (isNew && stored.leadId)
            S.leadActivity(
                stored.leadId,
                'quotation_version',
                `Draft ${stored.number} created.`,
            );
        if (stored.leadId) S.syncLead(stored.leadId);
        S.save();
        return work;
    };

    S.transition = (q, to, text) => {
        const allowed = {
            submit: [['draft'], 'pending_approval'],
            approve: [['pending_approval'], 'approved'],
            return: [['pending_approval'], 'draft'],
            unlock: [['pending_approval', 'approved'], 'draft'],
            send: [['approved'], 'sent'],
            accept: [['sent'], 'accepted'],
        }[to];
        if (!allowed || !allowed[0].includes(q.status)) {
            throw new Error(
                `This quotation cannot move from ${QF.STATUS_LABELS[q.status]} with "${to}".`,
            );
        }
        q.status = allowed[1];
        q.updated_at = new Date().toISOString();
        q.history.push({ at: q.updated_at, text });
        S.audit('quotation.' + to, q.number);
        if (q.leadId) S.syncLead(q.leadId);
        S.save();
    };

    /** Edit on a Sent quotation: open the unsent revision if there is one, otherwise create Rev n+1. */
    S.reviseOrOpen = (q) => {
        const versions = S.versions(q);
        const open = versions.find((v) => v.status === 'draft');
        if (open) return { quotation: open, created: false };
        const latest = versions[versions.length - 1];
        const copy = QF.clone(latest);
        const rootNumber = S.quotation(S.rootId(q)).number;
        copy.id = S.next('quotation');
        copy.rev = latest.rev + 1;
        copy.revisionOf = S.rootId(q);
        copy.number = rootNumber + '-R' + copy.rev;
        copy.status = 'draft';
        copy.emails = [];
        copy.link = null;
        copy.returnComment = null;
        copy.created_at = copy.updated_at = new Date().toISOString();
        copy.issueDate = QF.today();
        copy.history = [
            {
                at: copy.created_at,
                text: `Revision ${copy.rev} created from ${S.displayNumber(latest)}`,
            },
        ];
        // Typed pages carry the old number and date: the revision starts from the form again.
        if (copy.manual) {
            delete copy.manual;
            copy.history.push({
                at: copy.created_at,
                text: `Hand edits of ${S.displayNumber(latest)} not carried over; edit the page by hand again if needed`,
            });
        }
        S.state.quotations.push(copy);
        S.audit('quotation.revised', copy.number);
        if (copy.leadId) {
            S.syncLead(copy.leadId);
            S.leadActivity(
                copy.leadId,
                'quotation_version',
                `Revision ${copy.rev} started.`,
            );
        }
        S.save();
        return { quotation: copy, created: true };
    };

    S.deleteQuotation = (q) => {
        q.deleted = true;
        S.audit('quotation.deleted', q.number);
        if (q.leadId) S.syncLead(q.leadId);
        S.save();
    };

    /* ---------- Leads ---------- */
    S.lead = (id) => S.state.leads.find((l) => l.id === Number(id));
    S.leadQuotations = (leadId) =>
        S.quotations()
            .filter((q) => q.leadId === Number(leadId))
            .sort((a, b) =>
                (a.created_at || '').localeCompare(b.created_at || ''),
            );
    /** Moves a lead between New, Draft and Complete from its quotations (plan 11.5). */
    S.syncLead = (leadId) => {
        const lead = S.lead(leadId);
        if (!lead) return;
        const qs = S.leadQuotations(leadId);
        if (!qs.length) {
            if (!['won', 'lost'].includes(lead.status)) lead.status = 'new';
            return;
        }
        const latest = qs[qs.length - 1];
        if (latest.status === 'accepted') lead.status = 'won';
        else if (latest.status === 'sent')
            lead.status = ['follow_up', 'won', 'lost'].includes(lead.status)
                ? lead.status
                : 'complete';
        else if (!['won', 'lost'].includes(lead.status)) lead.status = 'draft';
    };
    S.leadActivity = (leadId, type, body) => {
        const lead = S.lead(leadId);
        if (!lead) return;
        lead.activities.push({
            id: S.next('activity'),
            type,
            body,
            at: new Date().toISOString(),
            by: S.me().id,
        });
    };

    S.audit = (action, subject) => {
        S.state.audit.unshift({
            at: new Date().toISOString(),
            by: S.me().id,
            action,
            subject,
        });
        S.state.audit = S.state.audit.slice(0, 300);
    };
})(window.QF);
