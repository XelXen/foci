// Body plans for The Deep. Each creature is drawn at the origin facing +x,
// L pixels long, from its species colours and its genome (ADR 0008).
import type { Genome } from '../bridge';
import { big, nautilus, octopus, star, teeth, turtle } from './bodies';
import { bodyGradient, eye, pattern, photophores, type Ctx, type Palette } from './paint';

export interface Look {
  kind: string;
  L: number;
  g: Genome;
  p: Palette;
  t: number;
  seed: number;
  /** Tail beat speed (0 when resting). */
  beat: number;
}

const TAU = Math.PI * 2;

function fishBody(ctx: Ctx, L: number, H: number) {
  ctx.beginPath();
  ctx.moveTo(L * 0.5, 0);
  ctx.bezierCurveTo(L * 0.42, -H * 0.62, -L * 0.18, -H * 0.62, -L * 0.36, -H * 0.12);
  ctx.lineTo(-L * 0.36, H * 0.12);
  ctx.bezierCurveTo(-L * 0.18, H * 0.62, L * 0.42, H * 0.62, L * 0.5, 0);
  ctx.closePath();
}

function fish(ctx: Ctx, k: Look, slim = 1) {
  const { L, g, p, t, beat } = k;
  const H = L * (0.38 + g.fins * 0.16) * slim;
  const w = Math.sin(t * (6 + g.speed * 8)) * beat;
  // tail
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  const tl = L * (0.2 + g.tail * 0.18);
  ctx.moveTo(-L * 0.32, 0);
  ctx.quadraticCurveTo(-L * 0.4 - tl * 0.5, w * H * 0.25, -L * 0.36 - tl, -H * (0.35 + g.tail * 0.3) + w * H * 0.35);
  ctx.quadraticCurveTo(-L * 0.38 - tl * 0.6, w * H * 0.3, -L * 0.36 - tl, H * (0.35 + g.tail * 0.3) + w * H * 0.35);
  ctx.closePath();
  ctx.fill();
  // dorsal fin
  ctx.fillStyle = p.accentDark;
  ctx.beginPath();
  ctx.moveTo(L * 0.18, -H * 0.42);
  ctx.quadraticCurveTo(-L * 0.02, -H * (0.75 + g.fins * 0.6), -L * 0.2, -H * 0.36);
  ctx.closePath();
  ctx.fill();
  // body
  ctx.save();
  fishBody(ctx, L, H);
  ctx.fillStyle = bodyGradient(ctx, H, p);
  ctx.fill();
  ctx.clip();
  pattern(ctx, g, L, H, p, k.seed);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(-L * 0.3, -H * 0.42, L * 0.7, H * 0.1);
  ctx.restore();
  // pectoral fin
  ctx.fillStyle = p.accent;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.ellipse(L * 0.06, H * 0.12, L * 0.09, H * 0.12, 0.6 + w * 0.3, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
  photophores(ctx, g, p, [[L * 0.3, H * 0.18], [L * 0.12, H * 0.26], [-L * 0.06, H * 0.27], [-L * 0.22, H * 0.2]], t);
  eye(ctx, L * 0.3, -H * 0.08, L * (0.045 + g.eyes * 0.04), g.glow > 0.6);
}

function puffer(ctx: Ctx, k: Look) {
  const { L, g, p, t } = k;
  const R = L * 0.36;
  ctx.fillStyle = p.accentDark;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.12) * R, Math.sin(a - 0.12) * R);
    ctx.lineTo(Math.cos(a) * R * 1.28, Math.sin(a) * R * 1.28);
    ctx.lineTo(Math.cos(a + 0.12) * R, Math.sin(a + 0.12) * R);
    ctx.fill();
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fillStyle = bodyGradient(ctx, R * 2, p);
  ctx.fill();
  ctx.clip();
  pattern(ctx, g, L, R * 2, p, k.seed);
  ctx.restore();
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.ellipse(-R * 1.05, Math.sin(t * 9) * 2, R * 0.28, R * 0.38, 0, 0, TAU);
  ctx.fill();
  eye(ctx, R * 0.45, -R * 0.2, R * (0.2 + g.eyes * 0.1));
}

