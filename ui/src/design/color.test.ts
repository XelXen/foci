import { converter } from 'culori';
import { describe, expect, it } from 'vitest';
import { stateColor } from './color';

const oklch = converter('oklch');

describe('stateColor', () => {
  it('hits the configured stops exactly', () => {
    expect(stateColor(0).toUpperCase()).toBe('#1ED47A');
    expect(stateColor(1).toUpperCase()).toBe('#C8202A');
  });

  it('stays saturated between stops (no muddy RGB midpoint)', () => {
    for (let d = 0; d <= 1; d += 0.05) {
      expect(oklch(stateColor(d))?.c ?? 0).toBeGreaterThan(0.12);
    }
  });

  it('clamps out-of-range input', () => {
    expect(stateColor(-1)).toBe(stateColor(0));
    expect(stateColor(2)).toBe(stateColor(1));
  });
});
