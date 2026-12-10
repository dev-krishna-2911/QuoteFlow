/**
 * A printed group heading over several quotation lines. Saved groups have a
 * numeric id; the form's live preview uses the form's text key instead.
 */
export type QuotationGroupInfo = {
    id: number | string;
    name: string;
    /** Sum of the group's line totals, worked out on the server. */
    subtotal: number;
    image_url?: string | null;
};

/**
 * Lines arrive from the server already stored with each group's lines
 * together. This says whether line `index` opens or closes its group, so a
 * table can print a heading row before it and a subtotal row after it.
 */
export function groupEdges(
    items: { group_id?: number | string | null }[],
    index: number,
    groups: QuotationGroupInfo[] | undefined,
): { group: QuotationGroupInfo | null; starts: boolean; ends: boolean } {
    const groupId = items[index]?.group_id ?? null;
    const group =
        groupId === null
            ? null
            : ((groups ?? []).find((entry) => entry.id === groupId) ?? null);

    if (group === null) {
        return { group: null, starts: false, ends: false };
    }

    return {
        group,
        starts: (items[index - 1]?.group_id ?? null) !== groupId,
        ends: (items[index + 1]?.group_id ?? null) !== groupId,
    };
}
