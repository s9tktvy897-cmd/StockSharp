import type { Context } from "@netlify/functions";
import { cookieFrom, readSession } from "./auth.ts";
import { env } from "./env.ts";

export type Handler = (req: Request, context: Context) => Promise<Response>;

/** An expected failure. The message is Dutch, because the user sees it. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | undefined;
  constructor(status: number, code: string, message: string, retryAfter?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow",
      ...headers,
    },
  });
}

export function authSettings(): { hash: string; secret: string } {
  const hash = env("ORBIT_PASSWORD_HASH");
  const secret = env("ORBIT_SESSION_SECRET");
  if (!hash || !secret || secret.length < 32)
    throw new ApiError(
      503,
      "NOT_CONFIGURED",
      "Het inloggen is nog niet ingesteld. Zet ORBIT_PASSWORD_HASH en ORBIT_SESSION_SECRET in de environment variables (zie README).",
    );
  return { hash, secret };
}

/** SameSite=Strict already blocks foreign requests; this is the second lock for writes. */
function checkOrigin(req: Request): void {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin)
    throw new ApiError(403, "BAD_ORIGIN", "Dit verzoek komt van een andere website en is geweigerd.");
}

/** For the login function only. Every other function uses `secured`. */
export function open(handler: Handler): Handler {
  return async (req, context) => {
    try {
      checkOrigin(req);
      return await handler(req, context);
    } catch (error) {
      if (error instanceof ApiError)
        return json(
          { error: error.code, message: error.message },
          error.status,
          error.retryAfter ? { "retry-after": String(error.retryAfter) } : {},
        );
      console.error("Unexpected error", error instanceof Error ? error.message : "unknown");
      return json({ error: "INTERNAL", message: "Er ging iets mis op de server. Probeer het zo opnieuw." }, 500);
    }
  };
}

export function sessionExpiry(req: Request): number | null {
  const { hash, secret } = authSettings();
  return readSession(cookieFrom(req.headers.get("cookie")), secret, hash);
}

export function secured(handler: Handler): Handler {
  return open(async (req, context) => {
    if (sessionExpiry(req) === null)
      throw new ApiError(401, "NO_SESSION", "Je bent niet ingelogd of je sessie is verlopen.");
    return handler(req, context);
  });
}

export async function readBody(req: Request, maxBytes: number): Promise<unknown> {
  const text = await req.text();
  if (Buffer.byteLength(text) > maxBytes)
    throw new ApiError(413, "TOO_LARGE", "De gegevens zijn te groot om op te slaan.");
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "BAD_JSON", "De gegevens zijn onleesbaar.");
  }
}
