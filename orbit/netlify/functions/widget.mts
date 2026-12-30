import type { Config } from "@netlify/functions";
import { ApiError, secured } from "../../server/http.ts";

/** The official TradingView widgets that the app uses. */
const WIDGETS: Record<string, "isolated" | "storage"> = {
  "stock-heatmap": "isolated", "symbol-profile": "isolated", timeline: "isolated", events: "isolated",
  // These stay empty without access to the storage of their own site, tested on 30 December 2026.
  "advanced-chart": "storage", "technical-analysis": "storage", financials: "storage", screener: "storage", hotlists: "storage",
};
const SCRIPTS = "https://s3.tradingview.com";

/**
 * A page around one TradingView widget, shown in an iframe. An isolated widget runs with an origin of its own, so its
 * script cannot reach the app. The others need `allow-same-origin`; see the README for this trade-off.
 */
export default secured(async (req) => {
  const params = new URL(req.url).searchParams;
  const name = params.get("w") ?? "";
  if (!Object.hasOwn(WIDGETS, name)) throw new ApiError(404, "UNKNOWN", "Deze widget bestaat niet.");
  let config: unknown;
  try {
    config = JSON.parse(params.get("c") ?? "{}");
  } catch {
    throw new ApiError(400, "BAD_JSON", "De instellingen van de widget zijn onleesbaar.");
  }
  if (typeof config !== "object" || config === null || Array.isArray(config)) throw new ApiError(400, "BAD_JSON", "De instellingen van de widget zijn onleesbaar.");
  // Escaped, so the text can never close the script element.
  const settings = JSON.stringify(config).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  const html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>TradingView</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#0b121d}
/* The calendar has a light colour scheme; the browser paints a white page behind it when ours differs. */
iframe{color-scheme:light}
.tradingview-widget-container{height:100%;display:flex;flex-direction:column}
.tradingview-widget-container__widget{flex:1;min-height:0}
.tradingview-widget-copyright{font:12px/20px system-ui,sans-serif;padding:0 12px;text-align:right}
.tradingview-widget-copyright a{color:#7f92a9}</style></head>
<body><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div>
<div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/" rel="noopener nofollow" target="_blank">Data en widget van TradingView</a></div>
<script src="${SCRIPTS}/external-embedding/embed-widget-${name}.js" async>${settings}</script></div></body></html>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex, nofollow",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "content-security-policy": `default-src 'none'; script-src ${SCRIPTS}; style-src 'unsafe-inline'; img-src ${SCRIPTS} data:; frame-src https://www.tradingview-widget.com https://s.tradingview.com; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox${WIDGETS[name] === "storage" ? " allow-same-origin" : ""}`,
    },
  });
});

export const config: Config = { path: "/api/widget", method: "GET" };
