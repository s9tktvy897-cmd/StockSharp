type Job = { cost: number; priority: number; order: number; run(): void };

/**
 * Spreads requests over time for a source with a limit per minute. What is on the screen goes first.
 * After a refusal (429) everything waits, each time twice as long.
 */
export class RequestQueue {
  private jobs: Job[] = [];
  private spent: { at: number; cost: number }[] = [];
  private pausedUntil = 0;
  private backoff = 0;
  private order = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly perMinute: number;

  constructor(perMinute: number) {
    this.perMinute = perMinute;
  }

  /** `priority`: 0 is most urgent. `cost`: how many upstream requests this call causes. */
  add<T>(run: () => Promise<T>, { cost = 1, priority = 5 } = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.jobs.push({
        cost, priority, order: this.order++,
        run: () => void run().then(
          (value) => { this.backoff = 0; resolve(value); },
          (error: unknown) => {
            const { status, retryAfter } = error as { status?: number; retryAfter?: number };
            if (status === 429) this.pause((retryAfter ?? 0) * 1000);
            reject(error);
          },
        ),
      });
      this.jobs.sort((a, b) => a.priority - b.priority || a.order - b.order);
      this.work();
    });
  }

  private pause(asked: number): void {
    this.backoff = Math.min(Math.max(this.backoff * 2, 5_000), 120_000);
    this.pausedUntil = Date.now() + Math.max(this.backoff, asked);
  }

  private work(): void {
    clearTimeout(this.timer);
    const now = Date.now();
    this.spent = this.spent.filter((s) => s.at > now - 60_000);
    let wait = this.pausedUntil - now;
    while (wait <= 0 && this.jobs.length > 0) {
      const used = this.spent.reduce((sum, s) => sum + s.cost, 0);
      const job = this.jobs[0]!;
      if (used > 0 && used + job.cost > this.perMinute) {
        wait = this.spent[0]!.at + 60_000 - now;
        break;
      }
      this.jobs.shift();
      this.spent.push({ at: now, cost: job.cost });
      job.run();
    }
    if (this.jobs.length > 0) this.timer = setTimeout(() => this.work(), Math.max(wait, 50));
  }
}
