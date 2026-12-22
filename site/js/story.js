// What happens in the sea, by how far the page has been read. `Story.frame` describes one picture
// for world.js to draw. `u` counts sections: 2.5 is half way through the third.
import * as G from './gl.js';
import { rng } from './life.js';

const { clamp, mix, smooth, smoother, move, turn, chain, facing } = G;
const RAD = Math.PI / 180;

export const linear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const times = (c, k) => c.map((v) => v * k);
const blend = (a, b, t) => (typeof a === 'number' ? a + (b - a) * t : Array.isArray(a) ? a.map((v, i) => blend(v, b[i], t)) : Object.fromEntries(Object.keys(a).map((k) => [k, blend(a[k], b[k], t)])));

/** A curve through points that never overshoots: x -> number or list of numbers. */
function track(...pts) {
  const xs = pts.map((p) => p[0]), vs = pts.map((p) => [].concat(p[1])), n = xs.length, one = !Array.isArray(pts[0][1]);
  const slope = vs[0].map((_, k) => {
    const d = xs.slice(1).map((x, i) => (vs[i + 1][k] - vs[i][k]) / (x - xs[i])), m = [d[0]];
    for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
    m.push(d[n - 2]); m[0] = 0; m[n - 1] = 0;
    return m;
  });
  return (x) => {
    let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = clamp((x - xs[i]) / h), t2 = t * t, t3 = t2 * t;
    const out = vs[i].map((a, k) => (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * slope[k][i] + (3 * t2 - 2 * t3) * vs[i + 1][k] + (t3 - t2) * h * slope[k][i + 1]);
    return one ? out[0] : out;
  };
}

// ── the water, by place ───────────────────────────────────────────────────────
const MOON = linear('#7FA6E8');
const NIGHT = {
  sea: { mid: linear('#063046'), high: linear('#0d4a6a'), low: linear('#021019'), ext: [0.055, 0.040, 0.032] },
  amb: { top: [0.010, 0.022, 0.050], side: [0.004, 0.009, 0.020], floor: [0.001, 0.003, 0.006] },
  key: { dir: [-0.62, 0.62, 0.48], col: times(MOON, 0.10) }, shaft: [0, 0, 0], caustics: 0, haze: 0.05, light: 2.3, dust: [0.012, 0.020, 0.028], stars: 0.55, edge: 1.5,
};
const SHALLOW = {
  sea: { mid: linear('#04182b'), high: linear('#0a3a5a'), low: linear('#020a14'), ext: [0.060, 0.045, 0.037] },
  amb: { top: [0.030, 0.085, 0.130], side: [0.010, 0.035, 0.058], floor: [0.002, 0.009, 0.018] },
  key: { dir: [-0.30, 0.90, 0.25], col: times(linear('#8fd0ff'), 0.45) }, shaft: [0.012, 0.045, 0.075], caustics: 1, haze: 0.05, light: 1.9, dust: [0.04, 0.07, 0.09], stars: 0, edge: 1.5,
};
const DUSK = {
  sea: { mid: linear('#03101d'), high: linear('#06202f'), low: linear('#01050b'), ext: [0.050, 0.038, 0.031] },
  amb: { top: [0.012, 0.030, 0.055], side: [0.006, 0.014, 0.026], floor: [0.001, 0.004, 0.008] },
  key: { dir: [-0.40, 0.85, 0.35], col: times(MOON, 0.12) }, shaft: [0, 0, 0], caustics: 0, haze: 0.075, light: 1.9, dust: [0.03, 0.05, 0.065], stars: 0, edge: 1.5,
};
const MOUTH = {
  sea: { mid: linear('#020a14'), high: linear('#030d18'), low: linear('#010407'), ext: [0.0125, 0.0095, 0.008] },
  amb: { top: [0.010, 0.026, 0.048], side: [0.005, 0.012, 0.022], floor: [0.001, 0.003, 0.006] },
  key: { dir: [-0.50, 0.75, 0.10], col: times(MOON, 0.10) }, shaft: [0, 0, 0], caustics: 0, haze: 0.085, light: 1.9, dust: [0.02, 0.03, 0.04], stars: 0, edge: 2.4,
};
const BLACK = {
  sea: { mid: [0.0002, 0.0006, 0.0012], high: [0.0003, 0.0010, 0.0020], low: [0, 0.0002, 0.0004], ext: [0.020, 0.015, 0.012] },
  amb: { top: [0.001, 0.002, 0.004], side: [0, 0.001, 0.002], floor: [0, 0, 0] },
  key: { dir: [-0.40, 0.85, 0.35], col: [0, 0, 0] }, shaft: [0, 0, 0], caustics: 0, haze: 0.03, light: 1.9, dust: [0.004, 0.006, 0.008], stars: 0, edge: 1.1,
};
const DAY = {
  sea: { mid: linear('#0a4178'), high: linear('#1b7fc0'), low: linear('#06264d'), ext: [0.034, 0.020, 0.014] },
  amb: { top: [0.20, 0.36, 0.48], side: [0.06, 0.16, 0.26], floor: [0.02, 0.06, 0.12] },
  key: { dir: [-0.30, 0.90, 0.30], col: times(linear('#e6f3ff'), 1.9) }, shaft: [0.10, 0.26, 0.36], caustics: 0.8, haze: 0.10, light: 1.2, dust: [0.10, 0.16, 0.20], stars: 0, edge: 2.2,
};
const KELP = {
  sea: { mid: linear('#062c44'), high: linear('#0f5a72'), low: linear('#031824'), ext: [0.045, 0.028, 0.026] },
  amb: { top: [0.07, 0.17, 0.21], side: [0.022, 0.066, 0.090], floor: [0.006, 0.020, 0.032] },
  key: { dir: [-0.30, 0.90, 0.30], col: times(linear('#c4ecff'), 0.9) }, shaft: [0.035, 0.11, 0.13], caustics: 0.8, haze: 0.075, light: 1.45, dust: [0.06, 0.10, 0.11], stars: 0, edge: 1.8,
};
const TRENCH = {
  sea: { mid: [0.0005, 0.0015, 0.0032], high: [0.0010, 0.0032, 0.0062], low: [0, 0.0003, 0.0008], ext: [0.026, 0.019, 0.015] },
  amb: { top: [0.004, 0.011, 0.022], side: [0.002, 0.005, 0.010], floor: [0, 0.001, 0.003] },
  key: { dir: [-0.45, 0.80, 0.30], col: times(MOON, 0.05) }, shaft: [0, 0, 0], caustics: 0, haze: 0.030, light: 2.0, dust: [0.010, 0.018, 0.026], stars: 0, edge: 1.35,
};
const PLACES = [[0, NIGHT], [0.62, NIGHT], [1.0, SHALLOW], [1.70, SHALLOW], [2.0, DUSK], [2.52, DUSK], [2.66, MOUTH], [2.775, MOUTH], [2.80, BLACK], [2.90, BLACK], [3.10, DAY], [4.80, DAY], [5.10, KELP], [5.72, KELP], [6.02, TRENCH], [8, TRENCH]];
function water(u) {
  let i = 0; while (i < PLACES.length - 2 && u > PLACES[i + 1][0]) i++;
  const [a, A] = PLACES[i], [b, B] = PLACES[i + 1];
  return A === B ? A : blend(A, B, smooth(a, b, u));
}

// ── where everyone is ─────────────────────────────────────────────────────────
//                      eye x, y, z               looking at x, y          field   middle of the picture (wide), (tall)
const CAMERA = track(
  [0.00, [0.0, 1.20, 9.6, 0.0, 1.00, 0.454, 0.36, -0.10, 0.0, 0.42]],
  [0.13, [0.0, 1.18, 9.6, 0.0, 0.98, 0.454, 0.36, -0.10, 0.0, 0.42]],
  [0.42, [0.1, 0.13, 8.9, 0.0, 0.00, 0.454, 0.28, 0.02, 0.0, 0.52]],
  [0.56, [0.1, -0.09, 8.8, 0.0, -0.20, 0.454, 0.26, 0.02, 0.0, 0.50]],
  [0.80, [0.2, -2.00, 9.0, 0.0, -2.10, 0.454, 0.28, 0.02, 0.0, 0.46]],
  [1.02, [0.2, -6.80, 9.2, 0.0, -7.00, 0.460, 0.30, 0.02, 0.0, 0.46]],
  [1.70, [0.4, -7.10, 8.8, 0.0, -7.10, 0.460, 0.30, 0.02, 0.0, 0.46]],
  [2.02, [0.3, -29.60, 10.2, 0.1, -29.90, 0.460, 0.32, 0.05, 0.0, 0.44]],
  [2.50, [0.6, -29.50, 9.0, 0.2, -29.85, 0.460, 0.32, 0.05, 0.0, 0.44]],
  [2.70, [4.4, -28.80, 51.0, 0.2, -25.70, 0.520, 0.16, 0.00, 0.0, 0.12]],
  [2.775, [4.8, -28.80, 54.0, 0.2, -25.60, 0.520, 0.14, 0.00, 0.0, 0.12]],
  [2.88, [0.1, -29.90, 8.1, 0.0, -30.00, 0.460, 0.40, 0.00, 0.0, 0.40]],
  [2.95, [0.1, -29.90, 7.9, 0.0, -30.00, 0.460, 0.40, 0.00, 0.0, 0.40]],
  [3.12, [0.0, -13.70, 17.0, 0.0, -14.00, 0.460, 0.40, 0.00, 0.0, 0.55]],
  [3.80, [0.0, -13.70, 16.6, 0.0, -14.00, 0.460, 0.40, 0.00, 0.0, 0.55]],
  [4.06, [0.7, -14.70, 4.7, 0.0, -14.86, 0.460, 0.34, 0.04, 0.0, 0.40]],
  [4.20, [0.5, -14.72, 4.4, 0.0, -14.88, 0.460, 0.34, 0.04, 0.0, 0.40]],
  [4.42, [-1.5, -13.40, 15.2, 0.0, -13.90, 0.500, 0.44, -0.02, 0.0, 0.44]],
  [4.80, [1.5, -13.10, 16.8, 0.0, -13.80, 0.500, 0.48, 0.00, 0.0, 0.44]],
  [5.08, [0.2, -21.80, 15.0, 0.0, -22.00, 0.460, 0.08, -0.30, 0.0, 0.30]],
  [5.72, [0.4, -21.90, 14.6, 0.0, -22.00, 0.460, 0.08, -0.30, 0.0, 0.30]],
  [6.04, [0.3, -79.80, 10.2, 0.0, -80.00, 0.460, 0.36, -0.06, 0.0, 0.50]],
  [6.75, [-0.3, -79.70, 10.0, 0.0, -80.00, 0.460, 0.36, -0.06, 0.0, 0.50]],
  [7.04, [0.0, -80.00, 13.5, 0.0, -80.00, 0.460, 0.00, 0.04, 0.0, 0.08]],
  [7.20, [0.0, -80.00, 13.9, 0.0, -80.00, 0.460, 0.00, 0.05, 0.0, 0.08]],
  [7.42, [0.0, -80.00, 18.8, 0.0, -80.00, 0.460, 0.00, 0.17, 0.0, 0.20]],
  [7.52, [0.0, -80.00, 19.2, 0.0, -80.00, 0.460, 0.00, 0.17, 0.0, 0.20]],
  [7.82, [0.0, -80.00, 40.0, 0.0, -80.00, 0.460, 0.00, 0.00, 0.0, 0.00]],
  [8.00, [0.0, -80.00, 40.0, 0.0, -80.00, 0.460, 0.00, 0.00, 0.0, 0.00]],
);
const DEPTH = track([0, 0.42], [0.15, 0.42], [0.42, 0.05], [0.56, -0.40], [0.80, -2.1], [1.02, -7], [1.70, -7.1], [2.02, -30], [2.93, -30], [3.12, -14], [4.80, -14], [5.08, -22], [5.72, -22], [6.04, -80], [8, -80]);
//                  yaw, pitch of the nose, in degrees
const NOSE = track([0, [-36, 0]], [0.4, [-34, 4]], [0.7, [-26, -10]], [1.05, [-20, 6]], [1.65, [-20, 9]], [1.95, [-8, -12]], [2.1, [6, 0]], [2.6, [4, 0]], [2.86, [-9, 0]], [2.95, [-9, 3]], [3.1, [0, 0]], [3.8, [0, 0]], [4.05, [0, 0]], [4.3, [-6, 4]], [4.8, [-26, 2]], [5.08, [30, 0]], [5.7, [30, 0]], [5.95, [4, -14]], [6.06, [-20, 0]], [6.8, [-14, 0]], [7.05, [0, 0]], [8, [0, 0]]);
// how much darker the sea is behind the words
const TEXT = track([0, 0.20], [1, 0.40], [1.9, 0.40], [2.5, 0.50], [2.62, 0.10], [2.76, 0.10], [2.9, 0.20], [3.12, 0.42], [3.9, 0.42], [4.2, 0.50], [4.4, 0.70], [4.9, 0.74], [5.1, 0.66], [5.8, 0.60], [6.1, 0.86], [6.8, 0.86], [7.0, 0], [8, 0]);
// on upright screens: when the submarine must keep clear of the words
const CLEAR = track([0, 1], [0.3, 1], [0.5, 0], [0.9, 0], [1.02, 1], [1.72, 1], [1.9, 0], [2.0, 1], [2.5, 1], [2.6, 0], [2.86, 0], [2.9, 1], [2.97, 1], [3.05, 0], [5.0, 0], [5.08, 1], [5.34, 1], [5.45, 0], [6.0, 0], [6.1, 1], [6.78, 1], [6.9, 0], [8, 0]);
const OPEN = track([0, 1.2], [1, 2.0], [1.9, 2.0], [2.1, 3.4], [2.5, 3.4], [2.7, 6.5], [2.78, 6.5], [2.88, 2.6], [3.1, 2.2], [3.9, 2.2], [4.08, 2.0], [4.4, 3.0], [4.8, 3.0], [5.1, 4.0], [6, 2.4], [7, 2.0], [7.5, 2.0], [7.85, 0.0], [8, 0]);

// ── what lights up ────────────────────────────────────────────────────────────
const PINK = linear('#FF3D77'), GOLD = linear('#FFB52E'), BLUE = linear('#3D9BFF'), RED = linear('#FF4A2E'), VIOLET = linear('#B45CFF'), MINT = linear('#43E0C8');
//            what, colour, place round the sub, when (in the third section)
const FIRST = [
  ['heart', PINK, [1.55, 0.12, 1.35], 0.035], ['bell', GOLD, [-2.55, -1.45, 0.9], 0.17], ['chat', BLUE, [3.15, 0.95, -0.4], 0.235],
  ['play', RED, [2.35, -0.95, 1.9], 0.355], ['star', VIOLET, [-1.15, 1.45, -2.4], 0.385], ['heart', PINK, [4.4, -0.3, -2.6], 0.41], ['mail', MINT, [-4.6, -2.0, -1.8], 0.43],
  ['bell', GOLD, [1.9, 1.75, -4.4], 0.45], ['chat', BLUE, [-3.1, 2.1, -4.8], 0.465], ['play', RED, [5.8, 0.6, -5.0], 0.48], ['heart', PINK, [-6.4, 1.2, -5.4], 0.49],
  ['star', VIOLET, [3.4, -1.7, -3.6], 0.50], ['mail', MINT, [0.3, -2.0, -4.0], 0.505], ['chat', BLUE, [-2.6, -1.7, -3.2], 0.51],
];
function garden() {
  const r = rng(21), kinds = [['heart', PINK], ['bell', GOLD], ['chat', BLUE], ['play', RED], ['star', VIOLET], ['mail', MINT]], all = FIRST.map(([kind, col, rest, at]) => ({ kind, col, rest, at }));
  for (let tries = 0; all.length < 46 && tries < 4000; tries++) {
    const p = [mix(-11, 11, r()), mix(-3.8, 4.4, r()), mix(-14, 5.0, r())];
    if ((Math.abs(p[0]) < 2.4 && p[2] > -1) || (p[0] < -1 && p[2] > 1) || (p[0] / 12) ** 2 + ((p[2] + 2) / 18) ** 2 + (p[1] / 6) ** 2 > 0.9) continue;
    if (all.some((q) => G.len(G.sub(q.rest, p)) < 2.1)) continue;
    const [kind, col] = kinds[Math.floor(r() * 6)];
    all.push({ kind, col, rest: p, at: 0.50 + 0.06 * r() });
  }
  return all.map((q, i) => ({ ...q, seed: i * 1.7 + 0.4, yaw: 0.18 * Math.sin(i * 2.3), size: i < 3 ? 0.40 : 0.37, up: 9, v: 0, ding: -9, next: 4 + r() * 6, there: 0 }));
}

const SCHOOLS = [ // kind of fish, radius, spread, thickness, speed, height, lean, how many
  [0, 3.3, 0.55, 0.45, 0.24, -0.35, 0.10, 0.34, 0.75], [1, 4.3, 0.7, 0.5, 0.20, -1.55, 0.06, 0.26, 1], [2, 5.1, 0.8, 0.6, -0.14, 1.25, -0.10, 0.22, 0.8], [3, 2.7, 0.4, 0.35, 0.28, 1.45, 0.05, 0.40, 0.8], [4, 6.6, 1.4, 1.2, 0.12, 2.7, 0.12, 0.10, 1],
];
const JELLIES = [[-6.5, 1.6, -5, 0.95, PINK], [-3.4, -1.9, -7, 0.75, BLUE], [4.6, 2.2, -6.5, 0.9, MINT], [6.8, -1.2, -4.0, 0.7, VIOLET], [-8.6, -0.4, -10, 1.1, VIOLET], [1.6, 3.4, -11, 1.0, GOLD], [9.2, 2.6, -11, 1.2, BLUE], [-5.6, 4.2, -9, 0.8, MINT], [3.0, -3.0, -9, 0.8, PINK]];

/** Follows a value with a will of its own: quick at first, never past it. */
const chase = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);

