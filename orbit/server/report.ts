import type { Relation } from "../shared/research.ts";
import { decode } from "./text.ts";

/** Lines of text of a report. Tables become one line per row. */
export function reportLines(html: string): string[] {
  const text = decode(html
    .replace(/<ix:header[\s\S]*?<\/ix:header>/gi, " ").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(div|p|tr|li|h[1-6]|table|br|hr)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, (tag) => (/^<\/?(td|th)/i.test(tag) ? " " : "")));
  return text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l && !/^\d{1,3}$/.test(l) && !/^table of contents$/i.test(l));
}

/** The part between two item headings, such as 1A and 1B. The table of contents names them too, so the longest part wins. */
export function section(lines: readonly string[], from: RegExp, to: RegExp): string[] {
  let best: string[] = [];
  lines.forEach((line, i) => {
    if (!from.test(line)) return;
    const end = lines.findIndex((l, j) => j > i && to.test(l));
    const part = lines.slice(i + 1, end < 0 ? undefined : end);
    if (end >= 0 && part.length > best.length) best = part;
  });
  return best;
}
/** Some companies, such as GE, use the title without the item number. */
export function riskLines(lines: readonly string[]): string[] {
  const numbered = section(lines, /^item\s*1a\b/i, /^item\s*(1b|1c|2)\b/i);
  return numbered.length > 20 ? numbered : section(lines, /^risk factors\b.{0,3}$|^risk factors\. /i, /^(unresolved staff comments|cybersecurity|legal proceedings|properties)\b(.{0,3}$|\. )/i);
}

