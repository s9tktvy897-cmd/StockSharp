type NetlifyGlobal = { env: { get(name: string): string | undefined } };

/** Reads an environment variable on Netlify, and from the process in tests. */
export function env(name: string): string | undefined {
  const netlify = (globalThis as { Netlify?: NetlifyGlobal }).Netlify;
  const value = netlify?.env.get(name) ?? process.env[name];
  return value === undefined || value.trim() === "" ? undefined : value.trim();
}