export class Story {
  constructor() {
    this.lures = garden();
    this.gaze = [0, 0]; this.lid = 0; this.blink = { at: 3, t: 9 }; this.wake = 0; this.spun = 0; this.par = [0, 0]; this.wide = 1; this.body = [0, 0];
    this.out = 0; this.hatched = 0; this.cast = [0, 0, 0, 0, 0]; this.gather = 0; this.form = 0; this.shut = 0; this.lastDepth = 0.42; this.fall = 0; this.green = 0;
  }

  /** `u`: how far the page is read. `v`: the screen, the pointer, the light (`d`) and what else the page knows. */
  frame(dt, time, u, v) {
    const at = (i) => u - i, W = water(u), { tall } = v, c = CAMERA(u);
    const drift = u >= 2 && u < 3 ? at(2) : u < 2 ? 0 : 1, out = smooth(0.768, 0.79, drift), back = smooth(0.845, 0.99, drift);
    const { d } = v, inGoal = smooth(3.03, 3.10, u) * (1 - smooth(3.86, 3.94, u));
    const glow = G.mul(v.colour(d), W.edge * mix(1, 0.62, smooth(0.45, 1, d) * (1 - smooth(2.55, 2.68, u) * (1 - out))) * v.wake * (1 - 0.85 * out * (1 - back)));

    // ── camera ──
    const far = tall ? mix(1.95, 1.2, clamp((v.aspect - 0.45) / 0.55)) : mix(1.3, 1, clamp((v.aspect - 1) / 0.6)), pull = u > 2.5 && u < 2.85 ? mix(far, 1, smooth(2.5, 2.7, u) * (1 - smooth(2.78, 2.85, u))) : far;
    this.par = this.par.map((x, i) => chase(x, v.calm ? 0 : v.pointer[i], 3, dt));
    const sway = smooth(2.5, 2.7, u) * (1 - smooth(2.78, 2.86, u)) * 3 + 1, surf = 1 - smooth(0.25, 0.6, u);
    const eye = [c[0] + this.par[0] * 0.30 * sway, c[1] + this.par[1] * 0.10 * sway * (1 - 0.8 * smooth(0.2, 0.4, u) * (1 - smooth(0.6, 0.8, u))), c[2] * pull];
    if (!v.calm) { eye[0] += 0.05 * Math.sin(time * 0.37); eye[1] += 0.02 * Math.sin(time * 0.61) * surf; }
    const cam = { eye, at: [c[3], c[4], 0], fov: c[5] * (tall ? mix(1, 1.75, (sway - 1) / 3) : 1), shift: tall ? [c[8], mix(c[9], v.mid ?? c[9], smooth(2.97, 3.1, u) * (1 - smooth(3.8, 4.04, u)))] : [c[6] * mix(0.9, 1, clamp((v.aspect - 1) / 0.6)), c[7]], aspect: v.aspect, near: u > 2.5 && u < 2.9 ? 0.4 : 0.1 };
    if (tall) {                                             // in the space above the words, as large as it fits
      this.words = chase(this.words ?? v.words, v.words, 7, dt);
      const k = CLEAR(u), size = 1 / (cam.eye[2] * Math.tan(cam.fov / 2)), up = (u < 0.7 ? 1.55 : 2.0) * size, down = (u < 0.7 ? 1.05 : 1.62) * size, floor = this.words + 0.05, f = Math.max(1, (up + down) / (0.9 - floor));
      cam.eye[2] *= mix(1, f, k); cam.shift[1] = mix(cam.shift[1], Math.max(cam.shift[1], floor + down / f), k);
    }
    const lens = G.camera(cam);

    // ── the submarine ──
    const depth = DEPTH(u), bob = surf * 0.035 * Math.sin(time * 1.15) + (1 - surf) * 0.06 * Math.sin(time * 0.9), nose = NOSE(u);
    this.fall = chase(this.fall, clamp((this.lastDepth - depth) / Math.max(dt, 1e-3) / 14, -1, 1), 5, dt); this.lastDepth = depth;
    const place = [0.03 * Math.sin(time * 0.5), depth + bob, 0];

    // what its eye is on
    const lures = this.swim(dt, time, u, drift, out);
    let target = G.onScreen(lens, v.pointer[0], v.pointer[1], Math.max(2, G.len(G.sub(eye, place)) - 2.6));
    const look = (to, k) => { target = G.mix3(target, to, k); };
    if (u < 2) { const k = smooth(1.12, 1.2, u) * (1 - smooth(1.5, 1.58, u)); look(G.onScreen(lens, tall ? 0 : -0.75, 1.25, 6), k); }                  // up, at the tab
    const lured = smooth(2.02, 2.05, u) * (1 - smooth(2.755, 2.77, u));
    if (lured > 0) { const last = lures.filter((q) => q.there > 0.3 && q.i < 14).sort((a, b) => b.ding - a.ding)[0]; look(last ? last.at : [1.5, depth, 3], lured); }
    if (u > 2.77 && u < 3.05) look(eye, smooth(2.79, 2.82, u) * (1 - smooth(3.0, 3.05, u)));
    if (v.see && inGoal > 0) look(G.onScreen(lens, v.see[0], v.see[1], 10), inGoal);
    if (u > 5 && u < 6) look(G.onScreen(lens, 0.62, 0.1, 8), smooth(5.0, 5.1, u) * (1 - smooth(5.75, 5.9, u)));
    if (u > 7) look(eye, smooth(7.0, 7.1, u));
    const lean = [clamp(this.gaze[0] * 0.22, -9, 9), clamp(this.gaze[1] * 0.20, -7, 7)];
    this.body = this.body.map((x, i) => chase(x, lean[i], 2.2, dt));
    const yaw = (nose[0] + this.body[0]) * RAD, pitch = (nose[1] + this.body[1] - this.fall * 9) * RAD, roll = (surf * 0.035 * Math.sin(time * 0.8 + 1) + 0.03 * Math.sin(time * 0.6)) - this.fall * 0.03;
    const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const frame = facing(dir, place, [Math.sin(roll), Math.cos(roll), 0]);
    const own = G.unturn(frame), q = G.sub(target, G.point(frame, [0, 0, 0.42]));
    const l = [own[0] * q[0] + own[3] * q[1] + own[6] * q[2], own[1] * q[0] + own[4] * q[1] + own[7] * q[2], own[2] * q[0] + own[5] * q[1] + own[8] * q[2]];
    const want = [clamp(Math.atan2(l[0], Math.max(l[2], 0.01)) / RAD, -34, 34), clamp(Math.atan2(l[1], Math.hypot(l[0], l[2])) / RAD, -26, 26)];
    this.gaze = this.gaze.map((x, i) => chase(x, want[i], 9, dt));
    // lids: asleep at first, a blink now and then, shut where it promises not to look
    this.blink.t += dt; if (time > this.blink.at) { this.blink.t = 0; this.blink.at = time + 2.6 + 4.2 * Math.abs(Math.sin(time * 12.9)); }
    const b = this.blink.t / 0.22, lash = b < 1 ? (b < 0.35 ? b / 0.35 : 1 - (b - 0.35) / 0.65) : 0;
    this.shut = chase(this.shut, u > 6.12 && u < 6.80 ? 1 : 0, 4, dt);
    const dread = smooth(2.62, 2.70, u) * (1 - out);
    this.lid = clamp(smoother(0.35, 1, v.wake)) * (1 - lash) * (1 - this.shut) * (1 + 0.10 * dread);
    this.wide = chase(this.wide, 1 + 0.18 * lured * (1 - dread) - 0.22 * dread + (v.startled ?? 0) * 0.2, 5, dt);
    this.spun += dt * (1.2 + 9 * Math.abs(this.fall) + 2.5 * smooth(3.0, 3.05, u) * (1 - smooth(3.1, 3.2, u)));
    this.green = chase(this.green, u > 2.90 ? 1 : 0, 1.4, dt);
    const eyeOn = mix(1, 0.72, smooth(3.0, 3.1, u) * (1 - smooth(5.0, 5.1, u))) * (1 - 0.35 * lured) * (1 - 0.4 * smooth(2.78, 2.82, u) * (1 - smooth(2.98, 3.05, u))) * v.wake;
    const tint = G.mix3(linear('#FFD9A8'), linear('#7DF2B4'), this.green), rim = G.mix3(linear('#FF9A45'), linear('#0FB866'), this.green);

    // ── the capsule: it fills while you read, and opens ──
    const hatch = u >= 4 && u < 5 ? at(4) : u < 4 ? 0 : 1, open = hatch > 0.205;
    this.out = open ? Math.min(1, this.out + dt / 5.5) : Math.max(0, this.out - dt / 1.2);
    this.hatched = chase(this.hatched, open && u < 4.94 ? 1 : 0, open ? 5 : 3, dt);
    const level = u < 4 ? v.read : u < 5 ? mix(v.read, 1, smooth(0.0, 0.17, hatch)) * (1 - 0.9 * this.out) : 0.12 + 0.6 * smooth(5.6, 7, u);
    const flash = open ? Math.exp(-this.out * 14) : 0;

    // ── lights ──
    const near = [...lures].filter((x) => x.glow > 0.01).map((x) => ({ x, k: x.glow / (0.6 + G.len(G.sub(x.at, place)) ** 2) })).sort((a, b2) => b2.k - a.k).slice(0, 3);
    const points = [0, 1, 2].map((i) => (near[i] ? { at: near[i].x.at, on: 0.62 * near[i].x.glow, col: near[i].x.col } : { at: [0, 0, 0], on: 0, col: [0, 0, 0] }));
    const mouth = smoother(2.50, 2.64, u) * (1 - out);
    if (mouth > 0.02) points[2] = { at: [0, depth + 1.5, 9], on: 26 * mouth, col: [0.55, 0.30, 0.42] };
    if (flash > 0.01) points[0] = { at: [0, depth - 1.0, 1.3], on: 5 * flash, col: [0.6, 1, 0.8] };

    const dist = G.len(G.sub(eye, place)), wideShot = smooth(2.5, 2.7, u) * (1 - smooth(2.78, 2.87, u));
    const s = {
      time, cam, dip: 0.5 - eye[1] / 0.40, surface: eye[1] > -9, stars: W.stars, calm: 0.13, shade: surf, haze: [0.016, W.haze], shaft: [...W.shaft, 0.24], caustics: W.caustics,
      lens: [1 / Math.max(0.5, dist - mix(0.9, 14, wideShot)), OPEN(u) * (v.soft ?? 1)],
      air: { col: [0.0003, 0.0009, 0.0018], ext: [0.010, 0.010, 0.010] }, sea: W.sea, amb: W.amb, key: W.key, points,
      edge: { col: glow, near: mix(1.2, 26, wideShot), out: mix(0.5, 3, wideShot), len: mix(5, 30, wideShot), reach: mix(14, 520, wideShot) * (dist > 11 && wideShot < 0.01 ? (dist / 11) ** 2 : 1) },
      sub: {
        at: place, frame, squash: 0.02 * this.fall, fin: -12 + 10 * Math.sin(time * 1.1) - 26 * this.fall, spun: this.spun, lampYaw: -14 + this.gaze[0] * 0.5, lampPitch: -6 + this.gaze[1] * 0.4,
        swayX: 0.05 * Math.sin(time * 1.3), swayZ: 0.05 * Math.sin(time * 1.1 + 1) + this.fall * 0.25, tilt: 0,
        lidUp: mix(-6, 52, this.lid), lidLow: mix(-6, -50, this.lid), gaze: this.gaze, capLid: 1.9 * this.hatched, bulb: smooth(6.0, 6.1, u) * (1 - smooth(6.85, 7.0, u)),
      },
      eye: { on: eyeOn * (this.lid < 0.05 ? 0.4 : 1), wide: this.wide, full: 1, tint, deep: rim, cast: times(G.mix3(linear('#FFB774'), linear('#3fe39a'), this.green), 0.5 * clamp(this.lid)) },
      cap: { shown: true, on: (0.55 - 0.20 * smooth(3.0, 3.1, u) * (1 - smooth(4.9, 5.1, u)) + 0.25 * smooth(3.9, 4.15, u) + 3.0 * flash) * v.wake * (1 - 0.8 * out * (1 - back)), level, col: linear('#1ED47A') },
      look: { exposure: W.light * smooth(0, 0.5, v.wake), bloom: 0.16, vignette: 0.24, sharp: 0.30, fade: 1, text: tall ? [0, TEXT(u) * 1.15] : [TEXT(u), 0] },
    };
    if (u > 7.4) v.centre = G.toScreen(lens, place)[1];      // for the way into the pill
    s.life = this.live(dt, time, u, { W, lures, depth, place, frame, eye, out, back, v, drift, mouth, tall });
    return s;
  }

