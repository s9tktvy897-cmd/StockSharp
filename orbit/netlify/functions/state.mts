import type { Config } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import { ApiError, json, readBody, secured } from "../../server/http.ts";
import { SECTIONS, isSection } from "../../server/sections.ts";

const MAX_BYTES = 2_000_000;

/**
 * GET  /api/state           every section with its etag
 * PUT  /api/state/:section  saves one section; `etag` must be the version the client started from
 */
export default secured(async (req, context) => {
  const store = getStore({ name: "orbit-user", consistency: "strong" });
  const section = context.params.section;

  if (req.method === "GET" && section === undefined) {
    const entries = await Promise.all(
      SECTIONS.map(async (name) => {
        const entry = await store.getWithMetadata(name, { type: "json" });
        return [name, entry ? { data: entry.data as unknown, etag: entry.etag ?? null } : null] as const;
      }),
    );
    return json(Object.fromEntries(entries));
  }

  if (req.method !== "PUT" || !isSection(section)) throw new ApiError(404, "NOT_FOUND", "Dit onderdeel bestaat niet.");
  const body = (await readBody(req, MAX_BYTES)) as { data?: unknown; etag?: unknown } | null;
  if (!body || body.data === undefined || body.data === null)
    throw new ApiError(400, "BAD_INPUT", "Er zijn geen gegevens meegestuurd.");

  const condition = typeof body.etag === "string" ? { onlyIfMatch: body.etag } : { onlyIfNew: true as const };
  const result = await store.setJSON(section, body.data, condition);
  if (!result.modified) {
    const current = await store.getWithMetadata(section, { type: "json" });
    return json(
      {
        error: "CONFLICT",
        message: "Dit onderdeel is op een ander apparaat gewijzigd.",
        current: current ? { data: current.data as unknown, etag: current.etag ?? null } : null,
      },
      409,
    );
  }
  return json({ etag: result.etag ?? null });
});

export const config: Config = { path: ["/api/state", "/api/state/:section"], method: ["GET", "PUT"] };
