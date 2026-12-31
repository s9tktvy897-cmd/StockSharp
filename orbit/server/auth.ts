import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const COOKIE_NAME = "__Host-orbit";
export const SESSION_SECONDS = 14 * 24 * 3600;

function sameBytes(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Checks a password against "scrypt:N:r:p:salt:hash". Malformed hashes throw: that is a set-up mistake. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split(":");
  const [N, R, P] = [Number(n), Number(r), Number(p)];
  if (scheme !== "scrypt" || !salt || !hash || !(N >= 16384) || !(R >= 1) || !(P >= 1))
    throw new Error("ORBIT_PASSWORD_HASH has an invalid format");
  const expected = Buffer.from(hash, "base64url");
  if (expected.length < 32) throw new Error("ORBIT_PASSWORD_HASH is too short");
  const actual = await new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password.normalize("NFKC"),
      Buffer.from(salt, "base64url"),
      expected.length,
      { N, r: R, p: P, maxmem: 256 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
  return sameBytes(actual, expected);
}

/** The password hash is part of the key, so a new password ends every existing session. */
function sign(payload: string, secret: string, passwordHash: string): Buffer {
  const key = createHmac("sha256", secret).update(passwordHash).digest();
  return createHmac("sha256", key).update(payload).digest();
}

export function createSession(secret: string, passwordHash: string, now = Date.now()): string {
  const body = { exp: Math.floor(now / 1000) + SESSION_SECONDS, id: randomBytes(9).toString("base64url") };
  const payload = Buffer.from(JSON.stringify(body)).toString("base64url");
  return `${payload}.${sign(payload, secret, passwordHash).toString("base64url")}`;
}

/** Returns the expiry (ms) of a valid session, or null. */
export function readSession(
  token: string | undefined,
  secret: string,
  passwordHash: string,
  now = Date.now(),
): number | null {
  const [payload, signature, extra] = token?.split(".") ?? [];
  if (!payload || !signature || extra !== undefined) return null;
  if (!sameBytes(Buffer.from(signature, "base64url"), sign(payload, secret, passwordHash))) return null;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { exp?: unknown };
    return typeof exp === "number" && exp * 1000 > now ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function cookieFrom(header: string | null): string | undefined {
  for (const part of header?.split(";") ?? []) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === COOKIE_NAME) return part.slice(at + 1).trim();
  }
  return undefined;
}

export function sessionCookie(value: string, maxAge = SESSION_SECONDS): string {
  return `${COOKIE_NAME}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}
