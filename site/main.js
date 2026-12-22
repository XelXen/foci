// foci — the website. Vanilla JS, no build step.
// The page runs a small foci of its own: the real drift curve (config/focus.toml),
// the real glow colours (config/glow.json), a pill you reveal by pushing the
// mouse against the right edge, and a panel whose Ask box understands the same
// plain-word commands as the app.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── Drift model (crates/foci-core drift.rs, config/focus.toml) ─────────────
  const GRACE = 15, MID = 60, FULL = 150, HALF_LIFE = 6;
  const A = MID - GRACE, B = FULL - MID;
  const riseCurve = (x) => (x <= 0 ? 0 : x < A ? 0.5 * (x / A) ** 2 : x < A + B ? 0.5 + 0.5 * (1 - (1 - (x - A) / B) ** 2) : 1);
  const riseInverse = (d) => (d <= 0.5 ? A * Math.sqrt(2 * clamp(d)) : A + B * (1 - Math.sqrt(1 - (2 * clamp(d) - 1))));
  const offTask = (s) => riseCurve(s - GRACE); // seconds since going off task → D

  // ── Glow colour: stops from config/glow.json, mixed in OKLab ──────────────
  const STOPS = [[0, '#1ED47A'], [0.35, '#B8C93A'], [0.55, '#F2A23A'], [0.8, '#E8572A'], [1, '#C8202A']];
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const hexToLab = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const labToHex = ([L, a, b]) => {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    return '#' + rgb.map((c) => Math.round(clamp(toSrgb(c)) * 255).toString(16).padStart(2, '0')).join('');
  };
  const LABS = STOPS.map(([d, h]) => [d, hexToLab(h)]);
  const stateColor = (d) => {
    const x = clamp(d);
    for (let i = 1; i < LABS.length; i++) {
      const [d0, c0] = LABS[i - 1], [d1, c1] = LABS[i];
      if (x <= d1) { const t = (x - d0) / (d1 - d0); return labToHex(c0.map((v, k) => v + (c1[k] - v) * t)); }
    }
    return STOPS[STOPS.length - 1][1];
  };
  const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ── The page's own drift: leave the tab and it drifts; come back and it cools ──
  const drift = { d: 0, override: null, hiddenAt: 0 };
  let shownD = -1;
  const paintGlow = () => {
    const d = drift.override ?? drift.d;
    if (Math.abs(d - shownD) < 0.002) return;
    shownD = d;
    root.style.setProperty('--halo', stateColor(d));
    root.style.setProperty('--d', d.toFixed(3));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { drift.hiddenAt = performance.now(); return; }
    const away = (performance.now() - drift.hiddenAt) / 1000;
    if (away < 2) return;
    const before = drift.d;
    drift.d = riseCurve(riseInverse(before) + Math.max(0, away - GRACE));
    if (drift.d > 0.02) toast(`You were away ${fmtClock(away)}`, 'The glow drifted while you were gone. Watch it cool now you’re back: coming back is the part that counts.', 7000);
    else toast(`Away ${fmtClock(away)}`, 'Under 15 seconds of drift is free. The glow didn’t move.', 4500);
  });

  // ── Toast ──────────────────────────────────────────────────────────────────
  const toastEl = $('.toast');
  let toastTimer = 0;
  function toast(title, body, ms = 4000) {
    toastEl.innerHTML = `<b></b><span></span>`;
    toastEl.firstChild.textContent = title;
    toastEl.lastChild.textContent = body;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), ms);
  }

  // ── Split headings into masked words ───────────────────────────────────────
  $$('.split').forEach((el) => {
    const parts = [];
    el.childNodes.forEach((n) => {
      if (n.nodeType === 3) n.textContent.split(/( +)/).forEach((t) => t && parts.push(t));
      else parts.push(n.cloneNode(true));
    });
    el.textContent = '';
    let i = 0, last = null;
    parts.forEach((p) => {
      if (typeof p === 'string' && /^ +$/.test(p)) { el.append(' '); last = null; return; }
      if (last && typeof p === 'string') { last.append(p); return; } // punctuation glued to the word before
      const w = document.createElement('span'); w.className = 'w';
      const s = document.createElement('span'); s.style.setProperty('--i', i++);
      s.append(p); w.append(s); el.append(w); last = s;
    });
  });

  // ── Reveal on scroll ───────────────────────────────────────────────────────
  $$('.reveal').forEach((el) => {
    const sibs = $$(':scope > .reveal', el.parentElement);
    if (sibs.length > 1) el.style.setProperty('--delay', `${sibs.indexOf(el) * 90}ms`);
  });
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    const el = e.target;
    el.classList.add('is-in');
    io.unobserve(el);
    if (el.classList.contains('split')) setTimeout(() => el.classList.add('is-done'), 1100 + el.querySelectorAll('.w').length * 55);
  }), { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal, .split').forEach((el) => io.observe(el));

  // ── Chapters: tag, line, edge flare ────────────────────────────────────────
  const tagLinks = new Map($$('.tag a').map((a) => [a.dataset.tagFor, a]));
  let currentTag = null;
  const edge = $('.edge');
  const flare = () => { if (reduced) return; edge.classList.remove('is-flare'); void edge.offsetWidth; edge.classList.add('is-flare'); };
  const chapterIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('is-seen');
    const id = e.target.dataset.chapter;
    if (id === currentTag) return;
    tagLinks.get(currentTag)?.classList.replace('is-on', 'was-on');
    const a = tagLinks.get(id);
    if (a) { a.classList.remove('was-on'); a.classList.add('is-on'); }
    if (currentTag) flare();
    currentTag = id;
  }), { rootMargin: '-45% 0px -45% 0px' });
  $$('[data-chapter]').forEach((c) => chapterIO.observe(c));

  // ── Pointer: spotlight, tilt ───────────────────────────────────────────────
  let mx = innerWidth / 2, my = innerHeight / 2;
  addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; }, { passive: true });

  // ── Hero screen code (deterministic) ───────────────────────────────────────
  (() => {
    const cols = ['#7aa2f7', '#9ece6a', '#bb9af7', '#e0af68', 'rgba(255,255,255,.4)', '#7dcfff'];
    const box = $('[data-code]');
    let n = 0;
    for (let i = 0; i < 17; i++) {
      const ln = document.createElement('div');
      ln.style.paddingLeft = `${[0, 1, 2, 2, 3, 2, 1, 0][i % 8] * 22}px`;
      for (let k = 0; k < 1 + ((i * 7) % 3); k++) ln.insertAdjacentHTML('beforeend', `<b style="--n:${n++};width:${50 + ((i * 53 + k * 97) % 150)}px;background:${cols[(i + k * 2) % cols.length]}"></b>`);
      box.append(ln);
    }
  })();

  // ── Intro ──────────────────────────────────────────────────────────────────
  const intro = $('.intro');
  const endIntro = () => {
    if (!intro.isConnected) return;
    document.body.classList.add('is-intro-out');
    document.body.classList.remove('is-loading');
    setTimeout(() => intro.remove(), 900);
  };
  if (reduced) { intro.remove(); document.body.classList.remove('is-loading'); }
  else {
    document.body.classList.add('is-intro');
    setTimeout(endIntro, 2350);
    ['wheel', 'keydown', 'pointerdown', 'touchstart'].forEach((ev) => addEventListener(ev, endIntro, { once: true, passive: true }));
  }

  // ── Panel store, shared by the drawer and the Ask section ──────────────────
  const now = () => Date.now();
  const store = {
    session: null, // { label, kind: 'focus'|'break', minutes, endsAt }
    parked: ['call the dentist'],
    alarms: [],
    goalMin: 120,
    focusedMs: 80 * 60000,
    ledger: [['Fix the login bug', '50 min'], ['Write the README', '25 min']],
  };
  const panels = $$('[data-panel]');
  // The panel's four tabs, as in the app (ui/src/screens): Home, Deep, Plan, Stats.
  const ICON = {
    home: '<path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z"/>',
    deep: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.8"/>',
    plan: '<path d="M4 7h2.5M4 12h2.5M4 17h2.5M10 7h10M10 12h10M10 17h10"/>',
    stats: '<path d="M6 20v-8M12 20V5M18 20v-5"/>',
  };
  const TAB = (id, label) => `<button class="ptabs__tab" type="button" role="tab" data-tab="${id}" aria-selected="${id === 'home'}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[id]}</svg>${label}</button>`;
  const SKELETON = `
    <div class="reply" data-reply></div>
    <div class="pview" data-view="home">
      <div class="card" data-card="now"><div data-now></div></div>
      <div class="card" data-card="today"><span class="cap">Today</span><div class="between"><div><span class="numeral" data-today></span> <span class="dim" data-goal-of></span></div></div><div class="ticks" data-today-ticks></div></div>
    </div>
    <div class="pview" data-view="deep" hidden>
      <div class="card card--tank" data-card="deep"><canvas class="ptank" data-ptank></canvas><span class="ptank__tag mono">↓ Kelp Forest · 162 m</span><span class="ptank__tag ptank__tag--r mono" data-pcount></span></div>
      <div class="card"><div class="between"><b class="pnext">Next: Twilight Zone</b><span class="mono dim">26.0 h / 60 h</span></div><div class="pbar"><i></i></div><div class="row"><span class="chip chip--quiet" data-pspecies></span><span class="chip chip--quiet">Generation 4</span></div></div>
    </div>
    <div class="pview" data-view="plan" hidden>
      <label class="askfield"><span class="dim" aria-hidden="true">›</span><input type="text" placeholder="Tell foci… “start 25 min on the report”" aria-label="Ask foci" data-ask /></label>
      <div class="card" data-card="park"><span class="cap">Inbox</span><ul class="list" data-parked></ul></div>
      <div class="card" data-card="alarms"><span class="cap">Reminders</span><ul class="list" data-alarms></ul></div>
    </div>
    <div class="pview" data-view="stats" hidden>
      <div class="card" data-card="weeks"><span class="cap">20 weeks</span><div class="grid" data-grid></div></div>
      <div class="card" data-card="ledger"><span class="cap">Recent</span><ul class="list" data-ledger></ul></div>
    </div>
    <nav class="ptabs" role="tablist" aria-label="Panel tabs">${TAB('home', 'Home')}${TAB('deep', 'Deep')}${TAB('plan', 'Plan')}${TAB('stats', 'Stats')}</nav>`;
  const VIEW_OF = { now: 'home', today: 'home', deep: 'deep', park: 'plan', alarms: 'plan', weeks: 'stats', ledger: 'stats' };
  const showTab = (p, id) => {
    $$('[data-view]', p).forEach((v) => { v.hidden = v.dataset.view !== id; });
    $$('[data-tab]', p).forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === id)));
  };
  const ticks = (n, lit) => Array.from({ length: n }, (_, i) => `<i class="${i < lit ? 'on' : ''}"></i>`).join('');
  const fmtDur = (ms) => { const m = Math.floor(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`; };
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  panels.forEach((p) => {
    p.innerHTML = SKELETON;
    const grid = $('[data-grid]', p);
    for (let c = 0; c < 20; c++) for (let r = 0; r < 7; r++) {
      const i = document.createElement('i');
      const o = c === 19 && r > 3 ? 0.04 : 0.1 + 0.75 * Math.abs(Math.sin(c * 0.9 + r * 0.55)) * (r === 0 || r === 6 ? 0.45 : 1);
      i.style.opacity = o.toFixed(2);
      if (c === 19 && r === 3) i.className = 'today';
      grid.append(i);
    }
    $('[data-ask]', p).addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const v = e.target.value.trim();
      if (!v) return;
      e.target.value = '';
      ask(v, p);
    });
    p.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) return showTab(p, tab.dataset.tab);
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (act.startsWith('start:')) startSession(+act.slice(6), 'Focus', p);
      if (act === 'break') ask('break 10 min', p);
      if (act === 'end') ask('done', p);
    });
  });

  function renderPanels() {
    const s = store.session;
    const left = s ? Math.max(0, s.endsAt - now()) : 0;
    panels.forEach((p) => {
      const nowEl = $('[data-now]', p);
      const want = s ? `${s.kind}:${s.label}` : 'idle';
      if (nowEl.dataset.mode !== want) {
        nowEl.dataset.mode = want;
        nowEl.innerHTML = s
          ? `<span class="cap">${s.kind === 'break' ? 'On a break' : 'Focusing on'}</span>
             <div style="font-size:17px;margin:8px 0 10px">${esc(s.label)}</div>
             <div class="row" style="align-items:baseline;gap:10px"><span class="numeral" data-clock></span><span class="cap">left in block</span></div>
             <div class="ticks" style="margin:12px 0" data-clock-ticks></div>
             <div class="row"><button class="chip" data-primary data-act="break" type="button">Take a break</button><button class="chip" data-act="end" type="button">End session</button></div>`
          : `<span class="cap">Start a session</span>
             <div class="dim" style="margin:8px 0 12px">Pick a length, or tell foci in Plan.</div>
             <div class="row"><button class="chip" data-act="start:25" type="button">25 min</button><button class="chip" data-primary data-act="start:50" type="button">50 min</button><button class="chip" data-act="start:90" type="button">90 min</button></div>`;
      }
      if (s) {
        $('[data-clock]', p).textContent = fmtClock(left / 1000);
        $('[data-clock-ticks]', p).innerHTML = ticks(30, Math.round((left / (s.minutes * 60000)) * 30));
      }
      $('[data-today]', p).textContent = fmtDur(store.focusedMs);
      $('[data-goal-of]', p).textContent = `of ${fmtDur(store.goalMin * 60000)}`;
      $('[data-today-ticks]', p).innerHTML = ticks(30, Math.round(clamp(store.focusedMs / (store.goalMin * 60000)) * 30));
      $('[data-parked]', p).innerHTML = store.parked.length ? store.parked.map((t) => `<li><span>${esc(t)}</span><span class="dim">○</span></li>`).join('') : '<li class="empty">Nothing parked.</li>';
      $('[data-alarms]', p).innerHTML = store.alarms.length ? store.alarms.map((a) => `<li><span>${esc(a.text)}</span><span class="mono dim">in ${Math.max(1, Math.ceil((a.at - now()) / 60000))} min</span></li>`).join('') : '<li class="empty">No reminders.</li>';
      $('[data-ledger]', p).innerHTML = store.ledger.map(([t, m]) => `<li><span>${esc(t)}</span><span class="mono dim">${m}</span></li>`).join('');
    });
    renderPill();
  }
  const hit = (card) => panels.forEach((p) => { showTab(p, VIEW_OF[card] ?? 'home'); const c = $(`[data-card="${card}"]`, p); c.classList.remove('is-hit'); void c.offsetWidth; c.classList.add('is-hit'); setTimeout(() => c.classList.remove('is-hit'), 1200); });
  const reply = (p, text, err = false) => { $$('[data-reply]').forEach((r) => { r.textContent = ''; }); const r = $('[data-reply]', p); r.textContent = text; r.classList.toggle('is-err', err); };
  function startSession(min, label, p, kind = 'focus') {
    store.session = { label, kind, minutes: min, endsAt: now() + min * 60000 };
    reply(p, kind === 'break' ? `Break for ${min} min. The glow rests in soft blue.` : `Started ${min} min on ${label}.`);
    hit('now');
    renderPanels();
  }
  // Some of the commands foci knows without AI (crates/foci-ai/src/quick.rs).
  function ask(text, p) {
    const t = text.toLowerCase().replace(/[.!]$/, '').trim();
    let m;
    if ((m = t.match(/^start(?: a)?(?: (\d+) ?(?:m|min|mins|minutes))?(?: on (.+))?$/))) return startSession(m[1] ? clamp(+m[1], 1, 240) : 50, text.match(/ on (.+)$/i)?.[1]?.replace(/[.!]$/, '') ?? 'Focus', p);
    if ((m = t.match(/^(?:take a )?break(?: (\d+) ?(?:m|min|mins|minutes))?$/))) return startSession(m[1] ? clamp(+m[1], 1, 60) : 10, 'Break', p, 'break');
    if ((m = t.match(/^remind me in (\d+) ?(?:m|min|mins|minutes) to (.+)$/))) {
      const what = text.match(/ to (.+)$/i)[1].replace(/[.!]$/, '');
      store.alarms.push({ text: what[0].toUpperCase() + what.slice(1), at: now() + +m[1] * 60000 });
      store.alarms.sort((a, b) => a.at - b.at);
      reply(p, `Reminder in ${m[1]} min: ${what}. It shows on the pill.`); hit('alarms'); return renderPanels();
    }
    if (/^park:?\s*(.+)$/.test(t)) {
      store.parked.unshift(text.replace(/^park:?\s*/i, ''));
      reply(p, 'Parked. It’ll be there after the session.'); hit('park'); return renderPanels();
    }
    if ((m = t.match(/^(?:daily )?goal (\d+(?:\.\d+)?) ?(h|hr|hrs|hour|hours|m|min|mins|minutes)$/))) {
      store.goalMin = Math.round(+m[1] * (m[2].startsWith('h') ? 60 : 1));
      reply(p, `Daily goal set to ${fmtDur(store.goalMin * 60000)}.`); hit('today'); return renderPanels();
    }
    if (/^(done|end|stop|end session)$/.test(t)) {
      if (!store.session) return reply(p, 'No session running.', true);
      const s = store.session;
      const spent = Math.max(1, Math.round((s.minutes * 60000 - Math.max(0, s.endsAt - now())) / 60000));
      store.session = null;
      if (s.kind !== 'focus') { reply(p, 'Break over.'); return renderPanels(); }
      store.ledger.unshift([s.label, `${spent} min`]);
      const born = panelHatch(spent);
      reply(p, born ? `Nice. ${spent} min on ${s.label}. It hatched ${/^[aeiou]/i.test(born) ? 'an' : 'a'} ${born}: say hello in Deep.` : `Nice. ${spent} min on ${s.label}, in Recent.`);
      hit(born ? 'deep' : 'ledger');
      return renderPanels();
    }
    reply(p, 'This demo only knows phrases like the six above. The app knows more.', true);
  }
  // Suggestions type themselves into the Ask box.
  const inlinePanel = $('[data-panel="inline"]');
  showTab(inlinePanel, 'plan');
  $('[data-suggest]').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const input = $('[data-ask]', inlinePanel);
    const text = b.textContent;
    showTab(inlinePanel, 'plan');
    let i = 0;
    input.focus({ preventScroll: true });
    const step = () => {
      input.value = text.slice(0, ++i);
      if (i < text.length) setTimeout(step, reduced ? 0 : 28);
      else setTimeout(() => { input.value = ''; ask(text, inlinePanel); }, 220);
    };
    step();
  });
  setInterval(() => {
    const s = store.session;
    if (s && s.kind === 'focus') store.focusedMs += 1000;
    if (s && now() >= s.endsAt) {
      if (s.kind === 'focus') store.ledger.unshift([s.label, `${s.minutes} min`]);
      toast(s.kind === 'focus' ? 'Block done' : 'Break over', s.kind === 'focus' ? `${s.minutes} min on ${s.label}. Take a breath.` : 'Back to it when you’re ready.');
      store.session = null;
    }
    const due = store.alarms.filter((a) => now() >= a.at);
    if (due.length) { store.alarms = store.alarms.filter((a) => now() < a.at); due.forEach((a) => toast('Reminder', a.text)); }
    renderPanels();
  }, 1000);

  // ── Pill and drawer: push against the right edge ───────────────────────────
  const pill = $('.pill'), drawer = $('.drawer');
  const pillNum = $('[data-pill-num]'), pillUnit = $('[data-pill-unit]'), pillTicks = $('[data-pill-ticks]');
  function renderPill() {
    const s = store.session;
    if (s) {
      const left = Math.max(0, s.endsAt - now());
      pillNum.textContent = Math.ceil(left / 60000);
      pillUnit.textContent = s.kind === 'break' ? 'break' : 'min';
      pillTicks.innerHTML = ticks(22, 0).replace(/<i class="">/g, '<i>');
      $$('i', pillTicks).forEach((t, i) => t.classList.toggle('on', i >= 22 - Math.round((left / (s.minutes * 60000)) * 22)));
    } else if (store.alarms.length) {
      pillNum.textContent = Math.max(1, Math.ceil((store.alarms[0].at - now()) / 60000));
      pillUnit.textContent = 'min';
      pillTicks.innerHTML = '<span style="color:var(--ink-mid);font-size:18px">◔</span>';
    } else {
      const g = clamp(store.focusedMs / (store.goalMin * 60000));
      pillNum.innerHTML = `${Math.round(g * 100)}<small>%</small>`;
      pillUnit.textContent = 'goal';
      pillTicks.innerHTML = Array.from({ length: 22 }, (_, i) => `<i class="${i >= 22 - Math.round(g * 22) ? 'on' : ''}"></i>`).join('');
    }
  }
  let pushT = 0, hideT = 0, pinned = false, pushedOnce = false;
  const showPill = () => {
    clearTimeout(hideT);
    if (pill.classList.contains('is-up')) return;
    pill.classList.add('is-up');
    edge.classList.add('is-pulled');
    if (!pushedOnce) {
      pushedOnce = true;
      const h = $('[data-hint] .hint__mouse');
      if (h) h.textContent = 'That’s it. Now click the pill.';
    }
  };
  const hidePill = () => { if (drawer.classList.contains('is-open') || pinned) return; pill.classList.remove('is-up'); edge.classList.remove('is-pulled'); };
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const w = root.clientWidth;
    if (e.clientX >= w - 4) { if (!pushT) pushT = setTimeout(showPill, 170); }
    else { clearTimeout(pushT); pushT = 0; }
    if (e.clientX < w - 150 && pill.classList.contains('is-up')) { clearTimeout(hideT); hideT = setTimeout(hidePill, 650); }
    else if (e.clientX >= w - 150) clearTimeout(hideT);
  }, { passive: true });
  const openDrawer = () => { drawer.classList.add('is-open'); drawer.setAttribute('aria-hidden', 'false'); pill.classList.remove('is-up'); edge.classList.add('is-pulled'); };
  const closeDrawer = () => { drawer.classList.remove('is-open'); drawer.setAttribute('aria-hidden', 'true'); pinned = false; hidePill(); };
  pill.addEventListener('click', () => { if (drawer.classList.contains('is-open')) closeDrawer(); else openDrawer(); });
  $('[data-close]').addEventListener('click', closeDrawer);
  addEventListener('pointerdown', (e) => {
    if (!drawer.classList.contains('is-open')) return;
    if (!drawer.contains(e.target) && !pill.contains(e.target)) closeDrawer();
  });
  $('[data-open-pill]').addEventListener('click', () => {
    pinned = true; showPill();
    toast('This is the pill', 'In the app it waits in the screen edge until you push against it. Click it to open the panel.', 5000);
    setTimeout(() => { pinned = false; }, 5000);
  });

  // ── Keys: Ctrl+Alt+F toggles the panel, like the app ───────────────────────
  const keyEls = $$('[data-key]');
  const keyFor = (e) => keyEls.find((k) => k.dataset.key.toLowerCase() === e.key.toLowerCase());
  addEventListener('keydown', (e) => {
    keyFor(e)?.classList.add('is-down');
    if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); if (drawer.classList.contains('is-open')) closeDrawer(); else openDrawer(); }
    if (e.key === 'Escape' && drawer.classList.contains('is-open')) closeDrawer();
  });
  addEventListener('keyup', (e) => { keyFor(e)?.classList.remove('is-down'); if (e.key === 'Control' || e.key === 'Alt') keyEls.forEach((k) => k.classList.remove('is-down')); });
  addEventListener('blur', () => keyEls.forEach((k) => k.classList.remove('is-down')));

  // ── 01 · Drift lab ─────────────────────────────────────────────────────────
  const lab = { t: 0, d: 0, mode: 'idle', recoverFrom: 0, recoverT: 0, playT: 0, touched: 0 };
  const W = 1000, Y0 = 330, Y1 = 30, TMAX = 180;
  const X = (s) => (s / TMAX) * W, Y = (d) => Y0 - d * (Y0 - Y1);
  const curvePath = (t1) => { let p = ''; for (let s = 0; s <= t1; s += 1) p += `${s ? 'L' : 'M'}${X(s).toFixed(1)} ${Y(offTask(s)).toFixed(1)}`; return p; };
  $('[data-curve-ghost]').setAttribute('d', curvePath(TMAX));
  $('[data-drift-grad]').innerHTML = STOPS.map(([d, c]) => `<stop offset="${(Math.min(TMAX, GRACE + (d === 0 ? 0 : riseInverse(d))) / TMAX).toFixed(3)}" stop-color="${c}"/>`).join('');
  $$('[data-mark]').forEach((l) => { const x = X(+l.dataset.mark); l.setAttribute('x1', x); l.setAttribute('x2', x); });
  $$('[data-label]').forEach((l) => { l.style.left = `${(+l.dataset.label / TMAX) * 100}%`; });
  const range = $('[data-drift-range]'), dot = $('[data-drift-dot]'), curve = $('[data-curve]');
  const clockEl = $('[data-drift-clock]'), stateEl = $('[data-drift-state]'), labEl = $('.driftlab');
  const stateWord = (d) => (d < 0.05 ? 'on task' : d < 0.35 ? 'drifting a little' : d < 0.55 ? 'amber' : d < 0.8 ? 'ember' : 'red');
  function paintLab() {
    const c = stateColor(lab.d);
    curve.setAttribute('d', curvePath(Math.round(lab.t)));
    dot.setAttribute('cx', X(lab.t));
    dot.setAttribute('cy', Y(lab.d));
    labEl.style.setProperty('--lab', c);
    stateEl.style.color = c;
    stateEl.textContent = lab.mode === 'recover' ? (lab.d < 0.01 ? 'back on task' : 'coming back…') : stateWord(lab.d);
    clockEl.textContent = lab.mode === 'recover' ? `+${fmtClock((performance.now() - lab.recoverT) / 1000)}` : fmtClock(lab.t);
  }
  range.addEventListener('input', () => { lab.mode = 'drag'; lab.t = +range.value; lab.d = offTask(lab.t); lab.touched = performance.now(); paintLab(); });
  $('[data-drift-play]').addEventListener('click', () => { lab.mode = 'play'; lab.playT = performance.now(); lab.touched = performance.now(); });
  $('[data-drift-back]').addEventListener('click', () => { lab.mode = 'recover'; lab.recoverFrom = lab.d; lab.recoverT = performance.now(); lab.touched = performance.now(); });
  paintLab();

  // ── 02 · The goal decides (the answers are in goals.js) ────────────────────
  const { windows: WINDOWS, goals: GOALS } = window.FociGoals;
  const chips = WINDOWS.map((w) => {
    const li = document.createElement('li');
    li.innerHTML = '<i></i><div><b></b><small></small></div>';
    $('b', li).textContent = w.name;
    $('small', li).textContent = w.place;
    return li;
  });
  const goalBtns = GOALS.map((g, i) => {
    const b = document.createElement('button');
    b.className = 'chip'; b.type = 'button'; b.textContent = g.goal;
    b.addEventListener('click', () => { picked = true; sortFor(i); });
    return b;
  });
  $('[data-goals]').append(...goalBtns);
  let goalAt = 0, picked = false;
  const sortFor = (i) => {
    const from = chips.map((c) => c.getBoundingClientRect());
    goalAt = i;
    chips.forEach((c, n) => $(`.col[data-kind="${GOALS[i].says[n]}"] ul`).append(c));
    goalBtns.forEach((b, n) => { b.toggleAttribute('data-primary', n === i); b.setAttribute('aria-pressed', String(n === i)); });
    $('[data-goal-note]').textContent = GOALS[i].note;
    if (reduced) return;
    chips.forEach((c, n) => {
      const to = c.getBoundingClientRect();
      const dx = from[n].left - to.left, dy = from[n].top - to.top;
      if (dx || dy) c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 750, delay: dx ? n * 25 : 0, fill: 'backwards', easing: 'cubic-bezier(.3,1.35,.5,1)' });
    });
  };
  sortFor(0);
  // The goals take turns until you pick one.
  setInterval(() => { if (stage.dataset.stage === '3' && !picked && !reduced && !document.hidden) sortFor((goalAt + 1) % GOALS.length); }, 3600);

  // Four free minutes used up, some drifting, and minutes earned back: a loop of ten seconds.
  const freeEl = $('[data-free]');
  const paintFree = (min) => {
    freeEl.style.setProperty('--left', min / 4);
    freeEl.lastChild.textContent = min > 0 ? `${fmtClock(Math.ceil(min * 60))} free` : 'used up';
    freeEl.parentElement.toggleAttribute('data-over', min <= 0);
  };
  paintFree(4);
  let freeFrom = 0;
  const freeLoop = (t) => {
    if (stage.dataset.stage !== '4') { freeFrom = 0; return paintFree(4); }
    freeFrom ||= t;
    const s = ((t - freeFrom) / 1000) % 10;
    paintFree(s < 1 ? 4 : s < 5 ? 5 - s : s < 7 ? 0 : (s - 7) * 4 / 3);
    requestAnimationFrame(freeLoop);
  };

  const stage = $('.story__stage');
  const stepIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    $$('.step').forEach((s) => s.classList.toggle('is-on', s === e.target));
    stage.dataset.stage = e.target.dataset.step;
    if (stage.dataset.stage === '4' && !reduced) requestAnimationFrame(freeLoop);
  }), { rootMargin: '-48% 0px -48% 0px' });
  $$('.step').forEach((s) => stepIO.observe(s));

  // A wrong guess, corrected: the card says what the app's card says.
  const SAID = {
    undo: 'Not this goal, fine for 3 more min',
    work: 'Got it. Work for goals like this',
    not: 'Got it. Not work for goals like this',
    always: 'Got it. Work for every goal',
  };
  const said = $('[data-said]');
  let lastSaid = 'work';
  const correct = (k) => {
    if (k === 'work' || k === 'not') lastSaid = k;
    said.dataset.said = k === 'undo' ? 'no' : k === 'always' ? `${lastSaid} always` : k;
    $('[data-correct-sub]').textContent = k === 'always' && lastSaid === 'not' ? 'Got it. Not work for every goal' : SAID[k];
  };
  correct('undo');
  $$('[data-correct]').forEach((b) => b.addEventListener('click', () => correct(b.dataset.correct)));

  // ── 05 · The Deep: the chapter lives in deep-page.js; the panel's Deep tab is here ──
  const FD = window.FociDeep, DP = window.FociPage;
  const { LOOK, zoneOf, creature, liveTank } = DP || {};

  // The panel's Deep tab: a Kelp Forest tank. Finishing a session in the panel hatches into it.
  const panelDeep = {
    creatures: FD && DP ? FD.SPECIES.filter((s) => zoneOf(s) <= 2 && s.rarity !== 'legendary').slice(0, 14).map((s, i) => creature(s, 900 + i)) : [],
    tanks: [], roll: FD ? FD.rng(77) : null, since: 4,
  };
  if (FD && DP) panels.forEach((p) => {
    const t = liveTank($('[data-ptank]', p));
    panelDeep.tanks.push(t);
  });
  function paintPanelDeep(spot) {
    const found = new Set(panelDeep.creatures.map((c) => c.species)).size;
    panels.forEach((p) => {
      $('[data-pcount]', p).textContent = `${panelDeep.creatures.length} in the tank`;
      $('[data-pspecies]', p).textContent = `${found}/${FD.SPECIES.length} species`;
    });
    panelDeep.tanks.forEach((t) => {
      t.set({ zone: 2, creatures: panelDeep.creatures, species: LOOK, decor: ['decor.lantern', 'decor.anemone'] });
      if (spot != null) t.tank.spotlight(spot);
    });
  }
  function panelHatch(minutes) {
    if (!FD || !DP) return null;
    const h = FD.hatch(2, minutes, 0.9, panelDeep.since, panelDeep.roll);
    panelDeep.since = h.sinceRare;
    const c = creature(h.species, 2000 + panelDeep.creatures.length);
    panelDeep.creatures = [...panelDeep.creatures, c];
    paintPanelDeep(c.id);
    return h.species.name;
  }
  if (FD && DP) paintPanelDeep();

  // ── Meters, vault, tilt ────────────────────────────────────────────────────
  const meterIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    meterIO.unobserve(e.target);
    const m = e.target, to = +m.dataset.meter, max = +m.dataset.max, dec = +(m.dataset.dec || 0), num = $('.meter__num', m);
    $('.meter__fill', m).style.transform = `scaleX(${Math.max(0.012, to / max)})`;
    const t0 = performance.now(), dur = reduced ? 1 : 1800;
    const tick = (t) => { const k = clamp((t - t0) / dur), e2 = 1 - (1 - k) ** 4; num.textContent = (to * e2).toFixed(dec); if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }), { threshold: 0.5 });
  $$('[data-meter]').forEach((m) => meterIO.observe(m));
  const vaultIO = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('is-in')), { threshold: 0.35 });
  vaultIO.observe($('.vault'));
  $$('[data-tilt]').forEach((el) => {
    el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(); el.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`); el.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - 0.5) * -16}deg`); });
    el.addEventListener('pointerleave', () => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); });
  });

  // ── Frame loop ─────────────────────────────────────────────────────────────
  // Idle frames change nothing: a variable is written only when its value moves.
  const top = $('#top-bar'), ghosts = $$('.chapter__ghost');
  let last = performance.now(), smx = mx, smy = my, ghostAt = '';
  const vars = {};
  const setVar = (k, v) => { if (vars[k] !== v) { vars[k] = v; root.style.setProperty(k, v); } };
  function frame(t) {
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    // page drift recovers while you're here
    if (drift.d > 0) drift.d = drift.d * 0.5 ** (dt / HALF_LIFE) < 1e-3 ? 0 : drift.d * 0.5 ** (dt / HALF_LIFE);
    // drift lab
    if (lab.mode === 'play') { lab.t = Math.min(150, ((t - lab.playT) / 1000) * 20); lab.d = offTask(lab.t); range.value = lab.t; paintLab(); if (lab.t >= 150) lab.mode = 'drag'; lab.touched = t; }
    if (lab.mode === 'recover') { const s = (t - lab.recoverT) / 1000; lab.d = lab.recoverFrom * 0.5 ** (s / HALF_LIFE); if (lab.d < 0.004) { lab.d = 0; lab.t = 0; range.value = 0; lab.mode = 'idle'; } paintLab(); lab.touched = t; }
    drift.override = lab.mode !== 'idle' && t - lab.touched < 6000 ? lab.d : null;
    if (drift.override === null && lab.mode === 'drag') lab.mode = 'idle';
    paintGlow();
    // pointer-driven light
    smx += (mx - smx) * 0.08; smy += (my - smy) * 0.08;
    setVar('--mx', `${smx.toFixed(1)}px`);
    setVar('--my', `${smy.toFixed(1)}px`);
    setVar('--tx', ((smx / innerWidth) - 0.5).toFixed(3));
    setVar('--ty', ((smy / innerHeight) - 0.5).toFixed(3));
    setVar('--scroll', scrollY.toFixed(0));
    top.classList.toggle('is-scrolled', scrollY > 40);
    const at = `${scrollY}|${innerWidth}|${innerHeight}`;
    if (at !== ghostAt) {
      ghostAt = at;
      for (const g of ghosts) { const r = g.parentElement.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) g.style.setProperty('--p', (((innerHeight - r.top) / (innerHeight + r.height)) - 0.5).toFixed(3)); }
    }
    requestAnimationFrame(frame);
  }
  renderPanels();
  paintGlow();
  requestAnimationFrame(frame);
})();
