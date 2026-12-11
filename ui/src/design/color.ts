// State color, interpolated in OKLCH (never RGB: RGB mixes through mud).
import { formatHex, interpolate, parse, type Oklch } from 'culori';
import glowConfig from '../../../config/glow.json';

const stops = glowConfig.stops;

/** Hex color for drift level d ∈ [0, 1]. */
export function stateColor(d: number): string {
  const x = Math.min(1, Math.max(0, d));
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!;
    const b = stops[i]!;
    if (x <= b.d) {
      const t = (x - a.d) / (b.d - a.d || 1);
      return formatHex(interpolate([a.color, b.color], 'oklch')(t)) ?? a.color;
    }
  }
  return stops[stops.length - 1]!.color;
}

export const restColor = glowConfig.rest;

/** OKLCH components, for tests and the dev inspector. */
export function oklchOf(hex: string): Oklch | undefined {
  const c = parse(hex);
  return c ? (interpolate([c, c], 'oklch')(0) as Oklch) : undefined;
}
