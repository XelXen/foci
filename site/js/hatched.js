// The reward for reading the page. The sea has gone into the pill; now something comes out of it.
// Like story.js this describes one picture a frame for world.js: an animal, alone in dark water.
import * as G from './gl.js';
import { linear } from './story.js';

const { clamp, mix, smooth, smoother } = G;

//               name in the app, model, how large, where it looks when nothing happens (degrees), rarer
const ANIMALS = [
  ['Ember Clown', 'fish3', 1.55, 212, 0], ['Sunny Tang', 'fish0', 1.5, 212, 0], ['Coral Damsel', 'fish2', 1.5, 212, 0],
  ['Bubble Puffer', 'puffer', 0.92, 232, 1], ['Blush Seahorse', 'seahorse', 1.0, 218, 1], ['Dumbo Octopus', 'octopus', 1.05, 236, 1], ['Green Turtle', 'turtle', 0.84, 222, 1],
];
const FAR_AWAY = { at: [0, 60, 0], frame: G.move(0, 60, 0), squash: 0, fin: 0, spun: 0, lampYaw: 0, lampPitch: 0, lidUp: 0, lidLow: 0, gaze: [0, 0], capLid: 0, bulb: 0 };
const WATER = [0.0005, 0.0011, 0.0018], DAYLIGHT = G.mul(linear('#dfeeff'), 1.15), GREY = [0.5, 0.5, 0.5];

export class Hatched {
  /** `steady`: nobody left while the page was read. Steady blocks bring rarer creatures, as in the app. */
  constructor(steady, name) {
    const among = name ? ANIMALS.filter((a) => a[0] === name) : ANIMALS.filter((a) => a[4] === (Math.random() < (steady ? 0.85 : 0.2) ? 1 : 0));
    [this.name, this.who, this.size, this.rest] = among[Math.floor(Math.random() * among.length)];
    this.t = 0; this.yaw = 178; this.pitch = 0; this.shy = [0, 0]; this.puff = 0; this.puffing = 0; this.was = null; this.quick = 1;
  }
  get text() { return `${/^[aeiou]/i.test(this.name) ? 'An' : 'A'} ${this.name} hatched.`; }

