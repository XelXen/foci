import { describe, expect, it } from 'vitest';
import { createMockBridge } from './mock';
import { readGoal } from './mockGoals';
import { depthProfile, insights } from './mockStats';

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

  it('runs a session through break and end, and keeps the recap until it was seen', async () => {
    const { api } = createMockBridge();
    await api.startSession('write', 25, null);
    const s = await api.getState();
    expect([s.session?.block.plannedMs, s.workMinutes, s.recentGoals[0]]).toEqual([25 * 60_000, 25, 'write']);
    await api.startBreak(null);
    expect((await api.getState()).glow.phase).toBe('break');
    expect((await api.endSession())?.intent).toBe('write');
    expect((await api.getState()).recap?.intent).toBe('write');
    await api.dismissRecap();
    expect((await api.getState()).recap).toBeNull();
  });

  it('keeps a correction per goal, and "always" replaces it', async () => {
    const { api } = createMockBridge();
    await api.startSession('write', 25, null);
    const c = await api.correctActivity('offTask');
    expect([c?.goal, (await api.getState()).activity?.class]).toEqual(['write', 'offTask']);
    expect(await api.setCorrection(c?.place ?? '', null, 'offTask')).toHaveLength(1);
    expect(await api.removeCorrection(c?.place ?? '', null)).toHaveLength(0);
    expect((await api.getState()).activity?.class).toBe('onTask');
  });

  it('reads a goal and has a history that never changes', () => {
    // As the core reads it (crates/foci-core/src/goal.rs).
    expect(readGoal('Write the biology essay')).toEqual({ kinds: ['Writing', 'Studying'], about: ['biology'] });
    const now = Date.parse('2026-12-10T14:00:00Z');
    expect(insights(false, 26, 0, now)).toEqual(insights(false, 26, 0, now));
    expect(depthProfile(10).at(-1)).toBeGreaterThan(0.65);
  });
});
