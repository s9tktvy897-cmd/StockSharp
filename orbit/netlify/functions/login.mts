import type { Config } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import { LoginAttempts } from "../../server/attempts.ts";
import { SESSION_SECONDS, createSession, sessionCookie, verifyPassword } from "../../server/auth.ts";
import { ApiError, authSettings, json, open, readBody } from "../../server/http.ts";

export default open(async (req, context) => {
  const { hash, secret } = authSettings();
  const body = (await readBody(req, 2_000)) as { password?: unknown } | null;
  const password = body?.password;
  if (typeof password !== "string" || password === "" || password.length > 256)
    throw new ApiError(400, "BAD_INPUT", "Vul je wachtwoord in.");

  const attempts = new LoginAttempts(getStore({ name: "orbit-login", consistency: "strong" }));
  const ip = context.ip || "unknown";
  const wait = await attempts.begin(ip);
  if (wait > 0)
    throw new ApiError(
      429,
      "TOO_MANY",
      `Te veel pogingen. Probeer het over ${Math.ceil(wait / 60)} ${wait <= 60 ? "minuut" : "minuten"} opnieuw.`,
      wait,
    );
  if (!(await verifyPassword(password, hash)))
    throw new ApiError(401, "WRONG_PASSWORD", "Dit wachtwoord klopt niet.");
  await attempts.clear(ip);
  return json({ expiresAt: Date.now() + SESSION_SECONDS * 1000 }, 200, {
    "set-cookie": sessionCookie(createSession(secret, hash)),
  });
});

export const config: Config = {
  path: "/api/login",
  method: "POST",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 10 },
};
