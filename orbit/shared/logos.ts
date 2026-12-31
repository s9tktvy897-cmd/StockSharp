/** `logos`: a small picture per symbol, or null when the company has none. `pending`: not looked up yet, ask again. */
export type Logos = { logos: Record<string, string | null>; pending: string[] };
export const LOGOS_AT_ONCE = 30;
