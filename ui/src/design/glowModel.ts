// Pure state machine deciding when the glow flinches and blooms (PLAN.md §1.2).
// No timers, no DOM: the component feeds it D samples and plays the effects.
import glowConfig from '../../../config/glow.json';

export type Band = 'calm' | 'amber' | 'ember' | 'red';
export type GlowEffect = 'flinch' | 'bloom' | null;

export interface GlowModel {
  band: Band;
  /** Bands already flinched in the current drift episode. */
  flinched: Band[];
  /** Highest D seen since the last bloom (an episode is "real" above bloom.minPeak). */
  peak: number;
}

export const initialGlowModel: GlowModel = { band: 'calm', flinched: [], peak: 0 };

const order: Band[] = ['calm', 'amber', 'ember', 'red'];

export function bandOf(d: number, bands = glowConfig.bands): Band {
  if (d >= bands.red) return 'red';
  if (d >= bands.ember) return 'ember';
  if (d >= bands.amber) return 'amber';
  return 'calm';
}

export function stepGlow(
  m: GlowModel,
  d: number,
  cfg = glowConfig,
): { model: GlowModel; effect: GlowEffect } {
  const band = bandOf(d, cfg.bands);
  const peak = Math.max(m.peak, d);
  // Recovery bloom: back under the threshold after a real drift episode.
  if (d < cfg.bloom.below && m.peak >= cfg.bloom.minPeak) {
    return { model: { band, flinched: [], peak: d }, effect: 'bloom' };
  }
  const rising = order.indexOf(band) > order.indexOf(m.band);
  if (rising && band !== 'calm' && !m.flinched.includes(band)) {
    return { model: { band, flinched: [...m.flinched, band], peak }, effect: 'flinch' };
  }
  return { model: { band, flinched: m.flinched, peak }, effect: null };
}

/** Base opacity for a drift level: 0.16 at rest, rising with an ease-in curve. */
export function glowOpacity(d: number, o = glowConfig.opacity): number {
  return o.min + (o.max - o.min) * Math.pow(d, o.curve);
}

export function glowHeight(d: number, h = glowConfig.height): number {
  return h.min + (h.max - h.min) * d;
}

export const shouldPulse = (d: number, reducedMotion: boolean): boolean =>
  !reducedMotion && d >= glowConfig.pulseAbove;
