// Larger and odder body plans for The Deep (see creatures.ts).
import { bodyGradient, eye, photophores, type Ctx } from './paint';
import type { Look } from './creatures';

const TAU = Math.PI * 2;

export function star(ctx: Ctx, k: Look) {
  const { L, p, g } = k;
  ctx.fillStyle = bodyGradient(ctx, L * 0.5, p);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU - Math.PI / 2;
    const r = i % 2 ? L * 0.16 : L * (0.38 + g.fins * 0.08);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = p.accent;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * L * 0.18, Math.sin(a) * L * 0.18, L * 0.03, 0, TAU);
    ctx.fill();
  }
}

export function octopus(ctx: Ctx, k: Look, squid = false) {
  const { L, g, p, t } = k;
  ctx.save();
  ctx.rotate(Math.PI); // swims mantle-first, tentacles trail
  ctx.strokeStyle = p.body;
  ctx.lineCap = 'round';
  for (let i = 0; i < (squid ? 6 : 8); i++) {
    const off = (i / 7 - 0.5) * L * 0.3;
    ctx.lineWidth = L * 0.05;
    ctx.beginPath();
    ctx.moveTo(L * 0.05, off * 0.6);
    for (let s = 1; s <= 5; s++) ctx.lineTo(L * 0.05 - s * L * (0.08 + g.tail * 0.05) * -1, off + Math.sin(t * 3 + s + i) * L * 0.05 * s * 0.4);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = bodyGradient(ctx, L * 0.4, p);
  ctx.beginPath();
  if (squid) {
    ctx.moveTo(L * 0.55, 0);
    ctx.quadraticCurveTo(L * 0.3, -L * 0.16, -L * 0.05, -L * 0.12);
    ctx.lineTo(-L * 0.05, L * 0.12);
    ctx.quadraticCurveTo(L * 0.3, L * 0.16, L * 0.55, 0);
  } else {
    ctx.ellipse(L * 0.15, 0, L * 0.26, L * 0.22, 0, 0, TAU);
  }
  ctx.fill();
  photophores(ctx, g, p, [[L * 0.3, 0], [L * 0.15, -L * 0.08], [L * 0.15, L * 0.08], [0, 0]], t);
  eye(ctx, L * 0.02, -L * 0.08, L * (0.04 + g.eyes * 0.04), g.glow > 0.6);
}

export function nautilus(ctx: Ctx, k: Look) {
  const { L, p, t } = k;
  ctx.strokeStyle = p.body;
  ctx.lineWidth = L * 0.035;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(L * 0.1, (i - 2.5) * L * 0.03);
    ctx.quadraticCurveTo(L * 0.3, (i - 2.5) * L * 0.06 + Math.sin(t * 3 + i) * 2, L * 0.45, (i - 2.5) * L * 0.08);
    ctx.stroke();
  }
  const R = L * 0.3;
  ctx.fillStyle = bodyGradient(ctx, R * 2, p);
  ctx.beginPath();
  ctx.arc(-L * 0.05, 0, R, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = p.accentDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let a = 0; a < TAU * 2.2; a += 0.15) ctx.lineTo(-L * 0.05 + Math.cos(a) * R * (1 - a / (TAU * 2.6)), Math.sin(a) * R * (1 - a / (TAU * 2.6)));
  ctx.stroke();
  eye(ctx, L * 0.2, -L * 0.04, L * 0.03);
}

