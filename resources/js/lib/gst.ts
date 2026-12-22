/**
 * How the GST of a quotation is shown. The same rules as the PHP side
 * (Quotation::gstLines() and friends): only the display changes, never the
 * tax amount.
 *
 * - null: one "Tax" line, as before
 * - 'intra': CGST + SGST, half each (same state)
 * - 'inter': IGST, the whole rate (another state)
 */
export type GstSplit = 'intra' | 'inter' | null;

export type GstLine = { key: string; label: string; amount: number };

const round2 = (value: number): number =>
    Math.round((value + Number.EPSILON) * 100) / 100;

/** One tax amount as CGST and SGST: half each, the odd paisa on SGST. */
export function splitTax(tax: number): [number, number] {
    const cgst = round2(tax / 2);

    return [cgst, round2(tax - cgst)];
}

/** A line's taxable value and tax, as the server stores them. */
export function lineTax(line: {
    unit_price: number;
    quantity: number;
    discount_percent: number;
    tax_rate: number;
    line_total: number;
    line_tax?: number;
}): { taxable: number; tax: number } {
    const subtotal = round2(line.unit_price * line.quantity);
    const taxable = round2(
        subtotal - round2(subtotal * (line.discount_percent / 100)),
    );

    // Included supply and extras not chosen carry no amount.
    if (line.line_total === 0 && !line.line_tax) {
        return { taxable: 0, tax: 0 };
    }

    return {
        taxable,
        tax: line.line_tax ?? round2(taxable * (line.tax_rate / 100)),
    };
}

export type GstSummaryRow = {
    rate: number;
    taxable: number;
    tax: number;
    cgst: number;
    sgst: number;
};

/**
 * The GST summary at the end, per rate. CGST and SGST add up each line's own
 * split, as the line columns show. The same as Quotation::gstSummary().
 */
export function gstSummary(
    split: GstSplit | undefined,
    lines: { rate: number; taxable: number; tax: number }[],
): GstSummaryRow[] {
    if (!split) {
        return [];
    }

    const rows = new Map<string, GstSummaryRow>();

    for (const line of lines) {
        if (line.taxable === 0 && line.tax === 0) {
            continue;
        }

        const key = line.rate.toFixed(2);
        const [cgst, sgst] = splitTax(line.tax);
        const row = rows.get(key) ?? {
            rate: round2(line.rate),
            taxable: 0,
            tax: 0,
            cgst: 0,
            sgst: 0,
        };
        rows.set(key, {
            rate: row.rate,
            taxable: round2(row.taxable + line.taxable),
            tax: round2(row.tax + line.tax),
            cgst: round2(row.cgst + cgst),
            sgst: round2(row.sgst + sgst),
        });
    }

    return [...rows.values()].sort((a, b) => a.rate - b.rate);
}

/**
 * The totals' tax lines; empty when the tax is shown as one line. With the
 * summary, CGST is the sum of the lines' own split, as on the PDF.
 */
export function gstLines(
    split: GstSplit | undefined,
    taxTotal: number,
    summary: GstSummaryRow[] = [],
): GstLine[] {
    const tax = round2(taxTotal);

    if (split === 'intra') {
        const summed = summary.reduce((sum, row) => sum + row.tax, 0);
        const cgst =
            summary.length > 0 && Math.abs(summed - tax) < 0.005
                ? round2(summary.reduce((sum, row) => sum + row.cgst, 0))
                : splitTax(tax)[0];

        return [
            { key: 't.cgst', label: 'CGST', amount: cgst },
            // The odd paisa goes on SGST, so the two add up to the tax exactly.
            { key: 't.sgst', label: 'SGST', amount: round2(tax - cgst) },
        ];
    }

    if (split === 'inter') {
        return [{ key: 't.igst', label: 'IGST', amount: tax }];
    }

    return [];
}

export function gstHeading(split: GstSplit | undefined): string {
    if (split === 'intra') {
        return 'CGST + SGST';
    }

    return split === 'inter' ? 'IGST' : 'Tax';
}

/** One line's rate as shown in the tax column. */
export function gstRateText(split: GstSplit | undefined, rate: number): string {
    if (split === 'intra') {
        const half = (rate / 2).toFixed(2);

        return `${half}% + ${half}%`;
    }

    return `${rate.toFixed(2)}%`;
}

/** The hint under a GST % field: how this one rate is charged. */
export function gstHint(rate: number): string | null {
    if (!Number.isFinite(rate) || rate <= 0) {
        return null;
    }

    const half = +(rate / 2).toFixed(2);

    return `= CGST ${half}% + SGST ${half}% in the same state, or IGST ${+rate.toFixed(2)}% to another state`;
}

/** A short "CGST 9% + SGST 9% · IGST 18%" for lists; "No GST" at 0. */
export function gstSplitText(rate: number): string {
    if (!Number.isFinite(rate) || rate <= 0) {
        return 'No GST';
    }

    const half = +(rate / 2).toFixed(2);

    return `CGST ${half}% + SGST ${half}% · IGST ${+rate.toFixed(2)}%`;
}

/** An Indian state with its GST code ("24"), as the server sends it. */
export type StateOption = { code: string; name: string; aliases?: string[] };

const stateKey = (value: string) =>
    value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

/** The GST state code of a GSTIN: its first two digits. */
export function gstinStateCode(
    gstin: string | null | undefined,
    states: StateOption[],
): string | null {
    const match = (gstin ?? '').trim().match(/^(\d{2})[A-Z0-9]{13}$/i);

    return match && states.some((state) => state.code === match[1])
        ? match[1]
        : null;
}

/**
 * A state's code from its name, its code or another spelling ("GJ",
 * "Orissa"); null when unknown. The same rule as IndianStates::code().
 */
export function stateCode(
    state: string | null | undefined,
    states: StateOption[],
): string | null {
    const key = stateKey(state ?? '');

    if (key === '') {
        return null;
    }

    if (/^\d{1,2}$/.test(key)) {
        const code = key.padStart(2, '0');

        return states.some((option) => option.code === code) ? code : null;
    }

    const joined = key.replace(/ /g, '');
    const found =
        states.find((option) => stateKey(option.name) === key) ??
        states.find((option) =>
            (option.aliases ?? []).some(
                (alias) => alias === key || alias === joined,
            ),
        );

    return found?.code ?? null;
}

const isIndia = (country: string | null | undefined) =>
    ['', 'india', 'in', 'ind', 'bharat'].includes(
        (country ?? '').trim().toLowerCase(),
    );

/**
 * CGST + SGST when the customer is in the company's state, IGST when the
 * customer is in another state or outside India; null when a state is not
 * known. The same rule as the server's IndianStates::split().
 */
export function autoGstSplit(
    companyState: string | null | undefined,
    customer:
        | {
              state?: string | null;
              tax_number?: string | null;
              country?: string | null;
          }
        | null
        | undefined,
    states: StateOption[],
): Exclude<GstSplit, null> | null {
    const ours = stateCode(companyState, states);

    if (!ours || !customer) {
        return null;
    }

    if (!isIndia(customer.country)) {
        return 'inter';
    }

    const theirs =
        stateCode(customer.state, states) ??
        gstinStateCode(customer.tax_number, states);

    if (!theirs) {
        return null;
    }

    return ours === theirs ? 'intra' : 'inter';
}
