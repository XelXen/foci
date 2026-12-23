// The page's own foci. All it knows about you is whether this page is in front.
// The curve and the colours are the app's (config/focus.toml, config/glow.json).

/** The page's clock runs this much faster than the app's. */
export const FAST = 10;
const GRACE = 15, MID = 60, FULL = 150, HALF_LIFE = 6;
const A = MID - GRACE, B = FULL - MID;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const curve = (x) => (x <= 0 ? 0 : x < A ? 0.5 * (x / A) ** 2 : x < A + B ? 0.5 + 0.5 * (1 - (1 - (x - A) / B) ** 2) : 1);
const back = (d) => (d <= 0.5 ? A * Math.sqrt(2 * clamp(d)) : A + B * (1 - Math.sqrt(1 - (2 * clamp(d) - 1))));
/** How far the light has gone after `s` seconds off task: 0 is green, 1 is red. */
export const rise = (s) => curve(s - GRACE);
/** And what is left of it `s` seconds after coming back. */
export const cool = (d, s) => d * 0.5 ** (s / HALF_LIFE);

// ── colour: the app's stops, mixed in OKLab ───────────────────────────────────
const linear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const lab = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const rgb = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((c) => clamp(c));
};
const STOPS = [[0, '#1ED47A'], [0.35, '#B8C93A'], [0.55, '#F2A23A'], [0.8, '#E8572A'], [1, '#C8202A']].map(([d, hex]) => [d, lab(linear(hex))]);

/** The light at `d`, as linear red, green and blue. */
export function colour(d) {
  const x = clamp(d), i = Math.max(1, STOPS.findIndex(([at]) => x <= at)), [a, from] = STOPS[i - 1], [b, to] = STOPS[i], t = (x - a) / (b - a);
  return rgb(from.map((v, k) => v + (to[k] - v) * t));
}
export const css = (c) => `rgb(${c.map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))).join(' ')})`;
export const named = (d) => (d < 0.02 ? 'green' : d < 0.4 ? 'yellow' : d < 0.65 ? 'amber' : d < 0.88 ? 'orange' : 'red');

/** What the page's edge shows at `u`: its own drift, or in two places the story's. */
export const shown = (u, own, story, goal) => {
  const s = smooth(1.97, 2, u) * (1 - smooth(2.985, 3.03, u)), g = smooth(3.03, 3.1, u) * (1 - smooth(3.86, 3.94, u)), d = own + (story - own) * s;
  return d + (goal - d) * g;
};
/** The third section: scrolling is time spent elsewhere, in seconds, then the way back. */
export const clock = (t) => (t < 0.13 ? (clamp(t) / 0.13) * 15 : t < 0.325 ? 15 + ((t - 0.13) / 0.195) * 45 : t < 0.5 ? 60 + ((t - 0.325) / 0.175) * 90 : 150);
export const story = (t) => (t < 0.8 ? rise(clock(t)) : cool(1, Math.max(0, t - 0.845) * 170));

// ── words ─────────────────────────────────────────────────────────────────────
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const spoken = (s) => (s < 59.5 ? many(Math.max(1, Math.round(s)), 'second') : s < 3570 ? many(Math.round(s / 60), 'minute') : 'over an hour');
export const digits = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ── the watching itself ───────────────────────────────────────────────────────
export class Foci {
  constructor(onback) {
    this.d = 0; this.here = 0; this.away = 0; this.gone = 0; this.onback = onback;
    this.last = performance.now(); this.touched = this.last; this.seen = false; this.painted = -1;
    // a page that is read in a window behind another one counts as read
    for (const e of ['pointermove', 'wheel', 'touchstart', 'keydown', 'scroll']) addEventListener(e, () => { this.touched = performance.now(); }, { passive: true });
    document.addEventListener('visibilitychange', () => this.tick());
    setInterval(() => this.tick(), 500);                    // hidden pages get no frames
  }

  elsewhere(now) {
    this.seen ||= document.hasFocus();
    return document.hidden || (this.seen && !document.hasFocus() && now - this.touched > 1500);
  }

  tick() {
    const now = performance.now(), dt = Math.max(0, now - this.last) / 1000;
    this.last = now;
    if (this.elsewhere(now)) {
      const was = Math.max(0, this.gone * FAST - GRACE); this.gone += dt; this.away += dt;
      this.d = curve(back(this.d) + Math.max(0, this.gone * FAST - GRACE) - was);
    } else {
      if (this.gone > 0) { const gone = this.gone, d = this.d; this.gone = 0; if (gone > 0.9) this.onback?.(gone, d); }
      this.here += dt; this.d = cool(this.d, dt);
      if (this.d < 0.001) this.d = 0;
    }
    if (Math.abs(this.d - this.painted) > 0.03 || (this.d === 0 && this.painted > 0)) this.icon();
  }

  /** "It was work": then none of it counts. */
  forgive(seconds) { this.away = Math.max(0, this.away - seconds); this.here += seconds; this.d = Math.min(this.d, 0.12); }

  /** The page's icon carries the light too, for when only the tab is in sight. */
  icon() {
    this.painted = this.d;
    this.link ??= document.querySelector('link[rel="icon"]'); this.own ??= this.link.href;
    if (this.d === 0) { this.link.href = this.own; return; }
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 64;
    const light = css(colour(this.d));
    g.fillStyle = '#111'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = light;
    g.shadowColor = light; g.shadowBlur = 10;
    g.beginPath(); g.arc(32, 32, 21, 0, 7); g.arc(32, 32, 11, 0, 7, true); g.fill();
    this.link.href = c.toDataURL();
  }
}

/** The two smaller layouts, as the media queries in styles.css have them: words under the sea, and all of it flat. */
export const upright = () => innerWidth <= innerHeight || (innerWidth < 761 && innerHeight > 540);
export const low = () => innerHeight <= 540 && !upright();
