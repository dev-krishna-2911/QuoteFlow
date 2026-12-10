/*
 * Edit manually: the salesman types straight on the quotation page, anything at
 * all, totals included. The page looks exactly as it prints. What is typed is
 * kept with the quotation (q.manual) and replaces the generated page everywhere.
 *
 *  - Normal layout: the whole page is editable; kept as the page's HTML.
 *  - Your own format (PDF/image background): the writing area of every page is
 *    editable; kept as the page before it is split, so it re-flows on save.
 *  - Word layout: each line of the Word body is editable; kept as text per
 *    paragraph and written back into the filled Word file (word.js).
 */
(function (QF) {
    'use strict';
    const S = QF.S;
    const esc = QF.esc;
    const H = {};
    QF.HandEdit = H;

    /** Hand-typed HTML is shown to customers too: keep it to plain page markup. */
    const BAD_TAGS =
        'script,style,iframe,object,embed,link,meta,base,form,input,button,textarea,select,frame,frameset,svg';
    const sanitize = (root) => {
        root.querySelectorAll(BAD_TAGS).forEach((n) => n.remove());
        [root].concat(Array.from(root.querySelectorAll('*'))).forEach((el) => {
            Array.from(el.attributes).forEach((a) => {
                const name = a.name.toLowerCase();
                if (
                    name.startsWith('on') ||
                    name === 'contenteditable' ||
                    name === 'spellcheck'
                )
                    el.removeAttribute(a.name);
                else if (
                    (name === 'href' || name === 'src') &&
                    /^\s*(javascript|vbscript):/i.test(a.value)
                )
                    el.removeAttribute(a.name);
            });
        });
        return root;
    };
    H.sanitize = sanitize;

    /** The page before it is split into A4 pages, rebuilt from the edited pages. */
    const unsplit = (live) => {
        const el = live.cloneNode(true); // work on a copy: the pages on screen stay as they are
        const root = el.cloneNode(false);
        ['data-paged', 'data-page-count', 'data-missing'].forEach((a) =>
            root.removeAttribute(a),
        );
        root.style.removeProperty('--z');
        const flow = document.createElement('div');
        flow.className = 'dflow';
        let prev = null;
        el.querySelectorAll('.darea').forEach((area) => {
            Array.from(area.childNodes).forEach((n) => {
                if (n.nodeType === 3) {
                    if (!n.textContent.trim()) return;
                    const d = document.createElement('div');
                    d.textContent = n.textContent;
                    n = d;
                }
                if (n.nodeType !== 1) return;
                // A table or terms block that went on to the next page is one block again.
                if (prev && n.dataset.bi && prev.dataset.bi === n.dataset.bi) {
                    if (n.tagName === 'TABLE') {
                        const body =
                            prev.tBodies[0] ||
                            prev.appendChild(document.createElement('tbody'));
                        Array.from(n.tBodies).forEach((b) =>
                            Array.from(b.rows).forEach((r) =>
                                body.appendChild(r),
                            ),
                        );
                    } else {
                        Array.from(n.childNodes).forEach((c) =>
                            prev.appendChild(c),
                        );
                    }
                    return;
                }
                flow.appendChild(n);
                prev = n;
            });
        });
        root.appendChild(flow);
        return root;
    };

    const KIND_NOTE = {
        html: 'Click any text and type. Use the buttons above for bold, or to add or remove a table row.',
        designed:
            'Type inside the writing area of each page. Pages are split again when you save.',
        word: 'Click any line and type. Lines that are greyed out come from your Word file’s header or footer.',
    };

    /**
     * Opens the editor. onSave(manual | null) gets what to keep (null: nothing typed differs).
     * onDrop() is offered when the quotation already has hand edits.
     */
    H.open = (q, { onSave, onDrop }) => {
        const doc = QF.buildDocument(q);
        if (!doc.layout) {
            QF.toast('Choose a layout first.', 'error');
            return;
        }
        const kind = QF.manualKind(doc.layout);
        const had = !!QF.manualOf(doc);
        const rich = kind !== 'word';
        const tool = (act, icon, label, extra = '') =>
            `<button type="button" class="btn btn-ghost btn-sm" data-he="${act}" title="${esc(label)}" ${extra}>${icon ? QF.icon(icon) : ''}${icon ? '' : label}</button>`;
        const body = `
            <div class="he-tools" role="toolbar" aria-label="Edit tools">
                ${tool('undo', 'undo', 'Undo')}${tool('redo', 'redo', 'Redo')}
                ${
                    rich
                        ? `<span class="he-sep"></span>
                    <button type="button" class="btn btn-ghost btn-sm he-fmt" data-he="bold" title="Bold (Ctrl+B)"><b>B</b></button>
                    <button type="button" class="btn btn-ghost btn-sm he-fmt" data-he="italic" title="Italic (Ctrl+I)"><i>I</i></button>
                    <button type="button" class="btn btn-ghost btn-sm he-fmt" data-he="underline" title="Underline (Ctrl+U)"><u>U</u></button>
                    <span class="he-sep"></span>
                    <button type="button" class="btn btn-ghost btn-sm" data-he="row-add" title="Add a row below the one you are in">${QF.icon('plus')} Row</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-he="row-del" title="Remove the row you are in">${QF.icon('trash')} Row</button>`
                        : ''
                }
                <span class="he-hint small muted">${esc(KIND_NOTE[kind])}</span>
            </div>
            <div class="he-stage" id="he-stage"><div class="he-page ${kind}" id="he-page"><div class="wd-note">Preparing the page…</div></div></div>`;
        const footer = `
            <p class="small muted he-foot-note">${QF.icon('alert')} Totals you type are not recalculated. The manager sees “Edited by hand” when approving.</p>
            ${had && onDrop ? `<button type="button" class="btn btn-ghost" data-he="drop" style="color:var(--red-600)">${QF.icon('refresh')} Undo all hand edits</button>` : ''}
            <button type="button" class="btn btn-outline" data-he="cancel">Cancel</button>
            <button type="button" class="btn btn-primary" data-he="save" disabled>${QF.icon('check')} Save hand edits</button>`;

        let collect = null; // () => manual payload
        let cleanup = () => {};
        let initial = '';
        let ready = false;
        const changed = () =>
            ready && collect && JSON.stringify(collect()) !== initial;

        const m = QF.modal({
            title: 'Edit manually',
            description: `${esc(S.displayNumber(q))} · ${esc(doc.layout.title)}. The page looks exactly as it prints.`,
            size: 'full hand-edit',
            onClose: () => cleanup(),
            body,
            footer,
            onMount: (el, handle) => {
                const stage = el.querySelector('#he-page');
                const saveBtn = el.querySelector('[data-he="save"]');

                // Clicking outside or pressing Escape must not throw typing away.
                const ask = async () => {
                    if (!changed()) {
                        handle.close();
                        return;
                    }
                    const ok = await QF.confirm({
                        title: 'Leave without saving?',
                        message: 'What you typed on the page will be lost.',
                        confirmText: 'Leave',
                        danger: true,
                    });
                    if (ok) handle.close();
                };
                el.addEventListener(
                    'mousedown',
                    (e) => {
                        if (e.target === el) {
                            e.stopImmediatePropagation();
                        }
                    },
                    true,
                );
                const onEsc = (e) => {
                    const all = document.querySelectorAll('.overlay');
                    if (e.key !== 'Escape' || all[all.length - 1] !== el)
                        return;
                    e.stopImmediatePropagation();
                    ask();
                };
                window.addEventListener('keydown', onEsc, true);
                cleanup = () =>
                    window.removeEventListener('keydown', onEsc, true);
                el.querySelector('[data-close]').addEventListener(
                    'click',
                    (e) => {
                        if (changed()) {
                            e.stopImmediatePropagation();
                            ask();
                        }
                    },
                    true,
                );

                const editable = () =>
                    Array.from(
                        stage.querySelectorAll('[contenteditable="true"]'),
                    );
                const mark = (n) => {
                    n.contentEditable = 'true';
                    n.spellcheck = true;
                };

                const start = async () => {
                    if (kind === 'word') {
                        const view = await QF.Word.handEdit(doc);
                        const wrap = document.createElement('div');
                        wrap.className = 'qdoc worddoc';
                        wrap.dataset.wdone = '1'; // not the live-preview painter's job
                        while (view.box.firstChild)
                            wrap.appendChild(view.box.firstChild);
                        stage.innerHTML = '';
                        stage.appendChild(wrap);
                        wrap.querySelectorAll('[data-wp]').forEach(mark);
                        if (!view.editable)
                            stage.insertAdjacentHTML(
                                'afterbegin',
                                `<div class="alert warn" style="margin-bottom:12px">${QF.icon('alert')}<div>No line of this Word file could be matched for typing. Edit the Word file itself, or use the form.</div></div>`,
                            );
                        collect = () => ({ kind, edits: view.collect(stage) });
                    } else if (kind === 'designed') {
                        const tmp = document.createElement('div');
                        tmp.innerHTML = QF.renderDocument(doc);
                        const root = tmp.firstElementChild;
                        const flow = root.querySelector('.dflow');
                        if (flow)
                            Array.from(flow.children).forEach((b, i) => {
                                b.dataset.bi = String(i);
                            });
                        root.dataset.paged = '1'; // split here, not by the page watcher
                        stage.innerHTML = '';
                        stage.appendChild(root);
                        QF.Design.paginate(root);
                        root.__src = undefined; // a font re-pour must not undo typing
                        root.querySelectorAll('.darea').forEach(mark);
                        collect = () => ({
                            kind,
                            html: sanitize(unsplit(root)).outerHTML,
                        });
                    } else {
                        stage.innerHTML = QF.renderDocument(doc);
                        const root = stage.querySelector('.qdoc');
                        root.querySelectorAll('.watermark').forEach((w) =>
                            w.remove(),
                        );
                        mark(root);
                        collect = () => {
                            const c = root.cloneNode(true);
                            return { kind, html: sanitize(c).outerHTML };
                        };
                    }
                    initial = JSON.stringify(collect());
                    ready = true;
                    const first = editable()[0];
                    if (first) first.focus();
                };
                start().catch((e) => {
                    stage.innerHTML = `<div class="wd-note error">${esc(e.message || 'The page could not be opened for editing.')}</div>`;
                });

                const refresh = () => {
                    saveBtn.disabled = !changed();
                };
                stage.addEventListener('input', refresh);

                // Paste as plain words, so nothing foreign comes in with them.
                stage.addEventListener('paste', (e) => {
                    if (!e.target.closest('[contenteditable="true"]')) return;
                    e.preventDefault();
                    let text =
                        (e.clipboardData || window.clipboardData).getData(
                            'text/plain',
                        ) || '';
                    if (!rich) text = text.replace(/\s*\n\s*/g, ' ');
                    document.execCommand('insertText', false, text);
                });
                // A Word line stays one line (new paragraphs cannot go back into the Word file).
                stage.addEventListener('keydown', (e) => {
                    if (!rich && e.key === 'Enter') {
                        e.preventDefault();
                        return;
                    }
                });

                const rowAt = () => {
                    const sel = window.getSelection();
                    if (!sel || !sel.anchorNode) return null;
                    const node =
                        sel.anchorNode.nodeType === 1
                            ? sel.anchorNode
                            : sel.anchorNode.parentElement;
                    const tr = node && node.closest('tr');
                    return tr &&
                        stage.contains(tr) &&
                        tr.parentElement.tagName !== 'THEAD' &&
                        tr.closest('[contenteditable="true"]')
                        ? tr
                        : null;
                };
                const caretInto = (cell) => {
                    const r = document.createRange();
                    r.selectNodeContents(cell);
                    r.collapse(true);
                    const sel = window.getSelection();
                    sel.removeAllRanges();
                    sel.addRange(r);
                };
                const tools = {
                    undo: () => document.execCommand('undo'),
                    redo: () => document.execCommand('redo'),
                    bold: () => document.execCommand('bold'),
                    italic: () => document.execCommand('italic'),
                    underline: () => document.execCommand('underline'),
                    'row-add': () => {
                        const tr = rowAt();
                        if (!tr) {
                            QF.toast(
                                'Click inside a table row first, then add a row.',
                                'info',
                            );
                            return;
                        }
                        const copy = tr.cloneNode(true);
                        Array.from(copy.cells).forEach((td) => {
                            td.innerHTML = '<br>';
                        });
                        tr.after(copy);
                        caretInto(copy.cells[0]);
                    },
                    'row-del': () => {
                        const tr = rowAt();
                        if (!tr) {
                            QF.toast(
                                'Click inside the table row to remove first.',
                                'info',
                            );
                            return;
                        }
                        const next =
                            tr.nextElementSibling || tr.previousElementSibling;
                        tr.remove();
                        if (next && next.cells && next.cells[0])
                            caretInto(next.cells[0]);
                    },
                    cancel: ask,
                    drop: async () => {
                        const ok = await QF.confirm({
                            title: 'Undo all hand edits?',
                            message:
                                'The page goes back to what the form makes, and the form can be edited again.',
                            confirmText: 'Undo hand edits',
                            danger: true,
                        });
                        if (!ok) return;
                        handle.close();
                        onDrop();
                    },
                    save: () => {
                        if (!collect) return;
                        const out = collect();
                        const empty =
                            out.kind === 'word'
                                ? !Object.keys(out.edits).length
                                : false;
                        handle.close();
                        onSave(
                            empty
                                ? null
                                : Object.assign(out, {
                                      sig: QF.manualSig(doc.layout),
                                      at: new Date().toISOString(),
                                      by: S.me().id,
                                  }),
                        );
                    },
                };
                // Keep the typing place when a tool button is pressed.
                el.querySelectorAll('.he-tools [data-he]').forEach((b) =>
                    b.addEventListener('mousedown', (e) => e.preventDefault()),
                );
                el.addEventListener('click', (e) => {
                    const b = e.target.closest('[data-he]');
                    if (!b || !tools[b.dataset.he]) return;
                    tools[b.dataset.he]();
                    refresh();
                });
            },
        });
        return m;
    };

    const style = document.createElement('style');
    style.textContent = `
        .modal.full { max-width: min(1180px, 96vw); }
        .hand-edit .modal-body { padding-top: 8px; }
        .he-tools { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 8px; margin-bottom: 12px; border: 1px solid var(--slate-200); border-radius: 12px; background: #fff; }
        .he-tools .he-fmt { min-width: 34px; justify-content: center; font-size: 15px; }
        .he-sep { width: 1px; height: 22px; background: var(--slate-200); margin: 0 4px; }
        .he-hint { margin-left: auto; padding: 0 6px; max-width: 520px; }
        .he-stage { border: 1px solid var(--slate-200); border-radius: 12px; background: var(--slate-100); padding: 24px; overflow-x: auto; }
        .he-page { margin: 0 auto; max-width: 860px; }
        .he-page.designed { max-width: 840px; }
        .he-page.word { max-width: none; width: max-content; min-width: 100%; }
        .he-page [contenteditable="true"] { outline: none; caret-color: var(--blue-600); }
        .he-page .qdoc[contenteditable="true"]:focus-within { box-shadow: 0 0 0 2px var(--blue-300); }
        .he-page .darea[contenteditable="true"] { overflow: visible; box-shadow: inset 0 0 0 1px rgba(37,99,235,.35); }
        .he-page .darea[contenteditable="true"]:focus-within { box-shadow: inset 0 0 0 2px var(--blue-500); }
        .he-page .worddoc section.docx > article p:not([data-wp]) { opacity: .55; }
        .he-page .worddoc header, .he-page .worddoc footer { opacity: .55; }
        .he-page .worddoc [data-wp]:hover { background: rgba(37,99,235,.07); }
        .he-page .worddoc [data-wp]:focus { background: rgba(37,99,235,.1); box-shadow: 0 0 0 1px var(--blue-300); }
        .he-page .worddoc .docx-wrapper { background: none; padding: 0; }
        .hand-edit .modal-foot { align-items: center; }
        .he-foot-note { margin-right: auto; display: flex; align-items: center; gap: 6px; }
        .he-foot-note svg { width: 16px; height: 16px; color: var(--amber-600); flex-shrink: 0; }
        @media (max-width: 760px) { .he-stage { padding: 10px; } .he-hint { margin-left: 0; } }`;
    document.head.appendChild(style);
})(window.QF);
