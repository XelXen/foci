// The page: scrolling is the dive, and the light on the right edge is this page's own foci.
import { COME, Dive, GO, when } from './dive.js';
import { FAST, Foci, clock, colour, css, digits, named, shown, spoken, story } from './foci.js';
import { Goal } from './goal.js';
import { Pace } from './pace.js';
import { Side } from './side.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const root = document.documentElement, canvas = $('#sea'), film = $('[data-film-dialog]');
const live = () => root.classList.contains('live');

const scenes = $$('.scene');
const beats = $$('[data-from]').map((el) => ({ el, i: scenes.indexOf(el.closest('.scene')), from: +el.dataset.from, to: +el.dataset.to, wide: +el.dataset.to, small: +(el.dataset.small ?? el.dataset.to), hero: el.matches('.beat--hero, .beat--edge'), a: -1, y: 0 }));
const lines = $$('.nots li'), numerals = $('[data-clock]'), gauge = $('.depth');
const goal = new Goal(), side = new Side(), foci = new Foci(back);
side.goal = () => goal.text;

// ── where the page is ─────────────────────────────────────────────────────────
let tops = [], u = 0, pointer = [-0.3, 0], stirred = performance.now();
function measure() {
  const was = tops.join();
  tops = [...scenes.map((s) => s.offsetTop), Math.max(1, root.scrollHeight - innerHeight)];
  for (const b of beats) {
    b.to = side.small ? b.small : b.wide; b.in = when(b.i + b.from); b.out = b.to < 1 ? when(b.i + b.to) : 1e9;
    b.top = b.el.offsetHeight ? b.el.matches('.beat--under') ? Math.min(b.el.offsetTop, numerals.offsetTop) : b.el.offsetTop : 1e4;
  }
  const stops = beats.map((b) => { const d = b.el.dataset; return ((side.small && d.restSmall) || d.rest || '').split(' ').filter(Boolean).map((r) => b.i + +r); });
  dive.rests = stops.flat().sort((a, b) => a - b); side.tabs = dive.rests.filter((r) => r > 5 && r < 6).slice(-4);
  dive.calm = beats.flatMap((b, i) => (stops[i].length ? [b.hero ? [0, when(b.to * 0.45)] : [b.in + COME, Math.max(b.out - GO, when(stops[i].at(-1)) + 0.2)]] : []));
  if (world && live() && was !== tops.join()) stay();        // another window, the same place
}
/** Where the words of this moment begin, from 1 (the top of the sea) to -1: on upright screens the submarine stays above them. */
function above() {
  let gap = 9, top = 1e4;
  for (const b of beats) { const g = Math.max(b.i + Math.max(0, b.from) - u, u - b.i - b.to, 0); if (b.top < 1e4 && g < gap) { gap = g; top = b.top; } }
  return 1 - 2 * top / canvas.clientHeight;
}
function where(y) { let i = 0; while (i < scenes.length - 1 && y >= tops[i + 1]) i++; return i + clamp((y - tops[i]) / Math.max(1, tops[i + 1] - tops[i])); }
function height(x) { const i = Math.min(scenes.length - 1, Math.floor(x)); return mix(tops[i], tops[i + 1], x - i); }

