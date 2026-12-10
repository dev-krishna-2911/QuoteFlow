// Customer requirement checklist (P3.12): what the customer asked for,
// read on the server into points, compared here with the quotation's lines
// so it follows every change. Never printed.

export type RequirementAsk = {
    /** The spec named ("Material"); null when only a number and unit were given. */
    name: string | null;
    number: number | null;
    unit: string | null;
    text: string | null;
    /** "up to", "max", "at least" were written next to it. */
    at_least: boolean;
    label: string;
};

export type RequirementPoint = {
    text: string;
    label: string;
    quantity: number;
    quantity_given: boolean;
    asks: RequirementAsk[];
    category: string | null;
    item: { id: number; name: string } | null;
    product: { id: number; name: string; sku: string | null } | null;
};

/** What POST /sales-executive/quotations/read-message returns. */
export type MessageReading = {
    phone: string | null;
    email: string | null;
    customer: {
        id: number;
        name: string;
        company: string | null;
        phone: string | null;
        email: string | null;
    } | null;
    points: RequirementPoint[];
};

export type RequirementSource = 'typed' | 'pasted' | 'file' | 'lead';

export type QuotationRequirement = {
    text: string | null;
    source: RequirementSource | null;
    points: RequirementPoint[];
};

/** The parts of a quotation line the checklist reads. */
export type RequirementLine = {
    name?: string | null;
    quantity: number | string;
    product_id?: number | '' | null;
    item_id?: number | null;
    item_category?: string | null;
    spec_rows?: {
        name: string;
        value: string | null;
        unit: string | null;
    }[];
};

export type RequirementResult = {
    point: RequirementPoint;
    /** Index of the line that answers it, or null when missing. */
    line: number | null;
    status: 'ok' | 'check' | 'missing';
    issues: string[];
    notes: string[];
};

export type RequirementCheck = {
    results: RequirementResult[];
    /** Lines nobody asked for. */
    extras: number[];
    done: number;
    total: number;
};

