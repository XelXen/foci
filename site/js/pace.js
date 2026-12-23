// How sharp the sea is, and how often it's drawn. A computer that can't do everything gives up what nobody misses
// first: pictures beyond 60 a second, then the smoothest edges and a few of the screen's own pixels while something
// moves, then every second picture. Wherever somebody stops, all the pixels are back. What can't even do that shows
// finished pictures instead. Nothing in here touches the page.
//
// What a picture costs the graphics chip doesn't say what the chip can do: when there is little to do, it saves power
// and takes its time, and other programs use it, too. So the best is asked for first, only pictures that do come late
// are a reason for less, and if less was no help, it's taken back.

// How much of the screen's own pixels, across; how many pictures a second; how many looks at an edge: from the best to the least.
const MOVING = [[1, 120, 4], [1, 60, 4], [1, 60, 2], [0.85, 60, 2], [0.72, 60, 2], [1, 30, 2], [0.85, 30, 2], [0.72, 30, 2]];
const RESTING = [[1, 60, 4], [1, 40, 4], [1, 30, 4], [1, 30, 2], [0.85, 30, 2], [0.72, 30, 2]];
const OWN = 0.5, EDGES = 0.84;                               // milliseconds of a picture that its size doesn't change; what two looks cost instead of four
const AGAIN = 4000, HELD = 20000;                            // so long until something better is tried again, and twice that each time it doesn't hold for long
const VAIN = 5000;                                           // so long nothing less is tried after it was no help, and three times that each time it isn't
const LOOK = 600;                                            // so many milliseconds of pictures are looked at before anything is decided
const HOPELESS = 42, POOR = 75, PATIENCE = 3000;             // a picture costs the chip so much, or comes so late, and that for so long: it's no use. Four times as much is clear sooner

export class Pace {
  constructor() {
    this.pixels = 1e6; this.dense = 1; this.calm = false;
    this.modes = [RESTING, MOVING].map((ways) => ({ ways })); this.mode = this.modes[0]; this.window(1e6, 1);
    this.per = null; this.costs = [];                        // what a million pixels cost, in milliseconds, once that's known
    this.turn = 1000 / 60; this.known = false; this.gaps = []; this.was = this.drawn = 0;                       // how often the screen can change
    this.bad = this.poor = null; this.hopeless = false;
  }

  /** Another window. `pixels`: all of its own; `dense`: how many of them the page counts as one, across. */
  window(pixels, dense, now = 0) {
    this.pixels = pixels; this.dense = dense; this.fresh(now, 1500);
    for (const m of this.modes) Object.assign(m, { at: 0, since: now, again: AGAIN, tried: -1e9, vain: 0, doubt: VAIN, step: null });
  }
  /** From now on, how long pictures take to come is counted anew. */
  fresh(now, ms) { this.waits = []; this.looked = 0; this.from = now + ms; }

  /** What a picture costs that way, in milliseconds. */
  cost([share, , looks]) { return OWN + (this.per ?? 0) * (this.pixels / 1e6) * share * share * (looks > 2 ? 1 : EDGES); }
  /** So many pictures a second are one every so many milliseconds on this screen. */
  time(rate) { return Math.max(1, Math.floor(1120 / rate / this.turn)) * this.turn; }
  /** Not every screen can show 120, or 40, and on a coarse one missing pixels show sooner. */
  can([share, rate]) { return (rate === 60 || rate === 30 || this.turn < 9) && (share > 0.8 || this.dense > 1.2); }
  /** So long may pictures take that way before something else is better: 40 a second are still better than half as many, and where somebody reads, 20 than fewer pixels. */
  most(m, i) {
    const [, rate, looks] = m.ways[i], next = m.ways.find((w, k) => k > i && this.can(w));
    return m === this.modes[0] && looks === 2 ? 50 : rate === 60 && next[1] === 30 ? 26 : this.time(rate) * 1.1;
  }