  /** `dot`: where the pill's light is, from -1 to 1. */
  frame(dt, time, v, dot) {
    this.t += dt;
    const { tall } = v, h = Math.tan(0.23), far = tall ? Math.max(8, 1.75 / (v.aspect * h)) : Math.max(7, (7 * 1.45) / v.aspect);
    const cam = { eye: [0, 0, far], at: [0, 0, 0], fov: 0.46, shift: [0, 0], aspect: v.aspect }, lens = G.camera(cam);
    // out of the pill, round, and to its place
    const k = v.calm ? 1 : smoother(0, 2.9, this.t), from = G.onScreen(lens, dot[0], dot[1], far), home = G.onScreen(lens, tall ? -0.16 : 0.42, tall ? (0.88 + v.words + 0.12) / 2 : 0.10, far);
    const way = [mix(home[0], from[0], 0.35), home[1] + (tall ? 0.15 : 0.9), 1.3], a = (1 - k) ** 2, b = 2 * k * (1 - k), c = k * k;
    const at = [0, 1, 2].map((i) => a * from[i] + b * way[i] + c * home[i]);
    at[1] += (0.07 * Math.sin(time * 0.9) + 0.03 * Math.sin(time * 1.7)) * k; at[0] += 0.06 * Math.sin(time * 0.47) * k;

    // it is a little shy of the pointer
    const [x, y] = G.toScreen(lens, at), dx = (x - v.pointer[0]) * v.aspect, dy = y - v.pointer[1], gap = Math.hypot(dx, dy), near = v.calm ? 0 : smooth(0.42, 0.12, gap) * smooth(0.9, 1, k);
    this.shy = this.shy.map((s, i) => mix(s, near * 0.42 * ([dx, dy][i] / (gap || 1)), 1 - Math.exp(-dt * 3)));
    this.puffing += (60 * (near - this.puff) - 7 * this.puffing) * dt; this.puff += this.puffing * dt;
    at[0] += this.shy[0]; at[1] += this.shy[1];

    // the nose follows the way at first, and later whatever moves
    const v0 = this.was ? G.mul(G.sub(at, this.was), 1 / Math.max(dt, 1e-3)) : [-1, 0, 0]; this.was = at;
    const going = (Math.atan2(-v0[2], v0[0]) * 180) / Math.PI, along = going < 0 ? going + 360 : going, settle = smooth(0.62, 1, k);
    const eyes = [clamp((v.pointer[0] - x) * 26, -30, 34), clamp((v.pointer[1] - y) * 16, -12, 12)];
    const yaw = mix(clamp(along, 150, 240), this.rest + eyes[0] + 5 * Math.sin(time * 0.31), settle), pitch = mix(clamp(v0[1] * 14, -24, 24), eyes[1] + 2 * Math.sin(time * 0.7), settle);
    const ease = 1 - Math.exp(-dt * 3.2); this.yaw = mix(this.yaw, yaw, ease); this.pitch = mix(this.pitch, pitch, ease);
    this.quick = mix(this.quick, 1 + 1.6 * (1 - k) + 1.2 * near, ease); this.swim = (this.swim ?? 0) + dt * this.quick;
    const size = this.size * smooth(0, 0.42, k) * (this.who === 'puffer' ? 1 + 0.24 * this.puff : 1), R = Math.PI / 180;
    const frame = G.chain(G.move(...at), G.turn(1, this.yaw * R), G.turn(2, this.pitch * R), G.turn(0, 0.05 * Math.sin(time * 0.8)));

    const d = v.colour(v.d), born = Math.exp(-this.t * 1.1), show = smooth(0, 0.25, this.t);
    return {
      time: this.swim * 1.0 + 40, cam, dip: 2, surface: false, stars: 0, calm: 0.13, shade: 0, haze: [0, 0], shaft: [0, 0, 0, 0.2], caustics: 0, lens: [1 / far, 0.6],
      air: { col: [0, 0, 0], ext: [0.02, 0.02, 0.02] }, sea: { mid: WATER, high: WATER, low: WATER, ext: [0.02, 0.02, 0.02] },
      amb: { top: [0.10, 0.16, 0.20], side: [0.030, 0.055, 0.085], floor: [0.008, 0.018, 0.028] }, key: { dir: [-0.50, 0.72, 0.52], col: DAYLIGHT },
      points: [{ at: from, on: 5 * born, col: d }, { at: [0, 0, 0], on: 0, col: GREY }, { at: [0, 0, 0], on: 0, col: GREY }],
      edge: { col: G.mul(d, 2.4), near: 0, out: 0.25, len: 4, reach: 9 * (far / 7) ** 2 },
      sub: FAR_AWAY, eye: { on: 0, wide: 1, full: 1, tint: GREY, deep: GREY, cast: [0, 0, 0] }, cap: { shown: false, on: 0, level: 0, col: GREY },
      look: { exposure: 1.5 * show, bloom: 0.16, vignette: 0, sharp: 0.3, fade: 1, text: [0, 0] },
      life: {
        cast: [{ who: this.who, size, frame }],
        dust: { on: 0.9 * show, box: [14, 9, 12], flow: [0.04, -0.02, 0.01], col: [0.016, 0.026, 0.034], size: 0.012 },
        bubbles: { on: clamp(1.1 - Math.abs(this.t - 1.2) * 0.5), box: [1.5, 3.2, 1.2], flow: [0, 1.1, 0], col: [0.05, 0.10, 0.12], size: 0.020, at: [at[0] + 0.5, at[1] + 0.2, at[2]] },
      },
    };
  }
}
