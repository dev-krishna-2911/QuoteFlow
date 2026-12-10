/*
 * Word fill-in template: your own quotation designed in Word.
 *
 * You type markers such as {customer_name}, {grand_total} and an item row between
 * {#items} and {/items} where the values should go. Each quotation is filled into
 * your exact Word layout and downloaded as a .docx. Print, View PDF and the customer
 * link show the browser's copy of the same filled file (close, not pixel-exact).
 *
 * Prototype only: the libraries load on demand from CDNs (pinned versions,
 * integrity-checked) and the .docx is kept in this browser's storage. The real app
 * would fill the file on the server and turn it into an exact PDF there.
 */
(function (QF) {
    'use strict';

    const W = {};
    QF.Word = W;
    const esc = QF.esc;
    const DOCX_MIME =
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    W.MAX_BYTES = 5 * 1024 * 1024;

    const LIBS = [
        {
            name: 'PizZip',
            src: 'https://cdn.jsdelivr.net/npm/pizzip@3.2.0/dist/pizzip.min.js',
            integrity:
                'sha384-XQtJZTVnqAq0NFD5n/9EXUu5+CRYAffTCptNzpB+5g3R4iug3g8jSc8XJkNCIcgF',
        },
        {
            name: 'docxtemplater',
            src: 'https://cdnjs.cloudflare.com/ajax/libs/docxtemplater/3.71.1/docxtemplater.min.js',
            integrity:
                'sha384-L5taE+w5G2wHlesmk7VcZseov+GIdm+O/OXmW4HYLCHnjQYSQLZILx6F0d+It+LM',
        },
        // Pictures in Word ({%photo}, {%image}): the free community image module, MIT licence (decision N6).
        {
            name: 'ImageModule',
            src: 'https://cdn.jsdelivr.net/npm/docxtemplater-image-module-free@1.1.1/build/imagemodule.js',
            integrity:
                'sha384-GuPDHjleMDY3BX3CL1mj3XwS8y1A479tu/d4p0qxI8TYyaJqxRYZhNrMPKNILXc/',
        },
        {
            name: 'JSZip',
            src: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
            integrity:
                'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG',
        },
        {
            name: 'docx',
            src: 'https://cdn.jsdelivr.net/npm/docx-preview@0.3.7/dist/docx-preview.min.js',
            integrity:
                'sha384-Fw+ZM2MtvxCe867uRzZY5GtGP+gs0NLvrlJS768RZWuKhOHMN4Fln3i3gMt1NSyQ',
        },
    ];

    /* ---------- Loading the libraries on demand ---------- */
    let loading = null;
    const loadScript = ({ src, integrity }) =>
        new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.integrity = integrity;
            s.crossOrigin = 'anonymous';
            s.onload = resolve;
            s.onerror = () => {
                s.remove();
                reject(new Error('load'));
            };
            document.head.appendChild(s);
        });
    W.load = () => {
        if (LIBS.every((l) => window[l.name])) return Promise.resolve();
        if (!loading) {
            // In order: docx-preview needs JSZip to be there first.
            loading = LIBS.reduce(
                (p, lib) =>
                    p.then(() => (window[lib.name] ? null : loadScript(lib))),
                Promise.resolve(),
            ).catch(() => {
                loading = null;
                throw new Error(
                    'The Word tools could not load. Check the internet connection and try again.',
                );
            });
        }
        return loading;
    };

    /* ---------- Bytes ---------- */
    const toBase64 = (bytes) => {
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000)
            s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s);
    };
    const bytesCache = new Map();
    const bytesOf = (f) => {
        if (!bytesCache.has(f.id)) {
            const bin = atob(f.data);
            const out = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
            bytesCache.set(f.id, out);
        }
        return bytesCache.get(f.id);
    };

    /* ---------- The markers ---------- */
    const slug = (name) =>
        String(name || '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '');
    const ITEM_KEYS = [
        'no',
        'group',
        'group_start',
        'name',
        'description',
        'specs',
        'qty',
        'unit',
        'price',
        'discount',
        'gst',
        'net',
        'amount',
        // Add item (add item.md): model / code, key specs, the Included list, add-on rows, and the spec table rows.
        'code',
        'key_specs',
        'included',
        'is_addon',
        'tech_specs',
        'spec_section',
        'spec_name',
        'spec_value',
    ];
    const CHARGE_KEYS = ['name', 'amount', 'gst'];
    /** Field markers inside the item row: {model}, {machine_type}, {power}… */
    W.fieldKey = (field) => {
        const k = slug(field.name) || 'field_' + field.id;
        return ITEM_KEYS.includes(k) ? 'field_' + k : k;
    };
    const fieldKeys = () => {
        const map = {};
        QF.S.activeFields().forEach((f) => {
            map[W.fieldKey(f)] = f;
        });
        return map;
    };

    W.GUIDE = [
        [
            'Quotation',
            [
                ['number', 'Quotation number (with Rev n)'],
                ['date', 'Issue date'],
                ['valid_until', 'Valid until'],
                ['validity_days', 'Validity in days'],
                ['heading', 'Heading, e.g. QUOTATION'],
                ['title', 'Quotation title'],
            ],
        ],
        [
            'Customer',
            [
                ['customer_name', 'Contact person'],
                ['customer_company', 'Company'],
                ['customer_phone', 'Phone'],
                ['customer_email', 'Email'],
                ['customer_address', 'Address'],
                ['customer_city', 'City'],
                ['customer_state', 'State'],
                ['customer_gst', 'GSTIN'],
            ],
        ],
        [
            'Your company and salesman',
            [
                ['company_name', 'Company name'],
                ['company_address', 'Company address'],
                ['company_gst', 'Company GSTIN'],
                ['salesman', 'Salesman name'],
                ['designation', 'Designation'],
                ['salesman_phone', 'Salesman phone'],
                ['salesman_email', 'Salesman email'],
            ],
        ],
        [
            'Item row: put {#items} in the first cell and {/items} in the last cell of one table row',
            [
                ['#items', 'Start of the repeated row'],
                [
                    '%photo',
                    'Product photo: put it in the first cell, right after {#items}',
                ],
                ['no', 'Line number'],
                [
                    'group',
                    'Group heading the item sits under, such as Phones (empty if none)',
                ],
                [
                    '#group_start',
                    'Shows what is inside only on the first item of a group, e.g. {#group_start}{group}{/group_start}',
                ],
                [
                    '%group_photo',
                    'Group picture, on the first item of its group only. Put it on a line of its own, e.g. under {%photo}, not inside {#group_start}',
                ],
                ['name', 'Item name'],
                ['description', 'Description'],
                ['specs', 'All specifications in one line'],
                ['qty', 'Quantity'],
                ['unit', 'Unit, such as nos, kg or hours'],
                ['price', 'Unit price'],
                ['discount', 'Discount %'],
                ['gst', 'GST %'],
                ['net', 'Line amount before GST'],
                ['amount', 'Line amount with GST'],
                ['code', 'Model / code from Items'],
                [
                    'key_specs',
                    'Key specs in one line, e.g. 6 kW · 1500 x 3000 mm',
                ],
                [
                    'included',
                    'What is included, e.g. Chiller (1), Fume extraction (1)',
                ],
                [
                    '#is_addon',
                    'Shows only on an optional extra the customer chose (close with {/is_addon})',
                ],
                [
                    '#tech_specs',
                    'Each spec row of the item: {#tech_specs}{spec_name}: {spec_value}{/tech_specs}',
                ],
                ['/items', 'End of the repeated row'],
            ],
        ],
        [
            'Technical specifications: one block per item with specs',
            [
                [
                    '#has_products',
                    'Show only when an item has specs (close with {/has_products})',
                ],
                ['#products', 'Start of each item'],
                ['product_no', 'Item number, e.g. 1'],
                ['product_name', 'Item name'],
                ['product_code', 'Model / code'],
                [
                    '#product_specs',
                    'Start of its spec rows (a table row works well)',
                ],
                [
                    'spec_section',
                    'Section, e.g. Laser source (on the first row of a section only)',
                ],
                ['spec_name', 'Parameter'],
                ['spec_value', 'Value with unit'],
                ['/product_specs', 'End of its spec rows'],
                ['/products', 'End of each item'],
            ],
        ],
        [
            'Charge row: {#charges} … {/charges}',
            [
                ['#charges', 'Start'],
                ['name', 'Charge name'],
                ['amount', 'Amount with its GST'],
                ['/charges', 'End'],
            ],
        ],
        [
            'Quotation images: put {#images}, {%image} and {/images} each on its own line',
            [
                ['#images', 'Start, on its own line'],
                ['%image', 'Each quotation image, on its own line'],
                ['/images', 'End, on its own line'],
            ],
        ],
        [
            'Totals',
            [
                ['subtotal', 'Before discount and GST'],
                ['discount_total', 'Total discount'],
                ['gst_total', 'Total GST'],
                ['grand_total', 'Grand total'],
                ['grand_total_words', 'Grand total in words'],
                [
                    '#has_discount',
                    'Show only when there is a discount (close with {/has_discount})',
                ],
            ],
        ],
        [
            'Terms',
            [
                ['payment_terms', 'Payment terms'],
                ['delivery', 'Delivery'],
                ['warranty', 'Warranty'],
                ['notes', 'Notes'],
                ['other_terms', 'Other terms'],
            ],
        ],
    ];
    const TOP_KEYS = new Set([
        'number',
        'date',
        'valid_until',
        'validity_days',
        'heading',
        'title',
        'status',
        'currency',
        'customer_name',
        'customer_company',
        'customer_phone',
        'customer_email',
        'customer_address',
        'customer_city',
        'customer_state',
        'customer_gst',
        'company_name',
        'company_address',
        'company_gst',
        'salesman',
        'designation',
        'salesman_phone',
        'salesman_email',
        'subtotal',
        'discount_total',
        'gst_total',
        'charges_total',
        'grand_total',
        'grand_total_words',
        'has_discount',
        'has_charges',
        'payment_terms',
        'delivery',
        'warranty',
        'notes',
        'other_terms',
        'items',
        'charges',
        'images',
        'has_images',
        'products',
        'has_products',
        'product_no',
        'product_name',
        'product_code',
        'product_specs',
        'spec_section',
        'spec_name',
        'spec_value',
    ]);

    /** Reads the markers out of the template text, in order, and checks each one. */
    W.analyse = (f) => {
        const fk = fieldKeys();
        const seen = new Map();
        const itemKeys = [];
        let hasItems = false;
        let hasPhoto = false;
        let hasImages = false;
        (f.texts || []).forEach(({ text }) => {
            const stack = [];
            const re = /\{\s*([#/^]|%%?)?\s*([^{}\s]+?)\s*\}/g;
            let m;
            while ((m = re.exec(text))) {
                const mod = m[1] || '';
                const name = m[2];
                if (mod === '#' || mod === '^') {
                    stack.push(name);
                    if (name === 'items') hasItems = true;
                } else if (mod === '/') {
                    const i = stack.lastIndexOf(name);
                    if (i >= 0) stack.length = i;
                }
                const scope =
                    stack.includes('items') && name !== 'items'
                        ? 'items'
                        : stack.includes('charges') && name !== 'charges'
                          ? 'charges'
                          : stack.includes('images') && name !== 'images'
                            ? 'images'
                            : null;
                let known = !mod.startsWith('%') && TOP_KEYS.has(name);
                // Picture markers: {%photo} inside the item row, {%image} inside {#images}…{/images}.
                if (mod.startsWith('%')) {
                    if (scope === 'items' && name === 'photo') {
                        known = true;
                        hasPhoto = true;
                    }
                    if (scope === 'items' && name === 'group_photo')
                        known = true;
                    if (scope === 'images' && name === 'image') {
                        known = true;
                        hasImages = true;
                    }
                }
                if (scope === 'items' && !mod.startsWith('%')) {
                    if (ITEM_KEYS.includes(name) || fk[name]) known = true;
                    if (!mod && !itemKeys.includes(name)) itemKeys.push(name);
                }
                if (scope === 'charges' && CHARGE_KEYS.includes(name))
                    known = true;
                const label = '{' + mod + name + '}';
                if (!seen.has(label))
                    seen.set(label, { label, name, known, scope });
            }
        });
        const tags = Array.from(seen.values());
        const top = new Set(tags.filter((t) => !t.scope).map((t) => t.name));
        return {
            tags,
            unknown: tags.filter((t) => !t.known),
            hasItems,
            hasPhoto,
            hasImages,
            itemKeys,
            top,
        };
    };

    /** What the builder should offer, worked out from the markers. */
    W.derive = (a) => {
        const has = (...keys) => keys.some((k) => a.top.has(k));
        const sections = [
            {
                key: 'company_header',
                on: has(
                    'company_name',
                    'company_address',
                    'company_gst',
                    'heading',
                    'number',
                    'date',
                    'valid_until',
                ),
            },
            {
                key: 'customer_details',
                on: has(
                    'customer_name',
                    'customer_company',
                    'customer_phone',
                    'customer_email',
                    'customer_address',
                    'customer_city',
                    'customer_state',
                    'customer_gst',
                ),
            },
            { key: 'item_table', on: true },
            {
                key: 'totals',
                on: has(
                    'subtotal',
                    'grand_total',
                    'gst_total',
                    'discount_total',
                    'grand_total_words',
                ),
            },
            {
                key: 'terms',
                on: has(
                    'payment_terms',
                    'delivery',
                    'warranty',
                    'notes',
                    'other_terms',
                    'validity_days',
                ),
            },
            { key: 'signature', on: has('salesman', 'designation') },
        ];
        const fk = fieldKeys();
        const builtin = {
            name: 'name',
            description: 'description',
            qty: 'qty',
            price: 'unit_price',
            discount: 'discount',
            gst: 'tax',
            net: 'line_total',
            amount: 'line_total',
        };
        const columns = [];
        const add = (c) => {
            if (!columns.some((x) => JSON.stringify(x) === JSON.stringify(c)))
                columns.push(c);
        };
        a.itemKeys.forEach((k) => {
            if (builtin[k]) add({ type: 'builtin', key: builtin[k] });
            else if (fk[k]) add({ type: 'field', fieldId: fk[k].id });
            else if (k === 'specs')
                QF.S.activeFields().forEach((f) =>
                    add({ type: 'field', fieldId: f.id }),
                );
        });
        if (!columns.some((c) => c.key === 'name'))
            columns.unshift({ type: 'builtin', key: 'name' });
        return { sections, columns: columns.slice(0, 12) };
    };

    /* ---------- Amount in words (Indian numbering) ---------- */
    const ONES = [
        '',
        'One',
        'Two',
        'Three',
        'Four',
        'Five',
        'Six',
        'Seven',
        'Eight',
        'Nine',
        'Ten',
        'Eleven',
        'Twelve',
        'Thirteen',
        'Fourteen',
        'Fifteen',
        'Sixteen',
        'Seventeen',
        'Eighteen',
        'Nineteen',
    ];
    const TENS = [
        '',
        '',
        'Twenty',
        'Thirty',
        'Forty',
        'Fifty',
        'Sixty',
        'Seventy',
        'Eighty',
        'Ninety',
    ];
    const two = (n) =>
        n < 20
            ? ONES[n]
            : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
    const three = (n) =>
        [
            n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' : '',
            n % 100 ? two(n % 100) : '',
        ]
            .filter(Boolean)
            .join(' ');
    const indian = (n) => {
        if (!n) return 'Zero';
        const parts = [];
        const crore = Math.floor(n / 1e7);
        n %= 1e7;
        if (crore) parts.push(indian(crore) + ' Crore');
        if (Math.floor(n / 1e5)) parts.push(two(Math.floor(n / 1e5)) + ' Lakh');
        n %= 1e5;
        if (Math.floor(n / 1000))
            parts.push(two(Math.floor(n / 1000)) + ' Thousand');
        n %= 1000;
        if (n) parts.push(three(n));
        return parts.join(' ');
    };
    W.amountInWords = (amount, currency = 'INR') => {
        let whole = Math.floor(Math.abs(amount) + 1e-9);
        let paise = Math.round((Math.abs(amount) - whole) * 100);
        if (paise === 100) {
            whole += 1;
            paise = 0;
        }
        const unit =
            currency === 'INR' ? ['Rupees', 'Paise'] : [currency, 'Cents'];
        return `${unit[0]} ${indian(whole)}${paise ? ` and ${two(paise)} ${unit[1]}` : ''} Only`;
    };

    /* ---------- Filling ---------- */
    /** The values for the markers, from the same payload every output uses. */
    const groupPhotoKey = (doc, l, i) => {
        const g = (doc.groups || []).find((x) => x.uid === l.group);
        const first = !(doc.lines[i - 1] && doc.lines[i - 1].group === l.group);
        return g && first && QF.Img && QF.Img.get(g.image)
            ? 'photo:' + g.image
            : '';
    };
    W.data = (doc, own = []) => {
        const S = QF.S;
        const cur = doc.currency;
        const m = (v) => QF.money(v, cur);
        const p = doc.profile || {};
        const c = doc.customer || {};
        const t = doc.totals;
        const fk = fieldKeys();
        const I = QF.Items;
        const nos = doc.nos || {};
        /** Printable spec rows; the section prints on the first row of each section only. */
        const specRows = (rows) => {
            if (!I) return [];
            const all = (rows || []).filter((r) => String(r.name || '').trim());
            let last = '';
            return all
                .map((r, i) => ({ r, sec: I.sectionOf(all, i) }))
                .filter(
                    (x) =>
                        x.r.print !== false && String(x.r.value || '').trim(),
                )
                .map(({ r, sec }) => {
                    const out = {
                        spec_section: sec && sec !== last ? sec : '',
                        spec_name: r.name,
                        spec_value:
                            I.valueText(r) + (r.note ? ` (${r.note})` : ''),
                    };
                    last = sec || last;
                    return out;
                });
        };
        const items = doc.lines.map((l, i) => {
            const row = {
                // A key, not the picture: the image module looks the bytes up by it (see W.fill).
                photo: QF.Img && QF.Img.get(l.image) ? 'photo:' + l.image : '',
                no: nos[l.uid] || i + 1,
                name: l.name,
                code: l.code || '',
                key_specs: I ? I.keySpecs(l.specRows) : '',
                included:
                    I && (l.included || []).length ? I.includedText(l) : '',
                is_addon: !!l.parent,
                tech_specs: specRows(l.specRows),
                description: l.description || '',
                qty: l.qty,
                unit: l.unit || '',
                group:
                    ((doc.groups || []).find((g) => g.uid === l.group) || {})
                        .name || '',
                group_start:
                    !!l.group &&
                    !(doc.lines[i - 1] && doc.lines[i - 1].group === l.group),
                // The group picture, on the group's first row only.
                group_photo: groupPhotoKey(doc, l, i),
                price: m(l.price),
                discount: l.discount ? l.discount + '%' : '',
                gst: l.tax + '%',
                net: m(l.lineSub - l.lineDisc),
                amount: m(l.lineTotal),
                // Specs that the template already prints in their own column are left out.
                specs: Object.entries(l.specs || {})
                    .map(([fid, vid]) => {
                        const f = S.field(fid);
                        if (f && own.includes(W.fieldKey(f))) return '';
                        const v = S.valueLabel(vid);
                        return f && v ? `${f.name}: ${v}` : '';
                    })
                    .filter(Boolean)
                    .join(' · '),
            };
            Object.entries(fk).forEach(([key, f]) => {
                row[key] = S.valueLabel(l.specs && l.specs[f.id]) || '';
            });
            return row;
        });
        const charges = doc.charges.map((ch) => ({
            name: ch.name,
            amount: m(ch.amount + ch.cTax),
            gst: ch.taxable ? ch.rate + '%' : '',
        }));
        const products = doc.lines
            .map((l) => ({
                product_no: nos[l.uid] || '',
                product_name: l.name,
                product_code: l.code || '',
                product_specs: specRows(l.specRows),
            }))
            .filter((x) => x.product_specs.length);
        const terms = doc.terms || {};
        return {
            heading: doc.heading,
            title: doc.title,
            number:
                (doc.number || 'Draft') + (doc.rev ? ' Rev ' + doc.rev : ''),
            date: QF.fmtDate(doc.issueDate),
            valid_until: QF.fmtDate(doc.validUntil),
            validity_days: terms.validity_days,
            status: doc.status,
            currency: cur,
            customer_name: c.name || '',
            customer_company: c.company || '',
            customer_phone: c.phone || '',
            customer_email: c.email || '',
            customer_address: c.address || '',
            customer_city: c.city || '',
            customer_state: c.state || '',
            customer_gst: c.gst || '',
            company_name: p.company_name || '',
            company_address: p.company_address || '',
            company_gst: p.company_gst || '',
            salesman: p.display_name || '',
            designation: p.designation || '',
            salesman_phone: p.phone || '',
            salesman_email: p.contact_email || '',
            items,
            charges,
            has_charges: charges.length > 0,
            products,
            has_products: products.length > 0,
            images: (doc.images || []).map((x) => ({
                image: 'image:' + x.image,
                caption: x.caption || '',
            })),
            has_images: (doc.images || []).length > 0,
            subtotal: m(t.subtotal),
            discount_total: m(t.discount),
            has_discount: t.discount > 0,
            gst_total: m(t.tax),
            grand_total: m(t.total),
            grand_total_words: W.amountInWords(t.total, cur),
            payment_terms: terms.payment || '',
            delivery: terms.delivery || '',
            warranty: terms.warranty || '',
            notes: terms.notes || '',
            other_terms: terms.other || '',
        };
    };

    const OPTIONS = {
        paragraphLoop: true,
        linebreaks: true,
        nullGetter: () => '',
    };
    const templateErrors = (e) => {
        const list = (e && e.properties && e.properties.errors) || [e];
        const msgs = list
            .map((x) => (x && x.properties && x.properties.explanation) || '')
            .filter(Boolean);
        return msgs.length
            ? msgs
            : ['The markers in this file could not be read.'];
    };

    /*
     * Pictures for the image module. It is given a text key such as "photo:img123" (it treats
     * any object as a picture it already placed), and it names every picture .png, so each one
     * is turned into a PNG first, fitted inside a box in pixels at 96 dpi.
     */
    const PHOTO_BOX = [90, 68]; // about 24 × 18 mm, at the left of the item row
    const IMAGE_BOX = [300, 225]; // about 79 × 60 mm
    const BLANK = {
        bytes: Uint8Array.from(
            atob(
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
            ),
            (c) => c.charCodeAt(0),
        ),
        size: [1, 1],
    };
    const pictures = async (doc) => {
        const map = new Map();
        if (!QF.Img) return map;
        for (const l of doc.lines) {
            if (QF.Img.get(l.image) && !map.has('photo:' + l.image))
                map.set(
                    'photo:' + l.image,
                    await QF.Img.png(l.image, PHOTO_BOX),
                );
        }
        for (const g of doc.groups || []) {
            if (QF.Img.get(g.image) && !map.has('photo:' + g.image))
                map.set(
                    'photo:' + g.image,
                    await QF.Img.png(g.image, PHOTO_BOX),
                );
        }
        for (const x of doc.images || []) {
            if (!map.has('image:' + x.image))
                map.set(
                    'image:' + x.image,
                    await QF.Img.png(x.image, IMAGE_BOX),
                );
        }
        return map;
    };
    const imageModule = (pics) =>
        new window.ImageModule({
            centered: false,
            getImage: (key) => (pics.get(key) || BLANK).bytes,
            getSize: (img, key) => (pics.get(key) || BLANK).size,
        });

    /*
     * The free image module was written for Node's XML library. In a browser two of its lines fail:
     * it sets element.namespaceURI (read-only here), and it creates the Relationship and Default
     * elements without their file's namespace, so Word would not find the pictures. Only while a
     * file is filled, a new element in a Word XML part takes that part's namespace and the
     * assignment is ignored. Everything is put back straight after, even on an error.
     */
    const withXmlShim = (fn) => {
        const desc = Object.getOwnPropertyDescriptor(
            Element.prototype,
            'namespaceURI',
        );
        if (!desc || !desc.configurable) return fn();
        const create = Document.prototype.createElement;
        Object.defineProperty(Element.prototype, 'namespaceURI', {
            configurable: true,
            enumerable: desc.enumerable,
            get: desc.get,
            set() {},
        });
        Document.prototype.createElement = function (name) {
            const ns =
                !(this instanceof HTMLDocument) &&
                this.documentElement &&
                this.documentElement.namespaceURI;
            return ns
                ? this.createElementNS(ns, name)
                : create.apply(this, arguments);
        };
        try {
            return fn();
        } finally {
            Object.defineProperty(Element.prototype, 'namespaceURI', desc);
            Document.prototype.createElement = create;
        }
    };

    /*
     * A picture's XML uses the wp: prefix and expects the page part to declare it. Files saved by Word
     * always do; a file made by another tool may not, and Word would then call the file damaged.
     */
    const WP_NS =
        'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
    const declareDrawingNamespace = (zip) => {
        Object.keys(zip.files)
            .filter((n) =>
                /^word\/(document|header\d*|footer\d*)\.xml$/.test(n),
            )
            .forEach((n) => {
                const xml = zip.file(n).asText();
                if (!xml.includes('<wp:')) return;
                const root = xml.match(/<w:(document|hdr|ftr)\b[^>]*>/);
                if (root && !/xmlns:wp=/.test(root[0]))
                    zip.file(
                        n,
                        xml.replace(
                            root[0],
                            root[0].slice(0, -1) + ` xmlns:wp="${WP_NS}">`,
                        ),
                    );
            });
    };

    /** The filled Word file. With hand edits (Edit manually) they are written into it, unless base is set. */
    W.fill = async (fileId, doc, { base = false } = {}) => {
        await W.load();
        const f = QF.Design.file(fileId);
        if (!f)
            throw new Error(
                'The Word template is missing in this browser. Upload it again in Manage Quotation → Layouts.',
            );
        const pics = await pictures(doc);
        const d = new window.docxtemplater(
            new window.PizZip(bytesOf(f)),
            Object.assign({}, OPTIONS, { modules: [imageModule(pics)] }),
        );
        withXmlShim(() => d.render(W.data(doc, W.analyse(f).itemKeys)));
        const zip = d.getZip();
        declareDrawingNamespace(zip);
        const hand = base ? null : QF.manualOf(doc);
        if (
            hand &&
            hand.kind === 'word' &&
            hand.edits &&
            Object.keys(hand.edits).length
        )
            applyHandEdits(zip, hand.edits);
        return zip.generate({
            type: 'uint8array',
            mimeType: DOCX_MIME,
            compression: 'DEFLATE',
        });
    };

    /** Reads an uploaded .docx, checks its markers and keeps it until the layout is saved. */
    W.read = async (file) => {
        const name = file.name || '';
        if (/\.doc$/i.test(name))
            throw new Error(
                'Old Word files (.doc) cannot be read. In Word choose File → Save as → Word Document (.docx), then upload that.',
            );
        if (!/\.docx$/i.test(name) && file.type !== DOCX_MIME)
            throw new Error('Choose a Word file (.docx).');
        if (file.size > W.MAX_BYTES)
            throw new Error(
                'The Word file is larger than 5 MB. Use smaller pictures in it and try again.',
            );
        await W.load();
        const bytes = new Uint8Array(await file.arrayBuffer());
        return W.accept(bytes, name);
    };
    W.accept = (bytes, name, kind = 'docx') => {
        let zip;
        try {
            zip = new window.PizZip(bytes);
        } catch (e) {
            throw new Error(
                'This file is not a valid Word document. Save it again as .docx and try once more.',
            );
        }
        let d;
        try {
            d = new window.docxtemplater(zip, OPTIONS);
        } catch (e) {
            const err = new Error(
                'Some markers in your Word file are not written correctly: ' +
                    templateErrors(e).slice(0, 3).join(' '),
            );
            err.details = templateErrors(e);
            throw err;
        }
        const parts = Object.keys(zip.files)
            .filter((p) =>
                /^word\/(document|header\d*|footer\d*)\.xml$/.test(p),
            )
            .sort((a, b) =>
                a === 'word/document.xml'
                    ? -1
                    : b === 'word/document.xml'
                      ? 1
                      : a.localeCompare(b),
            );
        const texts = parts.map((p) => ({ part: p, text: d.getFullText(p) }));
        const f = {
            id: QF.Design.newId(),
            name,
            kind,
            data: toBase64(bytes),
            size: bytes.length,
            texts,
            at: new Date().toISOString(),
        };
        QF.Design.addPending(f);
        return f;
    };

    /* ---------- Starter template ---------- */
    const X = (s) =>
        String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    const run = (text, o = {}) =>
        `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${X(text)}</w:t></w:r>`;
    const para = (content, o = {}) =>
        `<w:p><w:pPr>${o.border ? '<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="12305A"/></w:pBdr>' : ''}<w:spacing w:before="${o.before || 0}" w:after="${o.after === undefined ? 40 : o.after}"/>${o.align ? `<w:jc w:val="${o.align}"/>` : ''}</w:pPr>${Array.isArray(content) ? content.join('') : content ? run(content, o) : ''}</w:p>`;
    const cell = (paras, w, o = {}) =>
        `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ''}</w:tcPr>${[].concat(paras).join('') || para('')}</w:tc>`;
    const row = (cells, o = {}) =>
        `<w:tr>${o.header ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.join('')}</w:tr>`;
    const table = (rows, widths, o = {}) => {
        const edges = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'];
        const borders = edges
            .map((b) =>
                o.lines
                    ? `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>`
                    : `<w:${b} w:val="nil"/>`,
            )
            .join('');
        return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${o.align ? `<w:jc w:val="${o.align}"/>` : ''}<w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
    };

    W.starterBytes = async () => {
        await W.load();
        const NAVY = '12305A';
        const GREY = '475569';
        const head = (t, align) =>
            para([run(t, { b: true, sz: 17, color: NAVY })], {
                align,
                after: 0,
            });
        const small = (t, align) =>
            para([run(t, { sz: 17, color: GREY })], { align, after: 0 });
        // The product photo sits at the left, at the front of the item row (decision N2).
        const itemW = [1250, 450, 2950, 1250, 650, 1300, 650, 1406];
        const fk = Object.keys(fieldKeys());
        const modelKey = fk.includes('model') ? 'model' : fk[0];
        const body = [
            para([run('{company_name}', { b: true, sz: 32, color: NAVY })], {
                after: 0,
            }),
            para([run('{company_address}', { sz: 17, color: GREY })], {
                after: 0,
            }),
            para([run('GSTIN {company_gst}', { sz: 17, color: GREY })], {
                border: true,
                after: 200,
            }),
            table(
                [
                    row([
                        cell(
                            [
                                para(
                                    [
                                        run('{heading}', {
                                            b: true,
                                            sz: 30,
                                            color: NAVY,
                                        }),
                                    ],
                                    { after: 120 },
                                ),
                                para([run('To,', { sz: 18 })], { after: 0 }),
                                para([run('{customer_company}', { b: true })], {
                                    after: 0,
                                }),
                                para('Kind attn: {customer_name}', {
                                    after: 0,
                                }),
                                para('{customer_address}', { after: 0 }),
                                para('{customer_city}, {customer_state}', {
                                    after: 0,
                                }),
                                para('GSTIN: {customer_gst}', { after: 0 }),
                                para('{customer_phone} · {customer_email}', {
                                    after: 0,
                                }),
                            ],
                            6106,
                        ),
                        cell(
                            [
                                para('', { after: 120 }),
                                small('Quotation no.', 'right'),
                                para([run('{number}', { b: true })], {
                                    align: 'right',
                                    after: 60,
                                }),
                                small('Date', 'right'),
                                para('{date}', { align: 'right', after: 60 }),
                                small('Valid until', 'right'),
                                para('{valid_until}', { align: 'right' }),
                            ],
                            3800,
                        ),
                    ]),
                ],
                [6106, 3800],
            ),
            para(
                [
                    run('{#title}Sub: ', { b: true }),
                    run('{title}{/title}', { b: true }),
                ],
                { before: 200, after: 120 },
            ),
            para('Dear Sir / Madam,', { after: 60 }),
            para(
                'Thank you for your enquiry. We are pleased to offer the following:',
                { after: 160 },
            ),
            table(
                [
                    row(
                        [
                            '',
                            'No.',
                            'Item',
                            modelKey ? 'Model' : 'Description',
                            'Qty',
                            'Unit price',
                            'GST',
                            'Amount',
                        ].map((h, i) =>
                            cell(head(h, i >= 4 ? 'right' : 'left'), itemW[i], {
                                fill: 'E8EEF7',
                            }),
                        ),
                        { header: true },
                    ),
                    row([
                        cell(para('{#items}{%photo}'), itemW[0]),
                        cell(para('{no}'), itemW[1]),
                        cell(
                            [
                                para([run('{name}', { b: true })], {
                                    after: 0,
                                }),
                                para(
                                    [run('{specs}', { sz: 16, color: GREY })],
                                    { after: 0 },
                                ),
                            ],
                            itemW[2],
                        ),
                        cell(
                            para(modelKey ? `{${modelKey}}` : '{description}'),
                            itemW[3],
                        ),
                        cell(
                            para('{qty} {unit}', { align: 'right' }),
                            itemW[4],
                        ),
                        cell(para('{price}', { align: 'right' }), itemW[5]),
                        cell(para('{gst}', { align: 'right' }), itemW[6]),
                        cell(
                            para('{amount}{/items}', { align: 'right' }),
                            itemW[7],
                        ),
                    ]),
                ],
                itemW,
                { lines: true },
            ),
            para('', { after: 80 }),
            table(
                [
                    row([
                        cell(para('Subtotal'), 2300),
                        cell(para('{subtotal}', { align: 'right' }), 2000),
                    ]),
                    row([
                        cell(para('{#has_discount}Discount'), 2300),
                        cell(
                            para('− {discount_total}{/has_discount}', {
                                align: 'right',
                            }),
                            2000,
                        ),
                    ]),
                    row([
                        cell(para('GST'), 2300),
                        cell(para('{gst_total}', { align: 'right' }), 2000),
                    ]),
                    row([
                        cell(para('{#charges}{name}'), 2300),
                        cell(
                            para('{amount}{/charges}', { align: 'right' }),
                            2000,
                        ),
                    ]),
                    row([
                        cell(para([run('Grand total', { b: true })]), 2300, {
                            fill: 'E8EEF7',
                        }),
                        cell(
                            para([run('{grand_total}', { b: true })], {
                                align: 'right',
                            }),
                            2000,
                            { fill: 'E8EEF7' },
                        ),
                    ]),
                ],
                [2300, 2000],
                { align: 'right' },
            ),
            para(
                [
                    run('Amount in words: ', { b: true }),
                    run('{grand_total_words}'),
                ],
                { before: 120, after: 200 },
            ),
            // Each marker on its own line: the image module cannot repeat a picture inside one line.
            para('{#images}', { after: 0 }),
            para('{%image}', { after: 120 }),
            para('{/images}', { after: 200 }),
            para([run('Terms and conditions', { b: true, color: NAVY })], {
                after: 60,
            }),
            table(
                [
                    row([
                        cell(para([run('Payment', { b: true })]), 2000),
                        cell(para('{payment_terms}'), 7906),
                    ]),
                    row([
                        cell(para([run('Delivery', { b: true })]), 2000),
                        cell(para('{delivery}'), 7906),
                    ]),
                    row([
                        cell(para([run('Warranty', { b: true })]), 2000),
                        cell(para('{warranty}'), 7906),
                    ]),
                    row([
                        cell(para([run('Validity', { b: true })]), 2000),
                        cell(
                            para(
                                '{validity_days} days from the date of this quotation (until {valid_until})',
                            ),
                            7906,
                        ),
                    ]),
                    row([
                        cell(para([run('{#notes}Notes', { b: true })]), 2000),
                        cell(para('{notes}{/notes}'), 7906),
                    ]),
                    row([
                        cell(
                            para([
                                run('{#other_terms}Other terms', { b: true }),
                            ]),
                            2000,
                        ),
                        cell(para('{other_terms}{/other_terms}'), 7906),
                    ]),
                ],
                [2000, 7906],
            ),
            para(
                'We hope our offer meets your requirement and look forward to your order.',
                { before: 200, after: 300 },
            ),
            para([run('For {company_name}', { b: true })], { after: 700 }),
            para([run('{salesman}', { b: true })], { after: 0 }),
            para('{designation}', { after: 0 }),
            para(
                [
                    run('{salesman_phone} · {salesman_email}', {
                        sz: 17,
                        color: GREY,
                    }),
                ],
                { after: 0 },
            ),
        ].join('');

        const ns =
            'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
        const zip = new window.PizZip();
        zip.file(
            '[Content_Types].xml',
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
        );
        zip.file(
            '_rels/.rels',
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        );
        zip.file(
            'word/_rels/document.xml.rels',
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
        );
        zip.file(
            'word/styles.xml',
            `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:color w:val="0F172A"/><w:sz w:val="19"/><w:szCs w:val="19"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`,
        );
        zip.file(
            'word/document.xml',
            `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`,
        );
        return zip.generate({
            type: 'uint8array',
            mimeType: DOCX_MIME,
            compression: 'DEFLATE',
        });
    };
    W.starterFile = async () =>
        W.accept(
            await W.starterBytes(),
            'QuoteFlow starter template.docx',
            'starter',
        );

    /* ---------- Downloads ---------- */
    const saveBytes = (bytes, name) => {
        const url = URL.createObjectURL(new Blob([bytes], { type: DOCX_MIME }));
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    };
    const safeName = (s) =>
        String(s || 'Quotation')
            .replace(/[\\/:*?"<>|]+/g, '-')
            .trim();
    W.downloadQuotation = async (q) => {
        try {
            const bytes = await W.fill(
                q.layout.word.fileId,
                QF.buildDocument(q),
            );
            saveBytes(
                bytes,
                safeName(
                    (q.number || 'Quotation draft') +
                        (q.rev ? ' Rev ' + q.rev : ''),
                ) + '.docx',
            );
            QF.toast('Word file downloaded, filled into your template.');
        } catch (e) {
            QF.toast(e.message || 'The Word file could not be made.', 'error');
        }
    };
    W.downloadTemplate = (fileId) => {
        const f = QF.Design.file(fileId);
        if (f) saveBytes(bytesOf(f), f.name || 'template.docx');
    };
    W.downloadStarter = async () => {
        try {
            saveBytes(
                await W.starterBytes(),
                'QuoteFlow starter template.docx',
            );
            QF.toast(
                'Starter template downloaded. Open it in Word, add your logo and design around the markers, then upload it.',
            );
        } catch (e) {
            QF.toast(e.message, 'error');
        }
    };

    /* ---------- Showing it: the browser's copy of the filled Word file ---------- */
    const VIEW = {
        className: 'docx',
        inWrapper: true,
        ignoreWidth: false,
        ignoreHeight: false,
        breakPages: true,
        ignoreLastRenderedPageBreak: true,
        renderHeaders: true,
        renderFooters: true,
        renderFootnotes: true,
        useBase64URL: true,
        experimental: false,
    };
    const jobs = new Map();
    const last = new Map();
    let seq = 0;

    const renderTo = async (fileId, doc) => {
        const bytes = await W.fill(fileId, doc);
        const box = document.createElement('div');
        await window.docx.renderAsync(bytes, box, box, VIEW);
        return box;
    };

    /** Placeholder that renderDocument returns; filled in as soon as it is on the page. */
    W.placeholder = (doc) => {
        const key = 'w' + ++seq;
        jobs.set(key, doc);
        if (jobs.size > 30) jobs.delete(jobs.keys().next().value);
        const prev = last.get(doc.layout.word.fileId);
        return `<div class="qdoc worddoc" data-wkey="${key}">${prev ? `<div class="wd-stale">${prev}</div>` : '<div class="wd-note">Preparing the Word preview…</div>'}</div>`;
    };

    const fit = (el) => {
        const sec = el.querySelector('section.docx');
        if (!sec || !el.clientWidth) return;
        const w = parseFloat(getComputedStyle(sec).width) || 794;
        el.style.setProperty('--z', Math.min(1, el.clientWidth / w).toFixed(4));
    };
    const resizer = new ResizeObserver((entries) =>
        entries.forEach((e) => {
            if (e.target.isConnected) fit(e.target);
            else resizer.unobserve(e.target);
        }),
    );

    const paint = async (el) => {
        el.dataset.wdone = '1';
        const doc = jobs.get(el.dataset.wkey);
        jobs.delete(el.dataset.wkey);
        if (!doc) return;
        const fileId = doc.layout.word.fileId;
        try {
            const box = await renderTo(fileId, doc);
            if (!el.isConnected) return; // replaced by a newer preview meanwhile
            el.innerHTML = '';
            while (box.firstChild) el.appendChild(box.firstChild);
            last.set(fileId, el.innerHTML);
            el.dataset.pageCount = String(
                el.querySelectorAll('section.docx').length,
            );
            fit(el);
            resizer.observe(el);
        } catch (e) {
            if (el.isConnected)
                el.innerHTML = `<div class="wd-note error">${esc(e.message || 'The Word preview could not be made.')}</div>`;
        }
    };
    new MutationObserver((records) =>
        records.forEach((r) =>
            r.addedNodes.forEach((n) => {
                if (n.nodeType !== 1) return;
                if (n.matches('.qdoc.worddoc:not([data-wdone])')) paint(n);
                n.querySelectorAll('.qdoc.worddoc:not([data-wdone])').forEach(
                    paint,
                );
            }),
        ),
    ).observe(document.documentElement, { childList: true, subtree: true });

    /** Print / PDF window: opened at once (pop-up rules), filled when ready. */
    W.openWindow = (doc, title, print, win) => {
        const w = win || window.open('', '_blank');
        if (!w) {
            QF.toast(
                'Your browser blocked the new window. Allow pop-ups for this page.',
                'error',
            );
            return;
        }
        w.document.write(
            `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title></head><body style="font-family:system-ui,sans-serif;color:#475569;padding:40px;text-align:center">Preparing your quotation from the Word template…</body></html>`,
        );
        w.document.close();
        renderTo(doc.layout.word.fileId, doc)
            .then((box) => {
                w.document.open();
                w.document
                    .write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
                <style>@page{size:A4;margin:0}body{margin:0;padding:20px 0;background:#e2e8f0}
                .docx-wrapper{background:none!important;padding:0!important}
                .docx-wrapper>section.docx{margin:0 auto 16px!important;box-shadow:0 1px 4px rgba(0,0,0,.2)!important}
                .noprint{font-family:system-ui,sans-serif;font-size:13px;color:#475569;width:210mm;margin:0 auto 12px;display:flex;justify-content:space-between;align-items:center;gap:12px}
                .noprint button{background:#2563eb;color:#fff;border:0;border-radius:8px;padding:8px 14px;font:inherit;cursor:pointer}
                @media print{body{background:#fff;padding:0}.noprint{display:none}.docx-wrapper>section.docx{margin:0!important;box-shadow:none!important}.docx-wrapper>section.docx+section.docx{break-before:page}}</style></head><body>
                <div class="noprint"><span>Browser copy of your Word template. The downloaded Word file is exact. In the print dialog choose A4 and margins “None”.</span><button onclick="window.print()">Print / Save as PDF</button></div>
                ${box.innerHTML}
                ${print ? '<script>setTimeout(function(){window.print()},500)<\/script>' : ''}
                </body></html>`);
                w.document.close();
            })
            .catch((e) => {
                w.document.body.textContent =
                    e.message ||
                    'The quotation could not be made from the Word template.';
            });
    };

    /* =====================================================================
     * Word files without markers: find their own placeholders and convert them.
     * "[Client name]", "Estimate No.: EST-0001", example item rows and the
     * totals become markers in a copy of the file. The design is not touched.
     * ===================================================================== */
    const WNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const XMLNS = 'http://www.w3.org/XML/1998/namespace';
    const els = (root, name) =>
        Array.from(root.getElementsByTagNameNS(WNS, name));
    const kids = (el, name) =>
        Array.from(el.childNodes).filter(
            (n) =>
                n.nodeType === 1 &&
                n.namespaceURI === WNS &&
                n.localName === name,
        );
    const ptext = (p) =>
        els(p, 't')
            .map((t) => t.textContent)
            .join('');
    const cellText = (tc) =>
        els(tc, 'p').map(ptext).join(' ').replace(/\s+/g, ' ').trim();
    const rowText = (tr) => kids(tr, 'tc').map(cellText).join(' ').trim();

    /** Replaces characters a..b of a paragraph's text, even when Word split them over several runs. */
    const replaceInParagraph = (p, a, b, text) => {
        let pos = 0;
        const parts = els(p, 't').map((t) => {
            const start = pos;
            pos += t.textContent.length;
            return { t, start, end: pos };
        });
        let placed = false;
        parts.forEach(({ t, start, end }) => {
            if (end <= a || start >= b) return;
            const s = t.textContent;
            const from = Math.max(a, start) - start;
            const to = Math.min(b, end) - start;
            t.textContent =
                s.slice(0, from) + (placed ? '' : text) + s.slice(to);
            t.setAttributeNS(XMLNS, 'xml:space', 'preserve');
            placed = true;
        });
    };
    /** Puts one text into a table cell, keeping the formatting of its first run. */
    const setCellText = (tc, text) => {
        const ps = els(tc, 'p');
        const ts = els(tc, 't');
        if (ts.length) {
            ts.forEach((t, i) => {
                t.textContent = i === 0 ? text : '';
                t.setAttributeNS(XMLNS, 'xml:space', 'preserve');
            });
            let keep = ts[0];
            while (
                keep &&
                !(keep.localName === 'p' && keep.namespaceURI === WNS)
            )
                keep = keep.parentNode; // its paragraph
            ps.forEach((p) => {
                if (p !== keep && !ptext(p) && p.parentNode === tc) p.remove();
            });
            return;
        }
        const doc = tc.ownerDocument;
        let p = ps[0];
        if (!p) {
            p = doc.createElementNS(WNS, 'w:p');
            tc.appendChild(p);
        }
        const r = doc.createElementNS(WNS, 'w:r');
        const t = doc.createElementNS(WNS, 'w:t');
        t.setAttributeNS(XMLNS, 'xml:space', 'preserve');
        t.textContent = text;
        r.appendChild(t);
        p.appendChild(r);
    };

    /** What a placeholder can be filled with. */
    W.FILL = [
        ['', 'Leave as it is'],
        ['__remove', 'Remove it (print nothing)'],
        ['number', 'Quotation number'],
        ['date', 'Issue date'],
        ['valid_until', 'Valid until'],
        ['validity_days', 'Validity in days'],
        ['title', 'Quotation title'],
        ['heading', 'Heading'],
        ['customer_name', 'Customer: contact person'],
        ['customer_company', 'Customer: company'],
        ['customer_phone', 'Customer: phone'],
        ['customer_email', 'Customer: email'],
        ['customer_address', 'Customer: address'],
        ['customer_city_state', 'Customer: city, state'],
        ['customer_city', 'Customer: city'],
        ['customer_state', 'Customer: state'],
        ['customer_gst', 'Customer: GSTIN'],
        ['company_name', 'Your company name'],
        ['company_address', 'Your company address'],
        ['company_gst', 'Your company GSTIN'],
        ['salesman', 'Salesman name'],
        ['designation', 'Salesman designation'],
        ['salesman_phone', 'Salesman phone'],
        ['salesman_email', 'Salesman email'],
        ['subtotal', 'Subtotal'],
        ['discount_total', 'Total discount'],
        ['gst_total', 'Total GST'],
        ['grand_total', 'Grand total'],
        ['grand_total_words', 'Grand total in words'],
        ['payment_terms', 'Payment terms'],
        ['delivery', 'Delivery'],
        ['warranty', 'Warranty'],
        ['notes', 'Notes'],
        ['other_terms', 'Other terms'],
    ];
    const FILL_LABEL = Object.fromEntries(W.FILL);
    const markerFor = (key) =>
        key === '__remove'
            ? ''
            : key === 'customer_city_state'
              ? '{customer_city}, {customer_state}'
              : `{${key}}`;
    W.markerFor = markerFor;

    const itemColumnChoices = () =>
        [
            ['', 'Leave empty'],
            ['no', 'Line number'],
            ['name', 'Item name'],
            ['description', 'Description'],
            ['specs', 'All specifications'],
        ]
            .concat(
                QF.S.activeFields().map((f) => [
                    W.fieldKey(f),
                    f.name + (f.unit ? ` (${f.unit})` : ''),
                ]),
            )
            .concat([
                ['qty', 'Quantity'],
                ['unit', 'Unit'],
                ['price', 'Unit price'],
                ['discount', 'Discount %'],
                ['gst', 'GST %'],
                ['net', 'Amount before GST'],
                ['amount', 'Amount with GST'],
            ]);
    W.itemColumnChoices = itemColumnChoices;

    const guessColumn = (head) => {
        const h = head.toLowerCase().replace(/\s+/g, ' ').trim();
        if (!h) return '';
        if (
            /^(#|no\.?|sr\.?( ?no\.?)?|s\.? ?no\.?|sl\.? ?no\.?|item ?no\.?|sno)$/.test(
                h,
            )
        )
            return 'no';
        if (
            /^(qty|quantity|units?|nos\.?|qnty)$/.test(h) ||
            /\bqty\b|quantity/.test(h)
        )
            return 'qty';
        if (/disc/.test(h)) return 'discount';
        if (/gst|tax|vat/.test(h)) return 'gst';
        if (/amount|total|value/.test(h)) return 'amount';
        if (/price|rate|cost/.test(h)) return 'price';
        const field = QF.S.activeFields().find(
            (f) =>
                QF.norm(f.name) === QF.norm(h) || h.startsWith(QF.norm(f.name)),
        );
        if (field) return W.fieldKey(field);
        if (
            /item|description|product|particular|service|details|machine/.test(
                h,
            )
        )
            return 'name';
        return '';
    };

    const TOTALS = [
        [/^sub\s*-?\s*total/i, 'subtotal'],
        [/discount/i, 'discount_total'],
        [/(sales\s*)?tax|gst|vat|igst|cgst|sgst/i, 'gst_total'],
        [
            /^(grand\s+)?total|amount\s+due|net\s+amount|total\s+amount|balance\s+due/i,
            'grand_total',
        ],
    ];
    const AMOUNT = /[$₹€£]?\s?\d[\d,]*(?:\.\d{1,2})?/;
    const PCT = /\s*\(\s*\d+(?:\.\d+)?\s*%\s*\)/;

    const suggest = (inner, pre, state) => {
        const s = inner.toLowerCase();
        const before = pre.toLowerCase();
        const cust = state === 'customer';
        if (/mm\s*\/|dd\s*\/|yyyy|\bdate\b/.test(s))
            return /valid|expir|until|till/.test(before)
                ? 'valid_until'
                : 'date';
        if (
            /your\s+(business|company)|business\s+name|company\s+name|firm/.test(
                s,
            )
        )
            return cust && !/your/.test(s)
                ? 'customer_company'
                : 'company_name';
        if (/client|customer|contact\s+name|attn|buyer|recipient/.test(s))
            return /company|business/.test(s)
                ? 'customer_company'
                : 'customer_name';
        if (/^company$|organi[sz]ation/.test(s))
            return cust ? 'customer_company' : 'company_name';
        if (/street|address|addr/.test(s))
            return cust ? 'customer_address' : 'company_address';
        if (/city|state|zip|pin|postal/.test(s))
            return cust ? 'customer_city_state' : '__remove';
        if (/e-?mail/.test(s))
            return cust ? 'customer_email' : 'salesman_email';
        if (/phone|mobile|tel|contact\s*no/.test(s))
            return cust ? 'customer_phone' : 'salesman_phone';
        if (/gst|tax\s*id|vat|\btin\b/.test(s))
            return cust ? 'customer_gst' : 'company_gst';
        if (/product|service|subject|project|title|requirement/.test(s))
            return 'title';
        if (
            /payment|advance|balance|to\s+start/.test(s) ||
            /payment/.test(before)
        )
            return 'payment_terms';
        if (/deliver/.test(s) || /deliver/.test(before)) return 'delivery';
        if (/warrant/.test(s) || /warrant/.test(before)) return 'warranty';
        if (/note|remark/.test(s)) return 'notes';
        if (
            /your\s+name|sales\s*person|salesman|prepared\s+by|representative|signatory/.test(
                s,
            )
        )
            return 'salesman';
        if (/designation|position|job\s+title/.test(s)) return 'designation';
        if (/quote\s*(no|number|#)|estimate\s*(no|number)|ref/.test(s))
            return 'number';
        if (/valid/.test(s) && /day/.test(s)) return 'validity_days';
        if (/total/.test(s)) return 'grand_total';
        if (/name/.test(s)) return cust ? 'customer_name' : 'salesman';
        return '';
    };

    const detectCache = new Map();
    /**
     * Looks through a Word file for places to fill. Returns the parsed parts (kept
     * in memory so the conversion edits exactly what was found) and a list of spots.
     */
    W.detect = (fileId) => {
        if (detectCache.has(fileId)) return detectCache.get(fileId);
        const f = QF.Design.file(fileId);
        if (!f || !window.PizZip) return null;
        const zip = new window.PizZip(bytesOf(f));
        const parts = Object.keys(zip.files)
            .filter((p) =>
                /^word\/(document|header\d*|footer\d*)\.xml$/.test(p),
            )
            .sort((a, b) =>
                a === 'word/document.xml'
                    ? -1
                    : b === 'word/document.xml'
                      ? 1
                      : a.localeCompare(b),
            )
            .map((path) => ({
                path,
                xml: new DOMParser().parseFromString(
                    zip.file(path).asText(),
                    'application/xml',
                ),
            }));
        // A part the browser can't read fully would be saved back cut short: touch nothing.
        if (
            parts.some(
                ({ xml }) => xml.getElementsByTagName('parsererror').length,
            )
        ) {
            const bad = {
                fileId,
                zip,
                parts,
                spots: [],
                table: null,
                broken: true,
            };
            detectCache.set(fileId, bad);
            return bad;
        }
        const spots = [];
        let table = null;
        let n = 0;
        const add = (spot) => {
            spot.id = 's' + ++n;
            spots.push(spot);
        };

        parts.forEach(({ xml }) => {
            // 1. The item table: a header row with item/qty/price-like words.
            const skip = new Set();
            if (!table) {
                for (const tbl of els(xml, 'tbl')) {
                    const rows = kids(tbl, 'tr');
                    const hi = rows.findIndex((tr) => {
                        const cols = kids(tr, 'tc').map((tc) =>
                            guessColumn(cellText(tc)),
                        );
                        const set = new Set(cols.filter(Boolean));
                        return (
                            (set.has('name') || set.has('qty')) &&
                            set.has('qty') +
                                set.has('price') +
                                set.has('amount') +
                                set.has('name') >=
                                2
                        );
                    });
                    if (hi < 0) continue;
                    const header = rows[hi];
                    const body = [];
                    for (let i = hi + 1; i < rows.length; i++) {
                        const label = cellText(
                            kids(rows[i], 'tc')[0] || rows[i],
                        );
                        if (
                            TOTALS.some(([re]) => re.test(label)) ||
                            TOTALS.some(([re]) =>
                                re.test(
                                    rowText(rows[i]).replace(AMOUNT, '').trim(),
                                ),
                            )
                        )
                            break;
                        body.push(rows[i]);
                    }
                    const heads = kids(header, 'tc').map(cellText);
                    table = {
                        header,
                        body,
                        heads,
                        columns: ((cols) =>
                            cols.includes('gst')
                                ? cols
                                : cols.map((c) =>
                                      c === 'amount' ? 'net' : c,
                                  ))(heads.map(guessColumn)),
                        examples: body.filter((tr) => rowText(tr)).length,
                        empty: body.filter((tr) => !rowText(tr)).length,
                    };
                    [header]
                        .concat(body)
                        .forEach((tr) =>
                            els(tr, 'p').forEach((p) => skip.add(p)),
                        );
                    break;
                }
            }

            // 2. Totals in table rows: "Subtotal | $1,775.00".
            const doneRows = new Set();
            els(xml, 'tr').forEach((tr) => {
                if (table && (tr === table.header || table.body.includes(tr)))
                    return;
                const cells = kids(tr, 'tc');
                if (cells.length < 2) return;
                const label = cellText(cells[0]) || cellText(cells[1]);
                const hit = TOTALS.find(([re]) => re.test(label));
                if (!hit) return;
                const amountCell = cells
                    .slice()
                    .reverse()
                    .find((tc) => tc !== cells[0] && /\d/.test(cellText(tc)));
                if (!amountCell) return;
                add({
                    kind: 'cell',
                    node: amountCell,
                    found: cellText(amountCell),
                    context: `${label} → ${cellText(amountCell)}`,
                    suggestion: hit[1],
                });
                const labelP = els(cells[0], 'p').find((p) =>
                    PCT.test(ptext(p)),
                );
                if (
                    labelP &&
                    hit[1] !== 'grand_total' &&
                    hit[1] !== 'subtotal'
                ) {
                    const pm = PCT.exec(ptext(labelP));
                    add({
                        kind: 'text',
                        node: labelP,
                        a: pm.index,
                        b: pm.index + pm[0].length,
                        found: pm[0].trim(),
                        context: `${label} (the rate is fixed text; rates differ per item)`,
                        suggestion: '__remove',
                    });
                }
                doneRows.add(tr);
                els(tr, 'p').forEach((p) => skip.add(p));
            });

            // 3. Paragraphs: [placeholders], "Estimate No.: EST-0001", dates, totals on one line.
            let state = 'company';
            els(xml, 'p').forEach((p) => {
                if (skip.has(p)) {
                    if (
                        table &&
                        table.header &&
                        p.parentNode &&
                        table.header.contains(p)
                    )
                        state = 'after';
                    return;
                }
                const text = ptext(p);
                if (!text.trim()) return;
                if (
                    state !== 'after' &&
                    /\b(prepared\s+for|bill(ed)?\s+to|ship\s+to|quotation\s+for|quote\s+for|customer|client|kind\s+attn|attention|buyer)\b|^\s*to,?\s*$/i.test(
                        text,
                    )
                )
                    state = 'customer';
                if (
                    /\bprepared\s+by\b|\bfor\s+and\s+on\s+behalf\b|authori[sz]ed\s+signatory/i.test(
                        text,
                    )
                )
                    state = 'after';
                const found = [];
                let m;
                const br = /\[([^[\]\n]{1,80})\]/g;
                while ((m = br.exec(text)))
                    found.push({
                        a: m.index,
                        b: m.index + m[0].length,
                        found: m[0],
                        suggestion: suggest(
                            m[1],
                            text.slice(0, m.index),
                            state,
                        ),
                    });
                const num =
                    /\b(estimate|quote|quotation|invoice|proposal|offer|ref(?:erence)?)\s*(?:no\.?|number|#)\s*[:.\-]?\s*([A-Z]{0,8}[-/]?\d[\w\-/]*)/i.exec(
                        text,
                    );
                if (num) {
                    const a = num.index + num[0].lastIndexOf(num[2]);
                    found.push({
                        a,
                        b: a + num[2].length,
                        found: num[2],
                        suggestion: 'number',
                    });
                }
                const date =
                    /\b(date|dated|valid\s+until|valid\s+till|expiry\s+date|expires\s+on)\s*[:\-]?\s*(\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4})/i.exec(
                        text,
                    );
                if (date) {
                    const a = date.index + date[0].lastIndexOf(date[2]);
                    found.push({
                        a,
                        b: a + date[2].length,
                        found: date[2],
                        suggestion: /valid|expir/i.test(date[1])
                            ? 'valid_until'
                            : 'date',
                    });
                }
                const line =
                    /^\s*(sub\s*-?\s*total|discount[^$₹€£\d(]*|(?:sales\s*)?tax[^$₹€£\d(]*|gst[^$₹€£\d(]*|(?:grand\s+)?total|amount\s+due)(\s*\(\s*\d+(?:\.\d+)?\s*%\s*\))?\s*[:\-]?\s*([$₹€£]\s?\d[\d,]*(?:\.\d{1,2})?)\s*$/i.exec(
                        text,
                    );
                if (line && !found.length) {
                    const hit = TOTALS.find(([re]) => re.test(line[1].trim()));
                    const a = line.index + line[0].lastIndexOf(line[3]);
                    if (hit) {
                        found.push({
                            a,
                            b: a + line[3].length,
                            found: line[3],
                            suggestion: hit[1],
                        });
                        if (
                            line[2] &&
                            hit[1] !== 'grand_total' &&
                            hit[1] !== 'subtotal'
                        ) {
                            const pa =
                                line.index + line[1].replace(/\s+$/, '').length; // take the space before it too
                            found.push({
                                a: pa,
                                b: line.index + line[1].length + line[2].length,
                                found: line[2].trim(),
                                suggestion: '__remove',
                            });
                        }
                    }
                }
                found
                    .sort((x, y) => x.a - y.a)
                    .forEach((x, i, arr) => {
                        if (i && x.a < arr[i - 1].b) return; // overlapping
                        const ctx =
                            text.length > 90
                                ? (x.a > 40 ? '…' : '') +
                                  text.slice(Math.max(0, x.a - 40), x.b + 40) +
                                  (x.b + 40 < text.length ? '…' : '')
                                : text;
                        add({
                            kind: 'text',
                            node: p,
                            a: x.a,
                            b: x.b,
                            found: x.found,
                            context: ctx.trim(),
                            suggestion: x.suggestion,
                        });
                    });
            });
        });
        const result = { fileId, zip, parts, spots, table };
        detectCache.set(fileId, result);
        return result;
    };

    /** Does this Word file need converting before anything can be filled? */
    W.needsHelp = (fileId) => {
        const f = QF.Design.file(fileId);
        if (!f) return false;
        const a = W.analyse(f);
        const known = a.tags.filter((t) => t.known).length;
        return known < 3;
    };

    /** Applies the chosen fills and returns the bytes of the converted copy. */
    W.convert = (det, choices, columns) => {
        // Text spots: last first, so earlier positions in the same paragraph stay right.
        const byNode = new Map();
        det.spots.forEach((s) => {
            if (!byNode.has(s.node)) byNode.set(s.node, []);
            byNode.get(s.node).push(s);
        });
        byNode.forEach((list) =>
            list
                .sort((x, y) => (y.a || 0) - (x.a || 0))
                .forEach((s) => {
                    const key = choices[s.id];
                    if (!key) return;
                    if (s.kind === 'cell') setCellText(s.node, markerFor(key));
                    else replaceInParagraph(s.node, s.a, s.b, markerFor(key));
                }),
        );
        const t = det.table;
        if (t && columns.some(Boolean)) {
            const row =
                t.body.find((tr) => rowText(tr)) ||
                t.body[0] ||
                t.header.cloneNode(true);
            if (!row.parentNode) {
                els(row, 'tblHeader').forEach((h) => h.remove()); // a copied header row must not repeat as a header
                t.header.parentNode.insertBefore(row, t.header.nextSibling);
            }
            const cells = kids(row, 'tc');
            cells.forEach((tc, i) => {
                let text = columns[i] ? `{${columns[i]}}` : '';
                if (i === 0) text = '{#items}' + text;
                if (i === cells.length - 1) text += '{/items}';
                setCellText(tc, text);
            });
            t.body.forEach((tr) => {
                if (tr !== row) tr.remove();
            });
        }
        const ser = new XMLSerializer();
        det.parts.forEach(({ path, xml }) => {
            let out = ser.serializeToString(xml);
            if (!out.startsWith('<?xml'))
                out =
                    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
                    out;
            det.zip.file(path, out);
        });
        detectCache.delete(det.fileId); // the parsed copy has been changed
        return det.zip.generate({
            type: 'uint8array',
            mimeType: DOCX_MIME,
            compression: 'DEFLATE',
        });
    };

    const fillSelect = (id, value) =>
        `<select class="select sm" data-fill="${id}">${W.FILL.map(([k, v]) => `<option value="${k}" ${k === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;

    /**
     * "Auto-fill my Word file": shows every place found, with a suggestion the
     * salesman can change, then makes the converted copy.
     * onConverted(file) gets the new file record (not yet saved).
     */
    W.convertDialog = async (fileId, onConverted, { note = '' } = {}) => {
        try {
            await W.load();
        } catch (e) {
            QF.toast(e.message, 'error');
            return;
        }
        const f = QF.Design.file(fileId);
        const det = W.detect(fileId);
        if (!f || !det) {
            QF.toast('The Word file is missing in this browser.', 'error');
            return;
        }
        if (det.broken) {
            QF.toast(
                'This Word file is damaged, so it can’t be changed safely. Open it in Word, save it again, and upload it once more.',
                'error',
            );
            return;
        }
        const choices = Object.fromEntries(
            det.spots.map((s) => [s.id, s.suggestion]),
        );
        const columns = det.table ? det.table.columns.slice() : [];
        const t = det.table;
        const colChoices = itemColumnChoices();
        const count = det.spots.length + (t ? 1 : 0);
        const body = count
            ? `
            <p class="small muted">We found <b>${count}</b> place${count === 1 ? '' : 's'} to fill in <b>${esc(f.name)}</b>. Check what goes in each one; the suggestions come from the words around it. Only these places change. Your design, logo and fonts stay as they are.</p>
            ${
                det.spots.length
                    ? `<div class="label mt-3">Text in your file</div>
            <div class="map-list mt-1">${det.spots
                .map(
                    (s) => `<div class="map-row">
                <div style="min-width:0"><code class="found">${esc(s.found)}</code><div class="small muted text-ellipsis" title="${esc(s.context)}">${esc(s.context)}</div></div>
                <span class="muted" aria-hidden="true">→</span>
                ${fillSelect(s.id, choices[s.id])}
            </div>`,
                )
                .join('')}</div>`
                    : ''
            }
            ${
                t
                    ? `<div class="label mt-3">Item table</div>
            <p class="small muted">One row per item replaces ${t.examples ? `the ${t.examples} example row${t.examples === 1 ? '' : 's'}` : 'the empty rows'}${t.empty && t.examples ? ` and ${t.empty} empty row${t.empty === 1 ? '' : 's'}` : ''}. Choose what each column shows.</p>
            <div class="map-list mt-1">${t.heads
                .map(
                    (h, i) => `<div class="map-row">
                <div style="min-width:0"><code class="found">${esc(h || 'Column ' + (i + 1))}</code><div class="small muted">Column ${i + 1}</div></div>
                <span class="muted" aria-hidden="true">→</span>
                <select class="select sm" data-col="${i}">${colChoices.map(([k, v]) => `<option value="${k}" ${k === columns[i] ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
            </div>`,
                )
                .join('')}</div>`
                    : `<div class="alert warn mt-3">${QF.icon('alert')}<div>No item table was found (a table with columns like Description, Qty and Amount). Item lines will not print until you add one. Use <b>I’ll edit it myself</b> for the steps.</div></div>`
            }
            ${note ? `<p class="hint mt-3">${esc(note)}</p>` : ''}`
            : `<div class="alert warn">${QF.icon('alert')}<div>No placeholders like <code>[Client name]</code> or example rows were found in this file. Use <b>I’ll edit it myself</b> to add markers in Word.</div></div>`;
        QF.modal({
            title: 'Auto-fill my Word file',
            description:
                'Turns the placeholders in your own Word file into places QuoteFlow fills for every quotation.',
            size: 'lg',
            body,
            footer: `<button class="btn btn-outline" data-close>Cancel</button>${count ? `<button class="btn btn-outline" data-dl>${QF.icon('download')} Download converted file</button><button class="btn btn-primary" data-go>${QF.icon('check')} Convert and use it</button>` : `<button class="btn btn-primary" data-guide>I’ll edit it myself</button>`}`,
            onMount: (el, m) => {
                el.addEventListener('change', (e) => {
                    if (e.target.dataset.fill)
                        choices[e.target.dataset.fill] = e.target.value;
                    if (e.target.dataset.col !== undefined)
                        columns[Number(e.target.dataset.col)] = e.target.value;
                });
                const make = () => {
                    const fresh = W.detect(fileId); // a clean parse each time
                    const map = {};
                    det.spots.forEach((s, i) => {
                        map[fresh.spots[i].id] = choices[s.id];
                    });
                    return W.convert(fresh, map, columns);
                };
                const g = el.querySelector('[data-guide]');
                if (g)
                    g.addEventListener('click', () => {
                        m.close();
                        W.guideDialog(fileId);
                    });
                const dl = el.querySelector('[data-dl]');
                if (dl)
                    dl.addEventListener('click', () => {
                        detectCache.delete(fileId);
                        saveBytes(
                            make(),
                            f.name.replace(/\.docx$/i, '') +
                                ' (QuoteFlow).docx',
                        );
                        detectCache.delete(fileId);
                    });
                const go = el.querySelector('[data-go]');
                if (go)
                    go.addEventListener('click', () => {
                        try {
                            detectCache.delete(fileId);
                            const bytes = make();
                            detectCache.delete(fileId);
                            const nf = W.accept(
                                bytes,
                                f.name.replace(/\.docx$/i, '') +
                                    ' (QuoteFlow).docx',
                            );
                            m.close();
                            onConverted(nf);
                        } catch (e) {
                            QF.toast(
                                (e && e.message) ||
                                    'The file could not be converted.',
                                'error',
                            );
                        }
                    });
            },
        });
    };

    /** "I'll edit it myself": the steps, worked out from this very file. */
    W.guideDialog = async (fileId) => {
        try {
            await W.load();
        } catch (e) {
            QF.toast(e.message, 'error');
            return;
        }
        const f = QF.Design.file(fileId);
        const det = f ? W.detect(fileId) : null;
        const spots = det ? det.spots : [];
        const t = det ? det.table : null;
        const copyBtn = (text) =>
            `<button type="button" class="marker" data-copy="${esc(text)}"><code>${esc(text)}</code></button>`;
        QF.modal({
            title: 'Add the markers in Word yourself',
            description: `Steps for ${f ? f.name : 'your Word file'}. Click a marker to copy it.`,
            size: 'lg',
            body: `<ol class="guide-steps">
                <li><b>Open your file in Word.</b> ${f ? `<button type="button" class="link-btn" data-dl-own>Download my file</button>` : ''}</li>
                <li><b>Replace each placeholder with its marker.</b> Keep the curly brackets.
                    ${spots.length ? `<div class="map-list mt-2">${spots.map((s) => `<div class="map-row"><div style="min-width:0"><code class="found">${esc(s.found)}</code><div class="small muted text-ellipsis">${esc(s.context)}</div></div><span class="muted" aria-hidden="true">→</span>${s.suggestion && s.suggestion !== '__remove' ? copyBtn(markerFor(s.suggestion)) : `<span class="small muted">${s.suggestion === '__remove' ? 'delete it' : 'leave it'}</span>`}</div>`).join('')}</div>` : '<p class="small muted mt-1">Type a marker wherever a value should go, for example <code>{customer_name}</code>.</p>'}</li>
                <li><b>Item table: keep one row and delete the example rows.</b> In that row type:
                    <div class="chips mt-2">${(t ? t.columns : ['no', 'name', 'qty', 'price', 'amount']).map((c, i, arr) => copyBtn((i === 0 ? '{#items}' : '') + (c ? `{${c}}` : '') + (i === arr.length - 1 ? '{/items}' : ''))).join('<span class="muted">|</span>')}</div>
                    <p class="hint mt-1">{#items} goes at the start of the first cell and {/items} at the end of the last cell. The row repeats for every item.</p></li>
                <li><b>Save it as Word Document (.docx)</b> and upload it again with <b>Replace</b> in Manage Quotation → Layouts → your layout → Edit.</li>
            </ol>
            <p class="small muted mt-3">All markers are listed in the <b>Marker guide</b> in the Word template editor. <button type="button" class="link-btn" data-starter>Download our starter template</button> to see a finished example.</p>`,
            footer: '<button class="btn btn-primary" data-close>Done</button>',
            onMount: (el) =>
                el.addEventListener('click', (e) => {
                    const b = e.target.closest('button');
                    if (!b) return;
                    if (b.hasAttribute('data-dl-own'))
                        W.downloadTemplate(fileId);
                    if (b.hasAttribute('data-starter')) W.downloadStarter();
                    if (b.dataset.copy) {
                        const text = b.dataset.copy;
                        if (
                            navigator.clipboard &&
                            navigator.clipboard.writeText
                        )
                            navigator.clipboard.writeText(text).then(
                                () => QF.toast(`${text} copied.`),
                                () => QF.toast(text, 'info'),
                            );
                        else QF.toast(text, 'info');
                    }
                }),
        });
    };

    /** The two choices, as one box (Word template editor and the Create page). */
    W.helpBox = (fileId, where) => {
        const f = QF.Design.file(fileId);
        const det = window.PizZip ? W.detect(fileId) : null;
        const n = det ? det.spots.length + (det.table ? 1 : 0) : 0;
        const sample =
            det && det.spots.length
                ? det.spots
                      .slice()
                      .sort(
                          (x, y) =>
                              (y.found.startsWith('[') ? 1 : 0) -
                              (x.found.startsWith('[') ? 1 : 0),
                      )
                      .slice(0, 2)
                      .map((s) => s.found)
                      .join(', ')
                : '';
        return `<div class="alert warn word-help" data-word-help="${esc(where)}">${QF.icon('alert')}<div>
            <b>Nothing in ${esc(f ? f.name : 'this Word file')} is filled in yet.</b>
            It uses its own placeholders${sample ? ` such as <code>${esc(sample)}</code>` : ''}, not QuoteFlow markers like <code>{customer_name}</code>.${n ? ` We found ${n} place${n === 1 ? '' : 's'} we can fill.` : ''}
            <div class="row mt-2"><button type="button" class="btn btn-primary btn-sm" data-act="word-autofill">${QF.icon('check')} Auto-fill my Word file</button><button type="button" class="btn btn-outline btn-sm" data-act="word-guide">I’ll edit it myself</button></div>
        </div></div>`;
    };

    /* =====================================================================
     * Edit manually, for a Word layout: the salesman types on the browser copy;
     * each changed paragraph is written back into the filled Word file, so
     * Download Word, Print, PDF and the link all show the same words.
     * Only the changed characters are replaced, so bold labels and fonts stay.
     * ===================================================================== */
    const bodyParas = (zip) => {
        const xml = new DOMParser().parseFromString(
            zip.file('word/document.xml').asText(),
            'application/xml',
        );
        return { xml, ps: els(xml, 'p') };
    };
    /** Replace characters a..b of a paragraph (a === b inserts), keeping the formatting around them. */
    const editParagraph = (p, a, b, text) => {
        let pos = 0;
        const parts = els(p, 't').map((t) => {
            const start = pos;
            pos += t.textContent.length;
            return { t, start, end: pos };
        });
        if (!parts.length) {
            if (!text) return;
            const doc = p.ownerDocument;
            const r = doc.createElementNS(WNS, 'w:r');
            const mark = els(p, 'pPr')
                .map((pp) => kids(pp, 'rPr')[0])
                .find(Boolean); // the paragraph's own font
            if (mark) {
                const rPr = doc.createElementNS(WNS, 'w:rPr');
                Array.from(mark.childNodes).forEach((n) =>
                    rPr.appendChild(n.cloneNode(true)),
                );
                r.appendChild(rPr);
            }
            const t = doc.createElementNS(WNS, 'w:t');
            t.setAttributeNS(XMLNS, 'xml:space', 'preserve');
            t.textContent = text;
            r.appendChild(t);
            p.appendChild(r);
            return;
        }
        if (a === b) {
            const at =
                parts.find((x) => x.start < a && a < x.end) ||
                parts.find((x) => x.end === a) ||
                parts.find((x) => x.start === a) ||
                parts[parts.length - 1];
            const k = Math.min(
                Math.max(a - at.start, 0),
                at.t.textContent.length,
            );
            at.t.textContent =
                at.t.textContent.slice(0, k) + text + at.t.textContent.slice(k);
            at.t.setAttributeNS(XMLNS, 'xml:space', 'preserve');
            return;
        }
        replaceInParagraph(p, a, b, text);
    };
    const applyHandEdits = (zip, edits) => {
        const { xml, ps } = bodyParas(zip);
        Object.keys(edits).forEach((k) => {
            const p = ps[Number(k)];
            if (!p) return;
            const from = ptext(p);
            const to = String(edits[k]);
            if (from === to) return;
            let pre = 0;
            while (
                pre < from.length &&
                pre < to.length &&
                from[pre] === to[pre]
            )
                pre++;
            let suf = 0;
            while (
                suf < from.length - pre &&
                suf < to.length - pre &&
                from[from.length - 1 - suf] === to[to.length - 1 - suf]
            )
                suf++;
            editParagraph(
                p,
                pre,
                from.length - suf,
                to.slice(pre, to.length - suf),
            );
        });
        let out = new XMLSerializer().serializeToString(xml);
        if (!out.startsWith('<?xml'))
            out =
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
                out;
        zip.file('word/document.xml', out);
    };
    /** The words of one paragraph as the browser copy shows them (tab marks are not text). */
    const shownText = (p) => {
        const c = p.cloneNode(true);
        c.querySelectorAll('.docx-tab-stop, [class*="tab-stop"]').forEach((n) =>
            n.remove(),
        );
        return c.textContent.replace(/\u00a0/g, ' ');
    };
    W.shownText = shownText;

    /**
     * The editable copy for Edit manually. Each paragraph on screen is matched to its
     * paragraph in the Word file; only matched ones can be typed in (the header and
     * footer come from the template). collect() gives the edits to keep.
     */
    W.handEdit = async (doc) => {
        await W.load();
        const fileId = doc.layout.word.fileId;
        const bytes = await W.fill(fileId, doc);
        const base = bodyParas(
            new window.PizZip(await W.fill(fileId, doc, { base: true })),
        ).ps.map(ptext);
        const now = bodyParas(new window.PizZip(bytes)).ps.map(ptext);
        const box = document.createElement('div');
        await window.docx.renderAsync(bytes, box, box, VIEW);
        let j = 0;
        box.querySelectorAll('section.docx > article p').forEach((p) => {
            const t = shownText(p);
            const look = t.trim() ? 80 : 2;
            for (let k = j; k < Math.min(now.length, j + look); k++) {
                if (now[k] === t) {
                    p.dataset.wp = String(k);
                    j = k + 1;
                    return;
                }
            }
        });
        const prev = (QF.manualOf(doc) || {}).edits || {};
        const collect = (root = box) => {
            const edits = Object.assign({}, prev);
            root.querySelectorAll('[data-wp]').forEach((p) => {
                const k = Number(p.dataset.wp);
                const t = shownText(p);
                if (t === base[k]) delete edits[k];
                else edits[k] = t;
            });
            return edits;
        };
        return {
            box,
            collect,
            editable: box.querySelectorAll('[data-wp]').length,
        };
    };

    /* ---------- Styles ---------- */
    const style = document.createElement('style');
    style.textContent = `
        .qdoc.worddoc { background: none; padding: 0; border-radius: 0; box-shadow: none; font-family: initial; font-size: initial; line-height: normal; color: initial; }
        .qdoc.worddoc .docx-wrapper { background: transparent; padding: 0; zoom: var(--z, 1); display: flex; flex-flow: column; align-items: center; }
        .qdoc.worddoc .docx-wrapper > section.docx { margin: 0 0 16px; box-shadow: 0 1px 4px rgba(15,23,42,.18); }
        .qdoc.worddoc .docx-wrapper > section.docx:last-child { margin-bottom: 0; }
        .qdoc.worddoc .wd-stale { opacity: .6; transition: opacity .2s; }
        .qdoc.worddoc .wd-note { background: #fff; border-radius: 10px; padding: 28px 16px; text-align: center; font: 13px/1.5 'Instrument Sans', system-ui, sans-serif; color: #64748b; }
        .qdoc.worddoc .wd-note.error { color: #b91c1c; }
        .map-list { display: grid; gap: 6px; }
        .map-row { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(180px, 240px); gap: 10px; align-items: center; border: 1px solid var(--slate-200); border-radius: 10px; padding: 8px 10px; background: #fff; }
        .map-row code.found { font-size: 12px; color: var(--slate-900); background: var(--amber-50); border: 1px solid var(--amber-200); border-radius: 6px; padding: 1px 6px; }
        .map-row .marker { justify-self: start; }
        .guide-steps { margin: 0; padding-left: 20px; display: grid; gap: 14px; font-size: 14px; color: var(--slate-700); }
        .word-help code { font-size: 12px; }
        @media (max-width: 640px) { .map-row { grid-template-columns: 1fr; } .map-row > [aria-hidden] { display: none; } }`;
    document.head.appendChild(style);

    /* =====================================================================
     * Editor: Word template layout
     * ===================================================================== */
    W.editor = (existing, onDone, opts = {}) => {
        const S = QF.S;
        const Dz = QF.Design;
        const draft = existing
            ? QF.clone(existing)
            : {
                  title: '',
                  heading: 'QUOTATION',
                  design: null,
                  word: null,
                  isDefault: S.activeLayouts().length === 0,
                  sections: Object.keys(QF.SECTION_LABELS).map((key) => ({
                      key,
                      on: true,
                  })),
                  columns: [
                      { type: 'builtin', key: 'name' },
                      { type: 'builtin', key: 'qty' },
                      { type: 'builtin', key: 'unit_price' },
                      { type: 'builtin', key: 'tax' },
                      { type: 'builtin', key: 'line_total' },
                  ],
              };
        if (draft.heading === undefined) draft.heading = 'QUOTATION';
        let busy = '';
        let fileError = null;
        const file = () => (draft.word ? Dz.file(draft.word.fileId) : null);
        const info = () => (file() ? W.analyse(file()) : null);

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
            if (busy) list.push('Wait until the file has been read.');
            else if (!draft.word)
                list.push(
                    'Upload your Word template, or start from the starter template.',
                );
            else if (!file())
                list.push(
                    'The Word file is missing in this browser. Upload it again.',
                );
            return list;
        };
        const warnings = () => {
            const a = info();
            if (!a) return [];
            const list = [];
            if (!a.hasItems)
                list.push(
                    'No item row was found, so item lines will not print. Put {#items} in the first cell and {/items} in the last cell of one table row.',
                );
            if (a.unknown.length)
                list.push(
                    `${a.unknown.length} marker${a.unknown.length === 1 ? ' is' : 's are'} not known and will print empty: ${a.unknown
                        .slice(0, 6)
                        .map((x) => x.label)
                        .join(
                            ', ',
                        )}${a.unknown.length > 6 ? '…' : ''}. Check the spelling against the marker guide.`,
                );
            if (!a.tags.length)
                list.push(
                    'No markers were found. Type markers such as {customer_name} where the values should go.',
                );
            return list;
        };

        const fileInput = `<input type="file" id="we-file" class="sr-only" accept=".docx,${DOCX_MIME}">`;
        const fileHtml = () => {
            if (busy)
                return `<div class="design-drop busy" aria-live="polite"><span class="spin" aria-hidden="true"></span><b>${esc(busy)}</b></div>`;
            const f = file();
            if (!f) {
                return `<div class="design-drop" id="we-drop">
                    <span class="design-drop-icon">${QF.icon('file')}</span>
                    <b class="strong">Upload your Word quotation (.docx)</b>
                    <span class="small muted">Type markers like <code>{customer_name}</code> in your Word file where each value should go. Every quotation is then filled into your exact layout.</span>
                    <div class="row" style="justify-content:center"><label class="btn btn-primary btn-sm" for="we-file">${QF.icon('upload')} Choose .docx</label>
                        <button type="button" class="btn btn-outline btn-sm" data-starter-download>${QF.icon('download')} Download starter template</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-starter-use>Use the starter as is</button></div>
                    <span class="hint">Easiest: download the starter template, add your logo and design in Word around the markers, and upload it here. Up to 5 MB.</span>
                    ${fileError ? `<div class="alert error" style="text-align:left">${QF.icon('alert')}<div>${esc(fileError)}</div></div>` : ''}
                    ${fileInput}</div>`;
            }
            const a = info();
            const derived = W.derive(a);
            return `${W.needsHelp(f.id) ? W.helpBox(f.id, 'editor') : ''}<div class="design-box ${W.needsHelp(f.id) ? 'mt-2' : ''}">
                <div class="row-between" style="align-items:flex-start">
                    <div class="row" style="flex-wrap:nowrap;min-width:0"><span class="word-badge">W</span><div style="min-width:0"><div class="strong text-ellipsis">${esc(f.name)}</div><div class="small muted">${Math.max(1, Math.round(f.size / 1024))} KB · ${a.tags.length} marker${a.tags.length === 1 ? '' : 's'} found</div></div></div>
                    <div class="row" style="flex-wrap:nowrap"><label class="btn btn-outline btn-sm" for="we-file">${QF.icon('upload')} Replace</label><button type="button" class="btn btn-ghost btn-sm" data-template-download title="Download this template">${QF.icon('download')}</button></div>
                </div>
                ${fileInput}
                ${fileError ? `<div class="alert error mt-2">${QF.icon('alert')}<div>${esc(fileError)}</div></div>` : ''}
                <div class="row mt-3" style="gap:6px">
                    <span class="chip green">${QF.icon('check')} ${a.tags.length - a.unknown.length} marker${a.tags.length - a.unknown.length === 1 ? '' : 's'} recognised</span>
                    ${
                        a.unknown.length
                            ? `<span class="chip amber">${a.unknown.length} not known: ${esc(
                                  a.unknown
                                      .slice(0, 4)
                                      .map((t) => t.label)
                                      .join(', '),
                              )}${a.unknown.length > 4 ? '…' : ''}</span>`
                            : ''
                    }
                    ${a.hasItems ? '<span class="chip green">Item row found</span>' : '<span class="chip amber">No item row</span>'}
                </div>
                <details class="more mt-2"><summary>Show all markers in your file</summary><div class="chips mt-2">${a.tags.map((t) => `<span class="chip ${t.known ? '' : 'amber'}">${esc(t.label)}</span>`).join('') || '<span class="small muted">None yet.</span>'}</div></details>
                <div class="label small mt-3">The salesman fills on each item line</div>
                <div class="chips mt-1">${derived.columns.map((c) => `<span class="chip">${esc(S.columnLabel(c))}</span>`).join('')}</div>
            </div>`;
        };
        const guideHtml = () => {
            const fields = S.activeFields().map((f) => [
                W.fieldKey(f),
                f.name + (f.unit ? ` (${f.unit})` : ''),
            ]);
            return `<details class="more marker-guide"><summary>Marker guide: what you can type in Word</summary>
                <p class="hint mt-2">Click a marker to copy it, then paste it into your Word file. Keep the curly brackets.</p>
                ${W.GUIDE.map(([group, list]) => {
                    const all = group.startsWith('Item row')
                        ? list
                              .slice(0, -1)
                              .concat(fields)
                              .concat(list.slice(-1))
                        : list;
                    return `<div class="mt-2"><div class="label small">${esc(group)}</div><div class="marker-list">${all.map(([k, d]) => `<button type="button" class="marker" data-copy="{${esc(k)}}"><code>{${esc(k)}}</code><span>${esc(d)}</span></button>`).join('')}</div></div>`;
                }).join('')}</details>`;
        };

        QF.modal({
            title: existing
                ? `Edit Word template: ${existing.title}`
                : 'Word template',
            description:
                'Your own quotation designed in Word. Each quotation is filled into it and can be downloaded as a Word file.',
            size: 'xl',
            body: `<div class="grid-2" style="align-items:start;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)"><div class="stack" id="we-form"></div><div class="le-preview-col"><div class="label small" style="margin-bottom:6px">Preview with sample data</div><div class="preview-box" id="we-preview"></div></div></div>`,
            footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" data-save>${QF.icon('check')} ${existing ? 'Save layout' : 'Create layout'}</button>`,
            onMount: (el, m) => {
                const form = el.querySelector('#we-form');
                const snapshot = () => {
                    const a = info();
                    const d = a
                        ? W.derive(a)
                        : { sections: draft.sections, columns: draft.columns };
                    return S.layoutSnapshot(
                        Object.assign({}, draft, d, {
                            title: draft.title.trim() || 'Untitled layout',
                        }),
                    );
                };
                const renderPreview = () => {
                    const box = el.querySelector('#we-preview');
                    box.innerHTML = file()
                        ? QF.renderDocument(
                              QF.buildDocument(QF.sampleQuotation(snapshot())),
                          )
                        : '<p class="small muted" style="padding:24px;text-align:center">Upload a Word file, or use the starter template, to see the preview.</p>';
                    const errs = errors();
                    const warns = warnings();
                    form.querySelector('#we-errs').innerHTML =
                        (errs.length
                            ? `<div class="alert warn">${QF.icon('alert')}<div><ul style="margin:0">${errs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`
                            : '') +
                        (warns.length
                            ? `<div class="alert info mt-2">${QF.icon('info')}<div><ul style="margin:0">${warns.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`
                            : '');
                };
                const renderForm = () => {
                    const guideOpen = !!form.querySelector(
                        '.marker-guide[open]',
                    );
                    form.innerHTML = `
                        <div class="field"><label class="label" for="we-title">Title <span class="req">*</span></label><input class="input" id="we-title" value="${esc(draft.title)}" maxlength="80" placeholder="e.g. Acme Word quotation"></div>
                        <div><div class="label" style="margin-bottom:6px">Word file</div>${fileHtml()}</div>
                        <div class="field"><label class="label" for="we-heading">Heading</label><input class="input" id="we-heading" value="${esc(draft.heading)}" maxlength="40" placeholder="QUOTATION"><p class="hint">Printed where your file has <code>{heading}</code>.</p></div>
                        <label class="check"><input type="checkbox" id="we-default" ${draft.isDefault ? 'checked' : ''}> Use as the default for new quotations</label>
                        ${guideHtml()}
                        <div id="we-errs"></div>`;
                    if (guideOpen)
                        form.querySelector('.marker-guide').open = true;
                    renderPreview();
                };
                const useFile = async (getFile, label) => {
                    busy = label;
                    fileError = null;
                    renderForm();
                    try {
                        const f = await getFile();
                        draft.word = {
                            fileId: f.id,
                            fileName: f.name,
                            size: f.size,
                        };
                        if (!draft.title.trim())
                            draft.title =
                                f.kind === 'starter'
                                    ? 'Word quotation'
                                    : f.name
                                          .replace(/\.docx$/i, '')
                                          .replace(/[_-]+/g, ' ')
                                          .trim()
                                          .slice(0, 60);
                        busy = '';
                        renderForm();
                        const a = info();
                        QF.toast(
                            `${a.tags.length} marker${a.tags.length === 1 ? '' : 's'} found${a.unknown.length ? `, ${a.unknown.length} not known` : ''}. Check the preview.`,
                            a.unknown.length || !a.hasItems
                                ? 'info'
                                : 'success',
                        );
                    } catch (e) {
                        busy = '';
                        fileError = e.message || 'The file could not be read.';
                        renderForm();
                    }
                };
                const takeFile = (f) => {
                    if (f) useFile(() => W.read(f), 'Reading your Word file…');
                };

                form.addEventListener('input', (e) => {
                    if (e.target.id === 'we-title') {
                        draft.title = e.target.value;
                        renderPreview();
                    }
                    if (e.target.id === 'we-heading') {
                        draft.heading = e.target.value;
                        renderPreview();
                    }
                });
                form.addEventListener('change', (e) => {
                    if (e.target.id === 'we-file') takeFile(e.target.files[0]);
                    if (e.target.id === 'we-default')
                        draft.isDefault = e.target.checked;
                });
                form.addEventListener('click', (e) => {
                    const b = e.target.closest('button');
                    if (!b) return;
                    if (b.hasAttribute('data-starter-download'))
                        W.downloadStarter();
                    if (b.hasAttribute('data-starter-use'))
                        useFile(
                            () => W.starterFile(),
                            'Making the starter template…',
                        );
                    if (b.hasAttribute('data-template-download'))
                        W.downloadTemplate(draft.word.fileId);
                    if (b.dataset.act === 'word-guide')
                        W.guideDialog(draft.word.fileId);
                    if (b.dataset.act === 'word-autofill') {
                        W.convertDialog(draft.word.fileId, (nf) => {
                            draft.word = {
                                fileId: nf.id,
                                fileName: nf.name,
                                size: nf.size,
                            };
                            fileError = null;
                            renderForm();
                            const a = info();
                            QF.toast(
                                `Converted: ${a.tags.filter((x) => x.known).length} places now fill in. Check the preview, then save the layout.`,
                            );
                        });
                    }
                    if (b.dataset.copy) {
                        const text = b.dataset.copy;
                        const done = () =>
                            QF.toast(
                                `${text} copied. Paste it into your Word file.`,
                            );
                        if (
                            navigator.clipboard &&
                            navigator.clipboard.writeText
                        )
                            navigator.clipboard
                                .writeText(text)
                                .then(done, () => QF.toast(text, 'info'));
                        else QF.toast(text, 'info');
                    }
                });
                form.addEventListener('dragover', (e) => {
                    const z = e.target.closest('#we-drop');
                    if (z) {
                        e.preventDefault();
                        z.classList.add('over');
                    }
                });
                form.addEventListener('dragleave', (e) => {
                    const z = e.target.closest('#we-drop');
                    if (z && !z.contains(e.relatedTarget))
                        z.classList.remove('over');
                });
                form.addEventListener('drop', (e) => {
                    if (e.target.closest('#we-drop')) {
                        e.preventDefault();
                        takeFile(e.dataTransfer.files[0]);
                    }
                });

                el.querySelector('[data-save]').addEventListener(
                    'click',
                    async () => {
                        const errs = errors();
                        if (errs.length) {
                            renderPreview();
                            QF.toast(errs[0], 'error');
                            return;
                        }
                        const ok = await QF.confirm({
                            title: existing
                                ? 'Save changes to this layout?'
                                : 'Create this layout?',
                            message: existing
                                ? 'Quotations already made keep their own copy of the template. Draft quotations using it can pull in the change with “Re-apply latest version”.'
                                : 'It becomes available in Change layout on every quotation.',
                            confirmText: existing
                                ? 'Save layout'
                                : 'Create layout',
                        });
                        if (!ok) return;
                        if (!Dz.commitFile(draft.word.fileId)) {
                            QF.toast(
                                'This browser has no room left for the Word file. Use smaller pictures in it. (Only the prototype keeps files in the browser.)',
                                'error',
                            );
                            return;
                        }
                        Object.assign(draft, W.derive(info()), {
                            design: null,
                        });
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
                                : `Word template “${draft.title}” created. Choose it with Change layout on a quotation, or set it as the default.`,
                        );
                    },
                );
                renderForm();
                // Editing a saved Word layout: load the tools so the preview and the checks can run.
                if (draft.word && !window.PizZip)
                    W.load().then(renderForm, () => {});
                if (opts.file) takeFile(opts.file);
                else if (opts.starter)
                    useFile(
                        () => W.starterFile(),
                        'Making the starter template…',
                    );
            },
        });
    };
})(window.QF);
