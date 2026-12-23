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
    this.until = 0; this.clicked = false; this.scene = false; this.sent = false; this.mine = false; this.tab = -1; this.tabs = []; this.near = false;
    const out = (ms) => { this.until = Math.max(this.until, performance.now() + ms); };
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const x = innerWidth - e.clientX, y = Math.abs(e.clientY - innerHeight / 2);
      if (x <= 3) out(1400);
      this.near = this.box.hasAttribute('data-out') && x < 110 && y < 190;
      if (this.near) out(900);
    }, { passive: true });
    root.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && e.clientX >= innerWidth - 3) out(1600); });
    this.pill.addEventListener('click', () => { this.clicked = true; this.hush(); this.load(); this.take(); this.perform(); });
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
    this.panel.style.setProperty('--fit', Math.min(1, room / 900, (innerWidth - (small ? 12 : 60)) / 440).toFixed(3));
  }

  /** Where the pill's light is on the screen once the page has ended. */
  dot() { const k = this.small ? 1 : BIG; return [innerWidth - 12 - 24 * k, innerHeight / 2 - 64.5 * k]; }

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
    this.panel.append(f); this.polite(f);
  }
  /** The app puts the cursor into its goal field whenever it's shown. Here the keyboard is the page's, until somebody opens the panel or clicks into it. */
  polite(f) {
    const has = () => this.clicked || document.activeElement === f, wait = (el) => { this.waiting = el; }, all = f.contentWindow.HTMLElement.prototype, { focus } = all;
    all.focus = function (how) { if (has()) focus.call(this, how); else wait(this); };
  }
  /** A browser holds its breath the first time it draws the panel. So it does that while somebody reads, too faint to see. */
  async rehearse(quiet) {
    this.load(); if (!this.app || this.rehearsed) return;
    this.rehearsed = this.rehearsing = true;
    for (const i of [0, 1, 2, 3, 0]) {
      while (this.rehearsing && !quiet()) await new Promise((r) => setTimeout(r, 200));
      if (!this.rehearsing) return;
      this.faint = true; this.box.toggleAttribute('data-faint', true); this.go(i);
      await new Promise((r) => setTimeout(r, 450));
      this.faint = false; this.box.removeAttribute('data-faint');
    }
    this.rehearsing = false;
  }
  /** Somebody wants to see it now: from the beginning. */
  perform() { if (this.rehearsing) { this.rehearsing = false; this.go(0); } }
  wake() { if (this.frame) this.frame.inert = false; }
  /** From now on the visitor drives. */
  take() { this.mine = true; this.wake(); }
  close() { if (!this.clicked) return; this.clicked = false; this.until = 0; window.focus(); }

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

  /** `u`: where the page is, and `to` is where it's going. `big`: it has ended, and the pill has the sea in it. */
  step(now, u, to, seconds, big) {
    const here = u > (this.small ? 5.30 : 5.10) && u < 5.80;           // on a small screen the words come first, and then the panel over them
    if (u > 3.4 && u < 7) this.load();
    if (!here) this.sent = false;
    this.scene = here && !this.sent;
    if (this.scene && !this.mine) { const i = Math.max(0, this.tabs.findLastIndex((t) => to > t - 0.03)); if (i !== this.tab && this.app) this.go(i); }
    if (this.speaking && now > this.speaking && !this.near) this.hush();
    const open = this.scene || this.clicked, out = !open && (now < this.until || big || (touch && u > 0.9 && u < 3 && root.classList.contains('live')));
    if (open !== this.open) {
      this.open = open; this.box.toggleAttribute('data-open', open); this.panel.inert = !open;
      if (open) { this.hush(); this.perform(); if (this.clicked && this.waiting?.isConnected) this.waiting.focus({ preventScroll: true }); }
      else if (this.frame && document.activeElement === this.frame) window.focus();
    }
    const seen = open || this.faint || (u > 4.7 && u < 6);              // as in the app: what nobody sees stands still
    if (this.app && seen !== this.seen) { this.seen = seen; if (seen) this.app.showSurface('panel'); else this.app.hideSurface('panel'); }
    if (out !== this.outside) { this.outside = out; this.box.toggleAttribute('data-out', out); }
    if (big !== this.big) { this.big = big; this.box.toggleAttribute('data-big', big); }
    if (!out) return;
    const short = seconds < 60, n = Math.floor(short ? seconds : seconds / 60), full = Math.min(1, Math.ceil((u / 7.8) * 22) / 22);
    if (n !== this.n || short !== this.short) { this.n = n; this.short = short; this.pill.children[1].textContent = n; this.pill.children[2].textContent = short ? 'sec' : 'min'; }
    if (full !== this.full) { this.full = full; this.pill.style.setProperty('--full', full.toFixed(3)); }
  }
}
