import { describe, expect, it } from 'vitest';
import { clamp01, clock, duration, minutesLeft } from './format';

describe('format', () => {
  it('clock', () => {
    expect(clock(1_500_000)).toBe('25:00');
    expect(clock(-5)).toBe('0:00');
    expect(clock(3_723_000)).toBe('1:02:03');
  });
  it('duration', () => {
    expect(duration(5_400_000)).toBe('1h 30m');
    expect(duration(7_200_000)).toBe('2h');
    expect(duration(20_000)).toBe('0m');
  });
  it('minutesLeft rounds up', () => {
    expect(minutesLeft(1)).toBe(1);
    expect(minutesLeft(0)).toBe(0);
    expect(minutesLeft(60_001)).toBe(2);
  });
  it('clamp01', () => {
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(2)).toBe(1);
  });
});