function jelly(ctx: Ctx, k: Look) {
  const { L, g, p, t } = k;
  const R = L * 0.32;
  const pulse = 1 + Math.sin(t * 2.2 + k.seed) * 0.08;
  ctx.save();
  ctx.rotate(-Math.PI / 2); // jellies point up
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 6; i++) {
    const x = -R * 0.7 + (i / 5) * R * 1.4;
    ctx.beginPath();
    ctx.moveTo(-R * 0.15, x * 0.8);
    for (let s = 1; s <= 6; s++) ctx.lineTo(-R * 0.15 - s * R * (0.22 + g.tail * 0.18), x * 0.8 + Math.sin(t * 2 + s * 0.9 + i) * R * 0.12);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.82;
  const gr = ctx.createRadialGradient(R * 0.2, 0, R * 0.1, 0, 0, R * pulse);
  gr.addColorStop(0, p.bodyLight);
  gr.addColorStop(1, p.body);
  ctx.fillStyle = gr;
  if (g.glow > 0.45) {
    ctx.shadowColor = p.glow;
    ctx.shadowBlur = 6 + g.glow * 14;
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, R * 0.62 * pulse, R * pulse, 0, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function ray(ctx: Ctx, k: Look) {
  const { L, g, p, t } = k;
  const flap = Math.sin(t * (2 + g.speed * 2) + k.seed) * 0.25;
  const W = L * (0.55 + g.fins * 0.25);
  ctx.strokeStyle = p.bodyDark;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-L * 0.25, 0);
  ctx.quadraticCurveTo(-L * 0.55, Math.sin(t * 3) * 4, -L * (0.7 + g.tail * 0.3), 0);
  ctx.stroke();
  ctx.save();
  // a manta seen from above: pointed wings that flap
  const up = W * (1 + flap), dn = W * (1 - flap);
  ctx.beginPath();
  ctx.moveTo(L * 0.38, 0);
  ctx.quadraticCurveTo(L * 0.22, -up * 0.55, -L * 0.04, -up);
  ctx.quadraticCurveTo(-L * 0.06, -up * 0.4, -L * 0.3, -W * 0.08);
  ctx.lineTo(-L * 0.3, W * 0.08);
  ctx.quadraticCurveTo(-L * 0.06, dn * 0.4, -L * 0.04, dn);
  ctx.quadraticCurveTo(L * 0.22, dn * 0.55, L * 0.38, 0);
  ctx.fillStyle = bodyGradient(ctx, W, p);
  ctx.fill();
  ctx.clip();
  pattern(ctx, g, L, W, p, k.seed);
  ctx.restore();
  photophores(ctx, g, p, [[L * 0.1, -W * 0.5], [0, -W * 0.3], [L * 0.1, W * 0.5], [0, W * 0.3]], t);
  eye(ctx, L * 0.25, -L * 0.06, L * 0.035);
}

function eel(ctx: Ctx, k: Look) {
  const { L, g, p, t } = k;
  const n = 14;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push([L * 0.5 - u * L * 1.1, Math.sin(t * (3 + g.speed * 3) - u * 5) * L * 0.06 * u]);
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i] ?? [0, 0];
    const [x1, y1] = pts[i + 1] ?? [0, 0];
    ctx.strokeStyle = i % 3 === 0 && g.pattern > 0.3 ? p.accent : p.body;
    ctx.lineWidth = L * 0.11 * (1 - (i / n) * 0.75);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  photophores(ctx, g, p, pts.filter((_, i) => i % 3 === 1).map(([x, y]) => [x, y + L * 0.03]), t);
  eye(ctx, L * 0.44, -L * 0.02, L * 0.025, g.glow > 0.6);
}

