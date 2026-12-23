// How sharp the website's sea is on computers that aren't here: a screen, a graphics chip that saves power when it
// can, and somebody who scrolls and stops, all made up. `per` is what a million pixels cost the chip at full speed, in milliseconds.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace } from '../site/js/pace.js';

let seed = 1;
const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/**
 * Seconds of the page: it loads, then 4 s of the dive, 4 s of reading, and again. `other`: what the browser itself needs of the chip,
 * `script`: how long the page's own code runs, `saves`: the chip runs only as fast as it has to, `shared`: another program
 * makes everything take so many times as long, and the chip doesn't say so.
 */
function visit({ hz = 60, w, h, dense = 1, per, other = 1.5, script = 1, load = () => 1, noise = 0.1, blind = false, seconds = 56, saves = false, shared = 1 }) {
  const pace = new Pace(), turn = 1000 / hz, seen = { moving: [], resting: [] }, real = w * h * dense * dense;
  for (let t = -900; t < 0; t += turn) pace.due(t, false);     // the page loads, and there's no sea yet
  pace.window(real, dense, 0);
  let free = 0, ready = 0, way = [1, 60, 4], asked = [], told = -1e9, n = 0, changes = 0, speed = saves ? 0.4 : 1, busy = 0, looked = 0, given = null;
  for (let t = 0; t < seconds * 1000; t += turn) {
    if (saves && t - looked >= 50) { speed = Math.min(1, Math.max(0.3, speed * Math.min(1.3, Math.max(0.8, busy / (t - looked) / 0.85)))); busy = 0; looked = t; }
    if (free > t + turn * 0.5 || ready > t) continue;        // the browser waits when the chip or the script is behind
    const moving = t % 8000 < 4000;
    if (!pace.due(t, moving)) continue;
    const back = asked.filter((x) => x.end <= t); asked = asked.filter((x) => x.end > t);
    if (!blind) pace.took(back.map((x) => x.cost)); else if (back.length && (n < 8 || t - told > (t < 6000 ? 400 : 4000))) { told = t; pace.took([back.at(-1).cost], 5); }
    const now = pace.use(t); if (t > 8000 && now[0] !== way[0] && moving && t % 8000 > 200) changes++;
    way = now; n++; if (pace.hopeless) { given = t / 1000; break; }
    const px = real * way[0] ** 2, ms = (0.5 + per * (way[2] > 2 ? 1 : 0.84) * px / 1e6) * load(t) * (1 + noise * (chance() * 2 - 1)) / speed;
    ready = t + script; free = Math.max(free, t + script / 2) + (ms + other / speed) * shared; busy += ms + other / speed; asked.push({ end: free, cost: [ms, px, way[2]] });
    if (t > 16000 && t % 4000 > 500) (moving ? seen.moving : seen.resting).push({ t, share: way[0] });
  }
  if (given !== null) return { given };
  const sum = (list) => { const s = list.map((x) => x.share).sort((a, b) => a - b), parts = new Set(list.map((x) => Math.floor(x.t / 4000))).size; return { fps: Math.round(list.length / parts / 3.5), share: s[Math.floor(s.length * 0.15)] }; };     // of all but the worst seventh
  return { moving: sum(seen.moving), resting: sum(seen.resting), changes, given };
}
const here = { hz: 240, w: 1707, h: 1067, dense: 1.5, per: 2.6 };                          // a laptop with a large screen and a small chip
const ABLE = [{ ...here, w: 703, h: 876 }, here, { w: 1920, h: 1080, per: 4 }, { hz: 120, w: 1512, h: 982, dense: 2, per: 1 }, { w: 390, h: 844, dense: 2, per: 4 }, { hz: 144, w: 2560, h: 1440, per: 2 }];

