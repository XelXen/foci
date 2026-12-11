import { describe, expect, it } from 'vitest';
import { createMockBridge } from './mock';

describe('mock bridge', () => {
  it('clamps drift like the Rust side and notifies listeners', async () => {
    const b = createMockBridge();
    const seen: number[] = [];
    const off = await b.onGlow((s) => seen.push(s.d ?? -1));
    await b.setDrift(1.4, 'focus');
    await b.setDrift(-1, 'focus');
    await b.setDrift(Number.NaN, 'focus');
    off();
    await b.setDrift(0.5, 'focus');
    expect(seen).toEqual([1, 0, 0]);
    expect((await b.getGlowState()).d).toBe(0.5);
  });
});
