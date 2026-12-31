type Entries = Record<string, unknown>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Joins changes from two devices, per entry. `base` is the version both started from.
 * An entry changed here wins; every other entry follows the server, including deletions.
 */
export function mergeEntries<T extends Entries>(base: T, local: T, remote: T): T {
  const out: Entries = {};
  for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const value = same(local[key], base[key]) ? remote[key] : local[key];
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}
