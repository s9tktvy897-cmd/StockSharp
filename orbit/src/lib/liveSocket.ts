import type { Trade } from "./candles";

export type FeedState = "uit" | "verbinden" | "live" | "wacht" | "geweigerd";
export type FeedOptions = {
  getUrl(): Promise<string>;
  onTrades(symbol: string, trades: Trade[]): void;
  onState(state: FeedState): void;
  /** The source refuses something while the connection itself stays open. */
  onRefusal?(message: string): void;
  maxSymbols?: number;
  random?: () => number;
};
type Raw = { type?: string; msg?: unknown; data?: { s?: unknown; p?: unknown; t?: unknown; v?: unknown }[] };

/**
 * The live feed. It connects again by itself, waiting longer after each failure. Connections that keep closing
 * at once usually mean that another device uses the key: the source allows one connection per key.
 */
export class LiveSocket {
  state: FeedState = "uit";
  private socket: WebSocket | null = null;
  private wanted: string[] = [];
  private subscribed = new Set<string>();
  private failures = 0;
  private openedAt = 0;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly o: FeedOptions;

  constructor(options: FeedOptions) {
    this.o = options;
  }

  private set(state: FeedState): void {
    if (state === this.state) return;
    this.state = state;
    this.o.onState(state);
  }

  /** Most important symbol first; whatever does not fit is left out. */
  want(symbols: readonly string[]): void {
    this.wanted = [...new Set(symbols)].slice(0, this.o.maxSymbols ?? 50);
    this.sync();
  }
  has(symbol: string): boolean {
    return this.state === "live" && this.subscribed.has(symbol);
  }

  start(): void {
    if (this.state !== "uit") return;
    void this.connect();
  }
  stop(): void {
    this.drop();
    this.failures = 0;
    this.set("uit");
  }
  /** Drops a connection that may be dead, for example after the laptop slept. */
  restart(): void {
    if (this.state === "uit") return;
    this.drop();
    this.failures = 0;
    void this.connect();
  }

  private drop(): void {
    this.attempt++;
    clearTimeout(this.timer);
    this.socket?.close();
    this.socket = null;
    this.subscribed.clear();
  }

  private async connect(): Promise<void> {
    const attempt = ++this.attempt;
    this.set("verbinden");
    let url: string;
    try {
      url = await this.o.getUrl();
    } catch (error) {
      if (attempt !== this.attempt) return;
      // Without a key there is no point in trying every few seconds.
      if ((error as { code?: string }).code === "NO_KEY") this.failures = 6;
      return this.retry();
    }
    if (attempt !== this.attempt) return;
    const socket = new WebSocket(url);
    this.socket = socket;
    this.openedAt = 0;
    const current = () => this.socket === socket;
    socket.onopen = () => {
      if (!current()) return;
      this.openedAt = Date.now();
      this.set("live");
      this.sync();
    };
    socket.onmessage = (event) => current() && this.read(String(event.data));
    socket.onclose = () => {
      if (!current()) return;
      this.socket = null;
      this.subscribed.clear();
      if (this.openedAt && Date.now() - this.openedAt > 20_000) this.failures = 0;
      this.retry();
    };
  }

  private retry(): void {
    this.failures++;
    this.set(this.failures >= 4 ? "geweigerd" : "wacht");
    const base = Math.min(1_000 * 2 ** (this.failures - 1), 60_000);
    this.timer = setTimeout(() => void this.connect(), base * (0.75 + (this.o.random ?? Math.random)() * 0.5));
  }

  private sync(): void {
    if (this.state !== "live" || !this.socket) return;
    const wanted = new Set(this.wanted);
    for (const symbol of this.subscribed) if (!wanted.has(symbol)) this.send("unsubscribe", symbol);
    for (const symbol of wanted) if (!this.subscribed.has(symbol)) this.send("subscribe", symbol);
    this.subscribed = wanted;
  }
  private send(type: string, symbol: string): void {
    this.socket?.send(JSON.stringify({ type, symbol }));
  }

  private read(text: string): void {
    let message: Raw;
    try {
      message = JSON.parse(text) as Raw;
    } catch {
      return;
    }
    if (message.type === "error") return this.o.onRefusal?.(String(message.msg ?? "onbekende fout").slice(0, 200));
    if (message.type !== "trade" || !Array.isArray(message.data)) return;
    const bySymbol = new Map<string, Trade[]>();
    for (const { s, p, t, v } of message.data) {
      if (typeof s !== "string" || typeof p !== "number" || typeof t !== "number" || !(p > 0)) continue;
      const list = bySymbol.get(s) ?? [];
      bySymbol.set(s, list);
      list.push({ price: p, time: t, volume: typeof v === "number" ? v : 0 });
    }
    for (const [symbol, trades] of bySymbol) this.o.onTrades(symbol, trades);
  }
}