test('a computer that can do it draws every pixel, always', () => {
  for (const x of ABLE) {
    const v = visit(x), why = `${x.w}x${x.h} ${JSON.stringify(v)}`;
    assert.equal(v.moving.share, 1, why); assert.equal(v.resting.share, 1, why); assert.ok(v.moving.fps >= 55 && v.moving.fps <= 145, why); assert.ok(v.resting.fps >= 50, why);
  }
});
test('a chip that saves power is not taken for a weak one where somebody reads', () => {
  for (const x of ABLE) { const v = visit({ ...x, saves: true }), why = `${x.w}x${x.h} ${JSON.stringify(v)}`; assert.equal(v.resting.share, 1, why); assert.ok(v.resting.fps >= 27, why); assert.ok(v.moving.share >= 0.72 && v.moving.fps >= 45, why); }
});
test('while something moves, sixty pictures a second come first; where somebody reads, the pixels do', () => {
  const v = visit({ ...here, per: 5.5 }), why = JSON.stringify(v);                       // the lights, or something else that needs the chip
  assert.ok(v.moving.fps >= 52 && v.moving.share >= 0.72, why); assert.ok(v.resting.fps >= 27 && v.resting.share === 1, why);
});
test('a very small computer is still sharp', () => {
  const small = visit({ w: 1366, h: 768, per: 14, script: 6 }), large = visit({ w: 1920, h: 1080, per: 14, script: 6 }), phone = visit({ w: 360, h: 800, dense: 2, per: 14, script: 6 });
  assert.ok(small.moving.share >= 0.85 && small.moving.fps >= 45 && small.resting.share === 1, JSON.stringify(small));
  assert.ok(large.moving.share >= 0.85 && large.moving.fps >= 27 && large.resting.share === 1, JSON.stringify(large));
  assert.ok(phone.moving.share >= 0.72 && phone.moving.fps >= 45 && phone.resting.share === 1, JSON.stringify(phone));
});
test('a slow processor is no reason to be less sharp', () => {
  for (const script of [12, 24, 60]) { const v = visit({ ...here, per: 2, script }); assert.equal(v.moving.share, 1, `${script}`); assert.equal(v.resting.share, 1, `${script}`); }
});
test('another program on the chip makes it coarser while something moves, but not where somebody reads', () => {
  const v = visit({ ...here, per: 3.4, shared: 2.1 }), why = JSON.stringify(v);
  assert.ok(v.moving.fps >= 38 && v.moving.share >= 0.72, why); assert.ok(v.resting.share === 1 && v.resting.fps >= 24, why);
});
test('it works without the chip telling what it does, too', () => {
  for (const x of [{ w: 390, h: 844, dense: 2, per: 4 }, { w: 1920, h: 1080, per: 14 }, { hz: 120, w: 1440, h: 900, dense: 2, per: 1.2 }, { ...here, script: 24 }]) {
    const a = visit(x), b = visit({ ...x, blind: true }), why = JSON.stringify([a, b]);
    assert.equal(a.resting.share, b.resting.share, why); assert.ok(Math.abs(a.moving.share - b.moving.share) < 0.16 && Math.abs(a.moving.fps - b.moving.fps) < 12, why);
  }
});
test('what can only be slow gets finished pictures, and soon', () => {
  const v = visit({ w: 1280, h: 720, per: 150 }); assert.ok(v.given && v.given < 8, JSON.stringify(v));
  for (const blind of [false, true]) { const none = visit({ w: 1366, h: 768, per: 475, blind }); assert.ok(none.given && none.given < 3, JSON.stringify(none)); }     // no graphics chip at all, as measured
  assert.equal(visit({ w: 360, h: 800, dense: 2, per: 50 }).given, null);                  // but not what comes to 25 a second
  assert.ok(visit({ w: 1280, h: 720, per: 4, script: 110 }).given < 12);                   // nor is there any use in it when the page's own code is that slow
});
test('somebody else needing the chip for two seconds is no reason to give up', () => {
  const v = visit({ ...here, load: (t) => (t > 13000 && t < 15000 ? 9 : 1) }), why = JSON.stringify(v); assert.equal(v.given, null, why); assert.equal(v.resting.share, 1, why); assert.equal(v.moving.share, 1, why);
});
test('nor is a slow beginning, while the page still loads', () => {
  for (const blind of [false, true]) { const v = visit({ ...here, blind, load: (t) => (t < 1200 ? 14 : 1) }), why = `${blind} ${JSON.stringify(v)}`; assert.equal(v.given, null, why); assert.equal(v.resting.share, 1, why); assert.equal(v.moving.share, 1, why); }
});
test('the picture does not flicker between two sizes', () => {
  for (const per of [2.8, 3.2, 3.6, 4.4, 5.5, 7, 9]) for (const saves of [false, true]) {
    const v = visit({ ...here, per, saves, noise: 0.5, seconds: 88, load: (t) => 1 + 0.12 * Math.sin(t / 900) });
    assert.ok(v.changes <= 14, `${per} ${saves}: ${v.changes} changes in 40 s of moving`);
  }
});
