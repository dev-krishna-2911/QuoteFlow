/*
 * Pictures on a quotation (newquotation.md, section 4): product photos on item lines
 * and up to 4 quotation images.
 *
 *  - Every picture is shrunk in the browser (at most 800 px) and re-saved as JPEG.
 *    Re-saving drops hidden data such as the phone's location.
 *  - Pictures live in their own localStorage key. A quotation line keeps only the id.
 *    The picture behind an id never changes (a new photo gets a new id), so a
 *    quotation keeps the picture it was made with, like a snapshot.
 *  - Pictures nothing uses any more are dropped when the app starts.
 */
(function (QF) {
    'use strict';
    const I = {};
    QF.Img = I;
    const esc = QF.esc;

    I.MAX_UPLOAD = 5 * 1024 * 1024;
    I.MAX_PX = 800;
    I.LOW_PX = 300; // smaller than this may look blurry when printed
    I.MAX_QUOTATION_IMAGES = 4;
    I.TYPES = ['image/png', 'image/jpeg', 'image/webp'];

    /* ---------- Storage ---------- */
    const KEY = 'quoteflow-mvp1-images';
    let store = null;
    const all = () => {
        if (!store) {
            try {
                store = JSON.parse(localStorage.getItem(KEY)) || {};
            } catch (e) {
                store = {};
            }
        }
        return store;
    };
    const write = () => {
        try {
            localStorage.setItem(KEY, JSON.stringify(all()));
            return true;
        } catch (e) {
            return false;
        }
    };
    /** { src, w, h, ow, oh, name, at } or null. */
    I.get = (id) => (id && all()[id]) || null;
    I.src = (id) => (I.get(id) || {}).src || null;
    /** Keeps a picture and returns its id, or null when the browser has no room left. */
    I.put = (img) => {
        const id =
            'img' +
            Date.now().toString(36) +
            Math.random().toString(36).slice(2, 7);
        all()[id] = img;
        if (!write()) {
            delete all()[id];
            return null;
        }
        return id;
    };
    I.isLow = (id) => {
        const m = I.get(id);
        return !!m && Math.max(m.ow || m.w, m.oh || m.h) < I.LOW_PX;
    };

    /** Drop pictures that no quotation, saved item or open draft uses. */
    I.gc = () => {
        const S = QF.S;
        if (!S || !S.state) return;
        const used = new Set();
        const keepQ = (q) => {
            if (!q) return;
            (q.lines || []).forEach((l) => {
                if (l.image) used.add(l.image);
            });
            (q.images || []).forEach((x) => {
                if (x.image) used.add(x.image);
            });
            (q.groups || []).forEach((g) => {
                if (g.image) used.add(g.image);
            });
            ((q.fileItems && q.fileItems.items) || []).forEach((x) => {
                if (x.data && x.data.imageId) used.add(x.data.imageId);
            });
        };
        S.state.quotations.forEach(keepQ);
        keepQ(QF.builder && QF.builder.work);
        S.state.savedItems.forEach((i) => {
            if (i.image) used.add(i.image);
        });
        let changed = false;
        Object.keys(all()).forEach((id) => {
            if (!used.has(id)) {
                delete all()[id];
                changed = true;
            }
        });
        if (changed) write();
    };
    I.clear = () => {
        store = {};
        pngCache.clear();
        try {
            localStorage.removeItem(KEY);
        } catch (e) {
            /* ignore */
        }
    };

    /* ---------- Reading a picture ---------- */
    const loadImage = (src) =>
        new Promise((resolve, reject) => {
            const i = new Image();
            i.onload = () => resolve(i);
            i.onerror = () =>
                reject(new Error('That file is not a readable picture.'));
            i.src = src;
        });
    const readDataUrl = (file) =>
        new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = () => reject(new Error('The file could not be read.'));
            r.readAsDataURL(file);
        });
    const shrink = (img, name) => {
        const ow = img.naturalWidth || img.width;
        const oh = img.naturalHeight || img.height;
        const scale = Math.min(1, I.MAX_PX / Math.max(ow, oh));
        const w = Math.max(1, Math.round(ow * scale));
        const h = Math.max(1, Math.round(oh * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff'; // transparent PNGs print on white
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        return {
            src: c.toDataURL('image/jpeg', 0.82),
            w,
            h,
            ow,
            oh,
            name: String(name || '').slice(0, 120),
            at: new Date().toISOString(),
        };
    };

    /** Reads a PNG, JPG or WebP file into a shrunk picture (not stored yet). */
    I.read = async (file) => {
        if (!file) throw new Error('Choose a picture.');
        if (!I.TYPES.includes(file.type))
            throw new Error(
                `“${file.name}” is not a PNG, JPG or WebP picture.`,
            );
        if (file.size > I.MAX_UPLOAD)
            throw new Error(`“${file.name}” is larger than 5 MB.`);
        const img = await loadImage(await readDataUrl(file));
        return shrink(img, file.name);
    };
    /** Reads and stores a file. Returns the new id. */
    I.fromFile = async (file) => {
        const pic = await I.read(file);
        const id = I.put(pic);
        if (!id)
            throw new Error(
                'This browser has no room left for more pictures. Remove some pictures or reset the demo data.',
            );
        return id;
    };

    /** A drawn demo photo, so the feature can be tried without a picture at hand. */
    I.sample = (label = 'Laser machine') => {
        const W = 800,
            H = 600;
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const x = c.getContext('2d');
        const g = x.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#eef2f7');
        g.addColorStop(1, '#cbd5e1');
        x.fillStyle = g;
        x.fillRect(0, 0, W, H);
        x.fillStyle = 'rgba(15,23,42,.18)';
        x.beginPath();
        x.ellipse(400, 470, 330, 34, 0, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = '#e2e8f0';
        x.fillRect(110, 300, 580, 150); // bed
        x.fillStyle = '#94a3b8';
        x.fillRect(110, 300, 580, 18);
        x.fillStyle = '#1e3a8a';
        x.fillRect(160, 190, 480, 46); // gantry
        x.fillStyle = '#2563eb';
        x.fillRect(150, 180, 24, 140);
        x.fillRect(626, 180, 24, 140);
        x.fillStyle = '#0f172a';
        x.fillRect(372, 236, 56, 64); // head
        x.fillStyle = '#f97316';
        x.fillRect(396, 300, 8, 26); // beam
        x.fillStyle = '#334155';
        x.fillRect(560, 120, 110, 80); // control panel
        x.fillStyle = '#60a5fa';
        x.fillRect(572, 132, 86, 44);
        x.fillStyle = '#0f172a';
        x.font = '600 34px system-ui, sans-serif';
        x.textAlign = 'center';
        x.fillText(String(label).slice(0, 34), 400, 545);
        x.font = '18px system-ui, sans-serif';
        x.fillStyle = '#475569';
        x.fillText('Sample photo', 400, 575);
        const id = I.put({
            src: c.toDataURL('image/jpeg', 0.82),
            w: W,
            h: H,
            ow: W,
            oh: H,
            name: 'sample.jpg',
            at: new Date().toISOString(),
        });
        if (!id)
            throw new Error('This browser has no room left for more pictures.');
        return id;
    };

    /* ---------- For Word: a small PNG that fits a box ---------- */
    const pngCache = new Map();
    /** { bytes, size: [w, h] } in pixels at 96 dpi, fitted inside box = [maxW, maxH]. */
    I.png = async (id, box) => {
        const key = id + '|' + box.join('x');
        if (pngCache.has(key)) return pngCache.get(key);
        const m = I.get(id);
        if (!m) return null;
        const img = await loadImage(m.src);
        const s = Math.min(box[0] / m.w, box[1] / m.h);
        const size = [
            Math.max(1, Math.round(m.w * s)),
            Math.max(1, Math.round(m.h * s)),
        ];
        // Twice the printed size, so it stays sharp, but never larger than the picture itself.
        const k = Math.min(2, m.w / size[0]);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(size[0] * Math.max(1, k)));
        c.height = Math.max(1, Math.round(size[1] * Math.max(1, k)));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise((resolve) =>
            c.toBlob(resolve, 'image/png'),
        );
        const out = { bytes: new Uint8Array(await blob.arrayBuffer()), size };
        pngCache.set(key, out);
        return out;
    };

    /* ---------- Picker ---------- */
    /**
     * Upload, drop, paste or a sample photo. Resolves { id, saveToItem } or null.
     * item: the saved item the line came from, to offer "use it for the saved item too".
     */
    I.pick = ({
        title = 'Add a picture',
        description = '',
        sampleLabel = 'Laser machine',
        item = null,
    } = {}) =>
        new Promise((resolve) => {
            let done = false;
            const finish = (v) => {
                if (!done) {
                    done = true;
                    resolve(v);
                }
            };
            let onPaste = () => {};
            QF.modal({
                title,
                description:
                    description ||
                    'PNG, JPG or WebP, up to 5 MB. Large photos are made smaller for you.',
                body: `<div class="design-drop" id="pk-drop">
                    <span class="design-drop-icon">${QF.icon('image')}</span>
                    <b class="strong">Drop a picture here</b>
                    <span class="small muted">or paste one with Ctrl+V</span>
                    <div class="row" style="justify-content:center"><label class="btn btn-primary btn-sm" for="pk-file">${QF.icon('upload')} Choose picture</label><button type="button" class="btn btn-ghost btn-sm" data-sample>Use a sample photo</button></div>
                    <input type="file" id="pk-file" class="sr-only" accept="image/png,image/jpeg,image/webp">
                </div>
                ${item ? `<label class="check mt-3"><input type="checkbox" id="pk-item"> Also use it as the photo of the saved item “${esc(item.isTemplate ? item.templateLabel : item.name)}”</label>` : ''}
                <p class="hint mt-2" id="pk-msg" aria-live="polite"></p>`,
                footer: '<button class="btn btn-outline" data-close>Cancel</button>',
                onClose: () => {
                    document.removeEventListener('paste', onPaste);
                    finish(null);
                },
                onMount: (el, m) => {
                    const msg = el.querySelector('#pk-msg');
                    const drop = el.querySelector('#pk-drop');
                    const saveToItem = () =>
                        !!(
                            el.querySelector('#pk-item') &&
                            el.querySelector('#pk-item').checked
                        );
                    const take = async (file) => {
                        msg.textContent = 'Reading the picture…';
                        try {
                            const id = await I.fromFile(file);
                            const keep = saveToItem();
                            finish({ id, saveToItem: keep });
                            m.close();
                        } catch (e) {
                            msg.textContent = '';
                            QF.toast(e.message, 'error');
                        }
                    };
                    el.querySelector('#pk-file').addEventListener(
                        'change',
                        (e) => {
                            if (e.target.files[0]) take(e.target.files[0]);
                        },
                    );
                    el.querySelector('[data-sample]').addEventListener(
                        'click',
                        () => {
                            try {
                                const id = I.sample(sampleLabel);
                                finish({ id, saveToItem: saveToItem() });
                                m.close();
                            } catch (e) {
                                QF.toast(e.message, 'error');
                            }
                        },
                    );
                    drop.addEventListener('dragover', (e) => {
                        e.preventDefault();
                        drop.classList.add('over');
                    });
                    drop.addEventListener('dragleave', (e) => {
                        if (!drop.contains(e.relatedTarget))
                            drop.classList.remove('over');
                    });
                    drop.addEventListener('drop', (e) => {
                        e.preventDefault();
                        drop.classList.remove('over');
                        if (e.dataTransfer.files[0])
                            take(e.dataTransfer.files[0]);
                    });
                    onPaste = (e) => {
                        const f = Array.from(
                            (e.clipboardData && e.clipboardData.files) || [],
                        ).find((x) => I.TYPES.includes(x.type));
                        if (f) {
                            e.preventDefault();
                            take(f);
                        }
                    };
                    document.addEventListener('paste', onPaste);
                },
            });
        });
})(window.QF);
