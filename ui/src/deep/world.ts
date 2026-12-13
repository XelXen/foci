// The tank's world: water by depth zone, light shafts, the floor, plants, decor,
// marine snow and the murk that rolls in when attention drifts.
import type { Ctx } from './paint';

const TAU = Math.PI * 2;

/** Per zone: water top, water bottom, floor, light shafts, snow, plant kind. */
export const ZONE_LOOK = [
  { top: '#22b8cc', bottom: '#0b5f86', floor: '#d6bf86', floorDark: '#a88d58', rays: 0.17, snow: 8, plants: 'kelp' },
  { top: '#1595b8', bottom: '#0a4a74', floor: '#c7a36f', floorDark: '#8f7044', rays: 0.13, snow: 12, plants: 'coral' },
  { top: '#0f6c7d', bottom: '#073550', floor: '#5c6a48', floorDark: '#39452c', rays: 0.09, snow: 18, plants: 'kelp' },
  { top: '#0c3a63', bottom: '#061a35', floor: '#2b3548', floorDark: '#1a2131', rays: 0.035, snow: 26, plants: 'none' },
  { top: '#08183a', bottom: '#030915', floor: '#161e2e', floorDark: '#0c111b', rays: 0, snow: 34, plants: 'vent' },
  { top: '#050b1e', bottom: '#010308', floor: '#10141d', floorDark: '#07090e', rays: 0, snow: 40, plants: 'vent' },
  { top: '#02050f', bottom: '#000000', floor: '#0b0d13', floorDark: '#040508', rays: 0, snow: 46, plants: 'vent' },
] as const;

export type ZoneLook = (typeof ZONE_LOOK)[number];

export const floorY = (x: number, H: number) => H - 20 - Math.sin(x * 0.018 + 1.2) * 6 - Math.sin(x * 0.051) * 2.5;

function rnd(seed: number) {
  const a = Math.sin(seed * 127.1) * 43758.5453;
  return a - Math.floor(a);
}

