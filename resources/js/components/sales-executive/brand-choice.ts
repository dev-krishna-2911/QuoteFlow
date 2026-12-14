/** A sub-line's brands and what each adds (Item::brandChoice()). */
export type BrandChoice = {
    name: string;
    value: string;
    options: string[];
    prices: number[];
};

/** The spec whose choices are an item's brands, when it offers more than one. */
export function brandRow<
    Row extends { name: string; options?: string[] | null },
>(rows: Row[]): Row | undefined {
    return rows.find(
        (row) =>
            row.name.trim().toLowerCase() === 'brand' &&
            (row.options?.length ?? 0) > 1,
    );
}
