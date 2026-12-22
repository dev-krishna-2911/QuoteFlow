import type { StateOption } from '@/lib/gst';

/** The id a State input points its `list` at. */
export const STATE_LIST_ID = 'indian-state-names';

/**
 * The Indian states, suggested while typing a customer's state. A foreign
 * state can still be typed. The server saves a known state by its standard
 * name, which is what the GST split (CGST + SGST or IGST) reads.
 */
export function StateSuggestions({ states }: { states: StateOption[] }) {
    return (
        <datalist id={STATE_LIST_ID}>
            {states.map((state) => (
                <option key={state.code} value={state.name} />
            ))}
        </datalist>
    );
}