export function big(ctx: Ctx, k: Look, shark: boolean) {
  const { L, g, p, t, beat } = k;
  const H = L * (shark ? 0.22 : 0.3);
  const w = Math.sin(t * (2 + g.speed * 2)) * beat;
  ctx.fillStyle = p.bodyDark;
  ctx.beginPath();
  ctx.moveTo(-L * 0.4, 0);
  ctx.lineTo(-L * 0.58, -H * (shark ? 1.1 : 0.4) + w * H * 0.3);
  ctx.lineTo(-L * 0.52, w * H * 0.2);
  ctx.lineTo(-L * 0.58, H * (shark ? 0.7 : 0.4) + w * H * 0.3);
  ctx.closePath();
  ctx.fill();
  if (shark) {
    ctx.beginPath();
    ctx.moveTo(L * 0.08, -H * 0.45);
    ctx.lineTo(-L * 0.06, -H * 1.35);
    ctx.lineTo(-L * 0.14, -H * 0.4);
    ctx.fill();
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(L * 0.5, shark ? H * 0.1 : 0);
  ctx.bezierCurveTo(L * 0.45, -H * 0.75, -L * 0.2, -H * 0.6, -L * 0.42, -H * 0.06);
  ctx.lineTo(-L * 0.42, H * 0.06);
  ctx.bezierCurveTo(-L * 0.2, H * 0.6, L * 0.45, H * 0.75, L * 0.5, shark ? H * 0.1 : 0);
  ctx.fillStyle = bodyGradient(ctx, H, p);
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = p.bodyLight;
  ctx.globalAlpha = 0.7;
  ctx.fillRect(-L * 0.5, H * 0.18, L, H);
  ctx.globalAlpha = 1;
  if (!shark) {
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(L * 0.4 - i * L * 0.04, H * 0.25);
      ctx.lineTo(L * 0.1 - i * L * 0.04, H * 0.5);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.fillStyle = p.bodyDark;
  ctx.beginPath();
  ctx.ellipse(L * 0.08, H * 0.35, L * 0.12, H * 0.14, 0.5, 0, TAU);
  ctx.fill();
  photophores(ctx, g, p, [[L * 0.3, H * 0.2], [L * 0.1, H * 0.3], [-L * 0.1, H * 0.3]], t);
  eye(ctx, L * 0.36, -H * 0.05, L * 0.02);
}

export function turtle(ctx: Ctx, k: Look) {
  const { L, p, t } = k;
  const f = Math.sin(t * 2.2 + k.seed) * 0.5;
  ctx.fillStyle = p.accent;
  for (const [x, s] of [[L * 0.18, -1], [L * 0.18, 1], [-L * 0.2, -1], [-L * 0.2, 1]] as const) {
    ctx.beginPath();
    ctx.ellipse(x, s * L * 0.2, L * 0.16, L * 0.06, s * (0.7 + f), 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(L * 0.4, 0, L * 0.1, L * 0.08, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = bodyGradient(ctx, L * 0.4, p);
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.32, L * 0.24, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = p.bodyDark;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    ctx.lineTo(Math.cos(a) * L * 0.14, Math.sin(a) * L * 0.11);
  }
  ctx.closePath();
  ctx.stroke();
  eye(ctx, L * 0.44, -L * 0.03, L * 0.022);
}

/** Where the mouth is, as fractions of L: the front corner's x and y. */
const MOUTH: Record<string, [number, number]> = {
  fish: [0.48, 0.08], school: [0.48, 0.07], angler: [0.48, 0.08], puffer: [0.38, 0.07], eel: [0.52, 0.02], shark: [0.48, 0.07], whale: [0.48, 0.09],
  crab: [0.12, -0.01], seahorse: [0.06, -0.3], octopus: [0.36, 0.1], squid: [0.36, 0.1], turtle: [0.56, 0.04], ray: [0.3, 0.05], nautilus: [0.3, 0.06], jelly: [0.14, 0.04],
};

/** A hunter's jaws (ADR 0009): an open grin of white fangs, bigger the stronger the bite. */
export function teeth(ctx: Ctx, k: Look) {
  const [mx, my] = MOUTH[k.kind] ?? [0.4, 0.05];
  const { L } = k;
  const s = 1 + (k.g.bite - 0.5) * 0.8;
  const x = L * mx, y = L * my, len = L * 0.24 * s, gape = L * 0.07 * s, n = 4;
  ctx.save();
  // the open mouth
  ctx.fillStyle = '#3a0d14';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x - len * 0.5, y - gape * 0.35, x - len, y);
  ctx.quadraticCurveTo(x - len * 0.5, y + gape * 1.1, x, y);
  ctx.fill();
  // fangs: a row down from the upper lip, a row up from the lower
  ctx.fillStyle = '#fffaf0';
  const fang = (fx: number, fy: number, w: number, h: number) => {
    ctx.beginPath();
    ctx.moveTo(fx - w, fy);
    ctx.lineTo(fx, fy + h);
    ctx.lineTo(fx + w, fy);
    ctx.closePath();
    ctx.fill();
  };
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, fx = x - len * u, w = (len / n) * 0.42;
    const top = y - gape * 0.35 * 4 * u * (1 - u);
    const bot = y + gape * 1.1 * 4 * u * (1 - u) * 0.5;
    fang(fx, top, w, gape * 0.75);
    if (i % 2 === 0) fang(fx - len / n / 2, bot, w * 0.8, -gape * 0.5);
  }
  ctx.restore();
}
