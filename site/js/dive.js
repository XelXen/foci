// How fast the page goes. Scrolling says where to, and the dive plays there at its own pace, so a fast wheel,
// a slow one, a trackpad and a thumb all get to see the same film. One push goes on to the next moment that
// has words, and whoever keeps pushing sees all of it without a stop. Nothing in here touches the page.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** The film: where it is (2.5 is half way through the third section), and how many seconds it takes to get there from the line before. */
const FILM = [
  [0, 0], [0.20, 0.45], [0.42, 0.55], [0.56, 0.55], [0.80, 0.50], [1.02, 0.45], [1.48, 1.35],                // through the surface
  [1.56, 0.20], [1.72, 0.35], [2.02, 1.50], [2.12, 0.90],                                                  // down to where it is dim
  [2.15, 0.20], [2.185, 0.35], [2.325, 1.45], [2.355, 0.20], [2.39, 0.35], [2.50, 1.45],                    // it warms, and it is red
  [2.53, 0.20], [2.70, 2.00], [2.72, 0.50], [2.75, 0.20], [2.785, 0.35], [2.88, 0.65], [2.935, 1.10],       // whose lights those are
  [2.965, 0.20], [2.998, 0.35], [3.12, 1.45], [3.22, 0.80],                                                // up into the day
  [3.30, 0.25], [3.48, 1.50], [3.56, 0.25], [3.74, 1.50], [3.80, 0.20], [3.86, 0.35],                       // three goals
  [4.06, 1.40], [4.13, 0.80], [4.17, 0.20], [4.21, 0.35], [4.42, 1.95], [4.46, 0.20], [4.51, 0.35], [4.74, 1.65], // what hatches
  [4.78, 0.20], [4.83, 0.35], [5.08, 1.40], [5.20, 0.95], [5.26, 0.20], [5.30, 0.25], [5.70, 4.70], // the app
  [5.74, 0.20], [5.80, 0.35], [6.04, 1.35], [6.12, 0.25], [6.40, 1.30], [6.45, 0.50],                       // to the bottom
  [6.50, 0.20], [6.80, 0.55], [7.04, 0.85], [7.16, 0.45], [7.40, 1.05], [7.45, 0.40],                       // the sign
  [7.49, 0.20], [7.53, 0.35], [7.78, 1.70], [8, 0.60],                                                     // and into the pill
];
let sum = 0;
const X = FILM.map(([, s]) => (sum += s)), U = FILM.map(([u]) => u), D = X.slice(1).map((x, i) => (U[i + 1] - U[i]) / (x - X[i]));
const M = [D[0], ...D.slice(1).map((d, i) => (2 * d * D[i]) / (d + D[i])), D.at(-1)];                      // smooth from line to line, and never back
/** All of it, in seconds. */
export const LENGTH = sum;
/** Where the film is after `s` seconds. */
export function spot(s) {
  let i = 0; while (i < D.length - 1 && s > X[i + 1]) i++;
  const h = X[i + 1] - X[i], t = clamp((s - X[i]) / h), q = 1 - t;
  return q * q * (1 + 2 * t) * U[i] + t * t * (3 - 2 * t) * U[i + 1] + h * t * q * (q * M[i] - t * M[i + 1]);
}
/** And after how many seconds it is at `u`. */
export function when(u) {
  if (u >= U.at(-1)) return LENGTH;
  let a = 0, b = LENGTH; for (let i = 0; i < 32; i++) { const m = (a + b) / 2; if (spot(m) < u) a = m; else b = m; }
  return (a + b) / 2;
}

/** Words take this long to come, and to go: seconds. */
export const COME = 0.45, GO = 0.35;

const EASE = 0.3;                                            // seconds it takes to get going, and to stop
const REWIND = 1.5, EAGER = 3;                               // how fast it may be on the way back, and past words somebody has read
const READ = 0.6;                                            // seconds that words have to themselves
const SOON = 0.9, SEEN = 1;                                  // a push means the rest after the next one only once somebody could see what the last push brought
const QUIET = 0.16;                                          // seconds without scrolling, and a push is over
const NUDGE = 36, SHAKY = 24;                                // pixels that aren't a push yet, and that aren't a change of mind yet

