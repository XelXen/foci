// Colour and shared drawing helpers for The Deep. Genes shift each species'
// colours, so offspring visibly differ from their parents.
import type { Genome } from '../bridge';

export type Ctx = CanvasRenderingContext2D;

export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export const hsl = (h: number, s: number, l: number, a = 1) =>
  `hsla(${((h % 360) + 360) % 360},${Math.round(Math.min(1, Math.max(0, s)) * 100)}%,${Math.round(Math.min(1, Math.max(0, l)) * 100)}%,${a})`;

export interface Palette {
  body: string;
  bodyDark: string;
  bodyLight: string;
  accent: string;
  accentDark: string;
  glow: string;
  h: number;
  s: number;
  l: number;
}

/** Species colours after the genome's hue shift and saturation. */
export function palette(colors: string[], g: Genome): Palette {
  const [h0, s0, l0] = hexToHsl(colors[0] ?? '#ffffff');
  const [h1, s1, l1] = hexToHsl(colors[1] ?? colors[0] ?? '#ffffff');
  const shift = (g.hue - 0.5) * 140;
  const sat = Math.min(1.3, g.saturation / 0.72);
  const albino = g.saturation < 0.12;
  const h = h0 + shift, s = albino ? 0.05 : s0 * sat, l = albino ? Math.max(0.82, l0) : l0;
  const ha = h1 + shift, sa = albino ? 0.25 : s1 * sat, la = albino ? 0.75 : l1;
  return {
    body: hsl(h, s, l),
    bodyDark: hsl(h, s, l * 0.62),
    bodyLight: hsl(h, s * 0.9, Math.min(0.95, l + (1 - l) * 0.45)),
    accent: hsl(ha, sa, la),
    accentDark: hsl(ha, sa, la * 0.6),
    glow: albino ? hsl(190, 0.9, 0.75) : hsl(ha, Math.max(0.7, sa), Math.max(0.6, la)),
    h, s, l,
  };
}

export function eye(ctx: Ctx, x: number, y: number, r: number, glow = false) {
  ctx.fillStyle = glow ? 'rgba(220,255,250,0.95)' : '#f7fbff';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0b0f17';
  ctx.beginPath();
  ctx.arc(x + r * 0.18, y, r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(x + r * 0.42, y - r * 0.32, r * 0.24, 0, Math.PI * 2);
  ctx.fill();
}

/** Pattern inside the current clip: stripes, spots or bands by gene. */
export function pattern(ctx: Ctx, g: Genome, L: number, H: number, p: Palette, seed: number) {
  if (g.pattern < 0.25) return;
  ctx.fillStyle = p.accent;
  ctx.globalAlpha = 0.85;
  if (g.pattern < 0.5) {
    const n = 3 + Math.round(g.pattern * 6);
    for (let i = 0; i < n; i++) {
      const x = -L * 0.35 + (i + 0.5) * (L * 0.75 / n);
      ctx.fillRect(x - L * 0.025, -H, L * 0.05, H * 2);
    }
  } else if (g.pattern < 0.75) {
    for (let i = 0; i < 9; i++) {
      const a = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
      const fx = a - Math.floor(a);
      const b = Math.sin(seed * 4.1 + i * 9.7) * 1000;
      const fy = b - Math.floor(b);
      ctx.beginPath();
      ctx.arc(-L * 0.3 + fx * L * 0.65, (fy - 0.5) * H * 0.8, L * 0.035, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    for (const x of [-L * 0.12, L * 0.18]) {
      ctx.fillRect(x - L * 0.07, -H, L * 0.14, H * 2);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (const x of [-L * 0.12, L * 0.18]) {
      ctx.fillRect(x - L * 0.085, -H, L * 0.018, H * 2);
      ctx.fillRect(x + L * 0.067, -H, L * 0.018, H * 2);
    }
  }
  ctx.globalAlpha = 1;
}

/** Glowing photophores along a line, for deep creatures. */
export function photophores(ctx: Ctx, g: Genome, p: Palette, pts: [number, number][], t: number) {
  if (g.glow < 0.45) return;
  const a = (g.glow - 0.45) / 0.55;
  ctx.save();
  ctx.shadowColor = p.glow;
  ctx.shadowBlur = 8;
  ctx.fillStyle = p.glow;
  pts.forEach(([x, y], i) => {
    ctx.globalAlpha = a * (0.6 + 0.4 * Math.sin(t * 2.4 + i * 1.3));
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

export function bodyGradient(ctx: Ctx, H: number, p: Palette) {
  const gr = ctx.createLinearGradient(0, -H / 2, 0, H / 2);
  gr.addColorStop(0, p.bodyDark);
  gr.addColorStop(0.45, p.body);
  gr.addColorStop(1, p.bodyLight);
  return gr;
}