/** Water, far rocks and the floor: drawn once per size/zone into a cache. */
export function paintStatic(ctx: Ctx, W: number, H: number, z: ZoneLook) {
  const gr = ctx.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, z.top);
  gr.addColorStop(1, z.bottom);
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, W, H);
  // surface shimmer band
  if (z.rays > 0) {
    const s = ctx.createLinearGradient(0, 0, 0, 40);
    s.addColorStop(0, `rgba(255,255,255,${z.rays * 1.4})`);
    s.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = s;
    ctx.fillRect(0, 0, W, 40);
  }
  // far rocks (a darker silhouette)
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, H - 46 - Math.sin(x * 0.011 + 0.5) * 18 - Math.sin(x * 0.037) * 7);
  ctx.lineTo(W, H);
  ctx.fill();
  // floor
  const fg = ctx.createLinearGradient(0, H - 34, 0, H);
  fg.addColorStop(0, z.floor);
  fg.addColorStop(1, z.floorDark);
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 4) ctx.lineTo(x, floorY(x, H));
  ctx.lineTo(W, H);
  ctx.fill();
  // pebbles
  for (let i = 0; i < 40; i++) {
    const x = rnd(i + 3) * W;
    const y = floorY(x, H) + 4 + rnd(i + 9) * 14;
    ctx.fillStyle = `rgba(0,0,0,${0.08 + rnd(i) * 0.1})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.5 + rnd(i + 5) * 3, 1 + rnd(i + 7) * 1.5, 0, 0, TAU);
    ctx.fill();
  }
}

export function paintRays(ctx: Ctx, W: number, H: number, z: ZoneLook, t: number) {
  if (z.rays <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const x = W * (0.1 + i * 0.22) + Math.sin(t * 0.15 + i * 1.7) * 18;
    const a = z.rays * (0.5 + 0.5 * Math.sin(t * 0.4 + i * 2.1));
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.85);
    g.addColorStop(0, `rgba(210,250,255,${a})`);
    g.addColorStop(1, 'rgba(210,250,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - 10, 0);
    ctx.lineTo(x + 14, 0);
    ctx.lineTo(x + 60, H * 0.85);
    ctx.lineTo(x + 18, H * 0.85);
    ctx.fill();
  }
  ctx.restore();
}

export function paintPlants(ctx: Ctx, W: number, H: number, z: ZoneLook, t: number) {
  if (z.plants === 'kelp') {
    for (let i = 0; i < 7; i++) {
      const x = rnd(i + 20) * W;
      const h = 50 + rnd(i + 30) * (H * 0.45);
      const base = floorY(x, H) + 4;
      ctx.strokeStyle = i % 2 ? 'rgba(46,140,80,0.85)' : 'rgba(80,160,70,0.75)';
      ctx.lineWidth = 4 + rnd(i) * 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, base);
      for (let s = 1; s <= 8; s++) {
        const u = s / 8;
        ctx.lineTo(x + Math.sin(t * 0.8 + u * 3 + i) * 10 * u, base - h * u);
      }
      ctx.stroke();
    }
  } else if (z.plants === 'coral') {
    const cols = ['#ff7a8a', '#ffb347', '#c77dff', '#ff5d73', '#7ee0c3'];
    for (let i = 0; i < 9; i++) {
      const x = rnd(i + 40) * W;
      const base = floorY(x, H) + 3;
      ctx.strokeStyle = cols[i % cols.length] ?? '#ff7a8a';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      const branch = (bx: number, by: number, a: number, len: number, d: number) => {
        if (d > 3) return;
        const ex = bx + Math.cos(a) * len + Math.sin(t * 0.6 + i) * d * 0.6;
        const ey = by + Math.sin(a) * len;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        branch(ex, ey, a - 0.45, len * 0.72, d + 1);
        branch(ex, ey, a + 0.45, len * 0.72, d + 1);
      };
      branch(x, base, -Math.PI / 2, 12 + rnd(i) * 10, 0);
    }
  } else if (z.plants === 'vent') {
    for (let i = 0; i < 2; i++) {
      const x = W * (0.25 + i * 0.5);
      const base = floorY(x, H) + 2;
      ctx.fillStyle = '#1b2230';
      ctx.beginPath();
      ctx.moveTo(x - 16, base);
      ctx.lineTo(x - 5, base - 30);
      ctx.lineTo(x + 5, base - 30);
      ctx.lineTo(x + 16, base);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,120,60,0.5)';
      ctx.fillRect(x - 4, base - 31, 8, 2);
      for (let k = 0; k < 6; k++) {
        const ph = (t * 0.25 + k / 6) % 1;
        ctx.fillStyle = `rgba(140,150,170,${0.22 * (1 - ph)})`;
        ctx.beginPath();
        ctx.arc(x + Math.sin(ph * 6 + k) * 6 * ph, base - 32 - ph * 70, 4 + ph * 10, 0, TAU);
        ctx.fill();
      }
    }
  }
}

/** Decor the user placed. Positions are fixed per item so the tank stays familiar. */
export function paintDecor(ctx: Ctx, W: number, H: number, placed: string[], t: number) {
  const on = new Set(placed);
  if (on.has('decor.aurora')) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = ['rgba(80,255,200,0.16)', 'rgba(120,140,255,0.14)', 'rgba(200,120,255,0.1)'][k] ?? '';
      ctx.lineWidth = 14 - k * 3;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 10) ctx.lineTo(x, 30 + k * 12 + Math.sin(x * 0.02 + t * 0.5 + k) * 10);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (on.has('decor.wreck')) {
    const x = W * 0.7, b = floorY(W * 0.7, H) + 6;
    ctx.fillStyle = 'rgba(20,24,32,0.75)';
    ctx.beginPath();
    ctx.moveTo(x - 70, b);
    ctx.lineTo(x - 60, b - 26);
    ctx.lineTo(x + 50, b - 34);
    ctx.lineTo(x + 70, b - 8);
    ctx.lineTo(x + 60, b);
    ctx.fill();
    ctx.fillRect(x - 6, b - 80, 4, 50);
    ctx.fillRect(x - 24, b - 70, 34, 3);
  }
  if (on.has('decor.arch')) {
    const x = W * 0.18, b = floorY(W * 0.18, H) + 4;
    ctx.fillStyle = '#5b5f6b';
    ctx.beginPath();
    ctx.moveTo(x - 34, b);
    ctx.quadraticCurveTo(x - 36, b - 58, x, b - 60);
    ctx.quadraticCurveTo(x + 36, b - 58, x + 34, b);
    ctx.lineTo(x + 20, b);
    ctx.quadraticCurveTo(x + 18, b - 40, x, b - 42);
    ctx.quadraticCurveTo(x - 18, b - 40, x - 20, b);
    ctx.fill();
  }
  if (on.has('decor.chest')) {
    const x = W * 0.42, b = floorY(W * 0.42, H) + 4;
    ctx.fillStyle = '#7a4b22';
    ctx.fillRect(x - 13, b - 14, 26, 14);
    ctx.fillStyle = '#9a6330';
    ctx.beginPath();
    ctx.ellipse(x, b - 14, 13, 6, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(x - 2, b - 12, 4, 5);
    for (let k = 0; k < 4; k++) {
      const ph = (t * 0.35 + k / 4) % 1;
      ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - ph)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x + Math.sin(ph * 9 + k) * 4, b - 20 - ph * (H * 0.6), 2 + ph * 2, 0, TAU);
      ctx.stroke();
    }
  }
  if (on.has('decor.anemone')) {
    const x = W * 0.86, b = floorY(W * 0.86, H) + 4;
    ctx.strokeStyle = '#ff7aa8';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let k = 0; k < 11; k++) {
      const a = -Math.PI / 2 + (k - 5) * 0.2;
      const len = 18 + (k % 3) * 4;
      ctx.beginPath();
      ctx.moveTo(x, b - 4);
      ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.6, b - 4 + Math.sin(a) * len * 0.6, x + Math.cos(a) * len + Math.sin(t * 1.3 + k) * 3, b - 4 + Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.fillStyle = '#d94f84';
    ctx.beginPath();
    ctx.ellipse(x, b - 3, 9, 5, 0, 0, TAU);
    ctx.fill();
  }
  if (on.has('decor.lantern')) {
    const x = W * 0.58, b = floorY(W * 0.58, H) + 2;
    ctx.fillStyle = '#39404d';
    ctx.fillRect(x - 1.5, b - 44, 3, 44);
    ctx.save();
    ctx.shadowColor = '#ffd27a';
    ctx.shadowBlur = 18 + Math.sin(t * 2) * 4;
    ctx.fillStyle = '#ffe2a0';
    ctx.beginPath();
    ctx.ellipse(x, b - 50, 6, 8, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    const glow = ctx.createRadialGradient(x, b - 50, 2, x, b - 50, 60);
    glow.addColorStop(0, 'rgba(255,210,122,0.22)');
    glow.addColorStop(1, 'rgba(255,210,122,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 60, b - 110, 120, 120);
  }
}

export interface Mote { x: number; y: number; r: number; v: number; ph: number; bubble: boolean }

export function makeMotes(W: number, H: number, z: ZoneLook): Mote[] {
  const out: Mote[] = [];
  for (let i = 0; i < z.snow; i++) out.push({ x: rnd(i + 1) * W, y: rnd(i + 2) * H, r: 0.6 + rnd(i + 3) * 1.4, v: 3 + rnd(i + 4) * 6, ph: rnd(i + 5) * TAU, bubble: false });
  for (let i = 0; i < 6; i++) out.push({ x: rnd(i + 70) * W, y: rnd(i + 80) * H, r: 1.5 + rnd(i + 90) * 2.5, v: -(14 + rnd(i) * 16), ph: rnd(i + 6) * TAU, bubble: true });
  return out;
}

export function stepMotes(ctx: Ctx, motes: Mote[], H: number, dt: number, t: number) {
  for (const m of motes) {
    m.y += m.v * dt;
    if (m.y > H) m.y = -4;
    if (m.y < -6) m.y = H - 20;
    const x = m.x + Math.sin(t * 0.6 + m.ph) * 4;
    if (m.bubble) {
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(x, m.y, m.r, 0, TAU);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(220,235,255,0.35)';
      ctx.beginPath();
      ctx.arc(x, m.y, m.r, 0, TAU);
      ctx.fill();
    }
  }
}

/** Drift murk: silt that clouds the water while attention wanders. */
export function paintMurk(ctx: Ctx, W: number, H: number, d: number, t: number) {
  if (d < 0.05) return;
  const a = Math.min(0.6, d * 0.62);
  ctx.fillStyle = `rgba(70,60,40,${a * 0.55})`;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 6; i++) {
    const x = (W * (i / 5) + t * 6 * (i % 2 ? 1 : -1)) % (W + 120) - 60;
    const g = ctx.createRadialGradient(x, H * (0.3 + (i % 3) * 0.22), 4, x, H * (0.3 + (i % 3) * 0.22), 90);
    g.addColorStop(0, `rgba(110,95,60,${a * 0.5})`);
    g.addColorStop(1, 'rgba(110,95,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
}
