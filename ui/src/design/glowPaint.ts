// The edge light, painted per pixel into a canvas (ADR 0002, design pass 2).
//
// CSS gradients quantise to 8 bits per channel *after* blending, and a dim
// colour fading over a dark screen only has a handful of levels to fade
// through, so it bands visibly. Painting it ourselves lets us dither every
// pixel (sub-LSB noise) and shape the light freely: a hot rim hugging the
// screen edge, a saturated body, a wide haze, and neighbouring hues drifting
// slowly along the edge, like system assistant edge lights.
//
// Pure functions only: the component owns the canvas and the tick.
import { converter, parse } from 'culori';

const toOklch = converter('oklch');
const toRgb = converter('rgb');

export interface PaintInput {
  /** Base (state) colour as hex. */
  color: string;
  /** Deep ink for light backgrounds: darker, no white-hot rim. */
  dark: boolean;
}

/** Light profile across the strip, by distance from the screen edge in CSS px.
 *  Returns intensity (0..~1) and how far the colour is pushed towards white. */
export function profile(u: number): { i: number; hot: number } {
  // Thin but unmistakable: a bright 2–3 px rim, a short saturated body, and
  // just enough haze that it reads as light rather than a painted line.
  const rim = Math.exp(-((u / 1.6) ** 2));
  const body = Math.exp(-((u / 7) ** 2));
  const haze = Math.exp(-((u / 22) ** 2));
  return { i: Math.min(1, 0.95 * rim + 0.7 * body + 0.3 * haze), hot: 0.6 * Math.exp(-((u / 2.6) ** 2)) };
}

/** Fade along the edge, t ∈ [0, 1] from top to bottom: a smooth bell with no
 *  visible end. */
export function along(t: number): number {
  if (t <= 0 || t >= 1) return 0;
  const bell = (1 - Math.cos(2 * Math.PI * t)) / 2;
  return bell ** 1.15;
}

/** Hue offset (degrees) at position t along the edge, periodic with period 1
 *  so the painted strip tiles seamlessly: the flow is then just a translate of
 *  the strip (compositor-only), never a repaint. */
export function hueShift(t: number): number {
  return 32 * Math.sin(2 * Math.PI * t) + 14 * Math.sin(4 * Math.PI * t + 1.3);
}

/** CSS mask (to bottom) that applies `along` to a static box. */
export function alongMask(stops = 16): string {
  const parts: string[] = [];
  for (let i = 0; i <= stops; i++) {
    const t = i / stops;
    parts.push(`rgb(0 0 0 / ${along(t).toFixed(3)}) ${(t * 100).toFixed(2)}%`);
  }
  return `linear-gradient(to bottom, ${parts.join(', ')})`;
}

/** Interleaved gradient noise in [0, 1): deterministic, blue-ish, cheap. */
export function ign(x: number, y: number): number {
  const v = 52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1);
  return v - Math.floor(v);
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function rowColors(input: PaintInput, rows: number, period: number): Float32Array {
  const base = toOklch(parse(input.color) ?? parse('#1ed47a')!)!;
  const out = new Float32Array(rows * 3);
  const l0 = input.dark ? (base.l ?? 0.7) * 0.6 : base.l ?? 0.7;
  const c0 = (base.c ?? 0.1) * (input.dark ? 1.2 : 1.05);
  for (let y = 0; y < rows; y++) {
    const t = (y + 0.5) / period;
    const h = (base.h ?? 150) + hueShift(t);
    // A little lift where the hue bands crest, so the colour feels lit, not flat.
    const lift = 0.04 * Math.sin(2 * Math.PI * t + 0.6);
    const rgb = toRgb({ mode: 'oklch', l: clamp(l0 + (input.dark ? -lift : lift)), c: c0, h });
    out[y * 3] = clamp(rgb.r);
    out[y * 3 + 1] = clamp(rgb.g);
    out[y * 3 + 2] = clamp(rgb.b);
  }
  return out;
}

/** Paint the light into an RGBA buffer `w`×`h` device px, the screen edge on
 *  the right, `scale` device px per CSS px. Unpremultiplied, as ImageData wants.
 *  With `period` (rows), paint a seamless strip for the flow (no end fade: the
 *  container masks it); otherwise one light with both ends faded. */
export function paintGlow(data: Uint8ClampedArray, w: number, h: number, scale: number, input: PaintInput, period?: number): void {
  const rows = rowColors(input, h, period ?? h);
  const prof = new Float32Array(w * 2);
  for (let x = 0; x < w; x++) {
    const p = profile((w - 1 - x + 0.5) / scale);
    prof[x * 2] = p.i;
    prof[x * 2 + 1] = input.dark ? 0 : p.hot;
  }
  for (let y = 0; y < h; y++) {
    const m = period ? 1 : along((y + 0.5) / h);
    const r0 = rows[y * 3]!, g0 = rows[y * 3 + 1]!, b0 = rows[y * 3 + 2]!;
    let o = y * w * 4;
    for (let x = 0; x < w; x++, o += 4) {
      const a = prof[x * 2]! * m;
      if (a < 0.0005) {
        data[o + 3] = 0;
        continue;
      }
      const hot = prof[x * 2 + 1]! * m;
      const n = ign(x, y) - 0.5; // ±½ LSB: dithers away the 8-bit steps
      data[o] = 255 * (r0 + (1 - r0) * hot) + n;
      data[o + 1] = 255 * (g0 + (1 - g0) * hot) + n;
      data[o + 2] = 255 * (b0 + (1 - b0) * hot) + n;
      data[o + 3] = 255 * a + n * 1.5;
    }
  }
}
