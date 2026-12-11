import { describe, expect, it } from 'vitest';
import { TokenBucket, backoffMs, type Timer } from './ratelimit.ts';

function fakeTimer(): Timer & { t: number } {
  const f = { t: 0, now: () => f.t, sleep: async (ms: number) => void (f.t += ms) };
  return f;
}

describe('TokenBucket', () => {
  it('never exceeds the configured rate over a minute', async () => {
    const timer = fakeTimer();
    const b = new TokenBucket(32, 4, timer);
    let n = 0;
    while (timer.t < 60_000) {
      await b.take();
      if (timer.t < 60_000) n++;
    }
    expect(n).toBeLessThanOrEqual(32 + 4);
    expect(n).toBeGreaterThanOrEqual(32);
  });

  it('only ever lowers the rate', () => {
    const b = new TokenBucket(32, 4, fakeTimer());
    b.setRpm(20);
    b.setRpm(40);
    expect(b.currentRpm).toBe(20);
  });
});

describe('backoffMs', () => {
  it('doubles with jitter and caps', () => {
    expect(backoffMs(0, () => 0.5)).toBe(1000);
    expect(backoffMs(3, () => 0.5)).toBe(8000);
    expect(backoffMs(20, () => 1)).toBe(75_000);
    expect(backoffMs(2, () => 0)).toBe(3000);
  });
});