// Nothing on the live page stands where it is scrolled to: scrolling only tells the dive where to go.
export const dive = new Dive(where, height);
const veil = $('.veil'), place = () => clamp(scrollY, 0, tops.at(-1));
let seen = 0, put = -1, pushed = -1e9, finger = false, thrown = false;
function follow(now, ms) {
  const y = place(), px = y - seen; seen = y;
  if (px) {
    put = -1;
    if (Math.abs(px) > innerHeight * 1.5 && now - pushed > 400) go(where(y)); else { dive.scroll(px, Math.max(ms, 4) / 1000, thrown); pushed = now; }
  }
  u = dive.step(Math.min(0.1, ms / 1000));
  if (dive.still > 0.2 && !finger && !go.later && put !== dive.to) stay();
}
/** The browser's own place in the page goes where the dive will be, so that there is always something left to scroll. */
function stay() { put = dive.to; if (Math.abs(height(put) - place()) > 1.5) scrollTo(0, height(put)); seen = place(); }
/** Somewhere else at once: a link, the End key, a page that was open before. If it's far, through the dark. */
function go(to) {
  clearTimeout(go.later); go.later = 0; veil.removeAttribute('data-on');
  if (!world || woken < 0.3) { dive.start(to); return; }
  if (Math.abs(when(to) - dive.s) < 5) { dive.go(to); return; }
  veil.toggleAttribute('data-on', true); go.later = setTimeout(() => { go.later = 0; dive.start(to); veil.removeAttribute('data-on'); }, 260);
}

// ── the sea ───────────────────────────────────────────────────────────────────
const v = { aspect: 1, pointer, d: 0, colour, see: null, wake: 0, read: 0, startled: 0, centre: 0 };
let world = null, tale = null, woken = 0, real = [0, 0];
const pace = new Pace();

async function sea() {
  const [{ World }, { Story }] = await Promise.all([import('./world.js'), import('./story.js')]);
  const weak = matchMedia('(hover: none)').matches || (navigator.hardwareConcurrency ?? 8) <= 4, w = new World(canvas, weak);
  await w.load();
  w.more.catch(() => {});                                    // without the fish there is still the sea
  tale ??= new Story(); world = w; woken = 0; fit();
}
function still(why) {
  console.warn('foci: pictures instead of the live sea.', why); const w = world; world = null; root.classList.remove('live'); canvas.style.cssText = '';
  w?.gl.getExtension('WEBGL_lose_context')?.loseContext();
  for (const b of beats) { b.off = null; b.el.removeAttribute('data-off'); }
  measure(); if (u >= 1) scenes[Math.min(scenes.length - 1, Math.floor(u))].scrollIntoView();
}

/** The sea gets every pixel the screen has. A fraction of one off, and all of it would be a little soft. */
function fit() {
  if (live()) root.classList.toggle('short', innerWidth <= innerHeight && innerHeight < 740);
  side.fit(); measure(); goal.place();
  if (side.small) caption.style.setProperty('--top', `${$('.beat--done').offsetTop}px`);
  if (!world) return;
  const box = getComputedStyle(canvas), [w, h] = [box.width, box.height].map(parseFloat), room = navigator.deviceMemory <= 4 ? 4.2e6 : 8.4e6;
  const dense = Math.min(devicePixelRatio || 1, 2, Math.sqrt(room / (w * h))); real = [Math.round(w * dense), Math.round(h * dense)];
  v.aspect = real[0] / real[1]; v.tall = side.small; v.mid = goal.mid; pace.window(real[0] * real[1], dense, performance.now()); world.resize(...real);
}
/** At the end the whole sea goes into the pill, where its light is. */
let tucked = 0;
function tuck(e) {
  if (e === tucked) return; tucked = e;
  const st = canvas.style;
  if (e <= 0) { for (const k of ['transform', 'maskImage', 'webkitMaskImage', 'zIndex', 'mixBlendMode', 'opacity', 'transition']) st[k] = ''; return; }
  // first it closes to a round window on the sign, so that no straight edge ever shows, and then that window flies
  const W = innerWidth, H = canvas.clientHeight, [X, Y] = side.dot(), small = 6 / (0.1455 * H), f = smooth(0.3, 1, e), s = Math.exp(Math.log(small) * f);
  const half = Math.min(W, H) / 2, r = mix(mix(Math.hypot(W, H) * 0.8, half, smooth(0, 0.34, e) ** 0.6), Math.min(half, 15 / small), f), up = (v.centre * H / 2).toFixed(1);
  st.maskImage = st.webkitMaskImage = `radial-gradient(circle at 50% calc(50% - ${up}px), #000 ${(r * 0.7).toFixed(0)}px, transparent ${r.toFixed(0)}px)`;
  st.transform = `translate(${((X - W / 2) * f).toFixed(1)}px, ${((Y - H / 2) * f).toFixed(1)}px) scale(${s.toFixed(4)})`;
  st.zIndex = e > 0.6 ? 41 : ''; st.mixBlendMode = e > 0.6 ? 'screen' : ''; st.transition = 'none'; st.opacity = (1 - smooth(0.9, 1, e)).toFixed(3);
}
/** And what hatched there comes out. */
let born = null, over = false;
function hatch(dt, time) {
  if (!over) { over = true; tuck(0); canvas.style.transition = 'none'; born.t = 0; side.box.toggleAttribute('data-fed', true); }
  const [X, Y] = side.dot();
  world.draw(born.frame(dt, time, v, [(X / innerWidth) * 2 - 1, 1 - (Y / canvas.clientHeight) * 2]));
  canvas.style.opacity = smooth(0, 0.3, born.t).toFixed(3); caption.toggleAttribute('data-on', born.t > 2.3);
}
function unhatch() { over = false; tucked = -1; caption.removeAttribute('data-on'); side.box.removeAttribute('data-fed'); }

