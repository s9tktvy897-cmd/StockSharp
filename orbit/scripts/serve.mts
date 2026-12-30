/**
 * Runs the app on this computer: the functions, a local store in .netlify/blobs, and the built app
 * with the same security headers as on Netlify. `npm run dev` uses it for /api only.
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import type { Config, Context } from "@netlify/functions";
import { setEnvironmentContext } from "@netlify/blobs";
import { BlobsServer } from "@netlify/blobs/server";
import { parse } from "smol-toml";

const root = join(import.meta.dirname, "..");
const dist = join(root, "dist");
const port = Number(process.env.PORT ?? 8888);
if (existsSync(join(root, ".env"))) process.loadEnvFile(join(root, ".env"));

const directory = process.env.ORBIT_BLOBS_DIR ?? join(root, ".netlify", "blobs");
mkdirSync(directory, { recursive: true });
const token = "local";
const blobs = new BlobsServer({ directory, token });
const { port: blobsPort } = await blobs.start();
setEnvironmentContext({
  siteID: "local",
  token,
  edgeURL: `http://localhost:${blobsPort}`,
  uncachedEdgeURL: `http://localhost:${blobsPort}`,
} as Parameters<typeof setEnvironmentContext>[0]);

type Route = { path: string; methods: string[] | null; handler: (r: Request, c: Context) => Promise<Response> };
const routes: Route[] = [];
const folder = join(root, "netlify", "functions");
for (const file of readdirSync(folder).filter((f) => f.endsWith(".mts"))) {
  const module = (await import(pathToFileURL(join(folder, file)).href)) as { default: Route["handler"]; config: Config };
  const methods = module.config.method ? [module.config.method].flat() : null;
  for (const path of [module.config.path ?? []].flat()) routes.push({ path, methods, handler: module.default });
}

function match(pattern: string, path: string): Record<string, string> | null {
  const [a, b] = [pattern.split("/"), path.split("/")];
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (const [i, part] of a.entries()) {
    if (part.startsWith(":")) params[part.slice(1)] = decodeURIComponent(b[i]!);
    else if (part !== b[i]) return null;
  }
  return params;
}

type Toml = { headers: { for: string; values: Record<string, string> }[] };
const { headers: rules } = parse(readFileSync(join(root, "netlify.toml"), "utf8")) as unknown as Toml;
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain",
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  if (url.pathname.startsWith("/api/")) {
    for (const route of routes) {
      const params = match(route.path, url.pathname);
      if (!params || (route.methods && !route.methods.includes(req.method as never))) continue;
      const request = new Request(url, {
        method: req.method,
        headers: new Headers(Object.entries(req.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)] as [string, string]]))),
        ...(req.method === "GET" || req.method === "HEAD" ? {} : { body: Readable.toWeb(req) as ReadableStream, duplex: "half" }),
      } as RequestInit);
      const context = { params, ip: req.socket.remoteAddress ?? "", waitUntil: (p: Promise<unknown>) => void p.catch(console.error) };
      const response = await route.handler(request, context as unknown as Context);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" }).end('{"error":"NOT_FOUND","message":"Deze functie bestaat niet."}');
    return;
  }
  const wanted = join(dist, normalize(decodeURIComponent(url.pathname)));
  const file = wanted.startsWith(dist) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(dist, "index.html");
  if (!existsSync(file)) {
    res.writeHead(404).end("Run npm run build first.");
    return;
  }
  for (const rule of rules)
    if (rule.for === "/*" || url.pathname.startsWith(rule.for.replace("*", "")))
      for (const [name, value] of Object.entries(rule.values)) res.setHeader(name, value);
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`http://localhost:${port}`));
