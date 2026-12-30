/** A failed request. `message` is Dutch and can be shown as it is. */
export class RequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: unknown;
  readonly retryAfter: number | undefined;
  constructor(status: number, code: string, message: string, body?: unknown, retryAfter?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
    this.retryAfter = retryAfter;
  }
}

let onNoSession: () => void = () => {};
export const setNoSessionHandler = (handler: () => void): void => {
  onNoSession = handler;
};

export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: init.method ?? "GET",
      credentials: "same-origin",
      ...(init.signal ? { signal: init.signal } : {}),
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body), headers: { "content-type": "application/json" } }),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new RequestError(0, "OFFLINE", "Geen verbinding met de server. Controleer je internet.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body as T;
  const { error, message } = (body ?? {}) as { error?: string; message?: string };
  if (response.status === 401 && error === "NO_SESSION") onNoSession();
  throw new RequestError(
    response.status,
    error ?? "HTTP",
    message ?? `De server gaf een fout (${response.status}).`,
    body,
    Number(response.headers.get("retry-after")) || undefined,
  );
}