// ── the words ─────────────────────────────────────────────────────────────────
const METRES = [[0, 0], [0.5, 0], [0.62, 2], [1, 18], [1.7, 26], [2, 480], [2.6, 1300], [2.94, 1900], [3.1, 14], [3.95, 14], [4.15, 48], [4.8, 60], [5.1, 160], [5.7, 180], [6.04, 10900], [9, 10900]];
const ZONES = [[10900, 'The Trench'], [4000, 'The Abyss'], [1200, 'Midnight Zone'], [400, 'Twilight Zone'], [120, 'Kelp Forest'], [40, 'Coral Gardens'], [0, 'Sunlit Shallows']];
function depth() {
  let i = 0; while (u > METRES[i + 1][0]) i++;
  const [a, A] = METRES[i], [b, B] = METRES[i + 1], m = Math.round(Math.expm1(mix(Math.log1p(A), Math.log1p(B), smooth(a, b, u)))), text = `${m.toLocaleString('en')} m`;
  if (text !== depth.text) { depth.text = text; gauge.children[0].textContent = text; }
  const zone = u < 0.12 ? 'Scroll to dive' : ZONES.find(([d]) => m >= d)[1];
  if (zone !== depth.zone) { depth.zone = zone; gauge.children[1].textContent = zone; }
  const off = u > 7.3; if (off !== depth.off) { depth.off = off; gauge.toggleAttribute('data-off', off); }
}
const CLOCK = [when(2), when(2.58)], fade = (a, b) => smooth(a, a + COME, dive.s) * (1 - smooth(b - GO, b, dive.s));
function words() {
  for (const b of beats) {
    const t = u - b.i, a = b.hero ? 1 - smooth(b.to * 0.45, b.to, t) : fade(b.in, b.out);
    const y = b.hero ? -(t * (tops[1] - tops[0])) * 0.92 : 30 * (1 - smooth(b.in, b.in + COME * 1.5, dive.s)) - 30 * smooth(b.out - GO * 1.2, b.out, dive.s);
    if (Math.abs(a - b.a) < 0.002 && (a === 0 || Math.abs(y - b.y) < 0.1)) continue;
    if (b.off !== (a <= 0)) { b.off = a <= 0; b.el.toggleAttribute('data-off', b.off); }
    b.a = a; b.y = y; b.el.style.setProperty('--a', a.toFixed(3)); b.el.style.setProperty('--y', y.toFixed(1));
  }
  const a = fade(...CLOCK).toFixed(3), text = digits(clock(u - 2));
  if (a !== words.a) { words.a = a; numerals.style.setProperty('--a', a); }
  if (text !== words.clock) { words.clock = text; numerals.textContent = text; }
  if (u > 6 && u < 7) lines.forEach((li, i) => li.style.setProperty('--k', smooth(0.13 + i * 0.055, 0.18 + i * 0.055, u - 6).toFixed(3)));
}

