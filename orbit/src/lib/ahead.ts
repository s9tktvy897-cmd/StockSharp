const waiting: (() => Promise<unknown>)[] = [];
let started = false;

/** One file after the other, and only while the browser has nothing to do, so it never slows down the screen. */
function run(): void {
  const next = waiting.shift();
  if (!next) return void (started = false);
  void next().catch(() => {}).then(later);
}
// Safari on the iPhone has no requestIdleCallback.
const later = (): void => void ("requestIdleCallback" in window ? requestIdleCallback(run, { timeout: 4000 }) : setTimeout(run, 200));

/** Loads a part of the app when it is asked for, or earlier, a few seconds after the start. */
export function ahead<T>(load: () => Promise<T>): () => Promise<T> {
  let promise: Promise<T> | undefined;
  const get = () => (promise ??= load().catch((error: unknown) => { promise = undefined; throw error; }));
  waiting.push(get);
  if (!started) {
    started = true;
    setTimeout(later, 2500);
  }
  return get;
}
