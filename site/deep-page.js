// foci — the website's chapter 05, The Deep. Vanilla JS, no build step here:
// the tank renderer and the reef catalog come from site/deep.js, which
// scripts/build-site.mjs bundles from the app (ui/src/deep, config/reef.toml).
// Sections: the dive (scroll = lifetime focus), the egg (hatch odds as in
// foci-core reef::hatch), the evolution lab (reef::genes) and the decor shop.
// main.js uses FociPage.liveTank for the panel's Deep tab.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FD = window.FociDeep;
  if (!FD) return;

  // The shop's cards come from config/reef.toml; they exist before main.js wires reveals.
  const shop = $('[data-shop]');
  if (shop) shop.innerHTML = FD.DECOR.map((d) => `<div class="shop__item glass reveal" data-tilt><canvas class="shop__art" data-decor="${d.id}"></canvas><b>${d.name}</b><span class="mono dim">${d.price} pearls</span></div>`).join('');

  const LOOK = Object.fromEntries(FD.SPECIES.map((s) => [s.id, { kind: s.kind, colors: s.colors }]));
  const SP = Object.fromEntries(FD.SPECIES.map((s) => [s.id, s]));
  const zoneOf = (s) => FD.ZONES.findIndex((z) => z.id === s.zone);
  const fmtNum = (n) => Math.round(n).toLocaleString('en-US');
  const RARITY_COL = { common: '#c9d2de', uncommon: '#22d683', rare: '#4da3ff', epic: '#b48cff', legendary: '#ffc53d' };
  const creature = (s, id) => ({ id, species: s.id, genome: FD.founder(s.glow, s.kind === 'school', FD.rng(id * 7919)) });

  // A tank on a canvas. It runs only while the canvas is on screen (and its tab is
  // open); reduced motion keeps one still frame. `zoom` draws a small logical tank
  // scaled up, so creatures keep their app proportions on a big screen.
  function liveTank(canvas, zoomOf = () => 1) {
    const tank = new FD.Tank(canvas);
    let zoom = 1, seen = false;
    const fit = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      zoom = zoomOf(w, h);
      tank.resize(w / zoom, h / zoom);
      // Tank sizes its backing store by devicePixelRatio alone; sharpen it for the zoom.
      tank.dpr = Math.min(3, (devicePixelRatio || 1) * zoom);
      canvas.width = Math.round(tank.W * tank.dpr);
      canvas.height = Math.round(tank.H * tank.dpr);
      tank.repaintStatic();
      tank.still();
    };
    const sync = () => (seen && !reduced ? tank.start() : tank.stop());
    new ResizeObserver(fit).observe(canvas);
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }).observe(canvas);
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / zoom, y = (e.clientY - r.top) / zoom;
      const id = tank.pick(x, y);
      tank.selected = id;
      if (id === null) tank.feed(x, y);
      if (reduced) tank.still();
      canvas.dispatchEvent(new CustomEvent('pick', { detail: id }));
    });
    return {
      tank,
      set(world) { tank.setWorld({ decor: [], murk: 0, ...world }); if (reduced || !seen) tank.still(); },
    };
  }

  // The dive: scroll is lifetime focus, from 0 to 1,000 hours, and the tank follows.
  const dive = $('#deep');
  let diveTank = null, diveZone = -1, diveP = -1, diveCreatures = [];
  const hoursAt = (p) => (p < 0.04 ? 0 : Math.min(1000, 10 ** (((p - 0.04) / 0.88) * 3)));
  function diveWorld(zi) {
    // Everything from this zone, a few old friends from each zone above, and in the dark, glowing kin.
    const out = [];
    FD.ZONES.forEach((z, k) => {
      if (k > zi) return;
      const here = FD.SPECIES.filter((s) => s.zone === z.id);
      const keep = k === zi ? here : here.slice(0, 3);
      keep.forEach((s) => {
        const n = k === zi && s.rarity === 'common' ? 3 : 1;
        for (let c = 0; c < n; c++) out.push(creature(s, (FD.SPECIES.indexOf(s) + 1) * 10 + c));
      });
    });
    return out;
  }
  if (dive) {
    const cv = $('[data-dive-tank]');
    diveTank = liveTank(cv, (w) => clamp(w / 820, 1, 2.6));
    $('[data-dive-zones]').innerHTML = FD.ZONES.map((z) => `<li data-h="${z.hours}">${z.name}${z.hours ? ` <span class="mono">${fmtNum(z.hours)} h</span>` : ''}</li>`).join('');
    const meet = $('[data-dive-meet]');
    cv.addEventListener('pick', (e) => {
      const c = diveCreatures.find((x) => x.id === e.detail), s = c && SP[c.species];
      meet.innerHTML = s ? `<b>${s.name}</b> <span style="color:${RARITY_COL[s.rarity]}">${s.rarity}</span> · ${esc(s.blurb)}` : 'A pinch of food. Watch them come.';
    });
  }
  function paintDive(p) {
    if (!diveTank || Math.abs(p - diveP) < 0.0005) return;
    diveP = p;
    dive.style.setProperty('--intro', (1 - clamp((p - 0.03) / 0.09)).toFixed(3));
    const hours = hoursAt(p), zi = FD.zoneIndex(hours);
    $('[data-dive-depth]').textContent = fmtNum(FD.depthM(hours));
    $('[data-dive-hours]').textContent = `${hours >= 10 ? fmtNum(hours) : hours >= 1 ? hours.toFixed(1) : '0'} h of focus`;
    $('.dive__scroll').style.opacity = p > 0.9 ? 0 : 1;
    if (zi === diveZone) return;
    diveZone = zi;
    diveCreatures = diveWorld(zi);
    diveTank.set({ zone: zi, creatures: diveCreatures, species: LOOK, decor: zi >= 1 ? (zi >= 3 ? ['decor.anemone', 'decor.lantern'] : ['decor.anemone']) : [] });
    const el = $('[data-dive-zone]');
    el.textContent = FD.ZONES[zi].name;
    el.classList.remove('is-pop'); void el.offsetWidth; el.classList.add('is-pop');
    $$('[data-dive-zones] li').forEach((li) => li.classList.toggle('is-past', hours >= +li.dataset.h));
    dive.style.setProperty('--zone', zi);
  }

  // A still portrait of one creature, as in the field guide (ui/src/deep/Thumb.tsx).
  const PORTRAIT = { whale: 0.62, shark: 0.66, eel: 0.6, ray: 0.62, jelly: 0.7, seahorse: 0.7, octopus: 0.62, squid: 0.62, crab: 0.62, star: 0.75, angler: 0.62 };
  function portrait(canvas, s, g, t = 0.4) {
    const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(2, devicePixelRatio || 1), c = canvas.getContext('2d');
    canvas.width = w * r; canvas.height = h * r;
    c.setTransform(r, 0, 0, r, 0, 0);
    const L = Math.min(w * 0.78, h * 1.25) * (PORTRAIT[s.kind] ?? 0.72);
    c.translate(w / 2 + (s.kind === 'eel' ? -L * 0.05 : 0), h / 2 + (s.kind === 'crab' ? L * 0.08 : 0));
    FD.drawCreature(c, { kind: s.kind === 'school' ? 'fish' : s.kind, L, g, p: FD.palette(s.colors, g), t, seed: 1, beat: 0.4 });
  }

  // The egg: hatch odds from config/reef.toml, the same rules as foci-core (rarity, pity, zone).
  const egg = $('[data-egg]');
  if (egg) {
    const REACHED = 4; // a diver at 160 h, in the Midnight Zone
    const roll = FD.rng(2026);
    let since = 3, busy = false;
    const odds = $('[data-odds]');
    const paintOdds = () => {
      const w = FD.rarityWeights(50, 0.9, since), t = w.reduce((a, b) => a + b, 0);
      odds.innerHTML = FD.RARITIES.map((r, i) => `<li style="--c:${RARITY_COL[r]};--w:${(w[i] / t).toFixed(3)}"><span>${r}</span><b class="mono">${((w[i] / t) * 100).toFixed(1)}%</b><i></i></li>`).join('')
        + '<li class="odds__note dim">odds for a clean 50-minute block</li>';
      $('[data-egg-pity]').textContent = since + 1 >= FD.PITY ? 'rare guaranteed' : `rare in ${FD.PITY - since}`;
    };
    paintOdds();
    const shell = $('[data-egg-shell]'), art = $('[data-egg-art]');
    $('[data-egg-go]').addEventListener('click', () => {
      if (busy) return;
      busy = true;
      egg.classList.remove('is-open');
      shell.classList.remove('is-crack'); void shell.offsetWidth; shell.classList.add('is-crack');
      const h = FD.hatch(REACHED, 50, 0.9, since, roll);
      since = h.sinceRare;
      setTimeout(() => {
        const g = FD.founder(h.species.glow, h.species.kind === 'school', roll);
        portrait(art, h.species, g);
        egg.style.setProperty('--c', RARITY_COL[h.rarity]);
        $('[data-egg-rarity]').textContent = h.rarity;
        $('[data-egg-name]').textContent = h.species.name;
        $('[data-egg-blurb]').textContent = h.species.blurb;
        const tr = FD.traits(g);
        $('[data-egg-traits]').innerHTML = [`<span class="chip chip--quiet mono">+${h.pearls} pearls</span>`, `<span class="chip chip--quiet">${FD.ZONES[zoneOf(h.species)].name}</span>`, ...tr.map((t) => `<span class="chip chip--quiet">${t}</span>`)].join('');
        egg.classList.add('is-open');
        $('[data-egg-go] span').textContent = 'Finish another block';
        paintOdds();
        busy = false;
      }, reduced ? 0 : 900);
    });
  }

  // The lab: a small tank of damselfish, evolving by the rules in reef/genes.rs.
  // Founders stay; offspring compete, and the least fit leave when the tank is full.
  const evoLab = $('[data-lab]');
  if (evoLab) {
    const S = SP['coral-damsel'], FOUNDERS = 4, CAP = 16;
    const cv = $('[data-lab-tank]'), ctx = cv.getContext('2d');
    const GENES = [['saturation', 'Colour'], ['speed', 'Speed'], ['size', 'Size'], ['eyes', 'Eyes'], ['glow', 'Glow']];
    let r, pop, births, zone = 0, timer = 0;
    const dark = () => zone / (FD.ZONES.length - 1);
    const reset = () => {
      clearTimeout(timer); timer = 0;
      r = FD.rng(11);
      births = 0;
      pop = Array.from({ length: CAP }, (_, i) => ({ g: FD.founder(false, false, r), founder: i < FOUNDERS, seed: i }));
      paintLab();
    };
    const parent = () => {
      const f = pop.map((m) => FD.fitness(m.g, dark())), t = f.reduce((a, b) => a + b, 0);
      let x = r() * t;
      for (let i = 0; i < pop.length; i++) if ((x -= f[i]) <= 0) return pop[i];
      return pop[0];
    };
    const birth = () => {
      const kid = FD.child(parent().g, parent().g, r);
      pop.push({ g: kid.genome, founder: false, seed: 100 + births++ });
      // over the cap, the least fit offspring swims off
      let worst = -1;
      pop.forEach((m, i) => { if (!m.founder && (worst < 0 || FD.fitness(m.g, dark()) < FD.fitness(pop[worst].g, dark()))) worst = i; });
      if (pop.length > CAP && worst >= 0) pop.splice(worst, 1);
    };
    function paintLab() {
      const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
      if (!w) return;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      FD.paintStatic(ctx, w, h, FD.ZONE_LOOK[zone]);
      FD.paintPlants(ctx, w, h, FD.ZONE_LOOK[zone], 2);
      const cols = 8;
      pop.forEach((m, i) => {
        const cx = ((i % cols) + 0.5) / cols * w, cy = h * (0.28 + Math.floor(i / cols) * 0.3) + Math.sin(m.seed * 2.1) * 8;
        const L = 38 * (0.65 + m.g.size * 0.7) * Math.min(1.3, w / 560);
        ctx.save();
        ctx.translate(cx + Math.cos(m.seed) * 6, cy);
        ctx.scale(m.seed % 2 ? -1 : 1, 1);
        FD.drawCreature(ctx, { kind: 'fish', L, g: m.g, p: FD.palette(S.colors, m.g), t: m.seed * 0.7 + births * 0.05, seed: m.seed, beat: 0.4 });
        ctx.restore();
        if (m.founder) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(cx, cy + L * 0.55, 2, 0, Math.PI * 2); ctx.fill(); }
      });
      const avg = (k) => pop.reduce((a, m) => a + m.g[k], 0) / pop.length;
      $('[data-lab-genes]').innerHTML = GENES.map(([k, label]) => `<div><dt>${label}</dt><dd><i style="transform:scaleX(${avg(k).toFixed(3)})"></i></dd><span class="mono">${avg(k).toFixed(2)}</span></div>`).join('');
      $('[data-lab-gen]').textContent = births ? `${births} births · ${FD.ZONES[zone].name}` : `${FOUNDERS} founders · ${CAP - FOUNDERS} young`;
    }
    $('[data-lab-go]').addEventListener('click', () => {
      if (timer) return;
      let left = 120;
      const step = () => {
        const k = reduced ? left : 3;
        for (let i = 0; i < k && left > 0; i++, left--) birth();
        paintLab();
        timer = left > 0 ? setTimeout(step, 70) : 0;
      };
      step();
    });
    $('[data-lab-reset]').addEventListener('click', reset);
    $$('[data-lab-zone]').forEach((b) => b.addEventListener('click', () => {
      zone = +b.dataset.labZone;
      $$('[data-lab-zone]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      reset();
    }));
    new ResizeObserver(() => pop && paintLab()).observe(cv);
    reset();
  }

  // The decor shop, drawn by the tank's own decor painter.
  if (shop) {
    const AT = { 'decor.anemone': 0.86, 'decor.lantern': 0.58, 'decor.arch': 0.18, 'decor.chest': 0.42, 'decor.wreck': 0.7, 'decor.aurora': 0.5 };
    const paintShop = () => $$('[data-decor]', shop).forEach((c) => {
      const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, devicePixelRatio || 1), x = c.getContext('2d'), VW = 820;
      if (!w) return;
      c.width = w * dpr; c.height = h * dpr;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      const k = { 'decor.wreck': 0.8, 'decor.aurora': 1 }[c.dataset.decor] ?? 1.45; // a closer look than the tank gives
      x.translate(w / 2, 0);
      x.scale(k, k);
      x.translate(-VW * AT[c.dataset.decor], 0);
      FD.paintStatic(x, VW, h / k, FD.ZONE_LOOK[1]);
      FD.paintDecor(x, VW, h / k, [c.dataset.decor], 1.2);
    });
    new ResizeObserver(paintShop).observe(shop);
  }

  // The dive follows the scroll through its sticky section.
  const onScroll = () => {
    if (!dive) return;
    const r = dive.getBoundingClientRect();
    if (r.bottom > 0 && r.top < innerHeight) paintDive(clamp(-r.top / (r.height - innerHeight)));
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  if (dive) paintDive(0);
  onScroll();

  window.FociPage = { LOOK, zoneOf, creature, liveTank };
})();
