import { describe, expect, it } from 'vitest';
import { bandOf, glowOpacity, initialGlowModel, stepGlow, type GlowEffect } from './glowModel';

function play(ds: number[]): GlowEffect[] {
  let m = initialGlowModel;
  return ds.map((d) => {
    const r = stepGlow(m, d);
    m = r.model;
    return r.effect;
  });
}

describe('glow model', () => {
  it('maps D to bands', () => {
    expect([0, 0.39, 0.4, 0.7, 0.9].map((d) => bandOf(d))).toEqual([
      'calm', 'calm', 'amber', 'ember', 'red',
    ]);
  });

  it('flinches once per band per episode, never repeating', () => {
    const fx = play([0, 0.45, 0.5, 0.42, 0.47, 0.7, 0.9, 0.95]);
    expect(fx.filter((f) => f === 'flinch')).toHaveLength(3);
    expect(fx).toEqual([null, 'flinch', null, null, null, 'flinch', 'flinch', null]);
  });

  it('blooms on recovery after a real episode, and resets flinches', () => {
    const fx = play([0.5, 0.3, 0.1, 0.05, 0.45]);
    expect(fx).toEqual(['flinch', null, 'bloom', null, 'flinch']);
  });

  it('does not bloom after a tiny wobble', () => {
    expect(play([0.1, 0.25, 0.1, 0])).toEqual([null, null, null, null]);
  });

  it('opacity spans min..max monotonically', () => {
    expect(glowOpacity(0)).toBeCloseTo(0.26);
    expect(glowOpacity(1)).toBeCloseTo(0.82);
    for (let d = 0; d < 1; d += 0.05) expect(glowOpacity(d + 0.05)).toBeGreaterThan(glowOpacity(d));
  });
});
