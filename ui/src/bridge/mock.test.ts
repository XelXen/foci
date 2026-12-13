import { describe, expect, it } from 'vitest';
import { createMockBridge, fakeHistory } from './mock';

describe('mock bridge', () => {
  it('clamps drift like the Rust side and notifies listeners', async () => {
    const { api, on } = createMockBridge();
    const seen: number[] = [];
    const off = await on.glow((s) => seen.push(s.d ?? -1));
    await api.setDrift(1.4, 'focus');
    await api.setDrift(-1, 'focus');
    await api.setDrift(Number.NaN, 'focus');
    off();
    await api.setDrift(0.5, 'focus');
    expect(seen).toEqual([1, 0, 0]);
    expect((await api.getGlowState()).d).toBe(0.5);
  });

  it('runs a session through break and end', async () => {
    const { api } = createMockBridge();
    await api.startSession('write', 25, null);
    expect((await api.getState()).session?.block.plannedMs).toBe(25 * 60_000);
    await api.startBreak(null);
    expect((await api.getState()).glow.phase).toBe('break');
    const recap = await api.endSession();
    expect(recap?.intent).toBe('write');
    expect((await api.ledger(null)).length).toBe(1);
  });

  it('fake history is deterministic', () => {
    expect(fakeHistory(30)).toEqual(fakeHistory(30));
  });
});
