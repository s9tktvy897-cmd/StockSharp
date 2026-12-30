import type { Page, WebSocketRoute } from "@playwright/test";

/**
 * Made-up prices, for these tests only. They replace the answers of our own server inside the test browser
 * and are never part of the app.
 */
export const NOW = Date.parse("2027-01-12T16:00:00Z"); // Tuesday 11:00 in New York
const PRICE: Record<string, number> = { NVDA: 100, AAPL: 200, MSFT: 400, SPY: 600, AMD: 150 };
const STEP: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1u": 1800, "4u": 1800, "1D": 86400, "1W": 604800, "1M": 2592000 };
const DAILY = new Set(["1D", "1W", "1M"]);

function candles(symbol: string, tf: string) {
  const step = STEP[tf]! * 1000;
  const out = [];
  let close = (PRICE[symbol] ?? 50) * 0.8;
  for (let i = 700; i >= 0; i--) {
    const time = Math.floor(NOW / step) * step - i * step;
    if (step >= 86_400_000 && [0, 6].includes(new Date(time).getUTCDay())) continue;
    const open = close;
    close = open * (1 + Math.sin(i / 9) * 0.006 + 0.0004);
    out.push({ time, open, close, high: Math.max(open, close) * 1.004, low: Math.min(open, close) * 0.996, volume: 1e5 * (2 + Math.cos(i / 5)) });
  }
  return out;
}

export type Market = { trade(symbol: string, price: number): void; sockets: WebSocketRoute[]; subscribed: Set<string> };

export async function mockMarket(page: Page): Promise<Market> {
  const sockets: WebSocketRoute[] = [];
  const subscribed = new Set<string>();
  await page.clock.install({ time: NOW });
  await page.routeWebSocket(/ws\.finnhub\.io/, (ws) => {
    sockets.push(ws);
    ws.onMessage((m) => {
      const { type, symbol } = JSON.parse(String(m)) as { type: string; symbol: string };
      if (type === "subscribe") subscribed.add(symbol);
      else subscribed.delete(symbol);
    });
  });
  await page.route("**/api/feed", (r) => r.fulfill({ json: { token: "test" } }));
  await page.route("**/api/names?*", (r) => r.fulfill({ json: { names: { NVDA: "Testbedrijf NV", SPY: "Testfonds" } } }));
  await page.route("**/api/search?*", (r) => r.fulfill({ json: { hits: /testb/i.test(r.request().url()) ? [{ symbol: "NVDA", name: "Testbedrijf NV", type: "Common Stock" }] : [] } }));
  const story = (id: number, title: string, minutes: number, source: string) =>
    ({ id: `t${id}`, time: NOW - minutes * 60_000, title, summary: "<b>geen html</b>", source, url: `https://example.com/${id}`, lang: id % 2 ? "en" : "nl", symbols: [] });
  await page.route("**/api/news", (r) => r.fulfill({ json: { problems: ["Testbron ligt eruit."], items: [
    story(1, "Testbedrijf stijgt na sterke testcijfers", 5, "Bron A"), story(2, "Testbedrijf stijgt na sterke testcijfers vandaag", 3, "Bron B"), story(3, "Heel ander bericht over olie", 90, "Bron A")] } }));
  await page.route("**/api/news/*", (r) => r.fulfill({ json: { problems: [], items: [{ ...story(9, "Bericht over een aandeel", 9, "Bron C"), url: "javascript:alert(1)" }] } }));
  await page.route("**/api/earnings", (r) => r.fulfill({ json: { fetchedAt: NOW, dates: [
    { symbol: "ZZZ", date: "2027-01-13", hour: "na", epsEstimate: 1, revenueEstimate: 9e9, quarter: 4, year: 2026 }, { symbol: "NVDA", date: "2027-01-14", hour: "voor", epsEstimate: 2, revenueEstimate: 1e9, quarter: 4, year: 2026 }] } }));
  await page.route("**/api/company/*/statements", (r) => r.fulfill({ json: { currency: "USD", url: "https://www.sec.gov/", source: "Test", fetchedAt: NOW, quarters: [], years: [2024, 2025, 2026].map((y, i) => ({ start: `${y}-01-01`, end: `${y}-12-31`, filed: `${y + 1}-02-01`, revenue: 1e9 * (i + 1), netIncome: 1e8 * (i - 1) })) } }));
  await page.route("**/api/quotes?*", (r) => {
    const symbols = new URL(r.request().url()).searchParams.get("symbols")!.split(",").filter((s) => PRICE[s]);
    const quotes = symbols.map((symbol) => {
      const p = PRICE[symbol]!;
      return { symbol, last: p, time: NOW - 5000, previousClose: p * 0.98, open: p, high: p * 1.01, low: p * 0.97, source: "Test" };
    });
    return r.fulfill({ json: { unknown: [], quotes } });
  });
  await page.route("**/api/candles/*", (r) => {
    const url = new URL(r.request().url());
    const symbol = url.pathname.split("/").pop()!;
    const tf = url.searchParams.get("tf")!;
    return r.fulfill({ json: { symbol, candles: candles(symbol, tf), source: "Test", iexFrom: DAILY.has(tf) ? null : NOW - 960_000, fetchedAt: NOW } });
  });
  return {
    sockets, subscribed,
    trade: (symbol, price) => sockets.at(-1)!.send(JSON.stringify({ type: "trade", data: [{ s: symbol, p: price, t: NOW + 60_000, v: 100 }] })),
  };
}
