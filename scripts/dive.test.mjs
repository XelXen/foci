// The website plays at its own pace, whatever somebody scrolls with (site/js/dive.js).
//   node --test scripts/
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { COME, Dive, GO, LENGTH, spot, when } from '../site/js/dive.js';

const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
const scenes = html.split('<section').slice(1), TALL = scenes.map((s) => +/--tall: (\d+)/.exec(s)[1] / 100);
const beats = scenes.flatMap((s, i) => [...s.matchAll(/data-from="([^"]+)" data-to="([^"]+)"([^>]*)/g)].map(([, from, to, more]) => ({
  from: i + +from, to: i + +(/data-small="([^"]+)"/.exec(more)?.[1] ?? to), wide: i + +to, ends: +to < 1,
  rests: (/data-rest="([^"]+)"/.exec(more)?.[1] ?? '').split(' ').filter(Boolean).map((r) => i + +r), small: /data-rest-small="([^"]+)"/.exec(more)?.[1].split(' ').map((r) => i + +r),
})));
const RESTS = { wide: beats.flatMap((b) => b.rests).sort((a, b) => a - b), small: beats.flatMap((b) => b.small ?? b.rests).sort((a, b) => a - b) };

function page(height = 810, kind = 'wide') {
  const tops = TALL.reduce((all, t) => [...all, all.at(-1) + t * height], [0]);
  const where = (px) => { const y = Math.min(tops[8], Math.max(0, px)), i = Math.min(7, tops.findLastIndex((t) => y >= t)); return i + (y - tops[i]) / (tops[i + 1] - tops[i]); };
  const at = (u) => { const i = Math.min(7, Math.floor(u)); return tops[i] + (tops[i + 1] - tops[i]) * (u - i); };
  const dive = new Dive(where, at); dive.rests = RESTS[kind];
  dive.calm = beats.filter((b) => b.rests.length).map((b) => (b.from < 0 ? [0, when(0.117)] : [when(b.from) + COME, Math.max(b.ends ? when(kind === 'small' ? b.to : b.wide) - GO : 99, when((kind === 'small' && b.small ? b.small : b.rests).at(-1)) + 0.2)]));
  return dive;
}

const HZ = 60;
/** Pixels a picture, for one push with each kind of thing people scroll with. */
const flick = (speed, fade) => Array.from({ length: Math.ceil(fade * HZ * Math.log(speed / 20)) }, (_, i) => (speed / HZ) * Math.exp(-i / HZ / fade));
const notches = (n, px, every = 0.11) => { const out = Array(Math.ceil((n * every + 0.15) * HZ)).fill(0); for (let k = 0; k < n; k++) for (let i = 0; i < 9; i++) out[Math.round(k * every * HZ) + i] += px / 9; return out; };
const PUSHES = {
  'a wheel, one notch': notches(1, 100), 'a wheel, three notches': notches(3, 100), 'a wheel, four slow notches': notches(4, 100, 0.3), 'a wheel set to ten lines': notches(4, 333), 'a wheel set to a whole page': notches(2, 700),
  'a trackpad, gently': flick(1200, 0.32), 'a trackpad, hard': flick(6000, 0.32), 'a trackpad that coasts for long': flick(6000, 0.9), 'a very quick one': flick(14000, 0.45),
  'a trackpad on a busy computer': flick(6000, 0.5).map((px, i, all) => (i % 5 === 2 ? 0 : i % 5 === 3 ? px + all[i - 1] : px)),
  'the Page Down key': Array(18).fill(709 / 18),
};
const THUMBS = { 'a short swipe': [[20, 20, 20, 20, 20, 20, 15], flick(900, 0.4)], 'a hard one': [[40, 60, 70, 70, 70], flick(5200, 0.7)] };

/** Plays one push and says how long the film ran, where it stopped, and how fast it was. */
function play(dive, pixels, thumb = false) {
  let t = 0, i = 0, top = 0; const path = [], down = thumb ? pixels[0].length : 0, all = thumb ? pixels.flat() : pixels;
  if (thumb) dive.touch();
  for (; t < 15; t += 1 / HZ, i++) {
    if (all[i]) dive.scroll(all[i], 1 / HZ, thumb && i >= down);
    const was = dive.s; dive.step(1 / HZ); top = Math.max(top, Math.abs(dive.s - was) * HZ); path.push(dive.s);
    if (i > all.length && Math.abs(when(dive.to) - dive.s) < 0.02 && Math.abs(dive.v) < 0.05) break;
  }
  return { t: (path.findLastIndex((s) => Math.abs(s - dive.s) > 0.05) + 1) / HZ, u: dive.u, top };
}

