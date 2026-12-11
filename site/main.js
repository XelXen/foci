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
  const SKELETON = `
    <label class="askfield"><span class="dim" aria-hidden="true">›</span><input type="text" placeholder="Tell foci… “start 25 min on the report”" aria-label="Ask foci" data-ask /></label>
    <div class="reply" data-reply></div>
    <div class="card" data-card="now"><div data-now></div></div>
    <div class="card" data-card="today"><span class="cap">Today</span><div class="between"><div><span class="numeral" data-today></span> <span class="dim" data-goal-of></span></div></div><div class="ticks" data-today-ticks></div><div class="grid" data-grid></div></div>
    <div class="card" data-card="park"><span class="cap">Parking lot</span><ul class="list" data-parked></ul></div>
    <div class="card" data-card="alarms"><span class="cap">Alarms</span><ul class="list" data-alarms></ul></div>
    <div class="card" data-card="ledger"><span class="cap">Ledger</span><ul class="list" data-ledger></ul></div>`;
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
             <div class="dim" style="margin:8px 0 12px">Type an intent above, or pick a length.</div>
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
      $('[data-alarms]', p).innerHTML = store.alarms.length ? store.alarms.map((a) => `<li><span>${esc(a.text)}</span><span class="mono dim">in ${Math.max(1, Math.ceil((a.at - now()) / 60000))} min</span></li>`).join('') : '<li class="empty">No alarms.</li>';
      $('[data-ledger]', p).innerHTML = store.ledger.map(([t, m]) => `<li><span>${esc(t)}</span><span class="mono dim">${m}</span></li>`).join('');
    });
    renderPill();
  }
  const hit = (card) => panels.forEach((p) => { const c = $(`[data-card="${card}"]`, p); c.classList.remove('is-hit'); void c.offsetWidth; c.classList.add('is-hit'); setTimeout(() => c.classList.remove('is-hit'), 1200); });
  const reply = (p, text, err = false) => { $$('[data-reply]').forEach((r) => { r.textContent = ''; }); const r = $('[data-reply]', p); r.textContent = text; r.classList.toggle('is-err', err); };
  function startSession(min, label, p, kind = 'focus') {
    store.session = { label, kind, minutes: min, endsAt: now() + min * 60000 };
    reply(p, kind === 'break' ? `Break for ${min} min. The glow rests blue-grey.` : `Started ${min} min on ${label}.`);
    hit('now');
    renderPanels();
  }
  // The Ask grammar, as in the README: works offline, no AI.
  function ask(text, p) {
    const t = text.toLowerCase().replace(/[.!]$/, '').trim();
    let m;
    if ((m = t.match(/^start(?: a)?(?: (\d+) ?(?:m|min|mins|minutes))?(?: on (.+))?$/))) return startSession(m[1] ? clamp(+m[1], 1, 240) : 50, text.match(/ on (.+)$/i)?.[1]?.replace(/[.!]$/, '') ?? 'Focus', p);
    if ((m = t.match(/^(?:take a )?break(?: (\d+) ?(?:m|min|mins|minutes))?$/))) return startSession(m[1] ? clamp(+m[1], 1, 60) : 10, 'Break', p, 'break');
    if ((m = t.match(/^remind me in (\d+) ?(?:m|min|mins|minutes) to (.+)$/))) {
      const what = text.match(/ to (.+)$/i)[1].replace(/[.!]$/, '');
      store.alarms.push({ text: what[0].toUpperCase() + what.slice(1), at: now() + +m[1] * 60000 });
      store.alarms.sort((a, b) => a.at - b.at);
      reply(p, `Alarm set: ${what} in ${m[1]} min. It shows on the pill.`); hit('alarms'); return renderPanels();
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
      if (s.kind === 'focus') { store.ledger.unshift([s.label, `${spent} min`]); hit('ledger'); }
      store.session = null;
      reply(p, s.kind === 'focus' ? `Nice. ${spent} min on ${s.label}, in the ledger.` : 'Break over.');
      return renderPanels();
    }
    reply(p, 'I don’t know that one offline. Try “start 25 min on the report” or “park: email Sam”.', true);
  }
  // Suggestions type themselves into the Ask box.
  const inlinePanel = $('[data-panel="inline"]');
  $('[data-suggest]').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const input = $('[data-ask]', inlinePanel);
    const text = b.textContent;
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
    if (due.length) { store.alarms = store.alarms.filter((a) => now() < a.at); due.forEach((a) => toast('Alarm', a.text)); }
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

  // ── 02 · Sorting, intent and corrections ───────────────────────────────────
  const CHIPS = [['on', 'VS Code'], ['on', 'Terminal'], ['on', 'docs.rs'], ['on', 'GitHub'], ['neutral', 'Slack'], ['neutral', 'Outlook'], ['neutral', 'Teams'], ['off', 'reddit.com'], ['off', 'YouTube · Rust lifetimes, explained'], ['off', 'Netflix'], ['off', 'Steam']];
  const colEl = (c) => $(`[data-col="${c}"]`);
  let ytChip = null;
  CHIPS.forEach(([c, label]) => {
    const li = document.createElement('li');
    li.innerHTML = '<i></i><span></span>';
    li.lastChild.textContent = label;
    if (label.startsWith('YouTube')) ytChip = li;
    colEl(c).append(li);
  });
  const flip = (el, move) => {
    const a = el.getBoundingClientRect();
    move();
    const b = el.getBoundingClientRect();
    if (reduced) return;
    el.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(1.06)` }, { transform: 'none' }], { duration: 750, easing: 'cubic-bezier(.34,1.56,.64,1)' });
  };
  const STOP = new Set(['the', 'a', 'an', 'to', 'for', 'on', 'of', 'and', 'my', 'learn', 'learning', 'study', 'about', 'with', 'in', 'how']);
  const words = (s) => s.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 1 && !STOP.has(w));
  const TITLE = words('Rust lifetimes, explained');
  const goalIn = $('[data-goal]'), goalNote = $('[data-goal-note]');
  let stageNow = 1;
  const applyGoal = () => {
    const match = words(goalIn.value).some((w) => TITLE.includes(w));
    const redeem = match && stageNow >= 4;
    const target = redeem ? colEl('on') : colEl('off');
    if (ytChip.parentElement !== target) flip(ytChip, () => (redeem ? target.append(ytChip) : target.insertBefore(ytChip, target.children[1] ?? null)));
    ytChip.classList.toggle('is-redeemed', redeem);
    goalNote.textContent = match
      ? '“Rust lifetimes, explained” is on task while that’s your goal.'
      : 'Nothing in that goal matches the video, so it stays off task. Try “learn Rust”.';
  };
  goalIn.addEventListener('input', applyGoal);
  const stage = $('.story__stage');
  const stepIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    $$('.step').forEach((s) => s.classList.toggle('is-on', s === e.target));
    stageNow = +e.target.dataset.step;
    stage.dataset.stage = stageNow;
    applyGoal();
  }), { rootMargin: '-48% 0px -48% 0px' });
  $$('.step').forEach((s) => stepIO.observe(s));
  $$('[data-correct]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.correct;
    const [col, word] = k === 'work' ? ['#1ed47a', 'on task'] : k === 'neutral' ? ['#9cc8f0', 'neutral'] : ['#e8572a', 'off task'];
    $('[data-correct-dot]').style.background = col;
    $('[data-correct-dot]').style.boxShadow = `0 0 14px ${col}`;
    $('[data-correct-label]').textContent = word;
    const note = $('[data-correct-note]');
    note.textContent = k === 'not' ? 'Off task, as foci thought. Noted anyway.' : `Remembered: discord · study group is ${word} next time.`;
    note.classList.add('is-ok');
  }));

  // ── 05 · The tree (procedural, deterministic, grown by scroll) ─────────────
  const treeSec = $('#tree'), canvas = $('.tree__canvas'), ctx = canvas.getContext('2d');
  const STAGES = [[0, 'Seed'], [1, 'Sprout'], [10, 'Sapling'], [40, 'Young tree'], [120, 'Tree'], [400, 'Elder'], [1000, 'Ancient']];
  const branches = [], leaves = [];
  (function grow(x, y, ang, len, w, depth) {
    const x2 = x + len * Math.cos(ang), y2 = y + len * Math.sin(ang);
    branches.push({ x, y, x2, y2, w, depth });
    if (depth >= 3) for (let k = 0; k < 3; k++) {
      const j = Math.sin(x2 * 13.1 + k * 2.1 + depth);
      leaves.push({ x: x2 + j * 0.035, y: y2 + Math.cos(y2 * 11 + k) * 0.03, r: 0.017 + 0.01 * Math.abs(j) - depth * 0.0012, depth, ph: k + x2 * 7, tone: (k + depth) % 3 });
    }
    if (depth < 7) {
      const spread = 0.42 + 0.1 * Math.sin(depth * 1.7 + x * 3);
      grow(x2, y2, ang - spread + 0.06 * Math.sin(x2 * 5), len * 0.77, w * 0.68, depth + 1);
      grow(x2, y2, ang + spread + 0.06 * Math.sin(x2 * 5), len * 0.77, w * 0.68, depth + 1);
    }
  })(0, 0, -Math.PI / 2, 0.24, 0.034, 0);
  let treeStage = '';
  const sizeCanvas = () => { const r = devicePixelRatio || 1; canvas.width = canvas.clientWidth * r; canvas.height = canvas.clientHeight * r; };
  sizeCanvas();
  addEventListener('resize', sizeCanvas);
  function drawTree(p, time) {
    const w = canvas.width, h = canvas.height;
    const hours = p < 0.06 ? 0 : p > 0.92 ? 1000 : 10 ** (((p - 0.06) / 0.86) * 3);
    const g = Math.log10(1 + hours) / Math.log10(1001);
    ctx.clearRect(0, 0, w, h);
    const wide = w > h, S = wide ? Math.min(w * 0.36, h * 0.74) : Math.min(w * 0.5, h * 0.33), bx = w * (wide ? 0.7 : 0.5), by = h * (wide ? 0.86 : 0.6);
    ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 2 * (devicePixelRatio || 1);
    ctx.beginPath(); ctx.moveTo(bx - S * 0.3, by); ctx.lineTo(bx + S * 0.3, by); ctx.stroke();
    const sway = reduced ? 0 : Math.sin(time / 1400) * 0.006;
    const P = (x, y, depth) => [bx + (x + sway * depth * -y * 8) * S, by + y * S];
    if (hours < 1) { // seed, then the first shoot
      const r = S * 0.012 * (0.6 + p * 6);
      ctx.fillStyle = '#d9d4c7'; ctx.beginPath(); ctx.arc(bx, by - r, r, 0, Math.PI * 2); ctx.fill();
    }
    const lv = g * 8.2;
    ctx.lineCap = 'round';
    for (const b of branches) {
      const f = clamp(lv - b.depth);
      if (f <= 0) continue;
      const [x1, y1] = P(b.x, b.y, b.depth), [x2, y2] = P(b.x + (b.x2 - b.x) * f, b.y + (b.y2 - b.y) * f, b.depth + 1);
      ctx.strokeStyle = '#d9d4c7';
      ctx.lineWidth = Math.max(1, b.w * S * (0.25 + 0.75 * g));
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    if (hours >= 1 && hours < 10) { // sprout leaves
      const [sx, sy] = P(0, -0.24 * clamp(lv), 1);
      ctx.fillStyle = '#1ed47a';
      [-1, 1].forEach((s) => { ctx.beginPath(); ctx.ellipse(sx + s * S * 0.025, sy + S * 0.01, S * 0.026, S * 0.012, s * -0.5, 0, Math.PI * 2); ctx.fill(); });
    }
    for (const l of leaves) {
      const f = clamp((lv - l.depth - 0.4) * 1.6);
      if (f <= 0) continue;
      const [x, y] = P(l.x, l.y, l.depth + 1);
      const wob = reduced ? 0 : Math.sin(time / 900 + l.ph) * S * 0.002;
      ctx.fillStyle = ['rgba(30,212,122,', 'rgba(22,170,98,', 'rgba(126,224,168,'][l.tone] + `${0.5 + 0.35 * f})`;
      ctx.beginPath(); ctx.arc(x + wob, y, Math.max(0.5, l.r * S * f), 0, Math.PI * 2); ctx.fill();
    }
    if (hours >= 400) { // fireflies around an old tree
      const n = hours >= 1000 ? 14 : 7;
      for (let i = 0; i < n; i++) {
        const a = time / (2200 + i * 170) + i * 2.4, rr = S * (0.22 + (i % 4) * 0.05);
        const x = bx + Math.cos(a) * rr, y = by - S * 0.5 + Math.sin(a * 1.3) * rr * 0.5;
        ctx.fillStyle = `rgba(244,229,138,${0.4 + 0.4 * Math.sin(time / 300 + i)})`;
        ctx.shadowColor = '#f4e58a'; ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.arc(x, y, 2.4 * (devicePixelRatio || 1), 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    $('.tree__scroll').style.opacity = p > 0.9 ? 0 : 1;
    // readout
    let st = STAGES[0];
    for (const s of STAGES) if (hours >= s[0]) st = s;
    $('[data-tree-hours]').textContent = `${hours >= 1000 ? '1,000' : hours >= 10 ? Math.round(hours) : hours >= 1 ? hours.toFixed(1) : '0'} h`;
    if (st[1] !== treeStage) {
      treeStage = st[1];
      const el = $('[data-tree-stage]');
      el.textContent = treeStage;
      el.classList.remove('is-pop'); void el.offsetWidth; el.classList.add('is-pop');
      $$('[data-tree-stages] li').forEach((li) => li.classList.toggle('is-past', hours >= +li.dataset.h));
    }
  }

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
  const top = $('#top-bar'), ghosts = $$('.chapter__ghost');
  let last = performance.now(), smx = mx, smy = my;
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
    root.style.setProperty('--mx', `${smx.toFixed(1)}px`);
    root.style.setProperty('--my', `${smy.toFixed(1)}px`);
    root.style.setProperty('--tx', ((smx / innerWidth) - 0.5).toFixed(3));
    root.style.setProperty('--ty', ((smy / innerHeight) - 0.5).toFixed(3));
    root.style.setProperty('--scroll', scrollY.toFixed(0));
    top.classList.toggle('is-scrolled', scrollY > 40);
    for (const g of ghosts) { const r = g.parentElement.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) g.style.setProperty('--p', (((innerHeight - r.top) / (innerHeight + r.height)) - 0.5).toFixed(3)); }
    // tree
    const tr = treeSec.getBoundingClientRect();
    if (tr.bottom > 0 && tr.top < innerHeight) {
      const p = clamp(-tr.top / (tr.height - innerHeight));
      if (canvas.width !== Math.round(canvas.clientWidth * (devicePixelRatio || 1))) sizeCanvas();
      drawTree(p, t);
    }
    requestAnimationFrame(frame);
  }
  renderPanels();
  paintGlow();
  requestAnimationFrame(frame);
})();
