import { describe, expect, it } from 'vitest';
import { clamp01, clock, duration, longDate, minutesLeft, plural, shortDate, weekday } from './format';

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
    expect(minutesLeft(61_000)).toBe(2);
    expect(minutesLeft(25 * 60_000 + 900)).toBe(25); // the clock is a moment behind
  });
  it('plural', () => {
    expect(plural(1, 'block')).toBe('1 block');
    expect(plural(0, 'block')).toBe('0 blocks');
    expect(plural(2, 'family', 'families')).toBe('2 families');
  });
  it('dates are English whatever the system speaks', () => {
    const d = new Date(2026, 11, 21, 9);
    expect([weekday(d), shortDate(d), longDate(d)]).toEqual(['Mon', 'Mon, Dec 21', 'Monday, Dec 21']);
  });
  it('clamp01', () => {
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(2)).toBe(1);
  });
});
