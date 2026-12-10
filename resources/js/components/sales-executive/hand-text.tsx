import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

/**
 * Edit manually (E4) under decision D-K: what is typed on the page is kept
 * as plain text runs with only bold, italic and underline marks. React
 * escapes every run, so no HTML from the editor is ever shown or stored.
 *
 * A spot on the page is named by a key ("t.grand", "r3.qty"...). The same
 * keys are used by the PDF (App\Support\HandEdits), so a typed page looks the
 * same in print, the public link and the PDF.
 */
export type HandRun = { t: string; b?: boolean; i?: boolean; u?: boolean };

export type HandEdits = {
    text: Record<string, HandRun[]>;
    /** Item rows ("r{n}") taken off the page. */
    hide: string[];
    /** Empty rows typed in after a row: { "r3": 2 }. */
    add: Record<string, number>;
};

/** Short names of the item table columns, for the keys of added rows. */
export const HAND_COLUMN: Record<string, string> = {
    item: 'name',
    description: 'desc',
    qty: 'qty',
    unit_price: 'price',
    discount: 'disc',
    tax: 'tax',
    amount: 'amount',
};

export const EMPTY_HAND: HandEdits = { text: {}, hide: [], add: {} };

type HandState = { edits: HandEdits | null; editing: boolean };

export const HandContext = createContext<HandState>({
    edits: null,
    editing: false,
});

/** "Edited by hand" next to a status, in lists and on the quotation page. */
export function HandEditedChip({ className = '' }: { className?: string }) {
    return (
        <span
            className={`ml-1.5 inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-amber-800 ring-1 ring-amber-200 ${className}`}
            title="Typed on the page by hand: totals typed are not recalculated"
        >
            Edited by hand
        </span>
    );
}

export function HandRuns({ runs }: { runs: HandRun[] }) {
    return (
        <>
            {runs.map((run, index) => {
                let node: ReactNode = run.t;

                if (run.u) {
                    node = <u>{node}</u>;
                }
                if (run.i) {
                    node = <em>{node}</em>;
                }
                if (run.b) {
                    node = <strong>{node}</strong>;
                }

                return <span key={index}>{node}</span>;
            })}
        </>
    );
}

/**
 * A spot that can be typed on. Shows the typed runs when there are any, the
 * generated text otherwise; while editing it is a contentEditable span.
 */
export function HandText({
    k,
    children,
    blank = false,
}: {
    k: string;
    children?: ReactNode;
    /** An added row's empty cell: wide enough to click into. */
    blank?: boolean;
}) {
    const { edits, editing } = useContext(HandContext);
    const runs = edits?.text[k];
    const content = runs ? <HandRuns runs={runs} /> : children;

    if (editing) {
        return (
            <span
                data-hand={k}
                contentEditable
                suppressContentEditableWarning
                spellCheck={false}
                className={`rounded-[2px] whitespace-pre-line outline-1 outline-offset-1 outline-sky-300 outline-dashed hover:bg-sky-50 focus:bg-sky-50 focus:outline-sky-600 ${blank ? 'inline-block min-w-[3em]' : ''}`}
            >
                {content}
            </span>
        );
    }

    if (!runs) {
        return <>{children}</>;
    }

    return (
        <span className="whitespace-pre-line">
            <HandRuns runs={runs} />
        </span>
    );
}

/** True when a row was taken off the page by hand. */
export function useHandRow(row: string): { hidden: boolean; added: number } {
    const { edits } = useContext(HandContext);

    return {
        hidden: edits?.hide.includes(row) ?? false,
        added: edits?.add[row] ?? 0,
    };
}

export function useHandEditing(): boolean {
    return useContext(HandContext).editing;
}

/**
 * Reads a typed spot back as runs. Only text and the three marks survive:
 * <b>/<strong>, <i>/<em>, <u>, or the same set through font-weight,
 * font-style and text-decoration. Line breaks come from <br> and blocks.
 */
export function readRuns(root: HTMLElement): HandRun[] {
    const runs: HandRun[] = [];
    const push = (text: string, marks: Omit<HandRun, 't'>) => {
        if (text === '') {
            return;
        }

        const last = runs[runs.length - 1];

        if (
            last &&
            !!last.b === !!marks.b &&
            !!last.i === !!marks.i &&
            !!last.u === !!marks.u
        ) {
            last.t += text;

            return;
        }

        runs.push({
            t: text,
            ...(marks.b ? { b: true } : {}),
            ...(marks.i ? { i: true } : {}),
            ...(marks.u ? { u: true } : {}),
        });
    };

    const walk = (node: Node, marks: Omit<HandRun, 't'>) => {
        if (node.nodeType === Node.TEXT_NODE) {
            push(node.textContent ?? '', marks);

            return;
        }

        if (!(node instanceof HTMLElement)) {
            return;
        }

        const tag = node.tagName;

        if (tag === 'BR') {
            push('\n', marks);

            return;
        }

        const style = node.style;
        const next = {
            b:
                marks.b ||
                tag === 'B' ||
                tag === 'STRONG' ||
                Number(style.fontWeight) >= 600 ||
                style.fontWeight === 'bold',
            i:
                marks.i ||
                tag === 'I' ||
                tag === 'EM' ||
                style.fontStyle === 'italic',
            u:
                marks.u ||
                tag === 'U' ||
                style.textDecoration.includes('underline'),
        };
        const block = tag === 'DIV' || tag === 'P';

        if (
            block &&
            runs.length > 0 &&
            !runs[runs.length - 1].t.endsWith('\n')
        ) {
            push('\n', marks);
        }

        node.childNodes.forEach((child) => walk(child, next));
    };

    root.childNodes.forEach((child) => walk(child, {}));

    // Typing often leaves a trailing line break; drop it.
    const last = runs[runs.length - 1];

    if (last) {
        last.t = last.t.replace(/\n+$/, '');

        if (last.t === '') {
            runs.pop();
        }
    }

    return runs.map((run) => ({ ...run, t: run.t.replace(/ /g, ' ') }));
}

export function plainOf(runs: HandRun[] | undefined): string {
    return (runs ?? []).map((run) => run.t).join('');
}

/** A typed amount as a number: digits, one point and a minus sign only. */
export function amountOf(text: string): number | null {
    const cleaned = text.replace(/[^0-9.-]/g, '');

    if (cleaned === '' || cleaned === '-' || cleaned === '.') {
        return null;
    }

    const value = Number(cleaned);

    return Number.isFinite(value) ? value : null;
}
