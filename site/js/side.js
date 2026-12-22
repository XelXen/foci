// What waits behind the right edge of the page, as in the app: push the mouse against it and
// the pill comes out; click the pill and the panel opens. The panel is the app's own, built
// for the browser with sample data (scripts/build-site.mjs puts it in app/).
import { upright } from './foci.js';

const $ = (s, r = document) => r.querySelector(s);
const root = document.documentElement;
const touch = matchMedia('(hover: none)').matches;
const BIG = 1.5;                                             // the pill at the end of the page, as [data-big] in styles.css

export class Side {
  constructor() {
    this.box = $('.side'); this.pill = $('[data-pill]'); this.note = $('[data-message]'); this.panel = $('[data-panel]'); this.buttons = [...$('[data-tabs]').children];
    this.until = 0; this.clicked = false; this.scene = false; this.sent = false; this.mine = false; this.tab = -1; this.near = false;
    const out = (ms) => { this.until = Math.max(this.until, performance.now() + ms); };
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const x = innerWidth - e.clientX, y = Math.abs(e.clientY - innerHeight / 2);
      if (x <= 3) out(1400);
      this.near = this.box.hasAttribute('data-out') && x < 110 && y < 190;
      if (this.near) out(900);
    }, { passive: true });
    root.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && e.clientX >= innerWidth - 3) out(1600); });
    this.pill.addEventListener('click', () => { this.clicked = true; this.hush(); this.load(); this.take(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); });
    addEventListener('pointerdown', (e) => { if (this.clicked && !this.panel.contains(e.target) && !this.pill.contains(e.target) && !e.target.closest('[data-tabs]')) this.close(); });
    // the panel takes the mouse, and the keyboard, only when someone means it
    this.panel.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') this.wake(); });
    this.panel.addEventListener('pointerleave', () => { if (!this.mine && !this.clicked && this.frame) this.frame.inert = true; });
    // with a finger the page scrolls on over the panel, until something in it is tapped
    this.panel.addEventListener('click', (e) => {
      if (!this.frame?.inert) return;
      const r = this.frame.getBoundingClientRect(), k = r.width / this.frame.clientWidth;
      this.take(); this.frame.contentDocument?.elementFromPoint((e.clientX - r.left) / k, (e.clientY - r.top) / k)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    this.buttons.forEach((b, i) => b.addEventListener('click', () => { this.sent = false; if (!this.scene) { this.clicked = true; this.load(); } this.take(); this.go(i); if (i === 0) this.start(); }));
    this.peek = out; this.fit();
  }

  fit() {
    const small = this.small = upright(), room = small ? innerHeight * 0.86 : innerHeight - 36;
    this.y = Math.min(innerHeight * 0.27, $('.beat--done').offsetTop - 94);
    this.box.style.setProperty('--at', `${this.y.toFixed(0)}px`);
    this.panel.style.setProperty('--fit', Math.min(1, room / 900, (innerWidth - (small ? 12 : 60)) / 440).toFixed(3));
  }

  /** Where the pill's light is on the screen once the page has ended. */
  dot() { return this.small ? [innerWidth - 36, this.y - 64.5] : [innerWidth - 12 - 24 * BIG, innerHeight / 2 - 64.5 * BIG]; }

  // ── the panel ───────────────────────────────────────────────────────────────
  load() {
    if (this.frame || this.failed) return;
    const f = this.frame = document.createElement('iframe');
    f.title = 'The foci panel, running with sample data'; f.src = 'app/panel.html?deep=mid'; f.inert = !this.mine;
    f.addEventListener('load', async () => {
      for (let i = 0; i < 80 && !f.contentDocument?.querySelector('[role=tab]'); i++) await new Promise((r) => setTimeout(r, 50));
      this.app = f.contentWindow?.__mock?.api;
      if (!this.app) { this.failed = true; f.remove(); this.frame = null; this.panel.innerHTML = '<img src="assets/panel.webp" alt="The foci panel: say what you are focusing on, pick a length and start.">'; return; }
      f.contentWindow.addEventListener('pointerdown', () => { this.mine = true; });
      f.contentWindow.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); });
      f.contentWindow.addEventListener('click', (e) => { if (e.target.closest('[aria-label="Close"]') && !e.target.closest('[role=dialog]')) { this.sent = true; this.close(); } });
      if (this.tab > 0) this.go(this.tab);
    });
    this.panel.append(f);
  }
  wake() { if (this.frame) this.frame.inert = false; }
  /** From now on the visitor drives. */
  take() { this.mine = true; this.wake(); }
  close() { if (!this.clicked) return; this.clicked = false; this.until = 0; if (this.panel.contains(document.activeElement)) this.pill.blur(); window.focus(); }

  go(i) {
    this.tab = i;
    this.buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    const tabs = this.frame?.contentDocument?.querySelectorAll('[role=tab]');
    if (tabs?.[i] && tabs[i].getAttribute('aria-selected') !== 'true') tabs[i].click();
  }
  /** Start a block in the app, on the visitor's own goal. */
  start() { this.app?.getState().then((s) => { if (!s.session) this.app.startSession(this.goal?.() ?? '', 50, null); }); }

  // ── the message ─────────────────────────────────────────────────────────────
  say(title, text, answers, ms = 9000) {
    const n = this.note, p = document.createElement('p'), b = document.createElement('b'), row = document.createElement('div');
    b.textContent = title; p.textContent = text;
    for (const [label, act] of answers) { const k = document.createElement('button'); k.type = 'button'; k.textContent = label; k.addEventListener('click', () => { act?.(); this.hush(); this.until = performance.now() + 700; }); row.append(k); }
    n.replaceChildren(b, p, ...(answers.length ? [row] : [])); n.hidden = false; this.speaking = performance.now() + ms; this.peek(ms);
  }
  hush() { this.note.hidden = true; this.speaking = 0; }

  /** `t`: how far into the app's own section, or -1. `big`: the page has ended, and the pill has the sea in it. */
  step(now, u, seconds, big) {
    // on a small screen the words come first, and then the panel over them
    const k = ((u >= 5 && u < 6 ? u - 5 : -1) - (this.small ? 0.36 : 0.10)) / (this.small ? 0.52 : 0.70), here = k > 0 && k < 1;
    if (u > 3.4 && u < 7) this.load();
    if (!here) this.sent = false;
    this.scene = here && !this.sent;
    if (this.scene && !this.mine) { const i = k < 0.29 ? 0 : k < 0.57 ? 1 : k < 0.74 ? 2 : 3; if (i !== this.tab && this.app) this.go(i); }
    if (this.speaking && now > this.speaking && !this.near) this.hush();
    const open = this.scene || this.clicked, out = !open && (now < this.until || big || (touch && u > 0.9 && u < 3));
    if (open !== this.open) { this.open = open; this.box.toggleAttribute('data-open', open); this.panel.inert = !open; if (open) this.hush(); }
    if (out !== this.outside) { this.outside = out; this.box.toggleAttribute('data-out', out); }
    if (big !== this.big) { this.big = big; this.box.toggleAttribute('data-big', big); }
    if (!out) return;
    const short = seconds < 60, n = Math.floor(short ? seconds : seconds / 60), full = Math.min(1, Math.ceil((u / 7.8) * 22) / 22);
    if (n !== this.n || short !== this.short) { this.n = n; this.short = short; this.pill.children[1].textContent = n; this.pill.children[2].textContent = short ? 'sec' : 'min'; }
    if (full !== this.full) { this.full = full; this.pill.style.setProperty('--full', full.toFixed(3)); }
  }
}
