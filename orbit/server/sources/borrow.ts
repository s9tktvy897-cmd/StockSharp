import type { Borrow } from "../../shared/research.ts";
import { blobCached } from "../blobcache.ts";
import { cached } from "../cache.ts";
import { ApiError } from "../http.ts";
import { unzipText } from "../unzip.ts";
import { alpacaHeaders } from "./alpaca.ts";
import { secBytes, secText } from "./sec.ts";
import { getJson } from "./upstream.ts";

type Asset = { shortable?: boolean; borrow_status?: string | null; easy_to_borrow?: boolean | null };
/** Only reads the description of a share. The app has no way to place an order. */
async function lending(symbol: string): Promise<Borrow["status"]> {
  const asset = await getJson<Asset>("Alpaca (leenbaarheid)", `https://paper-api.alpaca.markets/v2/assets/${symbol}`, alpacaHeaders());
  if (asset.shortable === false) return "none";
  if (asset.borrow_status === "easy_to_borrow" || (asset.borrow_status == null && asset.easy_to_borrow === true)) return "easy";
  return asset.borrow_status === "hard_to_borrow" || asset.easy_to_borrow === false ? "hard" : null;
}

const PAGE = "https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data";
/** One line per share and day: date|cusip|symbol|quantity|name|price. */
export function parseFails(text: string, symbol: string): Borrow["fails"] {
  const mark = `|${symbol.replace(".", "")}|`;
  return text.split("\n").filter((l) => l.includes(mark)).flatMap((l) => {
    const [d = "", , s, quantity] = l.split("|");
    const shares = Number(quantity);
    return `|${s}|` === mark && /^\d{8}$/.test(d) && Number.isFinite(shares) ? [{ date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, shares }] : [];
  });
}
/** The SEC publishes half a month at a time, two to four weeks later. */
const files = () => cached("fails", 6 * 3_600_000, async () => {
  const names = [...new Set((await secText(PAGE)).match(/\/files\/data\/fails-deliver-data\/cnsfails\d{6}[ab]\.zip/g) ?? [])].sort().slice(-3);
  if (names.length === 0) throw new ApiError(502, "NO_DATA", "De SEC-pagina met niet geleverde aandelen is veranderd.");
  return Promise.all(names.map(async (n) => ({ name: n, text: unzipText(await secBytes(`https://www.sec.gov${n}`), "") })));
});

export const borrow = (symbol: string): Promise<Borrow> => blobCached(`borrow-v1/${symbol}`, 6 * 3_600_000, async () => {
  const [status, list] = await Promise.allSettled([lending(symbol), files()]);
  const reason = (r: PromiseRejectedResult) => (r.reason instanceof ApiError ? r.reason.message : "Een bron antwoordt niet.");
  if (status.status === "rejected" && list.status === "rejected") throw status.reason;
  const texts = list.status === "fulfilled" ? list.value : [];
  const last = texts.at(-1)?.text.split("\n").findLast((l) => /^\d{8}\|/.test(l));
  return {
    status: status.status === "fulfilled" ? status.value : null,
    problem: status.status === "rejected" ? reason(status) : list.status === "rejected" ? reason(list) : null,
    fails: texts.flatMap((t) => parseFails(t.text, symbol)).sort((a, b) => a.date.localeCompare(b.date)),
    failsUntil: last ? `${last.slice(0, 4)}-${last.slice(4, 6)}-${last.slice(6, 8)}` : null, fetchedAt: Date.now(),
  };
});
