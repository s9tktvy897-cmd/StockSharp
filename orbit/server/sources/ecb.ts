import type { Rate } from "../../shared/world.ts";
import { blobCached } from "../blobcache.ts";
import { ApiError } from "../http.ts";
import { unzipText } from "../unzip.ts";
import { getBytes } from "./upstream.ts";

/** One line per working day since 1999, newest first, with a column per currency. */
export function parseRates(csv: string): [day: string, usd: number][] {
  const [head = "", ...lines] = csv.trim().split(/\r?\n/);
  const column = head.split(",").indexOf("USD");
  return lines.flatMap((line): [string, number][] => {
    const cells = line.split(",");
    const usd = Number.parseFloat(cells[column] ?? "");
    return /^\d{4}-\d{2}-\d{2}$/.test(cells[0]!) && usd > 0 ? [[cells[0]!, usd]] : [];
  });
}

// Renewed around 16:00 on working days.
const history = () => blobCached("ecb-v1", 3 * 3_600_000, async () => {
  const list = parseRates(unzipText(await getBytes("De ECB", "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.zip"), ".csv"));
  if (list.length === 0) throw new ApiError(502, "NO_DATA", "De ECB gaf geen wisselkoersen.");
  return list;
});

/** The newest rate, or the one that was valid on `day`: in a weekend that is the rate of Friday. */
export async function rate(day?: string): Promise<Rate> {
  const list = await history();
  const found = day ? list.find(([d]) => d <= day) : list[0];
  if (!found) throw new ApiError(404, "NO_RATE", "De ECB heeft geen koers van voor 1999.");
  return { date: found[0], usdPerEur: found[1] };
}
