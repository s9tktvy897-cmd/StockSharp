/** The parts of the user's data, stored separately so a change on one device touches as little as possible. */
export const SECTIONS = ["watchlists", "portfolio", "alerts", "notes", "layout", "drawings"] as const;
export type Section = (typeof SECTIONS)[number];
export const isSection = (value: string | undefined): value is Section =>
  (SECTIONS as readonly string[]).includes(value ?? "");
