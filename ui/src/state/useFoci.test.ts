import { describe, expect, it } from 'vitest';
import type { FociState } from '../bridge';
import { baseState } from '../bridge/mock';
import { blockProgress, blockRemaining, reminderSoon } from './useFoci';

const MIN = 60_000;
const T0 = 1_000 * MIN;
const at = (over: { pausedMs?: number; awaySince?: number | null }): FociState => ({
  ...baseState(),
  session: {
    intent: 'write', startedAt: T0, blocksDone: 0, focusedMs: 0, driftMs: 0, meanD: 0, breakOffered: false, wasAwayMs: null, depth: [],
    awaySince: over.awaySince ?? null,
    block: { kind: 'work', startedAt: T0, plannedMs: 50 * MIN, pausedMs: over.pausedMs ?? 0, extensions: 0 },
  },
});

describe('the block clock', () => {
  it('counts down and goes over', () => {
    expect(blockRemaining(at({}), T0 + 20 * MIN)).toBe(30 * MIN);
    expect(blockProgress(at({}), T0 + 20 * MIN)).toBeCloseTo(0.4);
    expect(blockRemaining(at({}), T0 + 52 * MIN)).toBe(-2 * MIN);
    expect(blockProgress(at({}), T0 + 52 * MIN)).toBe(1);
  });
  it('waits while nobody is there', () => {
    const away = at({ awaySince: T0 + 20 * MIN });
    expect(blockRemaining(away, T0 + 35 * MIN)).toBe(30 * MIN);
    // Back again: the pause moved the end.
    expect(blockRemaining(at({ pausedMs: 15 * MIN }), T0 + 35 * MIN)).toBe(30 * MIN);
  });
  it('is nothing without a session', () => {
    expect(blockRemaining(baseState(), T0)).toBeUndefined();
    expect(blockProgress(undefined, T0)).toBe(0);
  });
});

it('a reminder is near in its last hour', () => {
  const tea = { id: 1, at: T0 + 61 * MIN, label: 'tea' };
  const s = { ...baseState(), alarms: [tea, { ...tea, id: 2, at: T0 + 90 * MIN }] };
  expect(reminderSoon(s, T0)).toBeUndefined();
  expect(reminderSoon(s, T0 + 2 * MIN)).toBe(tea);
  expect(reminderSoon(baseState(), T0)).toBeUndefined();
});
