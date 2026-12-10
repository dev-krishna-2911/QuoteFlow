/** Shortcut choices for a quotation's validity period, in days. */
export const VALIDITY_PRESETS = [7, 15, 30, 45] as const;

export const MAX_VALIDITY_DAYS = 365;

/** "1 day" or "15 days". */
export function formatValidityDays(days: number): string {
    return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Whole days from the issue date to the valid-until date (both YYYY-MM-DD), or null. */
export function daysBetween(
    issueDate: string,
    validUntil: string,
): number | null {
    if (!issueDate || !validUntil) {
        return null;
    }

    const start = Date.parse(`${issueDate}T00:00:00Z`);
    const end = Date.parse(`${validUntil}T00:00:00Z`);

    if (Number.isNaN(start) || Number.isNaN(end)) {
        return null;
    }

    return Math.round((end - start) / 86_400_000);
}

/** The YYYY-MM-DD date `days` after `issueDate`, or '' when the date is not valid. */
export function addDays(issueDate: string, days: number): string {
    const start = Date.parse(`${issueDate}T00:00:00Z`);

    if (Number.isNaN(start)) {
        return '';
    }

    return new Date(start + days * 86_400_000).toISOString().slice(0, 10);
}
