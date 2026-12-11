import { describe, expect, it } from 'vitest';
import { oklchOf, stateColor } from './color';

describe('stateColor', () => {
  it('hits the configured stops exactly', () => {
    expect(stateColor(0).toUpperCase()).toBe('#1ED47A');
    expect(stateColor(1).toUpperCase()).toBe('#C8202A');
  });

  it('stays saturated between stops (no muddy RGB midpoint)', () => {
    for (let d = 0; d <= 1; d += 0.05) {
      const c = oklchOf(stateColor(d));
      expect(c?.c ?? 0).toBeGreaterThan(0.12);
    }
  });

  it('clamps out-of-range input', () => {
    expect(stateColor(-1)).toBe(stateColor(0));
    expect(stateColor(2)).toBe(stateColor(1));
  });
});
