/**
 * Items-library lines on a quotation (add item.md section 6.3, 7).
 *
 * A main item line can carry sub-lines: included supply (no price, never in
 * the total) and optional extras (only chosen ones are priced lines). The
 * server stores them as rows right after their main line, linked by
 * parent id; the form's live preview uses text keys instead.
 *
 * The dompdf template (resources/views/pdf/quotation.blade.php) follows the
 * same rules; keep it in step when this changes.
 */

export type LineRole = 'main' | 'included' | 'optional';

export type LineSpecRow = {
    section: string | null;
    name: string;
    value: string | null;
    unit: string | null;
    is_key?: boolean;
    is_printed?: boolean;
};

export type ItemLineInfo = {
    /** Saved line id, or the preview's text key. */
    id?: number | string;
    parent_id?: number | string | null;
    line_role?: LineRole;
    is_chosen?: boolean;
    spec_rows?: LineSpecRow[] | null;
    /** The library item's category, for the comparison table (A12). */
    item_category?: string | null;
    /** Datasheet pages printed after the quotation, when ticked (A14). */
    attach_datasheet?: boolean;
    datasheet_urls?: string[];
    name: string;
    quantity: number;
    unit: string | null;
};

export type ComparisonTable<T extends ItemLineInfo> = {
    category: string;
    lines: T[];
    rows: { name: string; values: (string | null)[]; differs: boolean }[];
};

/**
 * Main lines of one category side by side (A12), when the quotation asks for
 * it and two or more lines share the category. Parameters run down, models
 * across; rows whose values differ are marked. Quotation::comparisons() in
 * PHP follows the same rules.
 */
export function comparisonTables<T extends ItemLineInfo>(
    items: T[],
): ComparisonTable<T>[] {
    const byCategory = new Map<string, T[]>();

    for (const item of items) {
        if ((item.line_role ?? 'main') === 'main' && item.item_category) {
            const list = byCategory.get(item.item_category) ?? [];
            list.push(item);
            byCategory.set(item.item_category, list);
        }
    }

    const tables: ComparisonTable<T>[] = [];

    for (const [category, lines] of byCategory) {
        if (lines.length < 2) {
            continue;
        }

        const names = new Map<string, string>();
        const values = new Map<string, Map<number, string | null>>();
        lines.forEach((line, position) => {
            for (const spec of line.spec_rows ?? []) {
                if (spec.is_printed === false) {
                    continue;
                }

                const key = spec.name.toLowerCase();
                if (!names.has(key)) {
                    names.set(key, spec.name);
                }
                const perLine =
                    values.get(key) ?? new Map<number, string | null>();
                // A unit without a value is no value ("—"), as in the spec table.
                const value = (spec.value ?? '').trim();
                perLine.set(
                    position,
                    value === '' ? null : `${value} ${spec.unit ?? ''}`.trim(),
                );
                values.set(key, perLine);
            }
        });

        const rows = [...names].map(([key, name]) => {
            const row = lines.map(
                (_, position) => values.get(key)?.get(position) ?? null,
            );

            return {
                name,
                values: row,
                differs:
                    new Set(row.map((value) => (value ?? '').toLowerCase()))
                        .size > 1,
            };
        });

        tables.push({ category, lines, rows });
    }

    return tables;
}

export type ArrangedRow<T extends ItemLineInfo> = {
    item: T;
    /** "1.1" for a chosen extra under main line 1; null for a main line. */
    subNumber: string | null;
    /** Position of the main line among the top-level lines, from 1. */
    number: number;
    included: T[];
};

/**
 * The printed rows: main lines and chosen extras, each main line with its
 * included supply; and the extras nobody chose, for the optional section.
 */
export function arrangeLines<T extends ItemLineInfo>(
    items: T[],
): {
    rows: ArrangedRow<T>[];
    unchosen: { main: T; number: number; extras: T[] }[];
    specs: { main: T; number: number; rows: LineSpecRow[] }[];
} {
    const children = new Map<number | string, T[]>();

    for (const item of items) {
        if (item.parent_id != null && (item.line_role ?? 'main') !== 'main') {
            const list = children.get(item.parent_id) ?? [];
            list.push(item);
            children.set(item.parent_id, list);
        }
    }

    const rows: ArrangedRow<T>[] = [];
    const unchosen: { main: T; number: number; extras: T[] }[] = [];
    const specs: { main: T; number: number; rows: LineSpecRow[] }[] = [];
    let number = 0;

    for (const item of items) {
        if ((item.line_role ?? 'main') !== 'main') {
            continue;
        }

        number += 1;
        const subs = item.id == null ? [] : (children.get(item.id) ?? []);
        const included = subs.filter((sub) => sub.line_role === 'included');
        const chosen = subs.filter(
            (sub) => sub.line_role === 'optional' && sub.is_chosen !== false,
        );
        const notChosen = subs.filter(
            (sub) => sub.line_role === 'optional' && sub.is_chosen === false,
        );

        rows.push({ item, subNumber: null, number, included });
        chosen.forEach((sub, index) =>
            rows.push({
                item: sub,
                subNumber: `${number}.${index + 1}`,
                number,
                included: [],
            }),
        );

        if (notChosen.length > 0) {
            unchosen.push({ main: item, number, extras: notChosen });
        }

        // Carry sections down first, so hiding a section's first row keeps
        // the heading on the rows after it.
        let section: string | null = null;
        const printed = (item.spec_rows ?? [])
            .map((row) => {
                section = (row.section ?? '').trim() || section;

                return { ...row, section };
            })
            .filter((row) => row.is_printed !== false);

        if (printed.length > 0) {
            specs.push({ main: item, number, rows: printed });
        }
    }

    return { rows, unchosen, specs };
}

/** "3 kW · Raycus": key specs with a value, in order. */
export function keySpecsText(rows: LineSpecRow[] | null | undefined): string {
    return (rows ?? [])
        .filter(
            (row) =>
                row.is_key &&
                row.is_printed !== false &&
                (row.value ?? '').trim() !== '',
        )
        .map((row) => `${row.value}${row.unit ? ` ${row.unit}` : ''}`.trim())
        .join(' · ');
}

/** "Included: Water chiller (2), Software licence (1)". */
export function includedText(included: ItemLineInfo[]): string {
    return included
        .map(
            (sub) =>
                `${sub.name} (${sub.quantity}${sub.unit ? ` ${sub.unit}` : ''})`,
        )
        .join(', ');
}

/**
 * Spec rows with the section carried down: a blank section continues the one
 * above, and a new section starts a shaded heading row.
 */
export function specTableRows(
    rows: LineSpecRow[],
): ({ heading: string } | { row: LineSpecRow })[] {
    const out: ({ heading: string } | { row: LineSpecRow })[] = [];
    let current = '';

    for (const row of rows) {
        const section = (row.section ?? '').trim();

        if (section !== '' && section !== current) {
            current = section;
            out.push({ heading: section });
        }

        out.push({ row });
    }

    return out;
}
