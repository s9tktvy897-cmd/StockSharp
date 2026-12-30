import type { Context } from "@netlify/functions";
import { newerThan } from "./cache.ts";
import { ApiError, type Handler } from "./http.ts";

export type Route = { path: string | string[]; method: "GET" | "PUT" | "POST" | ("GET" | "PUT" | "POST")[] };
export type Module = { default: Handler; config: Route };

/** The named parts of an address, or null when it does not fit. A wildcard at the end takes the rest. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const [a, b] = [pattern.split("/"), path.split("/")];
  if (a.at(-1) === "*" ? b.length < a.length : a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (const [i, part] of a.entries()) {
    if (part === "*") return params;
    if (part.startsWith(":")) {
      try {
        params[part.slice(1)] = decodeURIComponent(b[i]!);
      } catch {
        return null;
      }
    } else if (part !== b[i]) return null;
  }
  return params;
}

/** Sends a request to the part that answers it. Every part guards itself with `secured`; this only finds it. */
export function route(modules: readonly Module[]): Handler {
  const table = modules.flatMap((m) => [m.config.path].flat().map((path) => ({ path, methods: [m.config.method].flat() as string[], run: m.default })));
  return async (req, context) => {
    const { pathname, searchParams } = new URL(req.url);
    // `after`: something about this share changed at that moment, so older answers do not count.
    const after = Math.min(Date.now(), Number(searchParams.get("after")) || 0);
    for (const r of table) {
      const params = r.methods.includes(req.method) ? match(r.path, pathname) : null;
      if (!params) continue;
      const run = () => r.run(req, { params, ip: context.ip } as unknown as Context);
      return params.symbol && after > 0 ? newerThan(params.symbol, after, run) : run();
    }
    throw new ApiError(404, "NOT_FOUND", "Dit onderdeel bestaat niet.");
  };
}
