import { createHash, randomUUID } from "node:crypto";
import type { Store } from "@netlify/blobs";

export const WINDOW_MS = 15 * 60_000;
export const MAX_FAILURES = 5;

type AttemptStore = Pick<Store, "setJSON" | "list" | "delete">;

/**
 * Counts logins per address. Every attempt gets its own key, because Blobs has no atomic counter.
 * An attempt is recorded before the password is checked, so parallel guesses count too.
 */
export class LoginAttempts {
  private readonly store: AttemptStore;
  private readonly now: () => number;
  constructor(store: AttemptStore, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
  }

  private prefix(ip: string): string {
    return `${createHash("sha256").update(ip).digest("base64url").slice(0, 22)}/`;
  }

  /** Records an attempt. Returns the seconds to wait, or 0 when the attempt is allowed. */
  async begin(ip: string): Promise<number> {
    const prefix = this.prefix(ip);
    const { blobs } = await this.store.list({ prefix });
    const times: number[] = [];
    for (const { key } of blobs) {
      const at = Number(key.slice(prefix.length).split("-")[0]);
      if (at > this.now() - WINDOW_MS) times.push(at);
      else await this.store.delete(key);
    }
    if (times.length >= MAX_FAILURES)
      return Math.max(1, Math.ceil((Math.min(...times) + WINDOW_MS - this.now()) / 1000));
    await this.store.setJSON(`${prefix}${this.now()}-${randomUUID()}`, 1);
    return 0;
  }

  async clear(ip: string): Promise<void> {
    const { blobs } = await this.store.list({ prefix: this.prefix(ip) });
    await Promise.all(blobs.map(({ key }) => this.store.delete(key)));
  }
}
