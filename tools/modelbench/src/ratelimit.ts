// Token bucket shared across roles, plus jittered exponential backoff.
// Time is injected so tests run instantly.

export interface Timer {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const realTimer: Timer = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/** Allows `rpm` requests per minute on average, with bursts up to `burst`. */
export class TokenBucket {
  private tokens: number;
  private last: number;
  constructor(
    private rpm: number,
    private burst: number,
    private timer: Timer = realTimer,
  ) {
    this.tokens = burst;
    this.last = timer.now();
  }

  /** Lower the rate after observing a 429 (never raise it during a run). */
  setRpm(rpm: number): void {
    this.refill();
    this.rpm = Math.min(this.rpm, rpm);
  }

  get currentRpm(): number {
    return this.rpm;
  }

  private refill(): void {
    const now = this.timer.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) * this.rpm) / 60_000);
    this.last = now;
  }

  async take(): Promise<void> {
    for (;;) {
      this.refill();
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      await this.timer.sleep(((1 - this.tokens) * 60_000) / this.rpm);
    }
  }
}

/** Delay before retry `attempt` (0-based): base·2^attempt with ±25% jitter, capped. */
export function backoffMs(attempt: number, rand: () => number = Math.random, base = 1000, cap = 60_000): number {
  const raw = Math.min(cap, base * 2 ** attempt);
  return Math.round(raw * (0.75 + rand() * 0.5));
}