for (const kind of ['wide', 'small']) test(`one push is one moment, and takes as long with anything (${kind})`, () => {
  const rests = RESTS[kind];
  for (const height of [390, 640, 810, 1300]) rests.slice(0, -1).forEach((from, i) => {
    const took = [];
    for (const [name, px, thumb] of [...Object.entries(PUSHES), ...Object.entries(THUMBS).map(([n, p]) => [n, p, true])]) {
      const dive = page(height, kind); dive.start(from);
      const { t, u, top } = play(dive, px, thumb);
      assert.ok(Math.abs(u - rests[i + 1]) < 0.03, `${name} at ${height}: from ${from} to ${u.toFixed(3)}, not ${rests[i + 1]}`);
      assert.ok(top < 3.02, `${name} at ${height}: ${top.toFixed(2)} times as fast as the film`);
      took.push(t);
    }
    assert.ok(Math.max(...took) - Math.min(...took) < 0.8, `from ${from} at ${height}: ${took.map((x) => x.toFixed(1)).join(' ')} s`);
  });
});

test('whoever keeps scrolling sees all of it, in the same time', () => {
  const strokes = Array(90).fill([...notches(6, 100, 0.09), ...Array(8).fill(0)]).flat();
  for (const [name, px] of [['1500 pixels a second', 1500], ['4000', 4000], ['20000', 20000]].map(([n, v]) => [n, Array(90 * HZ).fill(v / HZ)]).concat([['a wheel, stroke after stroke', strokes]])) {
    const dive = page(); let i = 0; for (; i < 90 * HZ && dive.u < 7.999; i++) { if (px[i]) dive.scroll(px[i], 1 / HZ); dive.step(1 / HZ); }
    assert.ok(Math.abs(i / HZ - LENGTH) < 4, `${name}: ${(i / HZ).toFixed(1)} s instead of ${LENGTH.toFixed(1)}`);
  }
});

test('a finger that only rests there, a shaky one, and turning round', () => {
  const dive = page(); dive.start(2.12);
  play(dive, [4, 8, 9, 6, 3]); assert.ok(dive.u > 2.12 && dive.u < 2.14, `a nudge: ${dive.u}`);
  dive.start(2.12); play(dive, PUSHES['a wheel, three notches'].concat([-3, -4, -2])); assert.ok(Math.abs(dive.u - 2.325) < 0.03, `a shaky finger: ${dive.u}`);
  dive.start(1.48); for (const px of notches(3, 100)) { if (px) dive.scroll(px, 1 / HZ); dive.step(1 / HZ); } for (let i = 0; i < 50; i++) dive.step(1 / HZ);
  const there = dive.u; assert.ok(there > 1.6 && there < 2.1, `on the way: ${there}`);
  const { u, t } = play(dive, notches(3, -100)); assert.ok(Math.abs(u - 1.48) < 0.03 && t < 2.5, `back: ${u} after ${t.toFixed(1)} s`);
});

test('at every rest its words are there', () => {
  for (const kind of ['wide', 'small']) for (const height of [390, 640, 810, 1300]) {
    const dive = page(height, kind);
    for (const r of RESTS[kind]) for (const way of [-1, 0, 1]) {
      const u = dive.where(dive.y(r) + way * 36), s = when(u);                                             // also where a nudge leaves it
      if (kind === 'small' && r > 5.3 && r < 6) continue;                                                  // there it is the app instead
      const there = r === 0 ? u <= 0.117 : beats.some((b) => s >= when(b.from) + COME - 0.06 && (!b.ends || s <= when(kind === 'small' ? b.to : b.wide) - GO + 0.06));
      assert.ok(there, `${kind} at ${height}: no words at ${u.toFixed(3)} (rest ${r}, ${way})`);
    }
  }
});

test('the film never runs backwards', () => { for (let s = 0; s < LENGTH; s += 0.05) assert.ok(spot(s + 0.05) > spot(s)); });