/** Whole sentences only; a line that is cut by a page break is joined with the next one. */
export function sentences(lines: readonly string[]): string[] {
  const joined: string[] = [];
  for (const line of lines) {
    const last = joined.at(-1);
    if (last && !/[.!?:;”"•]$/.test(last) && /^[a-z,;)]/.test(line)) joined[joined.length - 1] = `${last} ${line}`;
    else joined.push(line);
  }
  return joined.flatMap((l) => l.split(/(?<=[a-z)”"]{2}[.!?]”?)\s+(?=[A-Z“])/)).map((s) => s.replace(/^[•●▪·\-–—]\s*/, "").trim()).filter((s) => s.split(" ").length >= 8);
}

const COMMON = new Set("the and that our are for with from have has been may could would will not any such which other these this those their its into also more than can was were or of to in on by as at be we an a it is if".split(" "));
const words = (s: string): Set<string> => new Set((s.toLowerCase().match(/[a-z]{2,}/g) ?? []).filter((w) => !COMMON.has(w)));

/** Sentences of `now` that have no close relative in `before`: fewer than `same` of all their words are shared. Changed numbers alone do not count. */
export function fresh(now: readonly string[], before: readonly string[], same = 0.5): string[] {
  const old = before.map(words);
  const index = new Map<string, number[]>();
  old.forEach((set, i) => set.forEach((w) => index.set(w, [...(index.get(w) ?? []), i])));
  return now.filter((sentence) => {
    const own = words(sentence);
    if (own.size < 5) return false;
    const shared = new Map<number, number>();
    for (const w of own) for (const i of index.get(w) ?? []) shared.set(i, (shared.get(i) ?? 0) + 1);
    for (const [i, n] of shared) if (n / Math.min(own.size, old[i]!.size) >= 0.8 && n >= 5 || n / (own.size + old[i]!.size - n) >= same) return false;
    return true;
  });
}

const CUSTOMER = /\b(customers?|distributors?|resellers?|retailers?|payors?|clients?)\b/i;
const SUPPLIER = /\b(suppliers?|vendors?|foundr(?:y|ies)|contract manufacturers?|manufactured by|outsourcing partners?|sole[- ]sourced?|single[- ]sourced?|supply agreements?|purchase [\w ]{0,30}from|subcontractors?)\b/i;
const COMPETITOR = /\b(compet(?:e|es|itors?|ition|itive))\b/i;

/** Sentences in which the company says how much it depends on a few customers or suppliers. */
export function dependence(all: readonly string[]): string[] {
  const hits = all.filter((s) => s.length < 700 && /^[A-Z]/.test(s) && !/\b(cyber\w*|privacy|encryption|security|confidentiality|onboarding|questionnaires?|code of conduct|installed base|finance programs?)\b/i.test(s) && (
    (CUSTOMER.test(s) && /\d%|\bpercent\b/.test(s) && /\b(revenues?|sales|receivables?)\b/i.test(s) && /\b(one|two|three|four|five|single|largest|direct|customers? [A-Z]|represent\w*|account\w*|more than 10|10% or more)\b/.test(s) && /\b(account\w*|represent\w*|concentrat\w*|more than|exceed\w*|no (single|individual|one)|10% or more)\b/i.test(s))
    || (SUPPLIER.test(s) && /\b(rel(?:y|ies)|depend\w*|limited number|sole|single)\b/i.test(s))));
  return fresh(hits, [], 0.6).filter((s, i, list) => !list.slice(0, i).some((x) => fresh([s], [x], 0.6).length === 0)).sort((a, b) => Number(/\d%/.test(b)) - Number(/\d%/.test(a))).slice(0, 8);
}

const SUFFIX = /[,.]?\s+(inc|corp|corporation|co|company|ltd|limited|plc|llc|lp|holdings?|group|n\.?v|s\.?a|ag|se|class [a-c]|common stock|the|de|new|adr)\.?(?=$|[\s,/])/gi;
export function shortName(name: string): string {
  let out = name.replace(/\s*\/.*$/, "");
  for (let i = 0; i < 4; i++) out = out.replace(SUFFIX, "").trim();
  return out.replace(/[,.&]+$/, "").trim();
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Not about business with each other: careers of directors, legal cases, loans and stock exchanges. */
const ASIDE = /\b(prior to joining|previously|served|holds an?|degree|plaintiffs?|court|indenture|trustee|notes due|stock market|stock exchange|\/s\/|separation|spin-?off|senior note|tax act|bill act|board of directors)\b/i;

/**
 * Other listed companies that a report names as a customer, a supplier or a competitor. A name that is also a normal
 * word ("Target", "Block") counts only when the report never uses that word in small letters.
 */
export function relations(all: readonly string[], companies: readonly (readonly [symbol: string, name: string])[], own: string): Relation[] {
  const present = new Set(all.join("\n").match(/[A-Za-z][\w'’&-]*/g) ?? []);
  const ownFirst = shortName(companies.find(([s]) => s === own)?.[1] ?? "").split(" ")[0]?.toLowerCase();
  // A list of competitors names them in small points after one line that says what the list is.
  const rival = all.map((s, i) => COMPETITOR.test(s) || (/^[a-z]/.test(s) && all.slice(Math.max(0, i - 8), i).some((x) => /\bcompetitors?\b|\bcompete\b/i.test(x))));
  const seen = new Set<string>();
  const out: Relation[] = [];
  for (const [symbol, name] of companies) {
    const short = shortName(name);
    const parts = short.split(" ");
    const key = short.toLowerCase();
    if (symbol === own || short.length < 4 || key === "nasdaq" || parts[0]!.toLowerCase() === ownFirst || seen.has(key)) continue;
    // Quick check first: every word of the name has to be in the report, with a capital.
    if (!parts.every((p) => { const w = p.replace(/[^\w'’&-]/g, ""); return !w || [w, w[0]!.toUpperCase() + w.slice(1).toLowerCase(), w.toUpperCase()].some((x) => present.has(x)); })) continue;
    if (parts.length === 1 && present.has(key)) continue;
    const find = new RegExp(`(?<![\\w-])${escape(short)}(?![\\w-])`, "i");
    const hits = all.flatMap((text, i) => {
      const hit = text.length < 900 && !ASIDE.test(text) ? find.exec(text)?.[0] : undefined;
      // Written like a name, and not a short term in capitals.
      return hit && hit.split(" ").every((w) => !/^[a-z]{4}/.test(w)) && !/^[A-Z]{1,5}$/.test(hit) ? [{ text, rival: rival[i]!, supplier: SUPPLIER.test(text), customer: CUSTOMER.test(text) }] : [];
    });
    const trade = hits.find((h) => !h.rival && (h.supplier || h.customer));
    const best = trade ?? hits.find((h) => h.rival);
    if (!best) continue;
    seen.add(key);
    const role: Relation["role"] = best.rival ? "concurrent" : best.supplier && best.customer ? "klant of leverancier" : best.supplier ? "leverancier" : "klant";
    out.push({ symbol, name: /^[^a-z]+$/.test(short) ? find.exec(best.text)![0] : short, role, text: best.text });
  }
  return out;
}
