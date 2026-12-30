import { dateTime } from "../lib/format";
import { NEW_YORK, marketStatus } from "../lib/marketHours";
import { quoteStatus } from "../lib/quoteStatus";
import { isStreaming, useFeed } from "../state/feed";
import type { Quote } from "../state/quotes";
import { useNow } from "./Clocks";

export function StatusBadge({ symbol, quote }: { symbol: string; quote: Quote | undefined }) {
  // Looks again every ten seconds, because a price grows old without any update.
  const now = Math.floor(useNow() / 10_000) * 10_000 + 10_000;
  const unknown = useFeed((s) => s.unknown.has(symbol));
  const status = quoteStatus(quote && { ...quote, streaming: isStreaming(symbol) }, marketStatus(NEW_YORK, now).phase, now);
  return (
    <span className="status" data-status={status} title={quote ? `${quote.source}, laatste transactie ${dateTime(quote.time)}` : unknown ? "Onbekend symbool" : "Nog geen koers ontvangen"}>
      {unknown && !quote ? "ONBEKEND" : status}
    </span>
  );
}
