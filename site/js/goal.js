// "Your goal decides what counts": a dozen windows round the submarine, each with the light
// the app would show for it, for whatever the visitor types.
import { low, upright } from './foci.js';
import { Judge, reason } from './judge.js';

const $ = (s, r = document) => r.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ── what is in the windows, drawn ─────────────────────────────────────────────
const box = (x, y, w, h, fill, r = 2, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
const dot = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
const line = (d, stroke, w = 2, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const shape = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const lines = (x, y, widths, fill, step = 8, h = 3) => widths.map((w, i) => box(x, y + i * step, w, h, fill, 1.5)).join('');
const player = (at) => box(10, 106, 192, 3, 'rgba(255,255,255,.35)', 1.5) + box(10, 106, 192 * at, 3, '#ff4a3d', 1.5) + dot(10 + 192 * at, 107.5, 4, '#ff4a3d');
const leaf = (x, y, s, a, fill) => shape('M0 0C4-14 20-20 34-18C32-4 20 6 0 0Z', fill, `transform="translate(${x} ${y}) rotate(${a}) scale(${s})"`);

const PICTURES = {
  doc: () => box(0, 0, 212, 120, '#dfe4ea', 0) + box(38, 12, 136, 120, '#fff') + box(54, 26, 70, 7, '#1f2a37') + lines(54, 42, [102, 98, 104, 60], '#a9b4c0') + leaf(118, 96, 0.95, -8, '#4fb06d') + leaf(118, 97, 0.7, 62, '#7ccf8f') + lines(54, 80, [46, 50, 40, 48], '#a9b4c0'),
  lesson: () => box(0, 0, 212, 120, '#0e3b33', 0) + dot(168, 26, 15, '#ffd25e') + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => line('M20 0H26', '#ffd25e', 2.5, `transform="translate(168 26) rotate(${a})"`)).join('') + line('M150 38L118 58M158 44L128 68', '#ffe9a8', 2, 'stroke-dasharray="3 5"')
    + line('M84 104C84 84 88 74 96 62', '#7ccf8f', 4) + leaf(90, 74, 1.5, -6, '#59c27a') + leaf(88, 86, 1.3, 208, '#3fa966') + box(18, 20, 58, 7, '#e8f5ec', 2) + box(18, 32, 40, 4, '#9ec7b2') + player(0.42),
  code: () => box(0, 0, 212, 120, '#10141b', 0) + [[12, 34, '#c792ea', 28, '#82aaff'], [22, 22, '#89ddff', 50, '#c3e88d'], [22, 40, '#eeffff', 26, '#f78c6c'], [32, 58, '#82aaff', 34, '#c3e88d'], [32, 28, '#c792ea', 44, '#eeffff'], [22, 12, '#89ddff', 0, '#fff'], [12, 8, '#89ddff', 0, '#fff'], [12, 46, '#c792ea', 38, '#ffcb6b'], [22, 64, '#eeffff', 20, '#f78c6c']].map(([x, a, f, b, g], i) => box(x + 14, 11 + i * 11.5, a, 4, f, 2) + (b ? box(x + 20 + a, 11 + i * 11.5, b, 4, g, 2) : '') + box(8, 11 + i * 11.5, 5, 4, '#39424f', 1)).join(''),
  diff: () => box(0, 0, 212, 120, '#0f141a', 0) + box(12, 10, 110, 6, '#e6edf3') + box(12, 21, 52, 11, '#238636', 6) + box(70, 24, 60, 5, '#7d8896') + ['#0f141a', '#4a1e22', '#4a1e22', '#133d25', '#133d25', '#133d25', '#0f141a'].map((f, i) => box(12, 40 + i * 11, 188, 11, f, 0) + box(28, 44 + i * 11, [96, 120, 84, 104, 132, 70, 110][i], 3.5, i && i < 3 ? '#ff9a92' : i > 2 && i < 6 ? '#7ee2a0' : '#7d8896')).join(''),
  mail: () => box(0, 0, 212, 120, '#fbfcfe', 0) + [0, 1, 2, 3, 4].map((i) => box(0, 24 * i, 212, 23.5, i < 3 ? '#fff' : '#f1f4f8', 0) + dot(18, 12 + 24 * i, 7, ['#e8704f', '#4f8de8', '#8a63d8', '#58b38a', '#d9a441'][i]) + box(32, 6 + 24 * i, [48, 60, 42, 56, 50][i], 4, i < 3 ? '#1f2a37' : '#97a3b2') + box(32, 14 + 24 * i, [130, 112, 142, 120, 96][i], 3.5, i < 3 ? '#6d7a8a' : '#c3ccd6') + (i < 3 ? dot(200, 12 + 24 * i, 3.2, '#3b7cff') : '')).join(''),
  chat: () => box(0, 0, 212, 120, '#fff', 0) + box(0, 0, 50, 120, '#4a154b', 0) + lines(9, 14, [30, 24, 32, 22, 28, 26], 'rgba(255,255,255,.55)', 13, 4) + [0, 1, 2].map((i) => box(62, 12 + i * 36, 18, 18, ['#36c5f0', '#ecb22e', '#2eb67d'][i], 5) + box(87, 12 + i * 36, 38, 4.5, '#1f2a37') + lines(87, 21 + i * 36, [[104, 62], [88], [110, 74]][i], '#aab3bf', 7, 3.5)).join(''),
  poster: () => box(0, 0, 212, 120, '#22252b', 0) + box(66, 8, 80, 104, '#ffd9c7') + [0, 60, 120, 180, 240, 300].map((a) => shape('M0 0C-13-10-10-30 0-34C10-30 13-10 0 0Z', a % 120 ? '#ff7a5c' : '#ff9d6e', `transform="translate(106 52) rotate(${a})"`)).join('') + dot(106, 52, 8, '#ffe28a') + box(80, 94, 52, 7, '#3a2433') + box(66, 8, 80, 104, 'none', 0, 'stroke="#4aa3ff" stroke-width="1.6"') + [[66, 8], [146, 8], [66, 112], [146, 112]].map(([x, y]) => box(x - 3, y - 3, 6, 6, '#fff', 0, 'stroke="#4aa3ff" stroke-width="1.4"')).join('') + lines(10, 14, [38, 30, 34], '#59606c', 11, 4) + dot(172, 18, 6, '#ff7a5c') + dot(188, 18, 6, '#ffe28a'),
  hotel: () => box(0, 0, 212, 120, '#f4f6f9', 0) + box(10, 10, 92, 100, '#8fd3ff', 5) + dot(80, 28, 9, '#fff1b8') + shape('M10 74C30 68 50 80 72 72S96 72 102 74V105A5 5 0 0 1 97 110H15A5 5 0 0 1 10 105Z', '#2f8fd0') + box(20, 44, 16, 32, '#f6efe4', 1) + box(38, 36, 20, 40, '#f2b38b', 1) + box(60, 50, 16, 24, '#f7dcc0', 1) + shape('M18 44L28 35L38 44ZM36 36L48 26L60 36Z', '#c65b42') + [[23, 50], [30, 50], [42, 44], [50, 44], [42, 54], [50, 54], [65, 56]].map(([x, y]) => box(x, y, 4, 6, '#48627c', 1)).join('') + box(114, 14, 74, 6, '#1f2a37') + [0, 1, 2, 3].map((i) => dot(118 + i * 10, 30, 3.4, '#ffb52e')).join('') + lines(114, 42, [84, 78, 60], '#aeb8c4') + box(114, 86, 44, 9, '#1f2a37') + box(166, 82, 34, 18, '#2a6be0', 4),
  laugh: () => box(0, 0, 212, 120, '#ff5fa2', 0) + shape('M0 0H212L0 120Z', '#ff8a3d', 'opacity=".85"') + dot(108, 56, 36, '#ffd93b') + line('M86 48L98 53L86 58M130 48L118 53L130 58', '#6b3410', 4) + shape('M86 64H130C130 84 120 88 108 88S86 84 86 64Z', '#6b3410') + shape('M94 82C98 76 118 76 122 82C118 87 98 87 94 82Z', '#ff5a5a') + dot(74, 62, 6, '#5cc8ff') + dot(142, 62, 6, '#5cc8ff') + box(150, 14, 50, 14, '#fff', 3) + box(156, 19, 38, 4, '#e0245e') + player(0.7),
  grid: () => box(0, 0, 212, 120, '#fff', 0) + [['#ffb36b', '#ff5f7e'], ['#7ad7ff', '#3a7bff'], ['#b7f0ad', '#2fa56f'], ['#f7c6ff', '#9a5cf0'], ['#ffe08a', '#ff9440'], ['#9fb4ff', '#404a9c']].map(([a, b], i) => { const x = 6 + (i % 3) * 68, y = 6 + Math.floor(i / 3) * 56; return box(x, y, 64, 52, b, 3) + [dot(x + 44, y + 16, 9, a), shape(`M${x} ${y + 49}L${x + 22} ${y + 22}L${x + 38} ${y + 40}L${x + 48} ${y + 30}L${x + 64} ${y + 49}Z`, a), dot(x + 32, y + 21, 10, a) + shape(`M${x + 12} ${y + 52}C${x + 14} ${y + 32} ${x + 50} ${y + 32} ${x + 52} ${y + 52}Z`, a)][i % 3]; }).join(''),
  feed: () => box(0, 0, 212, 120, '#e9edf1', 0) + [0, 1].map((i) => box(10, 8 + i * 58, 192, 52, '#fff', 5) + shape(`M24 ${20 + i * 58}l6 8h-12Z`, '#ff5414') + box(19, 32 + i * 58, 10, 4, '#1f2a37') + shape(`M24 ${50 + i * 58}l6-8h-12Z`, '#b9c2cc') + box(40, 15 + i * 58, [110, 92][i], 5, '#1f2a37') + lines(40, 26 + i * 58, [80, 64], '#b3bdc8') + box(150, 26 + i * 58, 44, 26, ['#ffd15c', '#8fd3ff'][i], 3) + dot(172, 39 + i * 58, 8, ['#a8622a', '#fff'][i])).join(''),
  games: () => box(0, 0, 212, 120, '#171d25', 0) + [['#ff6b4a', '#4a1430'], ['#3dd6c4', '#0c3a5a'], ['#b38bff', '#2a1a66'], ['#ffd25e', '#7a2d10']].map(([a, b], i) => { const x = 10 + i * 49; return box(x, 26, 44, 62, b, 3) + [shape(`M${x} 74L${x + 16} 48L${x + 26} 62L${x + 34} 52L${x + 44} 74V88H${x}Z`, a), dot(x + 22, 52, 13, a) + box(x + 6, 74, 32, 5, a), shape(`M${x + 22} 34L${x + 34} 56L${x + 22} 80L${x + 10} 56Z`, a), line(`M${x + 10} 78V44M${x + 22} 78V36M${x + 34} 78V50`, a, 6)][i]; }).join('') + box(10, 11, 46, 6, '#dfe7ef') + box(10, 98, 70, 9, '#5c9d2e', 2) + lines(150, 99, [52], '#4c5a68', 8, 6),
};
const TINTS = { doc: '#2b7cd3', lesson: '#ff4a3d', code: '#3aa0f3', diff: '#e6edf3', mail: '#ea4f3d', chat: '#ecb22e', poster: '#b46cff', hotel: '#2a6be0', laugh: '#ff4a3d', grid: '#e1478c', feed: '#ff5414', games: '#66a3d8' };

// where they hang, in percent of the screen, and how near: on wide screens, and on upright ones
const WIDE = [[51, 18, 0.92], [64.2, 15, 0.78], [49.8, 41, 0.84], [89.8, 18.5, 0.92], [91.2, 41.5, 0.8], [51.2, 64, 0.92], [90.4, 65, 0.9], [89, 87, 0.8], [62.8, 85.5, 0.94], [76.8, 16.5, 0.8], [76.4, 87, 0.78], [49.6, 87, 0.74]];
// and which of the windows, where not all of them fit: something for each of the goals, and something that is never work
const FEW = ['doc', 'lesson', 'mail', 'code', 'laugh', 'chat', 'grid', 'hotel', 'diff', 'poster', 'feed', 'games'];
const FLAT = [[51, 28, 1], [70, 25, 0.92], [51, 56, 1], [89, 28, 1], [89, 56, 1], [51, 85, 1], [89, 85, 1], [70, 87, 0.92]];
/** On an upright screen: up to three rows of three or five above the words, whichever fills the room best, and the middle is the submarine's. */
function rows(top, bottom) {
  let best = { most: -1 };
  for (const columns of [[18, 49, 80], [10.5, 29.75, 49, 68.25, 87.5]]) for (const n of [1, 2, 3]) {
    const high = (bottom - top) / n, size = Math.min(1.9, ((columns[1] - columns[0]) / 100) * innerWidth / 121, high / 104), own = Math.min(1, n - 1), spots = [];
    for (let r = 0; r < n; r++) for (const x of columns) if (r !== own || Math.abs(x - 49) > (n > 2 ? 20 : 1)) spots.push([x, ((top + (r + 0.5) * high) / innerHeight) * 100, 1]);
    const most = Math.min(12, spots.length) * size * size * (size < 0.6 ? 0.6 : 1);     // rather a few that somebody can read
    if (most > best.most) best = { most, size, spots, mid: 1 - (2 * (top + (own + 0.5) * high)) / innerHeight };
  }
  return best;
}
const BRIEF = { fits: 'Fits', named: 'Fits', about: 'Fits', lesson: 'A lesson', helps: 'Helps', tool: 'A work tool', beside: 'Not this goal', lure: 'Pulls away', calm: 'Waits', call: 'On a call' };
const LIGHT = { work: 0, wait: 0, beside: 0.45, away: 0.96 };

export class Goal {
  constructor() {
    this.list = $('[data-windows]'); this.words = $('.beat--goal'); this.field = $('[data-goal] input'); this.tries = $('[data-tries]');
    this.seen = 0; this.next = 0; this.turn = 0; this.order = []; this.d = 0; this.at = null; this.stage = -1; this.own = false; this.hover = -1; this.shown = -1;
    this.ready = this.load().catch(() => { this.list.remove(); });
  }

  async load() {
    const [data, page] = await Promise.all(['goals', 'windows'].map(async (n) => (await fetch(`js/${n}.json`)).json()));
    this.judge = new Judge(data); this.places = data.places; this.windows = page.windows; this.goals = page.goals;
    this.items = page.windows.map((w, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<div class="win" style="--app:${TINTS[w.picture]}"><p><i></i><span></span></p><svg viewBox="0 0 212 120" aria-hidden="true">${PICTURES[w.picture]()}</svg></div><small></small>`;
      $('span', li).textContent = w.name;
      li.addEventListener('pointerenter', () => { this.hover = i; }); li.addEventListener('pointerleave', () => { this.hover = -1; });
      this.list.append(li);
      return { li, why: $('small', li), phase: i * 2.1 };
    });
    for (const g of this.goals) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = g;
      b.addEventListener('click', () => { this.own = true; this.type(g); });
      this.tries.append(b);
    }
    this.field.addEventListener('input', () => { this.own = true; clearInterval(this.typing); this.read(); });
    this.field.addEventListener('focus', () => { this.own = true; clearInterval(this.typing); this.read(); });
    $('[data-goal]').addEventListener('submit', (e) => { e.preventDefault(); this.field.blur(); });
    this.place(); this.read();
  }

  get text() { return this.field.value.trim(); }

  /** Write a goal the way a person would, a letter at a time. The windows are judged once it's written. */
  type(text) {
    clearInterval(this.typing); this.press(text);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.field.value = text; this.read(); return; }
    let n = 0; const from = this.field.value; let keep = 0; while (keep < from.length && from[keep] === text[keep]) keep++;
    let left = from.length - keep;
    this.typing = setInterval(() => {
      if (left > 0) { left = Math.max(0, left - 3); this.field.value = from.slice(0, keep + left); return; }
      n++; this.field.value = text.slice(0, keep + n);
      if (keep + n >= text.length) { clearInterval(this.typing); this.read(); }
    }, 26);
  }

  read() {
    if (!this.judge) return;
    const goal = this.judge.read(this.text);
    this.items.forEach((q, i) => {
      const v = this.judge.weigh(goal, this.windows[i], this.places[i]), said = this.brief ? BRIEF[v.why] : reason(v);
      if (q.is === v.label && q.said === said) return;
      const turns = q.is !== v.label, say = () => { q.later = 0; q.why.textContent = q.said; };
      q.is = v.label; q.said = said; q.li.dataset.is = v.label;
      if (turns) clearTimeout(q.later);
      if (turns && this.shown && q.why.textContent) q.later = setTimeout(say, q.wait * 1000 + 200);   // together with its light
      else if (turns || !q.later) say();
    });
    this.press(this.text);
  }

  /** Which of the examples is the goal. On a phone their row is wider than the screen, so it comes into view. */
  press(text) {
    for (const b of this.tries.children) {
      const is = b.textContent === text, row = this.tries; if (b.getAttribute('aria-pressed') === String(is)) continue;
      b.setAttribute('aria-pressed', String(is)); if (is && row.scrollWidth > row.clientWidth) row.scrollTo({ left: b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    }
  }

  /** Lay the windows out for this screen. */
  place() {
    if (!this.items) return;
    const tall = upright(), flat = low(), brief = tall || flat, floor = Math.min(this.words.offsetTop, innerHeight) - 8;
    const { spots, mid, size } = tall ? rows(62, floor) : { spots: flat ? FLAT : WIDE, mid: null }, fit = tall ? size : flat ? clamp(innerHeight / 390, 0.8, 1.3) : clamp(Math.min(innerWidth / 1440, innerHeight / 860), 0.62, 1.35);
    this.mid = mid;                                          // where that leaves the submarine
    if (brief !== this.brief) { this.brief = brief; this.read(); }
    this.order = this.items.map((_, i) => i); if (spots.length < this.order.length) this.order = FEW.slice(0, spots.length).map((p) => this.windows.findIndex((w) => w.picture === p));
    if (!this.order.includes(this.seen)) this.seen = this.order[0];
    this.items.forEach((q, i) => {
      const s = spots[this.order.indexOf(i)]; q.li.hidden = !s; if (!s) return;
      q.s = s; q.size = (s[2] * fit).toFixed(3); q.wait = Math.max(0, (tall ? s[1] : s[0] - 46) * 0.008);
      q.li.style.cssText = `--x:${s[0]};--y:${s[1]};--s:${q.size};--wait:${q.wait.toFixed(2)}s;z-index:${Math.round(s[2] * 10)}`;
    });
  }

  /** `t`: how far into the section, and `to` is how far it's going. Says where the submarine should look, and the light to show. */
  frame(dt, time, t, to, pointer) {
    if (!this.items) return;
    const on = clamp((t - 0.03) / 0.09) * (1 - clamp((t - 0.84) / 0.08));
    if (on <= 0) { if (this.shown !== 0) { this.shown = 0; this.list.style.visibility = 'hidden'; } this.at = null; return; }
    if (this.shown !== 1) { this.shown = 1; this.list.style.visibility = ''; }
    const stage = to < 0.35 ? 0 : to < 0.61 ? 1 : 2;                     // scrolling on tries another goal
    if (stage !== this.stage) { const first = this.stage < 0; this.stage = stage; if (!this.own && !(first && stage === 0)) this.type([this.goals[0], this.goals[2], this.goals[1]][stage]); }
    const n = this.order.length;
    if (this.hover >= 0) { this.seen = this.hover; this.next = time + 1.2; } else if (time > this.next) { this.turn = (this.turn + (n % 5 ? 5 : 3)) % n; this.seen = this.order[this.turn]; this.next = time + 2.2; }
    this.items.forEach((q, i) => {
      if (q.li.hidden) return;
      const k = clamp(on * 1.9 - (q.s[0] - 46) * 0.012), e = k * k * (3 - 2 * k), z = q.s[2];
      q.x = pointer[0] * -16 * z * z + 5 * Math.sin(time * 0.5 + q.phase); q.y = pointer[1] * 10 * z * z + 7 * Math.sin(time * 0.62 + q.phase * 1.7) + (1 - e) * 60;
      q.li.style.opacity = e.toFixed(3); q.li.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0) scale(${q.size})`;   // no variables: all that's in the window would inherit them
      if (q.looked !== (i === this.seen)) { q.looked = i === this.seen; q.li.toggleAttribute('data-seen', q.looked); }
    });
    const q = this.items[this.seen];
    this.at = [q.s[0] / 50 - 1, 1 - q.s[1] / 50];
    this.d += ((LIGHT[q.is] ?? 0) - this.d) * (1 - Math.exp(-dt * 4));
  }
}