  /** The screen can show another picture now. Should there be one? `calm`: nobody has touched anything for a while. */
  due(now, moving, calm = false) {
    this.screen(now);
    const m = this.modes[+moving];
    if (m !== this.mode || calm !== this.calm) { this.mode = m; this.calm = calm; m.step = null; this.fresh(now, 400); }
    while (!this.can(m.ways[m.at])) m.at++;
    this.every = this.time(calm ? 30 : m.ways[m.at][1]);
    if (now - this.drawn < this.every - this.turn / 2) return false;
    if (now > this.from) { this.waits.push(now - this.drawn); this.looked += now - this.drawn; }
    this.drawn = now;
    return true;
  }

  /** A busy browser asks less often, so the shortest times between two questions are the screen's. */
  screen(now) {
    const gap = now - this.was; this.was = now;
    if (gap < 2 || gap > 40 || this.gaps.push(gap) < 40) return;
    const short = this.gaps.sort((a, b) => a - b)[4] * 1.4, own = this.gaps.filter((g) => g < short), turn = own.reduce((a, b) => a + b, 0) / own.length;
    this.turn = this.known ? Math.min(this.turn, turn) : turn; this.known = true; this.gaps.length = 0;
  }

  /** What the last pictures cost the graphics chip, each as [milliseconds, pixels, looks at an edge]. `keep`: how many of them count. */
  took(list, keep = 24) {
    if (!list.length) return;
    for (const [ms, px, looks] of list) this.costs.push(Math.max(0.05, ms - OWN) / (px / 1e6) / (looks > 2 ? 1 : EDGES));
    this.costs.splice(0, this.costs.length - keep);
    this.per = this.costs.slice().sort((a, b) => a - b)[this.costs.length >> 1];
  }

  /** The way to draw the picture that's due. */
  use(now) {
    const m = this.mode;
    if (this.looked > LOOK && this.waits.length > 9 && this.per !== null) {
      // One long wait can have any reason, so the longest don't count.
      const n = Math.floor(this.waits.length * 0.88), mean = this.waits.sort((a, b) => a - b).slice(0, n).reduce((a, b) => a + b, 0) / n; this.fresh(now, 0);
      if (!this.calm) this.judge(m, mean, now);
      this.poor = mean > POOR ? this.poor ?? now : null;
    }
    const least = this.cost([this.dense > 1.2 ? 0.72 : 0.85, 30, 2]); this.bad = least > HOPELESS ? this.bad ?? now : null;
    this.hopeless = [this.bad, this.poor].some((t) => t !== null && now - t > (least > HOPELESS * 4 ? PATIENCE / 3 : PATIENCE));
    return m.ways[m.at];
  }
  judge(m, mean, now) {
    const turnTo = (at, more) => { Object.assign(m, { at, since: now, step: null }, more); this.fresh(now, 250); }, ways = m.ways.map((w, i) => i).filter((i) => this.can(m.ways[i]));
    if (m.step && mean > m.step.mean * 0.9) { turnTo(m.step.at, { vain: now + m.doubt, doubt: Math.min(60000, m.doubt * 3) }); return; }     // fewer pixels were no help
    if (m.step) m.doubt = VAIN;
    if (mean > this.most(m, m.at)) {
      const less = ways.filter((i) => i > m.at), was = m.ways[m.at], hope = (i) => mean * this.cost(m.ways[i]) / this.cost(was);
      if (now < m.vain || !less.length) return;
      const at = less.find((i) => hope(i) <= this.most(m, i)) ?? less.at(-1), [, rate] = m.ways[at];
      // Should pictures come sooner now? Then that's looked at next, and the same sharpness as before is where to go back to.
      const same = ways.filter((i) => m.ways[i][0] === was[0] && m.ways[i][2] === was[2]), back = same.find((i) => m.ways[i][1] <= rate) ?? same.at(-1);
      const step = Math.max(hope(at), this.time(rate)) < mean * 0.9 ? { at: back, mean } : null;
      turnTo(at, { step, again: now - m.tried < HELD ? Math.min(60000, m.again * 2) : AGAIN });
    } else {
      const better = ways.filter((i) => i < m.at), more = better.find((i) => this.cost(m.ways[i]) < this.time(m.ways[i][1]) * 0.7) ?? better.at(-1); m.step = null;
      if (more !== undefined && now - m.since > m.again) turnTo(more, { tried: now });
    }
  }
}
