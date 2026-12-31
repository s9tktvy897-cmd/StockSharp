import { randomBytes, scryptSync } from "node:crypto";
import { readdirSync } from "node:fs";
import type { Context } from "@netlify/functions";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginAttempts, MAX_FAILURES, WINDOW_MS } from "../../server/attempts.ts";
import { COOKIE_NAME, SESSION_SECONDS, createSession, readSession, verifyPassword } from "../../server/auth.ts";

/** An in-memory stand-in for Netlify Blobs, only used in these tests. */
const stores = vi.hoisted(() => new Map<string, Map<string, { data: string; etag: string }>>());
vi.mock("@netlify/blobs", () => ({
  getStore: ({ name }: { name: string }) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name)!;
    return {
      list: async ({ prefix = "" } = {}) => ({ blobs: [...map.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, etag: "" })) }),
      delete: async (key: string) => void map.delete(key),
      getWithMetadata: async (key: string) => {
        const found = map.get(key);
        return found ? { data: JSON.parse(found.data), etag: found.etag, metadata: {} } : null;
      },
      setJSON: async (key: string, value: unknown, o: { onlyIfNew?: boolean; onlyIfMatch?: string } = {}) => {
        const found = map.get(key);
        if ((o.onlyIfNew && found) || (o.onlyIfMatch !== undefined && found?.etag !== o.onlyIfMatch)) return { modified: false };
        const etag = `"${Math.random()}"`;
        map.set(key, { data: JSON.stringify(value), etag });
        return { modified: true, etag };
      },
    };
  },
}));

const PASSWORD = "vier losse woorden hier";
const salt = randomBytes(16);
const HASH = `scrypt:16384:8:1:${salt.toString("base64url")}:${scryptSync(PASSWORD, salt, 32, { N: 16384 }).toString("base64url")}`;
const SECRET = randomBytes(32).toString("base64url");
const FOLDER = new URL("../../netlify/functions/", import.meta.url);
const ROUTES = new URL("../../server/routes/", import.meta.url);

type Fn = (req: Request, context: Context) => Promise<Response>;
const load = async (file: string) => ((await import(/* @vite-ignore */ new URL(file, file.endsWith(".mts") ? FOLDER : ROUTES).pathname)) as { default: Fn }).default;
const context = (params: Record<string, string> = {}, ip = "1.2.3.4") => ({ params, ip }) as unknown as Context;
const request = (path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://orbit.test${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const cookie = () => ({ cookie: `${COOKIE_NAME}=${createSession(SECRET, HASH)}` });

beforeEach(() => {
  stores.clear();
  vi.stubEnv("ORBIT_PASSWORD_HASH", HASH);
  vi.stubEnv("ORBIT_SESSION_SECRET", SECRET);
});

describe("password and session", () => {
  it("checks the password", async () => {
    expect(await verifyPassword(PASSWORD, HASH)).toBe(true);
    expect(await verifyPassword("fout", HASH)).toBe(false);
    await expect(verifyPassword("x", "plain")).rejects.toThrow();
  });
  it("refuses changed, expired and foreign sessions, and those of an old password", () => {
    const token = createSession(SECRET, HASH, 0);
    expect(readSession(token, SECRET, HASH, 1)).toBe(SESSION_SECONDS * 1000);
    expect(readSession(token, SECRET, HASH, SESSION_SECONDS * 1000)).toBeNull();
    expect(readSession(token, SECRET, `${HASH}x`, 1)).toBeNull();
    expect(readSession(token, "other", HASH, 1)).toBeNull();
    const [, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ exp: 9e12 })).toString("base64url");
    expect(readSession(`${forged}.${signature}`, SECRET, HASH, 1)).toBeNull();
    expect(readSession(undefined, SECRET, HASH)).toBeNull();
  });
  it("lets attempts through again after the window", async () => {
    const { getStore } = await import("@netlify/blobs");
    let now = 1_000_000_000_000;
    const attempts = new LoginAttempts(getStore({ name: "t" }), () => now);
    for (let i = 0; i < MAX_FAILURES; i++) expect(await attempts.begin("a")).toBe(0);
    expect(await attempts.begin("a")).toBeGreaterThan(0);
    expect(await attempts.begin("b")).toBe(0);
    now += WINDOW_MS + 1;
    expect(await attempts.begin("a")).toBe(0);
  });
});