let painted = -1;
function light(d) {
  if (Math.abs(d - painted) < 0.008) return;                 // every element with this colour is styled again
  painted = d; root.style.setProperty('--c', css(colour(d)));
}

// ── you ───────────────────────────────────────────────────────────────────────
const leave = $('[data-leave]'), here = $('[data-here]'), away = $('[data-away]'), caption = $('[data-hatched]');
let returns = 0;
function back(gone, d) {
  returns++; v.startled = 1;
  const free = gone * FAST < 15.5;
  if (u > 0.55 && u < 1.95 || !live()) {
    $('.say', leave).textContent = 'Welcome back.';
    $('p', leave).textContent = free ? `You were gone for ${spoken(gone)}. That’s a glance, and a glance is free. Try a little longer.` : `You were gone for ${spoken(gone)}, and the light went ${named(d)}. It’s cooling again now that you’re here.`;
    measure();
  } else if (!(u > 2 && u < 3) && !free) side.say(`Away for ${spoken(gone)}`, 'Was it work?', [['It was work', () => foci.forgive(gone)], ['No', null]]);
}
function tally() {
  const a = digits(foci.here), b = digits(foci.away);
  if (a !== tally.a) { tally.a = a; here.textContent = a; }
  if (b !== tally.b) { tally.b = b; away.textContent = b; }
}

/** You just did a block. It gets what every block gets. */
let done = false, hatching = false;
async function finish() {
  if (!done) $('[data-done]').textContent = `${spoken(foci.here).replace(/^./, (c) => c.toUpperCase())} on one page, ${returns ? `and you left it ${returns === 1 ? 'once' : returns === 2 ? 'twice' : `${returns} times`}` : 'and you never left'}. foci does the same for whatever you open next.`;
  done = true;
  if (hatching || !world?.life.sea) return;                  // the animals may still be on their way
  hatching = true;
  const { Hatched } = await import('./hatched.js');
  born = new Hatched(returns === 0); caption.textContent = born.text;
}

/** Somebody reads, and hardly anything moves: the moment for work that makes pictures wait. */
const quiet = () => live() && woken === 1 && u >= 1 && u === dive.to && dive.still > 0.8 && !finger && !document.hidden && !film.open && document.activeElement !== goal.field;

// ── every frame ───────────────────────────────────────────────────────────────
let last = performance.now();
function frame(now) {
  if (live()) requestAnimationFrame(frame); else setTimeout(() => frame(performance.now()), 100);
  if (document.hidden || film.open) { last = now; seen = place(); return; }
  const moving = u !== dive.to;
  if (live() && !pace.due(now, moving, now - stirred > 20000)) return;
  const ms = now - last, dt = Math.min(0.05, ms / 1000); last = now;
  foci.tick();
  if (live()) follow(now, ms); else u = where(scrollY);
  const to = live() ? dive.to : u, t = live() ? u - 3 : u > 2.5 && u < 3.9 ? mix(0.2, 0.75, clamp((u - 2.8) / 0.8)) : -1;
  goal.frame(dt, now / 1000, t, live() ? to - 3 : t, pointer);
  const d = shown(u, foci.d, story(u - 2), goal.d);
  light(d); tally(); side.step(now, u, to, foci.here, u > 7.72);
  if (u > 7.6) finish();
  if (!live()) return;
  words(); depth(); if (!side.rehearsed && quiet()) side.rehearse(quiet);
  if (u < 7.775) { if (over) unhatch(); tuck(clamp((u - 7.53) / 0.23)); }
  if (!world) return;
  pace.took(world.costs(), world.timer ? 24 : 5);
  const [share, , looks] = pace.use(now); if (pace.hopeless) { still('this computer would need too long for it'); return; }
  try { world.resize(...real, share, looks); } catch (e) { still(e); return; }
  woken = Math.min(1, woken + dt / 1.8);
  Object.assign(v, { d, wake: smooth(0, 1, woken), read: clamp(0.06 + u * 0.2, 0, 0.86), see: goal.at, words: side.small ? above() : -1, startled: v.startled * Math.exp(-dt * 1.6) });
  if (u < 7.775) world.draw(tale.frame(dt, now / 1000, u, v)); else if (born) hatch(dt, now / 1000);
  if (!canvas.classList.contains('on')) canvas.classList.add('on');
}