const norm = (value: string | null | undefined) =>
    String(value ?? '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

const firstNumber = (value: string | null | undefined): number | null => {
    const match = String(value ?? '')
        .replace(/,/g, '')
        .match(/-?\d+(?:\.\d+)?/);

    return match ? Number(match[0]) : null;
};

const unitOf = (value: string | null | undefined) => {
    const unit = norm(value);

    return unit === 'mtr' ? 'm' : unit === 'tons' ? 'ton' : unit;
};

/** "Max …", thickness, capacity and "up to" are limits: more is fine. */
export const atLeastSpec = (name: string) =>
    /^max|thickness|capacity|up to|upto/i.test(name.trim());

const words = (value: string) =>
    norm(value)
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(' ')
        .filter((word) => word.length >= 2);

const show = (value: number) =>
    String(Math.round(value * 100) / 100).replace(/\.0+$/, '');

function compareAsk(
    ask: RequirementAsk,
    line: RequirementLine,
    pointText: string,
): { issue?: string; note?: string } {
    const rows = (line.spec_rows ?? []).filter((row) => row.name.trim() !== '');

    if (ask.number !== null && ask.unit !== null) {
        let candidates = rows.filter(
            (row) =>
                firstNumber(row.value) !== null &&
                unitOf(row.unit) === ask.unit &&
                (ask.name === null || norm(row.name).includes(norm(ask.name))),
        );
        // "10 mm MS" prefers the row naming MS.
        const told = new Set(words(pointText));
        const named = candidates.filter((row) =>
            words(row.name).some((word) => told.has(word)),
        );

        if (named.length > 0) {
            candidates = named;
        }

        if (candidates.length === 0) {
            return { issue: `Asked ${ask.label}, not on the line` };
        }

        const asked = ask.number;
        const passes = (row: (typeof candidates)[number]) => {
            const have = firstNumber(row.value) ?? 0;

            return ask.at_least || atLeastSpec(row.name)
                ? have >= asked
                : Math.abs(have - asked) < 1e-9;
        };
        const hit = candidates.find(passes);

        if (hit) {
            const have = firstNumber(hit.value) ?? 0;

            return have > asked
                ? {
                      note: `${hit.name}: ${show(have)} ${hit.unit} covers the ${ask.label} asked`,
                  }
                : {};
        }

        const row = candidates[0];
        const limit = ask.at_least || atLeastSpec(row.name);

        return {
            issue: `${row.name}: asked ${ask.label}, quoted ${limit ? 'only ' : ''}${row.value} ${row.unit ?? ''}`.trim(),
        };
    }

    if (ask.text !== null) {
        const row = rows.find(
            (candidate) =>
                ask.name !== null && norm(candidate.name) === norm(ask.name),
        );

        if (!row || norm(row.value) === '') {
            return {
                issue: `${ask.name ?? 'Spec'}: asked ${ask.label}, not on the line`,
            };
        }

        return norm(row.value) === norm(ask.text)
            ? {}
            : {
                  issue: `${row.name}: asked ${ask.label}, quoted ${row.value}`,
              };
    }

    return {};
}

/**
 * Each point is ok (on the quotation), check (on it, but the quantity or a
 * spec differs) or missing. Lines nobody asked for are listed as extras.
 */
export function checkRequirement(
    points: RequirementPoint[],
    lines: RequirementLine[],
): RequirementCheck {
    const taken = new Set<number>();
    const free = (test: (line: RequirementLine) => boolean) =>
        lines.findIndex((line, index) => !taken.has(index) && test(line));

    const results = points.map((point): RequirementResult => {
        let index = -1;

        if (point.product) {
            index = free(
                (line) => Number(line.product_id) === point.product?.id,
            );
        }

        if (index < 0 && point.item) {
            index = free((line) => line.item_id === point.item?.id);
        }

        if (index < 0 && point.category) {
            index = free(
                (line) =>
                    norm(line.item_category) !== '' &&
                    norm(line.item_category) === norm(point.category),
            );
        }

        if (index < 0) {
            const label = norm(point.label);
            index = free((line) => {
                const name = norm(line.name);

                return (
                    name.length >= 4 &&
                    label.length >= 4 &&
                    (name === label ||
                        name.includes(label) ||
                        label.includes(name))
                );
            });
        }

        if (index < 0) {
            return {
                point,
                line: null,
                status: 'missing',
                issues: [],
                notes: [],
            };
        }

        taken.add(index);
        const line = lines[index];
        const issues: string[] = [];
        const notes: string[] = [];
        const quoted = Math.floor(Number(line.quantity) || 0);

        if (point.quantity_given && quoted !== point.quantity) {
            issues.push(`Qty: asked ${point.quantity}, quoted ${quoted}`);
        }

        // A catalog product's own name says what it is; specs are compared on item lines.
        if (!point.product) {
            for (const ask of point.asks) {
                const result = compareAsk(ask, line, point.text);

                if (result.issue) {
                    issues.push(result.issue);
                }

                if (result.note) {
                    notes.push(result.note);
                }
            }
        }

        return {
            point,
            line: index,
            status: issues.length > 0 ? 'check' : 'ok',
            issues,
            notes,
        };
    });

    return {
        results,
        extras: lines
            .map((_, index) => index)
            .filter((index) => !taken.has(index)),
        done: results.filter((result) => result.status === 'ok').length,
        total: results.length,
    };
}

export const REQUIREMENT_SOURCE_LABEL: Record<RequirementSource, string> = {
    typed: 'Typed',
    pasted: 'Pasted message',
    file: 'From the import file',
    lead: 'Lead',
};

export async function readCustomerMessage(
    text: string,
): Promise<MessageReading> {
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);
    const token = match ? decodeURIComponent(match[1]) : '';
    const response = await fetch('/sales-executive/quotations/read-message', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-XSRF-TOKEN': token,
        },
        body: JSON.stringify({ text }),
    });

    if (response.status === 422) {
        throw new Error('The message can be at most 4,000 characters.');
    }

    if (!response.ok) {
        throw new Error('The message could not be read. Try again.');
    }

    return (await response.json()) as MessageReading;
}
