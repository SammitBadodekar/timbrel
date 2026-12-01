/** In-process work queue with a global concurrency cap. */
export class WorkQueue {
  private active = 0;
  private waiting: (() => void)[] = [];
  constructor(
    readonly concurrency: number,
    readonly maxWaiting = 50,
  ) {}
  get running() {
    return this.active;
  }
  get queued() {
    return this.waiting.length;
  }
  get full() {
    return this.waiting.length >= this.maxWaiting;
  }
  /** Runs `task` once a slot is free. Never rejects because of the queue itself. */
  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency)
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }
  /** Resolves when nothing is running or waiting (tests, shutdown). */
  async idle() {
    while (this.active || this.waiting.length)
      await new Promise((r) => setTimeout(r, 5));
  }
}

/** Sliding-window counter per key (e.g. 10 imports per user per hour). */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    readonly limit: number,
    readonly windowMs: number,
    private now: () => number = Date.now,
  ) {}
  /** Records a hit and returns true, or returns false when over the limit. */
  take(key: string): boolean {
    const now = this.now(),
      recent = (this.hits.get(key) ?? []).filter(
        (t) => now - t < this.windowMs,
      );
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
  /** Gives a hit back (the request failed before doing any work). */
  refund(key: string) {
    this.hits.get(key)?.pop();
  }
  reset() {
    this.hits.clear();
  }
}
