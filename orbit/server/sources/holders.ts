import { readFile } from "node:fs/promises";
import type { Holders } from "../../shared/ownership.ts";
import { cached } from "../cache.ts";

type File = { period: string; before: string; rows: Record<string, { funds: number; shares: number; comparable: boolean; top: [string, number, number | null][] }> };
/** Made from the quarterly files of the SEC by scripts/update-holders.mts. Null: no fund reported this share. */
export async function holders(symbol: string): Promise<Holders | null> {
  const file = await cached(`holders/${symbol[0]}`, 86_400_000, async () =>
    // Netlify keeps this path because of `included_files` in netlify.toml.
    JSON.parse(await readFile(`${process.env.ORBIT_DATA_DIR ?? "server/data"}/holders/${symbol[0]}.json`, "utf8")) as File);
  const row = Object.hasOwn(file.rows, symbol) ? file.rows[symbol] : undefined;
  return row ? { period: file.period, before: file.before, funds: row.funds, shares: row.shares, comparable: row.comparable, top: row.top.map(([name, shares, before]) => ({ name, shares, before })) } : null;
}
