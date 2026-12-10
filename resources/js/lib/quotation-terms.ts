/**
 * One-click term presets on the Create page (newquotation.md P3.11). Clicking
 * one fills the box; the text stays editable.
 */
export const PAYMENT_PRESETS = [
    '100% advance',
    '50% advance, balance before dispatch',
    '30% advance, 70% against proforma',
    '30 days credit',
] as const;

export const DELIVERY_PRESETS = [
    'Ex-stock',
    '2–3 weeks from purchase order',
    '4–6 weeks from purchase order',
    '8–10 weeks from purchase order',
] as const;

export const WARRANTY_PRESETS = [
    '12 months from installation against manufacturing defects.',
    '12 months from dispatch, excluding consumables and wear parts.',
    '24 months comprehensive warranty, excluding consumables and misuse.',
] as const;

/**
 * "Quotation for Future X … and 2 more items" from the filled line names
 * (P3.4); null until a line has a name. At most 120 characters.
 */
export function suggestTitle(names: string[]): string | null {
    const filled = names.map((name) => name.trim()).filter(Boolean);

    if (filled.length === 0) {
        return null;
    }

    const more = filled.length - 1;
    const tail =
        more === 0 ? '' : ` and ${more} more item${more === 1 ? '' : 's'}`;
    const room = 120 - 'Quotation for '.length - tail.length;
    const first =
        filled[0].length > room
            ? `${filled[0].slice(0, Math.max(1, room - 1)).trimEnd()}…`
            : filled[0];

    return `Quotation for ${first}${tail}`;
}
