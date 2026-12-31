import { describeAlert } from "../components/actions";
import { fetchCandles } from "../api/market";
import { BRAND } from "../config/brand";
import { checkAlert } from "../lib/alerts";
import { prepare } from "../lib/candles";
import { price } from "../lib/format";
import { NEW_YORK, marketStatus } from "../lib/marketHours";
import { periodVwap } from "../lib/vwap";
import { getQuote, onQuotes } from "./quotes";
import { useUser } from "./user";
import { useView } from "./view";

export async function notify(title: string, body: string): Promise<void> {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const options = { body, icon: "/icon-192.png", tag: `${title}${body}` };
  const worker = await navigator.serviceWorker?.getRegistration();
  // Phones only allow notifications through the service worker.
  if (worker) await worker.showNotification(title, options);
  else new Notification(title, options);
}

let audio: AudioContext | undefined;
export function beep(): void {
  audio ??= new AudioContext();
  void audio.resume();
  for (const [at, pitch] of [[0, 740], [0.14, 988]] as const) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const start = audio.currentTime + at;
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.12, start);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.24);
  }
}
export const soundOn = (): boolean => useUser.getState().data.layout.geluid !== false;

const vwaps = new Map<string, { at: number; value: number | null }>();
/** Today's VWAP for alerts, at most a minute old. Null until it is known. */
function vwapOf(symbol: string): number | null {
  const now = Date.now();
  const known = vwaps.get(symbol);
  if (!known || now - known.at > 60_000) {
    vwaps.set(symbol, { at: now, value: known?.value ?? null });
    void fetchCandles(symbol, "1m", 4).then(
      (set) => {
        const last = periodVwap(prepare(set.candles, "1m", false), "day").at(-1);
        const fresh = last !== undefined && now - last.time < 45 * 60_000;
        vwaps.set(symbol, { at: now, value: fresh ? last.vwap : null });
      },
      () => vwaps.set(symbol, { at: now, value: null }),
    );
  }
  return known?.value ?? null;
}

export function startAlerts(): () => void {
  return onQuotes((changed) => {
    const { data, update } = useUser.getState();
    const open = marketStatus(NEW_YORK, Date.now()).phase === "open";
    for (const alert of Object.values(data.alerts)) {
      if (alert.triggeredAt !== undefined || !changed.has(alert.symbol)) continue;
      const quote = getQuote(alert.symbol);
      // An old closing price must not set off an alert that was made after it.
      if (!quote || quote.time < alert.createdAt) continue;
      if (alert.rule === "vwap" && !open) continue;
      const next = checkAlert(alert, {
        price: quote.last, previousClose: quote.previousClose, at: Date.now(),
        vwap: alert.rule === "vwap" ? vwapOf(alert.symbol) : null,
      });
      if (next === alert) continue;
      update("alerts", (all) => ({ ...all, [alert.id]: next }));
      if (next.triggeredAt === undefined) continue;
      const text = `${alert.symbol} ${describeAlert(alert)}. Koers: $ ${price(quote.last)}`;
      useView.getState().toast(text, "alert");
      void notify(`${BRAND.name}: ${alert.symbol}`, text).catch(() => {});
      if (soundOn()) beep();
    }
  });
}
