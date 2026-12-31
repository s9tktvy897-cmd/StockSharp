import { ApiError } from "../http.ts";

/** After a 429 a source is left alone, each time twice as long, so we never keep knocking on a closed door. */
const resting = new Map<string, { until: number; wait: number }>();
export const resetRest = (): void => resting.clear();

async function load<T>(source: string, url: string | URL, headers: Record<string, string>, timeout: number, read: (r: Response) => Promise<T>): Promise<T> {
  const rest = resting.get(source);
  if (rest && rest.until > Date.now())
    throw new ApiError(429, "SOURCE_LIMIT", `${source} heeft de limiet bereikt. Even geduld.`, Math.ceil((rest.until - Date.now()) / 1000));

  let response: Response;
  try {
    response = await fetch(url, { headers: { accept: "*/*", ...headers }, signal: AbortSignal.timeout(timeout) });
  } catch {
    // The address holds no key, but the error text of fetch could, so it is not passed on.
    throw new ApiError(502, "SOURCE_DOWN", `${source} is nu niet bereikbaar.`);
  }
  if (response.status === 429) {
    const asked = Number(response.headers.get("retry-after")) * 1000;
    const wait = Math.min(Math.max((rest?.wait ?? 5_000) * 2, asked || 0), 300_000);
    resting.set(source, { until: Date.now() + wait, wait });
    throw new ApiError(429, "SOURCE_LIMIT", `${source} heeft de limiet bereikt. Even geduld.`, Math.ceil(wait / 1000));
  }
  if (response.status === 401) throw new ApiError(502, "SOURCE_KEY", `De sleutel van ${source} klopt niet. Controleer hem in Netlify.`);
  if (response.status === 403) throw new ApiError(502, "SOURCE_PLAN", `${source} geeft geen toegang. De sleutel klopt niet, of dit onderdeel zit niet in het gratis pakket.`);
  if (!response.ok) throw new ApiError(502, "SOURCE_ERROR", `${source} gaf een fout (${response.status}).`);
  resting.delete(source);
  try {
    return await read(response);
  } catch {
    throw new ApiError(502, "SOURCE_DOWN", `De verbinding met ${source} viel weg.`);
  }
}

export const getText = (source: string, url: string | URL, headers: Record<string, string> = {}, timeout = 12_000): Promise<string> => load(source, url, headers, timeout, (r) => r.text());
export const getBytes = (source: string, url: string, headers: Record<string, string> = {}): Promise<Buffer> => load(source, url, headers, 20_000, async (r) => Buffer.from(await r.arrayBuffer()));

/** The first `bytes` of an answer; the rest is not read. */
export const getStart = (source: string, url: string, bytes: number, headers: Record<string, string> = {}): Promise<string> => load(source, url, headers, 20_000, async (r) => {
  const reader = r.body!.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  while (size < bytes) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(parts).toString("utf8");
});

export async function getJson<T>(source: string, url: string | URL, headers: Record<string, string> = {}, timeout?: number): Promise<T> {
  const text = await getText(source, url, { accept: "application/json", ...headers }, timeout);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(502, "SOURCE_ERROR", `${source} gaf een onleesbaar antwoord.`);
  }
}

export function requireKey(value: string | undefined, source: string, name: string): string {
  if (!value) throw new ApiError(503, "NO_KEY", `Nog geen sleutel voor ${source}. Zet ${name} in de environment variables (zie README).`);
  return value;
}
export const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
