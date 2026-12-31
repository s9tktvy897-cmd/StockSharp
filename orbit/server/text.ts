const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€", hellip: "…", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", eacute: "é", euml: "ë" };

export const decode = (text: string): string => text.replace(/&(#x?[\da-f]+|\w+);/gi, (all, code: string) => {
  if (code[0] !== "#") return ENTITIES[code] ?? all;
  const n = Number(code[1]?.toLowerCase() === "x" ? `0x${code.slice(2)}` : code.slice(1));
  return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : " ";
});

/** Plain text from a feed. The browser shows it as text only; this just makes it readable. */
export function plainText(value: unknown, max = 320): string {
  const text = decode(String(value ?? "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max).replace(/\s\S*$/, "")}…` : text;
}
export const httpsUrl = (value: unknown): string | null => {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
};