// ── beginnings ────────────────────────────────────────────────────────────────
for (const e of ['pointermove', 'wheel', 'touchstart', 'keydown', 'scroll']) addEventListener(e, () => { stirred = performance.now(); }, { passive: true });
for (const e of ['wheel', 'touchmove']) addEventListener(e, (x) => { pushed = performance.now(); if (x.type === 'wheel') thrown = false; }, { passive: true });
addEventListener('touchstart', () => { finger = true; thrown = false; dive.touch(); }, { passive: true });
for (const e of ['touchend', 'touchcancel']) addEventListener(e, (x) => { finger = x.touches.length > 0; thrown = !finger; }, { passive: true });
addEventListener('keydown', (e) => {
  const end = e.key === 'End' || (e.metaKey && e.key === 'ArrowDown'), top = e.key === 'Home' || (e.metaKey && e.key === 'ArrowUp');
  if ((end || top) && live() && !e.shiftKey && !e.altKey && !film.open && !e.target.closest?.('input')) { e.preventDefault(); go(end ? scenes.length : 0); }
});
addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') pointer = v.pointer = [(e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2]; }, { passive: true });
for (const a of $$('a[href^="#"]')) a.addEventListener('click', () => { pushed = -1e9; });                                                   // that jump is no push
let sized = innerWidth;
addEventListener('resize', () => { if (matchMedia('(hover: none)').matches && innerWidth === sized) return; sized = innerWidth; fit(); });   // a phone's address bar is no resize
new ResizeObserver(measure).observe($('main'));
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); world = null; setTimeout(() => { if (!world && live()) still('the graphics card is gone'); }, 5000); });
canvas.addEventListener('webglcontextrestored', () => sea().catch(still));

// someone who reads with the keyboard or a screen reader gets all of the words, and the sea follows them
$('main').addEventListener('focusin', (e) => {
  const b = live() && beats.find((x) => x.el.contains(e.target));
  if (b && b.a < 0.5) go(dive.rests.find((r) => r >= b.i + Math.max(0, b.from)));
});

for (const a of $$('[data-film]')) a.addEventListener('click', (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || !film.showModal) return;
  e.preventDefault();
  $('div', film).innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/CNK-fPFpqjQ?autoplay=1&rel=0" title="Your Brain on Focus" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>';
  film.showModal();
});
film.addEventListener('close', () => { $('div', film).textContent = ''; });
film.addEventListener('click', (e) => { if (e.target === film) film.close(); });

measure(); u = where(scrollY); dive.start(u); seen = place();
if (live()) sea().catch(still);
requestAnimationFrame(frame);
if (matchMedia('(hover: hover)').matches) setTimeout(() => side.peek(2600), 3200);
// nobody installs a Windows app on a phone, but they can send themselves the link
else if (navigator.share && !/Windows/.test(navigator.userAgent)) for (const a of $$('.btn')) {
  a.textContent = 'Send it to my PC';
  a.addEventListener('click', (e) => { e.preventDefault(); navigator.share({ title: 'foci', text: 'foci, a calm focus companion for Windows', url: location.origin + location.pathname }).catch(() => {}); });
}