function seahorse(ctx: Ctx, k: Look) {
  const { L, p, t } = k;
  ctx.save();
  ctx.rotate(-Math.PI / 2 + Math.sin(t * 1.4 + k.seed) * 0.08);
  ctx.fillStyle = bodyGradient(ctx, L * 0.3, p);
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.3, L * 0.13, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = p.body;
  ctx.lineWidth = L * 0.07;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-L * 0.28, 0);
  ctx.quadraticCurveTo(-L * 0.5, L * 0.15, -L * 0.42, L * 0.24);
  ctx.quadraticCurveTo(-L * 0.36, L * 0.3, -L * 0.3, L * 0.22);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(L * 0.32, L * 0.06, L * 0.14, L * 0.09, 0.5, 0, TAU);
  ctx.fillStyle = p.body;
  ctx.fill();
  ctx.fillRect(L * 0.38, L * 0.1, L * 0.18, L * 0.05);
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.ellipse(0, -L * 0.13, L * 0.1, L * (0.05 + 0.03 * Math.sin(t * 12)), 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  eye(ctx, -L * 0.04, -L * 0.34, L * 0.035);
}

function crab(ctx: Ctx, k: Look) {
  const { L, p, t, beat } = k;
  ctx.strokeStyle = p.bodyDark;
  ctx.lineWidth = L * 0.05;
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = s * L * (0.15 + i * 0.1);
      const lift = Math.sin(t * 10 + i * 2 + (s > 0 ? 1 : 0)) * L * 0.03 * Math.max(0.2, beat);
      ctx.beginPath();
      ctx.moveTo(x * 0.6, L * 0.05);
      ctx.lineTo(x, L * 0.12 - lift);
      ctx.lineTo(x * 1.2, L * 0.24);
      ctx.stroke();
    }
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.ellipse(s * L * 0.42, -L * 0.12, L * 0.1, L * 0.07, s * 0.6, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = bodyGradient(ctx, L * 0.3, p);
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.3, L * 0.17, 0, Math.PI, 0);
  ctx.lineTo(L * 0.3, L * 0.06);
  ctx.lineTo(-L * 0.3, L * 0.06);
  ctx.fill();
  eye(ctx, -L * 0.08, -L * 0.2, L * 0.035);
  eye(ctx, L * 0.08, -L * 0.2, L * 0.035);
}

function angler(ctx: Ctx, k: Look) {
  fish(ctx, { ...k, g: { ...k.g, fins: 0.9 } });
  const { L, p, t, g } = k;
  ctx.strokeStyle = p.bodyDark;
  ctx.lineWidth = 1.4;
  const bx = L * 0.62, by = -L * 0.38 + Math.sin(t * 2) * 2;
  ctx.beginPath();
  ctx.moveTo(L * 0.25, -L * 0.18);
  ctx.quadraticCurveTo(L * 0.45, -L * 0.48, bx, by);
  ctx.stroke();
  ctx.save();
  ctx.shadowColor = p.glow;
  ctx.shadowBlur = 10 + g.glow * 16;
  ctx.fillStyle = p.glow;
  ctx.beginPath();
  ctx.arc(bx, by, L * 0.05, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function body(ctx: Ctx, k: Look) {
  switch (k.kind) {
    case 'school': return fish(ctx, k, 0.8);
    case 'puffer': return puffer(ctx, k);
    case 'jelly': return jelly(ctx, k);
    case 'ray': return ray(ctx, k);
    case 'eel': return eel(ctx, k);
    case 'seahorse': return seahorse(ctx, k);
    case 'crab': return crab(ctx, k);
    case 'star': return star(ctx, k);
    case 'octopus': return octopus(ctx, k);
    case 'squid': return octopus(ctx, k, true);
    case 'nautilus': return nautilus(ctx, k);
    case 'turtle': return turtle(ctx, k);
    case 'whale': return big(ctx, k, false);
    case 'shark': return big(ctx, k, true);
    case 'angler': return angler(ctx, k);
    default: return fish(ctx, k);
  }
}

export function drawCreature(ctx: Ctx, k: Look) {
  body(ctx, k);
  if ((k.g.bite ?? 0) >= 0.5) teeth(ctx, k);
}