  /** The lights drop in on their threads, bounce, and ring for attention. */
  swim(dt, time, u, t, out) {
    if (u < 1.9 || u > 3.0) { for (const q of this.lures) { q.up = 9; q.v = 0; q.there = 0; q.ding = -9; } return []; }
    const y0 = DEPTH(2.3), list = [];
    this.lures.forEach((q, i) => {
      const on = t > q.at && u < 2.9, goal = on ? 0 : 9;
      const k = on ? 46 : 9, c = on ? 6.2 : 6, n = Math.max(1, Math.ceil(dt / 0.012));
      for (let j = 0; j < n; j++) { const h = dt / n; q.v += (-k * (q.up - goal) - c * q.v) * h; q.up += q.v * h; }
      const was = q.there; q.there = clamp(1 - q.up / 1.4);
      if (on && was < 0.88 && q.there >= 0.88 && time - q.ding > 2) { q.ding = time; q.next = time + 4 + 5 * Math.abs(Math.sin(q.seed * 7 + time)); }
      if (on && q.there > 0.9 && time > q.next) { q.ding = time; q.next = time + 4 + 5 * Math.abs(Math.sin(q.seed * 7 + time)); }
      const age = time - q.ding, flick = out > 0 && out < 1 ? 0.5 + 0.5 * Math.sin(time * 60 + q.seed * 9) : 1;
      const glow = (1.15 + 0.08 * Math.sin(time * 3.1 + q.seed) + 1.1 * Math.exp(-age * 4.5)) * clamp((9 - q.up) / 4) * (1 - out) * flick;
      const s = 0.016 * 16;
      list.push({ i, kind: q.kind, col: q.col, size: q.size, yaw: q.yaw, seed: q.seed, there: q.there, ding: q.ding, glow, ring: age < 1.2 && age >= 0 ? Math.max(0.001, age / 1.2) : 0,
        at: [q.rest[0] + s * Math.sin(time * 1.05 + q.seed * 1.7), y0 + q.rest[1] + q.up, q.rest[2] + s * 0.6 * Math.sin(time * 1.3 + q.seed * 2.1)] });
    });
    return list;
  }

