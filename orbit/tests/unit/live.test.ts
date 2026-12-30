import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Candle, applyTrade, bucketStart, prepare } from "../../src/lib/candles";
import { type FeedState, LiveSocket } from "../../src/lib/liveSocket";
import { RequestQueue } from "../../src/lib/queue";
import { quoteStatus } from "../../src/lib/quoteStatus";

const ms = Date.parse;
beforeEach(() => void vi.useFakeTimers({ now: ms("2027-01-12T15:00:00Z") }));
afterEach(() => void vi.useRealTimers());

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  sent: string[] = [];
  closed = false;
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.all.push(this);
  }
  send(text: string) { this.sent.push(text); }
  close() { this.closed = true; }
}

describe("live feed", () => {
  const make = (getUrl = async () => "wss://x") => {
    FakeSocket.all = [];
    vi.stubGlobal("WebSocket", FakeSocket);
    const states: FeedState[] = [];
    const trades: unknown[] = [];
    const feed = new LiveSocket({ getUrl, onTrades: (s, t) => trades.push([s, t]), onState: (s) => states.push(s), maxSymbols: 2, random: () => 0.5 });
    return { feed, states, trades, last: () => FakeSocket.all.at(-1)! };
  };
  it("subscribes to the most important symbols and changes only what is needed", async () => {
    const { feed, last } = make();
    feed.want(["A", "B", "C"]);
    feed.start();
    await vi.advanceTimersByTimeAsync(0);
    last().onopen!();
    expect(last().sent.map((s) => JSON.parse(s).symbol)).toEqual(["A", "B"]);
    feed.want(["B", "C"]);
    expect(last().sent.slice(2).map((s) => JSON.parse(s))).toEqual([{ type: "unsubscribe", symbol: "A" }, { type: "subscribe", symbol: "C" }]);
    expect([feed.has("A"), feed.has("C")]).toEqual([false, true]);
  });
  it("connects again after a break, and says so when it keeps being refused", async () => {
    const { feed, states, last } = make();
    feed.want(["A"]);
    feed.start();
    await vi.advanceTimersByTimeAsync(0);
    last().onopen!();
    last().onclose!();
    expect(states.at(-1)).toBe("wacht");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeSocket.all).toHaveLength(2);
    last().onopen!();
    expect(last().sent).toHaveLength(1); // subscribed again
    for (let i = 0; i < 3; i++) {
      last().onclose!();
      await vi.advanceTimersByTimeAsync(i < 2 ? 60_000 : 0);
    }
    expect(states.at(-1)).toBe("geweigerd");
  });
  it("replaces a dead connection after sleep and ignores the old one", async () => {
    const { feed, trades } = make();
    feed.start();
    await vi.advanceTimersByTimeAsync(0);
    const old = FakeSocket.all[0]!;
    old.onopen!();
    feed.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect(old.closed).toBe(true);
    old.onmessage!({ data: '{"type":"trade","data":[{"s":"A","p":1,"t":1,"v":1}]}' });
    old.onclose!();
    expect(trades).toEqual([]);
    expect(FakeSocket.all).toHaveLength(2);
  });
  it("skips unreadable messages", async () => {
    const { feed, trades, last } = make();
    feed.start();
    await vi.advanceTimersByTimeAsync(0);
    last().onopen!();
    for (const data of ["{", '{"type":"ping"}', '{"type":"trade","data":[{"s":"A","p":"x","t":1}]}']) last().onmessage!({ data });
    expect(trades).toEqual([]);
  });
  it("does not hammer the server without a key", async () => {
    const getUrl = vi.fn(async () => { throw Object.assign(new Error(), { code: "NO_KEY" }); });
    const { feed } = make(getUrl);
    feed.start();
    await vi.advanceTimersByTimeAsync(50_000);
    expect(getUrl).toHaveBeenCalledTimes(1);
  });
});

describe("request queue", () => {
  it("lets urgent work go first and keeps to the limit per minute", async () => {
    const queue = new RequestQueue(2);
    const done: string[] = [];
    const add = (name: string, priority: number) => void queue.add(async () => void done.push(name), { priority });
    add("a", 5); add("b", 5); add("later", 9); add("urgent", 0);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(done).toEqual(["a", "b"]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(done).toEqual(["a", "b", "urgent", "later"]);
  });
  it("waits longer after every 429", async () => {
    const queue = new RequestQueue(100);
    const times: number[] = [];
    const refuse = () => queue.add(async () => { times.push(Date.now()); throw { status: 429 }; }).catch(() => {});
    const start = Date.now();
    await refuse();
    void refuse();
    await vi.advanceTimersByTimeAsync(6_000);
    void refuse();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(times.map((t) => t - start)).toEqual([0, 5_000, 15_000]);
  });
});

describe("what a price is", () => {
  const now = Date.now;
  const q = (age: number, seen = 0, streaming = false) => ({ time: now() - age, seen: now() - seen, streaming });
  it("names it honestly", () => {
    expect(quoteStatus(undefined, "open", now())).toBe("OFFLINE");
    expect(quoteStatus(q(30_000), "open", now())).toBe("LIVE");
    expect(quoteStatus(q(120_000), "open", now())).toBe("VERTRAAGD");
    expect(quoteStatus(q(120_000, 0, true), "open", now())).toBe("LIVE");
    expect(quoteStatus(q(600_000, 600_000), "open", now())).toBe("OFFLINE");
    expect(quoteStatus(q(3_600_000), "gesloten", now())).toBe("SLOTKOERS");
    expect(quoteStatus(q(3_600_000), "voorbeurs", now())).toBe("SLOTKOERS");
  });
});

describe("candles", () => {
  const c = (iso: string, p: number): Candle => ({ time: ms(iso), open: p, high: p + 1, low: p - 1, close: p, volume: 10 });
  it("starts hours at 9:30 New York, in winter and in summer", () => {
    expect(bucketStart(ms("2027-01-12T15:29:59Z"), "1u")).toBe(ms("2027-01-12T14:30:00Z"));
    expect(bucketStart(ms("2027-07-13T13:45:00Z"), "4u")).toBe(ms("2027-07-13T13:30:00Z"));
    expect(bucketStart(ms("2027-01-14T01:00:00Z"), "1W")).toBe(ms("2027-01-11T00:00:00Z"));
  });
  it("leaves out trading before and after hours unless asked", () => {
    const list = [c("2027-01-12T14:00:00Z", 5), c("2027-01-12T14:30:00Z", 10), c("2027-01-12T15:00:00Z", 12)];
    expect(prepare(list, "1u", false)).toEqual([{ time: ms("2027-01-12T14:30:00Z"), open: 10, high: 13, low: 9, close: 12, volume: 20 }]);
    expect(prepare(list, "1u", true)).toHaveLength(2);
  });
  it("adds trades to the right candle and ignores late ones", () => {
    const list = prepare([c("2027-01-12T14:30:00Z", 10)], "5m", false);
    applyTrade(list, { price: 15, volume: 5, time: ms("2027-01-12T14:34:59Z") }, "5m");
    expect(list[0]).toMatchObject({ high: 15, low: 9, close: 15, volume: 15 });
    applyTrade(list, { price: 14, volume: 1, time: ms("2027-01-12T14:35:00Z") }, "5m");
    expect(list).toHaveLength(2);
    expect(applyTrade(list, { price: 1, volume: 1, time: ms("2027-01-12T14:31:00Z") }, "5m")).toBeNull();
  });
});
