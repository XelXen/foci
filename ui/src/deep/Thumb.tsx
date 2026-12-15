// A still portrait of a creature (field guide, cards, the hatch reveal).
import { useEffect, useRef } from 'react';
import type { Genome } from '../bridge';
import { drawCreature } from './creatures';
import { palette } from './paint';

export const NEUTRAL: Genome = { size: 0.5, speed: 0.5, hue: 0.5, saturation: 0.72, pattern: 0.1, fins: 0.5, tail: 0.5, eyes: 0.5, glow: 0.08, schooling: 0.4, bite: 0.1 };
const SCALE: Record<string, number> = { whale: 0.62, shark: 0.66, eel: 0.6, ray: 0.62, jelly: 0.7, seahorse: 0.7, octopus: 0.62, squid: 0.62, crab: 0.62, star: 0.75, school: 1, angler: 0.62 };

export function Thumb({ kind, colors, genome = NEUTRAL, w = 64, h = 48, hidden = false, glow = false }: {
  kind: string;
  colors: string[];
  genome?: Genome;
  w?: number;
  h?: number;
  /** Undiscovered: a silhouette. */
  hidden?: boolean;
  glow?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = w * dpr;
    c.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const g = glow ? { ...genome, glow: Math.max(genome.glow, 0.75) } : genome;
    const L = Math.min(w * 0.78, h * 1.25) * (SCALE[kind] ?? 0.72) / 0.72 * 0.72;
    ctx.save();
    ctx.translate(w / 2 + (kind === 'eel' ? -L * 0.05 : 0), h / 2 + (kind === 'crab' ? L * 0.08 : 0));
    drawCreature(ctx, { kind: kind === 'school' ? 'fish' : kind, L, g, p: palette(colors, g), t: 0.4, seed: 1, beat: 0.4 });
    ctx.restore();
    if (hidden) {
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = 'rgba(160,180,210,0.16)';
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
  }, [kind, colors, genome, w, h, hidden, glow]);
  return <canvas ref={ref} style={{ width: w, height: h, display: 'block' }} aria-hidden />;
}
