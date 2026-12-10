/*
 * Your own quotation format.
 *
 * A layout can carry a design: the salesman uploads a letterhead or a full quotation
 * design (PDF, PNG or JPG) and the quotation is printed inside its writing area.
 *
 * Prototype only:
 *  - PDF pages are turned into images in this browser with PDF.js, loaded on demand
 *    from a CDN (pinned version, integrity-checked). PNG and JPG need nothing.
 *  - The page images live in their own localStorage key, never inside a quotation.
 *    Layouts and quotation snapshots only hold the file id, and a file is never
 *    changed: replacing a design makes a new file, so old quotations keep theirs.
 *  - The real app would keep the file on the server and draw on it there.
 */
(function (QF) {
    'use strict';

    const D = {};
    QF.Design = D;

    const A4_W_PX = 793.7; // 210 mm at 96 px per inch
    const IMG_W = 1240; // stored page width, about 150 dpi on A4
    D.MAX_PAGES = 6;
    D.MAX_BYTES = 15 * 1024 * 1024;
    D.DEFAULT_AREA = { top: 45, bottom: 30, left: 15, right: 15 };
    D.DEFAULT_ACCENT = '#0f172a';

    D.USES = {
        every: 'Background, all pages',
        first: 'Background, page 1',
        next: 'Background, page 2 on',
        after: 'Add after quotation',
        skip: 'Don’t use',
    };

    const PDFJS = {
        lib: {
            src: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
            integrity:
                'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
        },
        // Loaded as a plain script so PDF.js runs on the page itself: a worker
        // from another site cannot start on a page opened from a file.
        worker: {
            src: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
            integrity:
                'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2',
        },
    };

    /* ---------- Stored page images ---------- */
    const FILES_KEY = 'quoteflow-mvp1-files';
    const pending = {}; // read but not saved with a layout yet
    let files = null;
    const allFiles = () => {
        if (!files) {
            try {
                files = JSON.parse(localStorage.getItem(FILES_KEY)) || {};
            } catch (e) {
                files = {};
            }
        }
        return files;
    };
    const writeFiles = () => {
        try {
            localStorage.setItem(FILES_KEY, JSON.stringify(allFiles()));
            return true;
        } catch (e) {
            return false;
        }
    };
    D.file = (id) => (id && (pending[id] || allFiles()[id])) || null;

    /** Keep a file that a saved layout now uses. False when the browser has no room left. */
    D.commitFile = (id) => {
        if (!id || allFiles()[id]) return true;
        if (!pending[id]) return false;
        allFiles()[id] = pending[id];
        if (!writeFiles()) {
            delete allFiles()[id];
            return false;
        }
        delete pending[id];
        return true;
    };

    /** Drop stored files that no layout and no quotation uses any more. */
    D.gc = () => {
        const S = QF.S;
        if (!S || !S.state) return;
        const used = new Set();
        const keep = (l) => {
            if (l && l.design) used.add(l.design.fileId);
            if (l && l.word) used.add(l.word.fileId);
        };
        S.state.layouts.forEach(keep);
        S.state.quotations.forEach((q) => {
            keep(q.layout);
            (q.lines || []).forEach((l) => {
                if (l.datasheet) used.add(l.datasheet);
            }); // datasheets printed after a quotation
        });
        (S.state.savedItems || []).forEach((it) => {
            if (it.datasheet) used.add(it.datasheet);
        }); // an item's datasheet (add item.md 8.9)
        let changed = false;
        Object.keys(allFiles()).forEach((id) => {
            if (!used.has(id)) {
                delete allFiles()[id];
                changed = true;
            }
        });
        if (changed) writeFiles();
    };
    D.clearFiles = () => {
        files = {};
        try {
            localStorage.removeItem(FILES_KEY);
        } catch (e) {
            /* ignore */
        }
    };

    const newId = () =>
        'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    D.newId = newId;
    D.addPending = (f) => {
        pending[f.id] = f;
    };

    /* ---------- Reading a PDF or an image ---------- */
    let pdfjsPromise = null;
    const loadScript = ({ src, integrity }) =>
        new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.integrity = integrity;
            s.crossOrigin = 'anonymous';
            s.onload = resolve;
            s.onerror = () => {
                s.remove();
                reject(new Error('pdfjs-load'));
            };
            document.head.appendChild(s);
        });
    D.loadPdfJs = () => {
        if (window.pdfjsLib && window.pdfjsWorker)
            return Promise.resolve(window.pdfjsLib);
        if (!pdfjsPromise) {
            pdfjsPromise = Promise.all([
                loadScript(PDFJS.lib),
                loadScript(PDFJS.worker),
            ])
                .then(() => {
                    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
                        PDFJS.worker.src;
                    return window.pdfjsLib;
                })
                .catch((e) => {
                    pdfjsPromise = null;
                    throw e;
                });
        }
        return pdfjsPromise;
    };

    const canvas = (w, h) => {
        const c = document.createElement('canvas');
        c.width = Math.round(w);
        c.height = Math.round(h);
        return c;
    };
    const whiteCtx = (c) => {
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        return ctx;
    };
    const jpeg = (c) => ({
        src: c.toDataURL('image/jpeg', 0.8),
        w: c.width,
        h: c.height,
    });
    const loadImage = (src) =>
        new Promise((resolve, reject) => {
            const i = new Image();
            i.onload = () => resolve(i);
            i.onerror = () => reject(new Error('image'));
            i.src = src;
        });
    const readDataUrl = (file) =>
        new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = () => reject(new Error('read'));
            r.readAsDataURL(file);
        });

    async function pdfPages(buffer) {
        let lib;
        try {
            lib = await D.loadPdfJs();
        } catch (e) {
            throw new Error(
                'The PDF reader could not load. Check the internet connection, or upload your letterhead as a PNG or JPG instead.',
            );
        }
        let pdf;
        try {
            pdf = await lib.getDocument({
                data: new Uint8Array(buffer),
                isEvalSupported: false,
            }).promise;
        } catch (e) {
            throw new Error(
                e && e.name === 'PasswordException'
                    ? 'This PDF is password-protected. Save a copy without a password and upload that.'
                    : 'This PDF could not be read. It may be damaged. Try saving it again from the program that made it.',
            );
        }
        const pages = [];
        for (let n = 1; n <= Math.min(pdf.numPages, D.MAX_PAGES); n++) {
            const page = await pdf.getPage(n);
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: IMG_W / base.width });
            const c = canvas(viewport.width, viewport.height);
            await page.render({ canvasContext: whiteCtx(c), viewport }).promise;
            pages.push(jpeg(c));
        }
        return { pages, total: pdf.numPages };
    }

    async function imagePages(file) {
        const img = await loadImage(await readDataUrl(file));
        const c = canvas(IMG_W, (IMG_W * img.height) / img.width);
        whiteCtx(c).drawImage(img, 0, 0, c.width, c.height);
        return { pages: [jpeg(c)], total: 1 };
    }

    /** Reads an uploaded file into page images. Kept in memory until a layout is saved with it. */
    D.read = async (file) => {
        const isPdf =
            file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        const isImage = /^image\/(png|jpeg|webp)$/.test(file.type);
        if (!isPdf && !isImage)
            throw new Error('Choose a PDF, PNG or JPG file.');
        if (file.size > D.MAX_BYTES)
            throw new Error(
                'The file is larger than 15 MB. Save a smaller copy and try again.',
            );
        const r = isPdf
            ? await pdfPages(await file.arrayBuffer())
            : await imagePages(file);
        const f = {
            id: newId(),
            name: file.name,
            kind: isPdf ? 'pdf' : 'image',
            pages: r.pages,
            total: r.total,
            at: new Date().toISOString(),
        };
        pending[f.id] = f;
        return f;
    };

    /* ---------- Reading the design: where to write, which colours ---------- */
    const hex = (r, g, b) =>
        '#' +
        [r, g, b]
            .map((v) => Math.round(v).toString(16).padStart(2, '0'))
            .join('');

    /**
     * Finds the biggest empty band of the page (between your header and footer)
     * and the brand colours. 1 pixel of the sample is 1 mm across.
     */
    D.analyse = async (page) => {
        const img = await loadImage(page.src);
        const W = 210;
        const H = Math.max(1, Math.round((W * img.height) / img.width));
        const c = canvas(W, H);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, W, H);
        const px = ctx.getImageData(0, 0, W, H).data;
        const mmY = 297 / H;
        // Faint watermarks stay "empty": only clear ink or strong colour counts.
        const ink = (x, y) => {
            const k = (y * W + x) * 4;
            const r = px[k],
                g = px[k + 1],
                b = px[k + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            return (
                lum < 190 ||
                (Math.max(r, g, b) - Math.min(r, g, b) > 70 && lum < 235)
            );
        };

        // Full-height side strips would make every row look printed: leave them out.
        const strip = (x) => {
            let n = 0;
            for (let y = 0; y < H; y++) if (ink(x, y)) n++;
            return n > H * 0.6;
        };
        let x0 = 0,
            x1 = W - 1;
        for (let x = 0; x < W * 0.3; x++) if (strip(x)) x0 = x + 1;
        for (let x = W - 1; x > W * 0.7; x--) if (strip(x)) x1 = x - 1;
        const rowInk = [];
        for (let y = 0; y < H; y++) {
            let n = 0;
            for (let x = x0; x <= x1; x++) if (ink(x, y)) n++;
            rowInk.push(n > 1);
        }
        let best = { start: 0, len: 0 };
        let start = -1;
        for (let y = 0; y <= H; y++) {
            const blank = y < H && !rowInk[y];
            if (blank && start < 0) start = y;
            if (!blank && start >= 0) {
                if (y - start > best.len) best = { start, len: y - start };
                start = -1;
            }
        }
        const area = Object.assign({}, D.DEFAULT_AREA);
        let found = false;
        if (best.len * mmY >= 110) {
            found = true;
            const top = best.start * mmY;
            const bottom = (H - best.start - best.len) * mmY;
            area.top = Math.round(top > 1 ? top + 4 : 15);
            area.bottom = Math.round(bottom > 1 ? bottom + 4 : 15);
            // A coloured side strip inside the band pushes the text away from it.
            const colInk = (x) => {
                let n = 0;
                for (let y = best.start; y < best.start + best.len; y++)
                    if (ink(x, y)) n++;
                return n > 2;
            };
            let left = -1,
                right = -1;
            for (let x = 0; x < W * 0.3; x++) if (colInk(x)) left = x;
            for (let x = W - 1; x > W * 0.7; x--)
                if (colInk(x)) right = W - 1 - x;
            area.left = Math.max(15, left + 5);
            area.right = Math.max(15, right + 5);
        }

        // Brand colours: saturated pixels, grouped, biggest groups first.
        const groups = {};
        for (let y = 0; y < H; y += 2) {
            for (let x = 0; x < W; x += 2) {
                const k = (y * W + x) * 4;
                const r = px[k],
                    g = px[k + 1],
                    b = px[k + 2];
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                if (
                    Math.max(r, g, b) - Math.min(r, g, b) < 60 ||
                    lum < 25 ||
                    lum > 225
                )
                    continue;
                const key = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5);
                const gr =
                    groups[key] || (groups[key] = { n: 0, r: 0, g: 0, b: 0 });
                gr.n++;
                gr.r += r;
                gr.g += g;
                gr.b += b;
            }
        }
        const colors = [];
        Object.values(groups)
            .filter((gr) => gr.n >= 8)
            .sort((a, b) => b.n - a.n)
            .forEach((gr) => {
                const col = [gr.r / gr.n, gr.g / gr.n, gr.b / gr.n];
                if (
                    colors.length < 4 &&
                    !colors.some(
                        (x) =>
                            Math.abs(x[0] - col[0]) +
                                Math.abs(x[1] - col[1]) +
                                Math.abs(x[2] - col[2]) <
                            90,
                    )
                )
                    colors.push(col);
            });
        return {
            area,
            found,
            colors: colors.map((x) => hex(x[0], x[1], x[2])),
        };
    };

    /** A fitting accent and a readable text colour for it. */
    D.inks = (accent) => {
        const a = /^#[0-9a-f]{6}$/i.test(accent || '')
            ? accent
            : D.DEFAULT_ACCENT;
        const n = parseInt(a.slice(1), 16);
        const lum =
            0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
        return { acc: a, ink: lum > 150 ? '#0f172a' : a };
    };

    /** New design settings for an uploaded file. */
    D.fromFile = async (f) => {
        const a = await D.analyse(f.pages[0]);
        return {
            design: {
                fileId: f.id,
                fileName: f.name,
                kind: f.kind,
                pageCount: f.pages.length,
                total: f.total,
                pages: f.pages.map((_, i) => (i === 0 ? 'every' : 'after')),
                area: a.area,
                showCompany: false,
                accent: a.colors[0] || D.DEFAULT_ACCENT,
                palette: a.colors,
            },
            found: a.found,
        };
    };

    D.validate = (design) => {
        const list = [];
        if (!design) return list;
        const count = (k) => design.pages.filter((u) => u === k).length;
        ['every', 'first', 'next'].forEach((k) => {
            if (count(k) > 1) list.push(`Only one page can be “${D.USES[k]}”.`);
        });
        if (count('every') && count('first') && count('next'))
            list.push(
                '“Background, all pages” cannot be combined with both “page 1” and “page 2 on”.',
            );
        const a = design.area;
        const bad = ['top', 'bottom', 'left', 'right'].some(
            (k) => !(Number(a[k]) >= 0),
        );
        if (bad)
            list.push(
                'The writing area needs a number of millimetres for each side.',
            );
        else {
            if (Number(a.top) + Number(a.bottom) > 230)
                list.push(
                    'The writing area is too short: top and bottom together are more than 230 mm.',
                );
            if (Number(a.left) + Number(a.right) > 150)
                list.push(
                    'The writing area is too narrow: left and right together are more than 150 mm.',
                );
        }
        if (!D.file(design.fileId))
            list.push(
                'The design file is missing in this browser. Upload it again.',
            );
        return list;
    };

    /** Which page image goes where. */
    D.slots = (spec) => {
        const f = D.file(spec.fileId);
        const pages = f ? f.pages : [];
        const use = spec.pages || [];
        const pick = (kind) => {
            const i = use.indexOf(kind);
            return i >= 0 && pages[i] ? pages[i].src : null;
        };
        const every = pick('every');
        return {
            first: pick('first') || every,
            next: pick('next') || every,
            after: use
                .map((u, i) =>
                    u === 'after' && pages[i] ? pages[i].src : null,
                )
                .filter(Boolean),
            missing: !f,
        };
    };

    /* ---------- Splitting the quotation over A4 pages ---------- */
    let host = null;
    const getHost = () => {
        if (!host || !host.isConnected) {
            host = document.createElement('div');
            host.style.cssText =
                'position:absolute;left:-30000px;top:0;visibility:hidden;pointer-events:none';
            host.setAttribute('aria-hidden', 'true');
            document.body.appendChild(host);
        }
        return host;
    };

    const fit = (el) => {
        const w = el.clientWidth;
        if (w > 0)
            el.style.setProperty('--z', Math.min(1, w / A4_W_PX).toFixed(4));
    };
    const resizer = new ResizeObserver((entries) =>
        entries.forEach((e) => {
            if (e.target.isConnected) fit(e.target);
            else resizer.unobserve(e.target);
        }),
    );

    /**
     * Pours the quotation into A4 pages: blocks move to the next page when they do not
     * fit, and the item table and the terms continue on the next page (with the table
     * header repeated).
     */
    D.paginate = (el) => {
        if (el.__src === undefined) el.__src = el.innerHTML;
        el.dataset.paged = '1';
        let spec;
        try {
            spec = JSON.parse(el.dataset.design || '{}');
        } catch (e) {
            spec = {};
        }
        const a = Object.assign({}, D.DEFAULT_AREA, spec.area);
        const slots = D.slots(spec);

        const work = document.createElement('div');
        work.className = 'qdoc designed';
        work.dataset.paged = 'work';
        work.style.cssText = el.style.cssText;
        work.innerHTML = el.__src;
        getHost().appendChild(work);
        const flow = work.querySelector('.dflow');
        const blocks = flow ? Array.from(flow.children) : [];
        if (flow) flow.remove();

        const sheet = document.createElement('div');
        sheet.className = 'dsheet';
        work.appendChild(sheet);
        const pages = [];
        let box = null;
        const page = (src, withArea) => {
            const p = document.createElement('div');
            p.className = 'dpage';
            if (src) {
                const img = document.createElement('img');
                img.className = 'dbg';
                img.alt = '';
                img.src = src;
                p.appendChild(img);
            }
            if (withArea) {
                const ar = document.createElement('div');
                ar.className = 'darea';
                ar.style.cssText = `top:${a.top}mm;bottom:${a.bottom}mm;left:${a.left}mm;right:${a.right}mm`;
                p.appendChild(ar);
            }
            sheet.appendChild(p);
            return p;
        };
        const newPage = () => {
            const p = page(pages.length ? slots.next : slots.first, true);
            pages.push(p);
            box = p.lastElementChild;
        };
        const fits = () => box.scrollHeight <= box.clientHeight + 1;
        const continued = (proto, head) => {
            const c = proto.cloneNode(false);
            if (head) c.appendChild(head.cloneNode(true));
            return c;
        };

        /** Moves the children of a block one by one, opening a new page when full. */
        const split = (block) => {
            const isTable = block.tagName === 'TABLE';
            const head = isTable ? block.tHead : null;
            const items = isTable
                ? Array.from(block.tBodies[0] ? block.tBodies[0].rows : [])
                : Array.from(block.children);
            let part = continued(block, head);
            let into = isTable
                ? part.appendChild(document.createElement('tbody'))
                : part;
            box.appendChild(part);
            items.forEach((item) => {
                into.appendChild(item);
                if (fits()) return;
                item.remove();
                if (!into.children.length) part.remove();
                newPage();
                part = continued(block, head);
                into = isTable
                    ? part.appendChild(document.createElement('tbody'))
                    : part;
                box.appendChild(part);
                into.appendChild(item); // left as is if one row is taller than a page
            });
        };

        newPage();
        blocks.forEach((block) => {
            box.appendChild(block);
            if (fits()) return;
            const splittable =
                block.tagName === 'TABLE' || block.hasAttribute('data-split');
            if (splittable) {
                block.remove();
                split(block);
                return;
            }
            if (box.children.length > 1) {
                block.remove();
                newPage();
                box.appendChild(block);
            }
        });
        slots.after.forEach((src) => page(src, false).classList.add('dextra'));
        // Datasheets of the items (add item.md 8.9): their pages after everything, drawn whole.
        let sheets = [];
        try {
            sheets = JSON.parse(el.dataset.sheets || '[]');
        } catch (e) {
            sheets = [];
        }
        sheets.forEach((id) => {
            const f = D.file(id);
            if (f)
                f.pages.forEach((pg) =>
                    page(pg.src, false).classList.add('dextra', 'ds-page'),
                );
        });
        const total = sheet.children.length;
        if (total > 1) {
            pages.forEach((p, i) => {
                const n = document.createElement('div');
                n.className = 'dpageno';
                n.style.bottom = Math.max(4, a.bottom - 7) + 'mm';
                n.style.right = a.right + 'mm';
                n.textContent = `Page ${i + 1} of ${total}`;
                p.appendChild(n);
            });
        }
        if (slots.missing) el.dataset.missing = '1';

        el.innerHTML = '';
        el.appendChild(sheet);
        el.dataset.pageCount = String(total);
        work.remove();
        fit(el);
        resizer.observe(el);
    };

    /** The finished pages as HTML, for the print window. */
    D.paginatedHtml = (html) => {
        const wrap = document.createElement('div');
        wrap.innerHTML = html;
        const el = wrap.firstElementChild;
        if (!el || !el.matches('.qdoc.designed')) return html;
        el.dataset.paged = '1'; // keep the page watcher off it
        getHost().appendChild(wrap);
        D.paginate(el);
        resizer.unobserve(el);
        el.style.removeProperty('--z');
        const out = el.outerHTML;
        wrap.remove();
        return out;
    };

    // Every designed quotation that appears on screen (live preview, layout preview,
    // public link) is split into pages the moment it is added.
    const pageAll = (root) => {
        if (root.nodeType !== 1) return;
        if (root.matches('.qdoc.designed:not([data-paged])')) D.paginate(root);
        root.querySelectorAll('.qdoc.designed:not([data-paged])').forEach(
            D.paginate,
        );
    };
    new MutationObserver((records) =>
        records.forEach((r) => r.addedNodes.forEach(pageAll)),
    ).observe(document.documentElement, { childList: true, subtree: true });
    // Text measures differently once the web font arrives: pour again.
    const again = () =>
        document
            .querySelectorAll('.qdoc.designed[data-paged="1"]')
            .forEach((el) => {
                if (el.isConnected && el.__src !== undefined) D.paginate(el);
            });
    if (document.fonts) {
        document.fonts.ready.then(again);
        document.fonts.addEventListener('loadingdone', again);
    }

    /* ---------- A sample design, so the feature can be tried without a file ---------- */
    D.sample = async () => {
        const S = QF.S;
        const co = (S && S.state.platformCompany) || {
            name: 'Your Company Pvt. Ltd.',
            address: '',
            gst: '',
        };
        const W = IMG_W;
        const H = Math.round((W * 297) / 210);
        const mm = W / 210;
        const font = (size, weight = 400) =>
            `${weight} ${Math.round(size * mm)}px "Instrument Sans", system-ui, sans-serif`;
        if (document.fonts) {
            try {
                await document.fonts.load(font(5, 600));
            } catch (e) {
                /* system font */
            }
        }

        const navy = '#12305a';
        const orange = '#e8701a';
        const head = (ctx, big) => {
            const h = (big ? 34 : 22) * mm;
            ctx.fillStyle = navy;
            ctx.fillRect(0, 0, W, h);
            ctx.fillStyle = orange;
            ctx.fillRect(0, h, W, 1.6 * mm);
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1.2 * mm;
            const cx = 22 * mm,
                cy = h / 2,
                r = (big ? 8 : 6) * mm;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(cx - r * 1.4, cy);
            ctx.lineTo(cx + r * 1.4, cy);
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = font(big ? 7 : 5.5, 600);
            ctx.textBaseline = 'middle';
            ctx.fillText(co.name, 36 * mm, big ? cy - 3.5 * mm : cy);
            if (big) {
                ctx.font = font(3.4);
                ctx.fillStyle = '#c7d6ee';
                ctx.fillText(
                    'Fiber laser cutting · welding · marking · cleaning',
                    36 * mm,
                    cy + 4.5 * mm,
                );
            }
        };
        const foot = (ctx) => {
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(15 * mm, H - 21 * mm, W - 30 * mm, 0.4 * mm);
            ctx.fillStyle = '#475569';
            ctx.font = font(2.9);
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(co.address, 15 * mm, H - 15 * mm);
            ctx.fillText(
                `GSTIN ${co.gst}  ·  +91 79 4000 1234  ·  sales@lumenlaser.example`,
                15 * mm,
                H - 10.5 * mm,
            );
            ctx.fillStyle = orange;
            ctx.fillRect(0, H - 3 * mm, W, 3 * mm);
        };

        const p1 = canvas(W, H);
        const c1 = whiteCtx(p1);
        head(c1, true);
        // A faint watermark: the writing area detection ignores it.
        c1.strokeStyle = 'rgba(18,48,90,0.05)';
        c1.lineWidth = 6 * mm;
        c1.beginPath();
        c1.arc(W / 2, H / 2, 45 * mm, 0, Math.PI * 2);
        c1.stroke();
        foot(c1);

        const p2 = canvas(W, H);
        const c2 = whiteCtx(p2);
        head(c2, false);
        c2.fillStyle = navy;
        c2.font = font(6, 600);
        c2.textBaseline = 'alphabetic';
        c2.fillText('Why customers choose us', 15 * mm, 48 * mm);
        const points = [
            [
                'Installation and training',
                'Our engineers install the machine at your site and train your operators.',
            ],
            [
                'Service network',
                'Service engineers in Ahmedabad, Pune and Chennai. Phone support on working days.',
            ],
            [
                'Spare parts',
                'Common spares kept in stock and dispatched from Ahmedabad.',
            ],
            [
                'Warranty',
                'Every machine comes with a written warranty. See the quotation terms.',
            ],
        ];
        points.forEach(([t, d], i) => {
            const y = (66 + i * 26) * mm;
            c2.fillStyle = orange;
            c2.fillRect(15 * mm, y - 4 * mm, 1.4 * mm, 12 * mm);
            c2.fillStyle = '#0f172a';
            c2.font = font(4, 600);
            c2.fillText(t, 21 * mm, y);
            c2.fillStyle = '#475569';
            c2.font = font(3.4);
            c2.fillText(d, 21 * mm, y + 6 * mm);
        });
        c2.fillStyle = '#94a3b8';
        c2.font = font(2.8);
        c2.fillText(
            'Sample page made by the prototype, to show a page added after the quotation.',
            15 * mm,
            190 * mm,
        );
        foot(c2);

        const f = {
            id: newId(),
            name: 'Sample letterhead (demo)',
            kind: 'sample',
            pages: [jpeg(p1), jpeg(p2)],
            total: 2,
            at: new Date().toISOString(),
        };
        pending[f.id] = f;
        return f;
    };
})(window.QF);
