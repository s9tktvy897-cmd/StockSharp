import type { Page, WebSocketRoute } from "@playwright/test";


/**
 * Made-up prices, for these tests only. They replace the answers of our own server inside the test browser
 * and are never part of the app.
 */
export const NOW = Date.parse("2027-01-12T16:00:00Z"); // Tuesday 11:00 in New York
const PRICE: Record<string, number> = { NVDA: 100, AAPL: 200, MSFT: 400, SPY: 600, AMD: 150, XLK: 250 };
const STEP: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1u": 1800, "4u": 1800, "1D": 86400, "1W": 604800, "1M": 2592000 };
const DAILY = new Set(["1D", "1W", "1M"]);

const LOGO = "data:image/png;base64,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";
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
  await page.route("**/api/logos?*", (r) => r.fulfill({ json: { logos: Object.fromEntries(new URL(r.request().url()).searchParams.get("symbols")!.split(",").map((s) => [s, s === "NVDA" ? LOGO : null])), pending: [] } }));
  await page.route("**/api/names?*", (r) => r.fulfill({ json: { names: { NVDA: "Testbedrijf NV", SPY: "Testfonds" } } }));
  await page.route("**/api/search?*", (r) => r.fulfill({ json: { hits: /testb/i.test(r.request().url()) ? [{ symbol: "NVDA", name: "Testbedrijf NV", type: "Common Stock" }] : [] } }));
  const story = (id: number, title: string, minutes: number, source: string) =>
    ({ id: `t${id}`, time: NOW - minutes * 60_000, title, summary: "<b>geen html</b>", source, url: `https://example.com/${id}`, lang: id % 2 ? "en" : "nl", symbols: [] });
  await page.route("**/api/news", (r) => r.fulfill({ json: { problems: ["Testbron ligt eruit."], items: [
    story(1, "Testbedrijf stijgt na sterke testcijfers", 5, "Bron A"), story(2, "Testbedrijf stijgt na sterke testcijfers vandaag", 3, "Bron B"), story(3, "Heel ander bericht over olie", 90, "Bron A")] } }));
  await page.route("**/api/news/*", (r) => r.fulfill({ json: { problems: [], items: [{ ...story(9, "Bericht over een aandeel", 9, "Bron C"), url: "javascript:alert(1)" }] } }));
  await page.route("**/api/live?*", (r) => r.fulfill({ json: { items: [], tag: "t", problems: [], checkedAt: NOW } }));
  const mover = (symbol: string, up: number, down: number, extra: object) => ({ symbol, name: `${symbol} Testbedrijf met een lange naam`, price: PRICE[symbol] ?? 50, day: "2027-01-12", change: 4.2, gap: 1, volume: 2.4, range: 8.1, turnover: 5e8, week: 12, high: true, rate: { up, down, days: 247 }, news: null, ...extra });
  await page.route("**/api/kansen", (r) => r.fulfill({ json: { scanned: 5100, day: "2027-01-12", problems: [], fetchedAt: NOW,
    movers: [mover("NVDA", 41, 38, { news: { title: "Testbedrijf krijgt een grote order voor testkaarten van een andere testfirma", url: "https://example.com/n", source: "Bron A", time: NOW - 600_000 } }), mover("AMD", 30, 33, { volume: 6.5, change: -3.1, week: -14, high: false, gap: -5 }), ...["AAPL", "MSFT", "ZZA", "ZZB", "ZZC", "ZZD", "ZZE", "ZZF"].map((s, i) => mover(s, 25 - i * 2, 27 - i * 2, { volume: 1, week: 3, high: i % 2 === 0 }))],
    results: [{ day: "2027-01-04", outcome: { day: "2027-01-04", n: 40, up: 18, down: 20, mean: -0.8, spy: 0.4 } }, { day: "2027-01-11", outcome: null }] } }));
  await page.route("**/api/earnings", (r) => r.fulfill({ json: { fetchedAt: NOW, dates: [
    { symbol: "ZZZ", date: "2027-01-13", hour: "na", epsEstimate: 1, revenueEstimate: 9e9, quarter: 4, year: 2026 }, { symbol: "NVDA", date: "2027-01-14", hour: "voor", epsEstimate: 2, revenueEstimate: 1e9, quarter: 4, year: 2026 }] } }));
  await page.route("**/api/company/*/statements", (r) => r.fulfill({ json: { currency: "USD", url: "https://www.sec.gov/", source: "Test", fetchedAt: NOW, quarters: [], years: [2024, 2025, 2026].map((y, i) => ({ start: `${y}-01-01`, end: `${y}-12-31`, filed: `${y + 1}-02-01`, revenue: 1e9 * (i + 1), netIncome: 1e8 * (i - 1) })) } }));
  const iso = (back: number) => new Date(NOW - back * 86_400_000).toISOString().slice(0, 10);
  await page.route("**/api/daily?*", (r) => {
    const symbols = new URL(r.request().url()).searchParams.get("symbols")!.split(",");
    const rows = (s: string) => {
      const seed = [...s].reduce((a, c) => a + c.charCodeAt(0), 0);
      let close = PRICE[s] ?? 50;
      const list = Array.from({ length: 300 }, (_, i) => {
        const open = close;
        close *= 1 + (Math.sin(i * 1.7) + Math.sin(i * seed) * 1.2) / 100;
        return [iso(300 - i - 1), open, Math.max(open, close) * 1.002, Math.min(open, close) * 0.998, close, 1e6, (open + close) / 2];
      });
      if (s === "NVDA") list[299]![5] = 9e6;
      return list;
    };
    return r.fulfill({ json: { series: Object.fromEntries(symbols.map((s) => [s, rows(s)])) } });
  });
  const trade = (owner: string, code: string, back: number, planned = false) => ({ owner, role: "Commissaris", code, planned, shares: code === "S" ? -500 : 500, price: 100, date: iso(back), filedAt: iso(back - 1), url: "https://www.sec.gov/x" });
  const trades = [trade("Jan Test", "P", 5), trade("Eva Proef", "P", 9), trade("Eva Proef", "S", 60), trade("Eva Proef", "S", 70, true), trade("Jan Test", "M", 80)];
  const notice = (item: string, back: number) => ({ form: "8-K", filed: iso(back), accepted: NOW - back * 86_400_000 + 5 * 3_600_000 + 600_000, items: [item, "9.01"], url: "https://www.sec.gov/y" });
  await page.route("**/api/ownership/**", (r) => {
    const [symbol, part] = new URL(r.request().url()).pathname.split("/").slice(-2);
    const parts: Record<string, unknown> = {
      insiders: { trades, stakes: [{ name: "Testfonds", percent: 7.5, shares: 5e8, form: "13G", amended: true, filed: iso(90), url: "https://www.sec.gov/z" }], pending: 0, since: iso(365), fetchedAt: NOW },
      holders: { holders: { period: "2026-09-30", before: "2026-06-30", funds: 100, shares: 1e9, comparable: true, top: [{ name: "Groot Testfonds", shares: 2e8, before: 1.9e8 }] } },
      politicians: { trades: [{ name: "Test Politicus", state: "CA", symbol, kind: "aankoop", date: iso(40), filed: iso(10), amount: "$1.001 - $15.000", url: "https://example.com" }], unreadable: 3, pending: 0, until: iso(2) },
      short: { problems: [], fetchedAt: NOW, interest: [30, 15].map((b, i) => ({ date: iso(b), shares: 1e7 * (i + 1), averageVolume: 5e6, days: 2 * (i + 1) })), volume: [3, 2, 1].map((b) => ({ date: iso(b), short: 40, total: 100 })) },
      borrow: { status: "hard", problem: null, fails: [20, 19, 18].map((b, i) => ({ date: iso(b), shares: 20_000 * (i + 1) })), failsUntil: iso(18), fetchedAt: NOW },
      filings: { filings: [notice("8.01", 1), ...[60, 150, 240, 330].map((b) => notice("2.02", b))] },
      recent: { trades: symbol === "NVDA" ? trades.slice(0, 2) : [], notices: symbol === "AAPL" ? [notice("5.02", 1)] : [] },
    };
    return r.fulfill({ json: parts[part!] });
  });
  const points = [["3 mnd", 0.25, 4.5], ["2 jr", 2, 4.2], ["10 jr", 10, 4.8], ["30 jr", 30, 5]].map(([label, years, value]) => ({ label, years, value }));
  await page.route("**/api/macro", (r) => r.fulfill({ json: { curve: { date: iso(1), points, monthAgo: points.map((p) => ({ ...p, value: Number(p.value) - 0.2 })) }, series: [{ id: "x", label: "Inflatie", value: 2.5, before: 2.4, date: iso(20), unit: "%", source: "Test" }], liquidity: Array.from({ length: 60 }, (_, i) => ({ date: iso(7 * (60 - i)), net: 5800 + i, balance: 6700, treasury: 899 - i, repo: 1 })), futures: { date: iso(7), groups: [{ name: "Hedgefondsen", net: -1000, before: -900 }] }, problems: [], fetchedAt: NOW } }));
  const holding = (symbol: string | null, name: string, weight: number, before: number | null) => ({ symbol, name, option: null, value: weight * 1e8, shares: weight * 1e6, weight, before });
  await page.route("**/api/funds?*", (r) => {
    const { searchParams } = new URL(r.request().url());
    if (searchParams.has("q")) return r.fulfill({ json: { funds: /test/i.test(searchParams.get("q")!) ? [{ cik: 7, name: "Testfonds Kapitaal" }] : [] } });
    return r.fulfill({ json: { cik: Number(searchParams.get("cik")), name: "x", period: "2026-09-30", before: "2026-06-30", filed: "2026-11-16", url: "https://www.sec.gov/f", total: 1e10, totalBefore: 8e9, count: 4, positions: [holding("NVDA", "TESTBEDRIJF NV", 50, 4e7), holding("AAPL", "APPLE INC", 30, 0), holding(null, "ONBEKEND BV", 15, 2e7), holding("AMD", "ADVANCED MICRO", 5, null)], sold: [{ symbol: "MSFT", name: "MICROSOFT CORP", option: null, value: 4e8 }], fetchedAt: NOW } });
  });
  let asked = 0;
  await page.route("**/api/deals", (r) => {
    const deal = (symbol: string, cash: number | null, extra: string | null, back: number) => ({ symbol, name: `${symbol} Test Holdings, Inc.`, form: "DEFM14A", filed: iso(back), url: "https://www.sec.gov/d", cash, extra, expected: "eerste kwartaal 2027" });
    const deals = [deal("AMD", 165, null, 3), deal("MSFT", 410, "recht", 9), deal("AAPL", 20, "aandelen", 12), deal("XLK", null, null, 20)];
    return r.fulfill({ json: asked++ === 0 ? { deals: deals.slice(0, 1), pending: 3, since: iso(180), fetchedAt: NOW } : { deals, pending: 0, since: iso(180), fetchedAt: NOW } });
  });
  const traded = (country: string, imports: number, exports: number) => ({ country, imports, exports, balanceBefore: imports - exports + 5 });
  await page.route("**/api/company/*/next", (r) => r.fulfill({ json: { next: r.request().url().includes("/NVDA/") ? { symbol: "NVDA", date: "2027-01-15", hour: "na", epsEstimate: 2, revenueEstimate: 1e9, quarter: 4, year: 2026, guessed: "2027-01-14", basis: { kind: "bedrijf", source: "GlobeNewswire", url: "https://example.com/", time: NOW - 86_400_000 } } : null } }));
  await page.route("**/api/economy", (r) => r.fulfill({ json: {
    trade: { until: "2026-11-01", world: traded("Wereld", 3700, 2400), rows: [traded("Mexico", 635, 389), traded("Europese Unie", 569, 455), traded("Verenigd Koninkrijk", 66, 112)] },
    debt: { date: "2026-07-01", total: 40000, holders: [{ name: "Amerikaanse beleggers, banken en fondsen", value: 18000, before: 16000 }, { name: "Buitenland", value: 9300, before: 9100 }] },
    prices: [{ id: "a", label: "Olie, WTI", unit: "$ per vat", date: iso(1), value: 80.9, month: -3, year: 39.7 }], fear: { date: iso(1), near: 15.5, far: 18.4, monthAgo: { near: 23.7, far: 23.8 } }, problems: [], fetchedAt: NOW } }));
  await page.route("**/api/blocks/*", (r) => r.fulfill({ json: { symbol: "NVDA", day: iso(0), until: NOW - 960_000, count: 37, offShare: 42, minutes: 12, covered: 18, blocks: Array.from({ length: 14 }, (_, i) => ({ time: NOW - 3_600_000 + i * 61_000, price: 100 + i / 10, size: 90_000 - i * 5_000, off: i % 3 === 0 })), fetchedAt: NOW } }));
  await page.route("**/api/breadth", (r) => r.fulfill({ json: { up: 3000, down: 2000, flat: 100, day: iso(0), upVolume: 6, downVolume: 4, fetchedAt: NOW } }));
  await page.route("**/api/company/*/peers", (r) => r.fulfill({ json: { peers: ["AMD"] } }));
  await page.route("**/api/company/*/profile", (r) => r.fulfill({ json: { profile: { name: "Testbedrijf NV", exchange: "NASDAQ", industry: "Semiconductors", country: "US", ipo: "1999-01-01", website: null, marketCap: 1e12, shares: 1e10 }, figures: { pe: 20, netMargin: 30, high52: 130, low52: 70 }, high52Date: iso(30), low52Date: iso(200), source: "Test", fetchedAt: NOW } }));
  await page.route("**/api/company/*/analysts", (r) => r.fulfill({ json: { ratings: [{ period: "2027-01-01", strongBuy: 5, buy: 10, hold: 4, sell: 1, strongSell: 0 }], earnings: [{ year: 2026, quarter: 3, estimate: 1, actual: 1.2 }], next: { symbol: "NVDA", date: iso(-8), hour: "na", epsEstimate: 2.1, revenueEstimate: 1.05e9, quarter: 4, year: 2026 }, source: "Test", fetchedAt: NOW } }));
  const expiry = (days: number, iv: number) => ({ date: iso(-days), days, iv, move: iv * Math.sqrt(days / 365) });
  await page.route("**/api/company/*/options", (r) => r.fulfill({ json: { symbol: "NVDA", price: 100, priceDay: iso(0), expiries: [expiry(3, 40), expiry(10, 60), expiry(17, 55), expiry(38, 48), expiry(66, 46)], skew: { date: iso(-38), days: 38, put: 52, call: 46 }, iv30: 50, realized: 35, history: [4, 1, 0].map((b, i) => ({ day: iso(b), iv: 45 + i * 2.5 })), fetchedAt: NOW } }));
  await page.route("**/api/company/*/revisions", (r) => r.fulfill({ json: { estimates: [{ date: iso(-8), quarter: 4, year: 2026, points: [{ day: iso(30), eps: 2, revenue: 1e9 }, { day: iso(3), eps: 2.1, revenue: 1.05e9 }] }], since: iso(30), fetchedAt: NOW } }));
  await page.route("**/api/company/*/credit", (r) => r.fulfill({ json: { currency: "USD", asOf: iso(80), debt: 8e9, cash: 3e9, interest: 4e8, operatingIncome: 4e9, year: iso(80), rate: 5, coverage: 10, due: ["1e jaar", "2e jaar", "3e jaar", "4e jaar", "5e jaar", "Later"].map((label, i) => ({ label, amount: 1e9 * (i + 1) })), dueFrom: iso(80), spreads: [{ label: "BBB", value: 1.02, before: 0.98, date: iso(1) }], problems: [], url: "https://www.sec.gov/", fetchedAt: NOW } }));
  const sentence = (n: number) => `Made-up risk sentence number ${n} <b>without markup</b> for the tests of this screen only.`;
  await page.route("**/api/company/*/report", (r) => r.fulfill({ json: { form: "10-K", filed: iso(60), url: "https://www.sec.gov/a", beforeFiled: iso(425), beforeUrl: "https://www.sec.gov/b", risks: { added: Array.from({ length: 9 }, (_, i) => sentence(i)), removed: [sentence(20)], sentences: 300, words: 11000, wordsBefore: 10000 }, dependence: ["One made-up customer represented 22% of total revenue."], relations: [{ symbol: "AMD", name: "Advanced Micro Devices", role: "concurrent", text: "Our competitors include Advanced Micro Devices." }, { symbol: "MSFT", name: "Microsoft", role: "klant", text: "Our customers include Microsoft." }, { symbol: "AAPL", name: "Apple", role: "leverancier", text: "We buy parts from Apple." }], fetchedAt: NOW } }));
  await page.route("**/api/company/*/attention", (r) => r.fulfill({ json: { news: [10, 12, 9, 11, 30].map((count, i) => ({ until: iso(28 - i * 7), count, capped: false })), views: { title: "Testbedrijf", days: Array.from({ length: 60 }, (_, i) => ({ date: iso(60 - i), views: i > 52 ? 3000 : 1000 })) }, problem: null } }));
  await page.route("**/api/rate*", (r) => r.fulfill({ json: new URL(r.request().url()).searchParams.get("date") ? { date: iso(200), usdPerEur: 1.25 } : { date: iso(1), usdPerEur: 1 } }));
  const spot = (id: number, place: string, lat: number, lon: number, exact = true) => ({ kind: ["conflict", "handel", "energie", "rente", "beurs"][id % 5], id: `w${id}`, title: `Wereldbericht nummer ${id}`, url: `https://example.com/${id}`, source: "voorbeeld.com", time: NOW - id * 600_000, place, lat, lon, exact, country: id === 2 ? "Australië" : id === 4 ? "India" : "Frankrijk", part: id === 2 ? "Oceanië" : id === 4 ? "Azië" : "Europa", sites: id });
  await page.route("**/api/world", (r) => r.fulfill({ json: { fetchedAt: NOW, stories: [spot(1, "Parijs, France", 48.8667, 2.3333), spot(2, "Sydney, Australia", -33.8833, 151.217), spot(3, "Parijs, France", 48.8667, 2.3333), spot(4, "India", 20, 77, false)] } }));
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
    const before = Number(url.searchParams.get("before"));
    if (before) {
      const step = STEP[tf]! * 1000;
      const list = Array.from({ length: 800 }, (_, i) => ({ time: before - (800 - i) * step, open: 60, close: 60 + Math.sin(i / 20), high: 62, low: 58, volume: 1e5 }));
      return r.fulfill({ json: { candles: list, start: before - 800 * step, done: false } });
    }
    return r.fulfill({ json: { symbol, candles: candles(symbol, tf), source: "Test", iexFrom: DAILY.has(tf) ? null : NOW - 960_000, fetchedAt: NOW } });
  });
  return {
    sockets, subscribed,
    trade: (symbol, price) => sockets.at(-1)!.send(JSON.stringify({ type: "trade", data: [{ s: symbol, p: price, t: NOW + 60_000, v: 100 }] })),
  };
}

/** Storage of this page alone, so tests that run at the same time cannot change each other's drawings. */
export async function ownStorage(page: Page): Promise<void> {
  let version = 0;
  const sections: Record<string, { data: unknown; etag: string }> = {};
  await page.route(/\/api\/state(\/|$)/, (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: sections });
    const { data } = r.request().postDataJSON() as { data: unknown };
    const etag = String(++version);
    sections[r.request().url().split("/").at(-1)!] = { data, etag };
    return r.fulfill({ json: { etag } });
  });
}
