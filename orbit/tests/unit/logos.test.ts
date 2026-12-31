import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shrinkPng } from "../../server/png";
import { resetRest } from "../../server/sources/upstream";

const blobs = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@netlify/blobs", () => ({ getStore: () => ({ get: async (k: string) => blobs.get(k) ?? null, setJSON: async (k: string, v: unknown) => void blobs.set(k, v) }) }));
const sharp = createRequire(import.meta.url)("sharp") as (input: Buffer | object, options?: object) => { png(o?: object): { toBuffer(): Promise<Buffer> }; ensureAlpha(): { raw(): { toBuffer(): Promise<Buffer> } }; metadata(): Promise<{ width: number; height: number }> };
const box = (channels: 3 | 4, r: number, g: number, b: number, alpha = 1, width = 200, height = 200) => sharp({ create: { width, height, channels, background: { r, g, b, alpha } } });
const raw = (png: Buffer) => sharp(png).ensureAlpha().raw().toBuffer();

describe("shrinkPng", () => {
  it.each([["colours", 3, false], ["transparency", 4, false], ["a palette", 3, true]] as const)("reads %s", async (_, channels, palette) => {
    const small = shrinkPng(await box(channels, 200, 30, 90).png({ palette }).toBuffer(), 40)!;
    expect(await sharp(small).metadata()).toMatchObject({ width: 40, height: 40 });
    const at = [...(await raw(small)).subarray(20 * 160 + 80, 20 * 160 + 84)];
    [200, 30, 90, 255].forEach((v, i) => expect(Math.abs(at[i]! - v)).toBeLessThan(6));
  });
  it("undoes every filter, compared with another reader", async () => {
    const pixels = Buffer.from(Array.from({ length: 60 * 60 * 3 }, (_, i) => (Math.sin(i / 50) * 100 + 128 + (i % 7) * 5) & 255));
    const file = await sharp(pixels, { raw: { width: 60, height: 60, channels: 3 } }).png({ adaptiveFiltering: true }).toBuffer();
    expect((await raw(shrinkPng(file, 60)!)).equals(await raw(file))).toBe(true);
  });
  it("keeps the shape of a wide logo", async () => {
    const out = await raw(shrinkPng(await box(3, 10, 20, 30, 1, 200, 100).png().toBuffer(), 40)!);
    expect([out[3], out[20 * 160 + 3], out[39 * 160 + 3]]).toEqual([0, 255, 0]);
  });
  it("gives nothing for a broken or foreign file", async () => {
    const good = await box(3, 1, 2, 3).png().toBuffer();
    for (const bad of [Buffer.alloc(0), Buffer.from("<svg onload=alert(1)>"), good.subarray(0, 60)]) expect(shrinkPng(bad, 40)).toBeNull();
  });
});

describe("logos", () => {
  beforeEach(() => { blobs.clear(); resetRest(); vi.stubEnv("FINNHUB_API_KEY", "test"); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  it("takes the picture Finnhub names, corrects an old one, and remembers", async () => {
    const { logos } = await import("../../server/sources/logos");
    const [old, right] = [await box(3, 255, 0, 0).png().toBuffer(), await box(3, 0, 0, 255).png().toBuffer()];
    const folder = "https://static2.finnhub.io/file/publicdatany/finnhubimage/stock_logo/";
    const named: Record<string, string> = { MARA: `${folder}123.png`, EVIL: "https://example.com/x.png" };
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL) => {
      const url = String(input);
      asked.push(url);
      if (url.includes("profile2")) return Response.json({ logo: named[new URL(url).searchParams.get("symbol")!] ?? "" });
      if (url === `${folder}MARA.png`) return new Response(new Uint8Array(old));
      if (url === `${folder}123.png`) return new Response(new Uint8Array(right));
      return new Response("", { status: 404 });
    });
    const first = await logos(["MARA", "SPY", "EVIL"]);
    expect(first.pending).toEqual([]);
    expect(first.logos["SPY"]).toBeNull();
    expect(first.logos["EVIL"]).toBeNull();
    expect((await raw(Buffer.from(first.logos["MARA"]!.split(",")[1]!, "base64"))).subarray(0, 4)).toEqual(Buffer.from([0, 0, 255, 255]));
    expect(asked.some((u) => u.includes("example.com"))).toBe(false);
    asked.length = 0;
    expect(await logos(["MARA", "SPY"])).toEqual({ logos: { MARA: first.logos["MARA"], SPY: null }, pending: [] });
    expect(asked).toEqual([]);
  });
  it("asks the company data for a few at a time", async () => {
    const { logos } = await import("../../server/sources/logos");
    vi.stubGlobal("fetch", async (u: string | URL) => (String(u).includes("profile2") ? Response.json({}) : new Response("", { status: 404 })));
    const answer = await logos(["A", "B", "C", "D", "E", "F"]);
    expect([Object.keys(answer.logos).length, answer.pending.length]).toEqual([4, 2]);
  });
});