export class Dive {
  /** `where(y)` and `y(u)`: from pixels to sections and back. */
  constructor(where, y) {
    this.where = where; this.y = y;
    this.rests = [0, U.at(-1)];                              // where it stops
    this.calm = [];                                          // from which second to which nothing but words is there
    this.start(0);
  }

  /** Be there. */
  start(u) { this.u = u; this.s = when(u); this.v = 0; this.way = 1; this.shaky = this.force = this.most = this.low = this.since = 0; this.read = 9; this.eager = false; this.go(u); }
  /** Play to a place, as far as it is. */
  go(u) { this.way = u < this.u ? -1 : 1; this.to = this.stop = this.rested(u) ? u : this.next(u); this.still = 9; }

  rested(u) { const y = this.y(u); return this.rests.some((r) => Math.abs(this.y(r) - y) <= NUDGE); }
  /** The next rest from `u` on, the way it goes. */
  next(u) {
    const y = this.y(u) + this.way * NUDGE;
    return this.way > 0 ? this.rests.find((r) => this.y(r) > y) ?? this.rests.at(-1) : this.rests.findLast((r) => this.y(r) < y) ?? this.rests[0];
  }
  /** What a push means now. On the way to a rest it means that rest, however often somebody pushes: nobody misses words by being quick. */
  ahead() {
    const a = this.next(this.u), end = when(a), from = when(this.rests[this.rests.indexOf(a) - this.way] ?? this.u), words = this.words(from);
    const same = words && words === this.words(end);         // another goal, another tab: that changes at once, the words of a new place come on the way
    return Math.abs(end - this.s) < (same ? Math.abs(end - from) - SEEN : SOON) ? this.next(a) : a;
  }
  /** The words that stand still there, if any: from which second to which. */
  words(s = this.s) { return this.calm.find(([a, b]) => s >= a && s <= b); }

  /** Somebody scrolled `px` pixels in `dt` seconds. `thrown`: the finger has gone, and that's only its momentum. */
  scroll(px, dt, thrown = false) {
    const way = Math.sign(px); let push = this.still >= QUIET, turn = false; this.still = 0;
    if (way !== this.way) {
      this.shaky = Math.abs(px) + (push ? 0 : this.shaky); if (this.shaky < SHAKY) return;
      this.way = way; this.to = this.u; push = turn = true;
    }
    if (push) this.force = this.most = this.low = this.shaky = this.since = 0;
    // a trackpad goes on by itself for a while. That fades, and never grows: if it does, there's a new push in it
    this.force += (Math.abs(px) / dt - this.force) * (1 - Math.exp(-dt / 0.1));
    if (this.force > this.most) this.most = this.low = this.force; else if (this.force > 1.3 * this.low + 60) { this.low = this.force; push = !thrown; } else this.low = Math.min(this.low, this.force);
    if (push) { this.stop = turn ? this.next(this.u) : this.ahead(); this.eager = this.read > READ && this.words() !== this.words(when(this.stop)); }
    // and whoever pushes on and on without a pause goes on without a stop
    else if (!thrown && this.since > 0.7 && this.force > 0.8 * this.most && Math.abs(when(this.stop) - this.s) < 2 * EASE) this.stop = this.next(this.stop);
    const to = this.where(this.y(this.to) + px), nearer = this.way > 0 ? Math.min : Math.max;
    this.to = this.rested(to) ? nearer(to, this.stop) : this.stop;                                                   // a nudge is a nudge, more than that plays
  }
  /** A finger came down: what comes now is a new push. */
  touch() { this.still = Math.max(this.still, QUIET); }

  /** One picture later. Returns where the film is. */
  step(dt) {
    this.still += dt; this.since += dt; this.read = this.words() ? this.read + dt : 0; this.eager &&= this.read > 0;
    // a spring without a bounce that never gets faster than the film
    const end = when(this.to), k = 2 / EASE, most = EASE * (this.eager ? EAGER : end < this.s ? REWIND : 1), gap = clamp(this.s - end, -most, most);
    const x = k * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), pull = (this.v + k * gap) * dt, s = this.s - gap + (gap + pull) * e;
    if ((end - this.s) * (end - s) < 0 || Math.abs(end - s) < 1e-4) { this.s = end; this.v = 0; this.u = this.to; } else { this.v = (this.v - k * pull) * e; this.s = s; this.u = spot(s); }
    return this.u;
  }
}