describe("functions", () => {
  const files = readdirSync(FOLDER).filter((f) => f.endsWith(".mts"));
  /** Runs on a schedule. Netlify gives such a function no address, which holds only without a path. */
  const SCHEDULED = ["daily-log.mts", "warm.mts"];
  it.each(SCHEDULED)("keeps the scheduled function %s off the internet", async (file) => {
    const { config } = (await import(new URL(file, FOLDER).href)) as { config: object };
    expect(Object.keys(config)).toEqual(["schedule"]);
  });
  const parts = readdirSync(ROUTES).filter((f) => f !== "index.ts");
  it("puts every part of the server in the one function", async () => {
    const { MODULES } = await import("../../server/routes/index.ts");
    const all = await Promise.all(parts.map((f) => import(/* @vite-ignore */ new URL(f, ROUTES).pathname) as Promise<{ config: unknown }>));
    expect(MODULES.map((m) => m.config)).toHaveLength(parts.length);
    for (const m of all) expect(MODULES.map((x) => x.config)).toContain(m.config);
  });
  it("finds the part for an address, and has its own answer for an unknown one", async () => {
    const api = await load("api.mts");
    const put = await api(request("/api/state/notes", "PUT", { data: { a: 1 } }, cookie()), context());
    expect(put.status).toBe(200);
    expect(await (await api(request("/api/state", "GET", undefined, cookie()), context())).json()).toMatchObject({ notes: { data: { a: 1 } } });
    for (const [path, method, status] of [["/api/niets", "GET", 404], ["/api/session", "PUT", 404], ["/api/company/NVDA", "GET", 404], ["/api/company/%E0%A4%A/next", "GET", 404], ["/api/company/x/next", "GET", 400]] as const)
      expect([path, (await api(request(path, method, method === "PUT" ? {} : undefined, cookie()), context())).status]).toEqual([path, status]);
  });
  it.each([...files.filter((f) => f !== "login.mts" && !SCHEDULED.includes(f)), ...parts])("%s refuses a request without a session", async (file) => {
    const fn = await load(file);
    for (const headers of [{} as Record<string, string>, { cookie: `${COOKIE_NAME}=abc.def` }]) {
      const res = await fn(request("/api/x", "GET", undefined, headers), context());
      expect(res.status).toBe(401);
    }
  });
  it("logs in with a safe cookie, and only with the right password", async () => {
    const login = await load("login.mts");
    const wrong = await login(request("/api/login", "POST", { password: "fout" }), context());
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("set-cookie")).toBeNull();
    const right = await login(request("/api/login", "POST", { password: PASSWORD }), context());
    const set = right.headers.get("set-cookie")!;
    for (const part of ["HttpOnly", "Secure", "SameSite=Strict"]) expect(set).toContain(part);
    const session = await load("session.ts");
    expect((await session(request("/api/session", "GET", undefined, { cookie: set.split(";")[0]! }), context())).status).toBe(200);
  });
  it("stops guessing, even when the sixth guess is right", async () => {
    const login = await load("login.mts");
    for (let i = 0; i < MAX_FAILURES; i++) await login(request("/api/login", "POST", { password: "fout" }), context());
    const res = await login(request("/api/login", "POST", { password: PASSWORD }), context());
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });
  it("refuses writes from another website", async () => {
    const res = await (await load("login.mts"))(request("/api/login", "POST", {}, { origin: "https://evil.test" }), context());
    expect(res.status).toBe(403);
  });
  it("says so when it is not configured", async () => {
    vi.stubEnv("ORBIT_SESSION_SECRET", "");
    const res = await (await load("session.ts"))(request("/api/session"), context());
    expect(res.status).toBe(503);
  });
  it("saves state and never overwrites a newer version", async () => {
    const state = await load("state.ts");
    const put = (body: unknown, section = "notes") =>
      state(request(`/api/state/${section}`, "PUT", body, cookie()), context({ section }));
    const { etag } = (await (await put({ data: { a: 1 } })).json()) as { etag: string };
    expect((await put({ data: { a: 2 }, etag })).status).toBe(200);
    const conflict = await put({ data: { a: 3 }, etag });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ current: { data: { a: 2 } } });
    expect((await put({ data: 1 }, "__proto__")).status).toBe(404);
    const all = await state(request("/api/state", "GET", undefined, cookie()), context());
    expect(await all.json()).toMatchObject({ notes: { data: { a: 2 } }, alerts: null });
  });
});
