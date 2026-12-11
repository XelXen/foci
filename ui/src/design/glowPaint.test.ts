import { describe, expect, it } from 'vitest';
import { along, alongMask, hueShift, ign, paintGlow, profile } from './glowPaint';

describe('glowPaint', () => {
  it('is brightest at the screen edge and fades inward', () => {
    expect(profile(0).i).toBeGreaterThan(profile(8).i);
    expect(profile(8).i).toBeGreaterThan(profile(40).i);
    expect(profile(110).i).toBeLessThan(0.01);
    expect(profile(0).hot).toBeGreaterThan(profile(6).hot);
  });

  it('fades to nothing at both ends along the edge', () => {
    expect(along(0)).toBe(0);
    expect(along(1)).toBe(0);
    expect(along(0.5)).toBeCloseTo(1);
    expect(along(0.1)).toBeLessThan(along(0.3));
  });

  it('dither noise stays within [0, 1)', () => {
    for (let i = 0; i < 500; i++) {
      const n = ign(i * 7, i * 13);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
  });

  it('paints opaque light at the edge, nothing far from it', () => {
    const w = 110, h = 40;
    const data = new Uint8ClampedArray(w * h * 4);
    paintGlow(data, w, h, 1, { color: '#C8202A', dark: false });
    const at = (x: number, y: number) => data.slice((y * w + x) * 4, (y * w + x) * 4 + 4);
    const edge = at(w - 1, h / 2), inner = at(0, h / 2), end = at(w - 1, 0);
    expect(edge[3]).toBeGreaterThan(200);
    expect(inner[3]).toBeLessThan(3);
    expect(end[3]).toBeLessThan(edge[3]! / 10);
    expect(edge[0]).toBeGreaterThan(edge[2]!); // still red, though white-hot
  });

  it('dark ink has no white-hot rim', () => {
    const w = 110, h = 40;
    const lit = new Uint8ClampedArray(w * h * 4), ink = new Uint8ClampedArray(w * h * 4);
    paintGlow(lit, w, h, 1, { color: '#1ED47A', dark: false });
    paintGlow(ink, w, h, 1, { color: '#1ED47A', dark: true });
    const o = ((h / 2) * w + w - 1) * 4;
    expect(ink[o]! + ink[o + 1]! + ink[o + 2]!).toBeLessThan(lit[o]! + lit[o + 1]! + lit[o + 2]!);
  });

  it('flow strip tiles seamlessly', () => {
    expect(hueShift(0)).toBeCloseTo(hueShift(1));
    expect(hueShift(0.3)).toBeCloseTo(hueShift(1.3));
    const w = 8, period = 20;
    const data = new Uint8ClampedArray(w * period * 2 * 4);
    paintGlow(data, w, period * 2, 1, { color: '#C8202A', dark: false }, period);
    const row = (y: number) => [...data.slice(y * w * 4, (y + 1) * w * 4)].filter((_, i) => i % 4 !== 3);
    // Same colour one period apart (up to the dither).
    row(3).forEach((v, i) => expect(Math.abs(v - row(3 + period)[i]!)).toBeLessThanOrEqual(1));
  });

  it('mask is the along() bell', () => {
    expect(alongMask(4)).toContain('rgb(0 0 0 / 1.000) 50.00%');
    expect(alongMask(4)).toMatch(/^linear-gradient\(to bottom, rgb\(0 0 0 \/ 0\.000\) 0\.00%/);
  });
});
