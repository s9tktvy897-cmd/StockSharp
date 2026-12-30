export type AlertRule = "above" | "below" | "move" | "vwap";
export type Alert = {
  id: string;
  symbol: string;
  rule: AlertRule;
  /** A price, a percentage for "move", and unused (0) for "vwap". */
  level: number;
  createdAt: number;
  /** Set once. An alert that has gone off stays off until the user switches it on again. */
  triggeredAt?: number;
  triggeredPrice?: number;
  /** For "vwap": on which side of the VWAP the price was last seen. */
  side?: "above" | "below";
};
export type AlertInput = { price: number; previousClose?: number | null; vwap?: number | null; at: number };

/** Looks at one price. Returns the same object when nothing changed. */
export function checkAlert(alert: Alert, input: AlertInput): Alert {
  if (alert.triggeredAt !== undefined || !(input.price > 0)) return alert;
  const fire = (): Alert => ({ ...alert, triggeredAt: input.at, triggeredPrice: input.price });
  switch (alert.rule) {
    case "above":
      return input.price >= alert.level ? fire() : alert;
    case "below":
      return input.price <= alert.level ? fire() : alert;
    case "move":
      if (!input.previousClose) return alert;
      return Math.abs(input.price / input.previousClose - 1) * 100 >= alert.level ? fire() : alert;
    case "vwap": {
      if (!input.vwap || input.price === input.vwap) return alert;
      const side = input.price > input.vwap ? "above" : "below";
      if (alert.side === side) return alert;
      return alert.side === undefined ? { ...alert, side } : { ...fire(), side };
    }
  }
}

export function rearm(alert: Alert): Alert {
  const { triggeredAt: _at, triggeredPrice: _price, side: _side, ...rest } = alert;
  return rest;
}
