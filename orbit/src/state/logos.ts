import { create } from "zustand";
import { LOGOS_AT_ONCE, type Logos } from "../../shared/logos";
import { api } from "../api/client";
import { finnhubQueue } from "../api/market";

const KEY = "orbit-logos-v1";
const WEEK = 7 * 86_400_000;
type Entry = { at: number; image: string | null };
const isImage = (v: unknown): v is string => typeof v === "string" && v.startsWith("data:image/png;base64,");

function read(): Record<string, Entry> {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Entry>;
    return Object.fromEntries(Object.entries(all).filter(([, e]) => Date.now() - e.at < WEEK && (e.image === null || isImage(e.image))));
  } catch {
    return {};
  }
}
export const useLogos = create<{ logos: Record<string, Entry> }>(() => ({ logos: read() }));

function write(): void {
  // The newest three hundred; about a megabyte.
  const newest = Object.entries(useLogos.getState().logos).sort(([, a], [, b]) => b.at - a.at).slice(0, 300);
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(newest)));
  } catch { /* full: they are fetched again next time */ }
}

const waiting = new Set<string>();
const tries = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | undefined;
const plan = (ms: number) => { timer ??= setTimeout(() => { timer = undefined; void load(); }, ms); };

async function load(): Promise<void> {
  const batch = [...waiting].slice(0, LOGOS_AT_ONCE);
  if (batch.length === 0) return;
  batch.forEach((s) => waiting.delete(s));
  if (waiting.size > 0) plan(50);
  try {
    // The server may ask Finnhub four questions for this. Prices go first.
    const { logos, pending } = await finnhubQueue.add(() => api<Logos>(`/logos?symbols=${batch.join()}`), { cost: 4, priority: 8 });
    const at = Date.now();
    useLogos.setState((s) => ({ logos: { ...s.logos, ...Object.fromEntries(Object.entries(logos).map(([k, v]) => [k, { at, image: isImage(v) ? v : null }])) } }));
    write();
    for (const s of pending) {
      const n = (tries.get(s) ?? 0) + 1;
      tries.set(s, n);
      if (n < 12) waiting.add(s);
    }
    if (pending.length > 0) plan(6_000);
  } catch { /* the letter stays; the next visit asks again */ }
}
/** Asks for a logo once per visit. Everything asked at the same moment goes in one request. */
export function wantLogo(symbol: string): void {
  if (useLogos.getState().logos[symbol] || tries.has(symbol)) return;
  tries.set(symbol, 0);
  waiting.add(symbol);
  plan(40);
}