  live(dt, time, u, k) {
    const { W, depth, place } = k, L = { lures: k.lures, long: 16 };
    const big = smooth(2.5, 2.7, u) * (1 - smooth(2.78, 2.87, u));
    L.dust = { on: smooth(0.35, 0.6, u) * (1 - 0.6 * smooth(7.5, 7.8, u)), box: [mix(14, 60, big), mix(9, 40, big), mix(14, 70, big)], flow: [0.05, -0.03, 0.01], col: W.dust, size: mix(0.013, 0.05, big) };
    const dive = smooth(0.34, 0.5, u) * (1 - smooth(0.86, 1.02, u));
    if (dive > 0) L.bubbles = { on: dive * 0.9, box: [3.6, 4.4, 2.6], flow: [0, 1.5, 0], col: [0.05, 0.10, 0.12], size: 0.030, at: [0, depth + 0.2, 0.6] };
    if (k.mouth > 0 || (u > 2.5 && u < 2.8)) L.angler = { frame: move(0, DEPTH(2.3), 0), seen: k.mouth, open: 1 + 0.02 * Math.sin(time * 0.8) - 2.1 * smooth(2.725, 2.785, u), eyes: 0.9 * smooth(2.60, 2.67, u) * (1 - smooth(2.772, 2.79, u)) };
    if (this.out > 0 && u > 3.9 && u < 5.3) {         // they stay where they hatched; the submarine dives on
      const home = DEPTH(4.5), from = [place[0], home - 0.95, 1.15], mid = [0, home, 0], away = smooth(4.85, 5.3, u);
      L.schools = SCHOOLS.map(([kind, r, a, b, sp, y, tilt, roll, share]) => ({ kind, out: this.out, from, mid, ring: [r + away * 2.2, a, b, sp], y: y + away * 0.6, tilt, roll, share }));
      const C = this.cast, on = (i, when) => { C[i] = chase(C[i], this.out > when ? 1 : 0, 2.6, dt); return C[i]; }, y = home, f = (at, yaw, pitch = 0) => chain(move(...at), turn(1, yaw * RAD), turn(2, pitch * RAD));
      const w = time * 0.12;
      L.cast = [
        { who: 'octopus', size: 0.92 * on(0, 0.30), frame: f([-1.75 + 0.1 * Math.sin(time * 0.7), y + 1.05 + 0.12 * Math.sin(time * 1.1), 2.0], -52) },
        { who: 'puffer', size: 0.80 * on(1, 0.42), frame: f([3.0 + 0.15 * Math.sin(time * 0.5), y - 0.2 + 0.15 * Math.sin(time * 0.9 + 1), 2.6], -118) },
        { who: 'seahorse', size: 1.15 * on(2, 0.52), frame: f([-3.1 + 0.1 * Math.sin(time * 0.4), y - 1.9 + 0.15 * Math.sin(time * 0.8 + 2), 2.4], -40) },
        { who: 'turtle', size: 1.25 * on(3, 0.60), frame: f([5.2 * Math.sin(w * 1.7 + 0.6), y + 2.7 + 0.2 * Math.sin(time * 0.6), -2.6 + 1.2 * Math.cos(w * 1.7 + 0.6)], 180 * (Math.cos(w * 1.7 + 0.6) < 0 ? 1 : 0) * smooth(0, 0.35, Math.abs(Math.cos(w * 1.7 + 0.6))) - 14, 8) },
        { who: 'manta', size: 2.5 * on(4, 0.68), frame: f([-9 + ((time * 0.55) % 20), y + 3.3 + 0.3 * Math.sin(time * 0.5), -6.5], -8, 10) },
      ];
    }
    const j = smooth(5.62, 5.9, u) * (1 - smooth(6.86, 7.05, u) * 0.75) * (1 - smooth(7.3, 7.5, u));
    if (j > 0) L.jellies = JELLIES.map(([x, y, z, size, col], i) => ({ at: [x + 0.4 * Math.sin(time * 0.15 + i), -80 + y + ((time * 0.10 + i * 1.9) % 5) - 2.5, z], size, col, seed: i * 0.37, lean: [0.2 * Math.sin(i * 3 + time * 0.2), 0.1], rate: 0.30 + 0.05 * (i % 3), glow: 0.85 * j }));
    const g = smooth(5.98, 6.1, u) * (1 - smooth(6.92, 7.05, u));
    if (g > 0) L.giant = { size: 1, frame: chain(move(mix(-34, 26, clamp((u - 6.0) / 0.98)) + 1.2 * Math.sin(time * 0.1), -80 - 6.5, -36), turn(1, 0.16)), glow: [2, 0.62, 1.9 * g], seen: 0.75 * g };
    const sw = smooth(6.80, 7.02, u);
    this.gather = chase(this.gather, smooth(7.0, 7.16, u), 2.4, dt); this.form = chase(this.form, smooth(7.22, 7.40, u), 2.4, dt);
    if (sw > 0) L.swarm = { on: (k.tall ? 2.2 : 1.5) * sw, fat: k.tall ? 1.8 : 1, gather: this.gather, form: this.form, trail: mix(0.16, 0.02, this.form), mid: place, box: [26, 15, 16], ring: [2.35, 1.2, 0.8, 0.42], mark: [place[0], place[1], place[2], 2.72] };
    if (u > 5.95 && u < 7.02) { const b = smooth(6.02, 6.12, u) * (1 - smooth(6.85, 7.0, u)); L.beam = { on: 0.20 * b, frame: chain(k.frame, move(0, 1.51, 0.62), turn(1, (-16 + this.gaze[0] * 0.5) * RAD), turn(0, 8 * RAD)), cone: [9.5, 2.9, 0.12], col: linear('#FFE0B0') }; }
    return L;
  }
}
