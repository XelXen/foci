// First run. Asks "new or experienced?" first:
//  - new: a short tour of how foci works (glow, how it decides, reaching it,
//    corrections, the tree, privacy), then an optional first session;
//  - experienced: one quick-setup screen.
// Each step fills the panel at a fixed size, and the footer never moves. A step
// changes only when the user clicks (PLAN.md §8: no layout changes on their own).
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import type { Commands, Settings } from '../bridge';
import mark from '../assets/mark.png';
import { stateColor } from '../design/color';
import { useReducedMotion } from '../design/useReducedMotion';

type Path = 'ask' | 'tour' | 'setup' | 'start';

export const TOUR = ['glow', 'decide', 'reach', 'teach', 'tree', 'privacy'] as const;
type Stop = (typeof TOUR)[number];

export function Onboarding({ api, onDone }: { api: Commands; onDone: () => void }) {
  const [path, setPath] = useState<Path>('ask');
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const reduced = useReducedMotion();

  const finish = () => void api.getSettings().then((s) => api.saveSettings({ ...s, onboarded: true })).then(onDone);
  const go = (p: Path, step = 0, d = 1) => (setDir(d), setPath(p), setI(step));
  const key = path === 'tour' ? `tour-${i}` : path;
  const slide = reduced ? {} : { x: 18 * dir };

  return (
    <section className="welcome" aria-label="Welcome to foci">
      <AnimatePresence mode="wait" initial={false} custom={dir}>
        <motion.div
          key={key}
          className="welcome__body"
          initial={{ opacity: 0, ...slide }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, ...(reduced ? {} : { x: -18 * dir }) }}
          transition={{ duration: reduced ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          {path === 'ask' && <Ask onNew={() => go('tour')} onPro={() => go('setup')} />}
          {path === 'tour' && <TourStop stop={TOUR[i]!} />}
          {path === 'setup' && <QuickSetup api={api} />}
          {path === 'start' && <FirstSession api={api} onStarted={finish} />}
        </motion.div>
      </AnimatePresence>

      <footer className="welcome__foot">
        {path === 'ask' && <button className="chip" onClick={finish}>Skip</button>}
        {path === 'tour' && (
          <>
            <button className="chip" onClick={() => (i === 0 ? go('ask', 0, -1) : go('tour', i - 1, -1))}>Back</button>
            <Dots n={TOUR.length} at={i} />
            <button className="chip" data-primary onClick={() => (i < TOUR.length - 1 ? go('tour', i + 1) : go('start'))}>
              {i < TOUR.length - 1 ? 'Next' : 'Got it'}
            </button>
          </>
        )}
        {path === 'setup' && (
          <>
            <button className="chip" onClick={() => go('tour')}>Show me the tour</button>
            <button className="chip" data-primary onClick={finish}>Done</button>
          </>
        )}
        {path === 'start' && (
          <>
            <button className="chip" onClick={() => go('tour', TOUR.length - 1, -1)}>Back</button>
            <button className="chip" onClick={finish}>Not now</button>
          </>
        )}
      </footer>
    </section>
  );
}

function Dots({ n, at }: { n: number; at: number }) {
  return (
    <span className="welcome__dots" role="progressbar" aria-label="Tour progress" aria-valuemin={1} aria-valuemax={n} aria-valuenow={at + 1}>
      {Array.from({ length: n }, (_, k) => <i key={k} data-on={k === at || undefined} />)}
    </span>
  );
}

function Ask({ onNew, onPro }: { onNew: () => void; onPro: () => void }) {
  return (
    <>
      <div className="welcome__art welcome__logo" aria-hidden><img src={mark} alt="" width={72} height={72} /></div>
      <h1 className="welcome__title">Welcome to foci</h1>
      <p className="welcome__lead">A quiet light at the edge of your screen that shows when you drift, and a tree that grows while you focus.</p>
      <p className="caption welcome__q">Have you used foci before?</p>
      <div className="welcome__choices">
        <button className="welcome__choice" onClick={onNew}>
          <span className="title">I'm new</span>
          <span className="dim small">Show me how it works · about a minute</span>
        </button>
        <button className="welcome__choice" onClick={onPro}>
          <span className="title">I've used it</span>
          <span className="dim small">Quick setup, then get going</span>
        </button>
      </div>
    </>
  );
}

const STOPS: Record<Stop, { label: string; title: string; art: ReactNode; body: ReactNode }> = {
  glow: {
    label: '1 · The glow',
    title: 'A light that shows your drift',
    art: <Swatches />,
    body: (
      <>
        <p>The thin glow on the right edge of your screen is foci. <b>Green</b> means you're focused.</p>
        <p>When you wander it warms slowly through <b>amber</b> to <b>red</b>, and it cools quickly once you're back. That's all it does: it never blocks, closes or hides anything.</p>
      </>
    ),
  },
  decide: {
    label: '2 · How it decides',
    title: 'It looks at the window in front',
    art: <Rules />,
    body: (
      <>
        <p>When you start a session you say what you're working on. foci then checks which app or website is in front and how that fits your goal.</p>
        <p>A <b>tutorial</b> on YouTube can count as work if it matches your goal. A quick glance is free: drift only starts after <b>15 seconds</b> off task, is halfway at <b>1 minute</b> and full at <b>2½</b>. Back on task, it fades in about <b>20 seconds</b>. Step away for 2 minutes and it pauses.</p>
      </>
    ),
  },
  reach: {
    label: '3 · Reaching foci',
    title: 'Push against the edge',
    art: <Reach />,
    body: (
      <>
        <p>Move your mouse to the right edge near the glow and keep pushing. A <b>pill</b> slides out; click it to open this panel. Click anywhere else to put it away.</p>
        <p>Shortcut: <span className="mono">Ctrl+Alt+F</span>. <b>Pin to edge</b> keeps your timer next to the glow.</p>
      </>
    ),
  },
  teach: {
    label: '4 · Teach it',
    title: 'One tap when it guesses wrong',
    art: (
      <div className="welcome__art welcome__teach" aria-hidden>
        <span className="row">
          <span className="now__dot now__dot--offTask" />
          <span style={{ flex: 1 }}>reddit.com<span className="dim"> · r/rust</span></span>
          <span className="caption">off task</span>
        </span>
        <span className="row now__correct">
          <span className="dim">Wrong?</span>
          <span className="chip">It's work</span>
          <span className="chip">Not work</span>
        </span>
      </div>
    ),
    body: (
      <>
        <p>The panel shows what foci thinks you're doing. If it's wrong, tap <b>It's work</b>, <b>Not work</b> or <b>Neutral</b>.</p>
        <p>It remembers that app or site from then on.</p>
      </>
    ),
  },
  tree: {
    label: '5 · Your tree',
    title: 'Focused time grows a tree',
    art: <Sprout />,
    body: (
      <>
        <p>Every focused minute grows your tree, from seed to ancient. Days well under your daily goal make it wilt, but a new tree can't die in its first two weeks.</p>
        <p>Deep blocks earn <b>Dew</b> for looks in the Garden. Nothing for sale makes it grow.</p>
      </>
    ),
  },
  privacy: {
    label: '6 · Privacy',
    title: 'Stays on this PC',
    art: <Lock />,
    body: (
      <>
        <p>What you do is stored only on this computer. No keystrokes, no screenshots. Export or delete it any time in Settings.</p>
        <p>AI is <b>off</b> until you add a key in Settings. Even then, "Local-only AI" keeps titles and addresses away from the cloud.</p>
      </>
    ),
  },
};

function TourStop({ stop }: { stop: Stop }) {
  const s = STOPS[stop];
  return (
    <>
      {s.art}
      <p className="caption">{s.label}</p>
      <h2 className="welcome__title">{s.title}</h2>
      <div className="welcome__text">{s.body}</div>
    </>
  );
}

function QuickSetup({ api }: { api: Commands }) {
  const [s, setS] = useState<Settings>();
  useEffect(() => void api.getSettings().then(setS), [api]);
  if (!s) return null;
  const save = (next: Settings) => (setS(next), void api.saveSettings(next));
  const num = (label: string, k: 'dailyTargetMinutes' | 'workMinutes' | 'breakMinutes', min: number, max: number) => (
    <label className="setting">
      <span>{label}</span>
      <input className="field setting__num mono" type="number" min={min} max={max} value={s[k]}
        onChange={(e) => {
          const v = Math.round(Number(e.target.value));
          if (Number.isFinite(v)) save({ ...s, [k]: Math.min(max, Math.max(min, v)) });
        }} />
    </label>
  );
  const toggle = (label: string, hint: string, k: 'autostart' | 'edgeBandAnywhere') => (
    <label className="setting">
      <span>{label}<span className="dim setting__hint">{hint}</span></span>
      <input type="checkbox" role="switch" checked={s[k]} onChange={(e) => save({ ...s, [k]: e.target.checked })} />
    </label>
  );
  return (
    <>
      <p className="caption">Quick setup</p>
      <h2 className="welcome__title">Welcome back</h2>
      <p className="welcome__lead">The basics. Everything else lives behind ⚙.</p>
      <div className="card welcome__setup">
        {num('Daily goal (minutes)', 'dailyTargetMinutes', 15, 720)}
        {num('Work block (minutes)', 'workMinutes', 5, 180)}
        {num('Break (minutes)', 'breakMinutes', 1, 60)}
        {toggle('Start with Windows', 'Open foci when you sign in', 'autostart')}
        {toggle('Reveal anywhere on the edge', 'Otherwise only near the glow', 'edgeBandAnywhere')}
      </div>
      <p className="dim small">Shortcut: <span className="mono">Ctrl+Alt+F</span> opens the panel.</p>
    </>
  );
}

function FirstSession({ api, onStarted }: { api: Commands; onStarted: () => void }) {
  const [intent, setIntent] = useState('');
  const [minutes, setMinutes] = useState(25);
  const start = () => void api.startSession(intent.trim() || 'Focus', minutes).then(onStarted);
  return (
    <>
      <Edge />
      <p className="caption">You're set</p>
      <h2 className="welcome__title">Try a first session?</h2>
      <p className="welcome__lead">Name one thing to work on. Then watch the edge while you work.</p>
      <input className="field" aria-label="What are you focusing on?" placeholder="What are you focusing on?" value={intent}
        onChange={(e) => setIntent(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && start()} autoFocus />
      <div className="row">
        {[25, 50].map((m) => (
          <button key={m} className="chip" aria-pressed={minutes === m} data-on={minutes === m || undefined} onClick={() => setMinutes(m)}>{m} min</button>
        ))}
        <button className="chip" data-primary style={{ marginLeft: 'auto' }} onClick={start}>Start</button>
      </div>
    </>
  );
}

// ── Art: static, drawn once (no looping animation, ADR 0006) ──────────────────

function Edge() {
  return (
    <div className="welcome__art welcome__edge" aria-hidden>
      <span style={{ background: `linear-gradient(transparent, ${stateColor(0)} 30%, ${stateColor(0)} 70%, transparent)` }} />
    </div>
  );
}

function Swatches() {
  const rows: [number, string][] = [[0, 'Focused'], [0.5, 'Wandering'], [1, 'Drifted']];
  return (
    <div className="welcome__art welcome__swatches" aria-hidden>
      {rows.map(([d, label]) => (
        <span key={label} className="welcome__swatch">
          <i style={{ background: `linear-gradient(transparent, ${stateColor(d)} 25%, ${stateColor(d)} 75%, transparent)`, boxShadow: `0 0 14px ${stateColor(d)}80` }} />
          <span className="dim small">{label}</span>
        </span>
      ))}
    </div>
  );
}

function Rules() {
  const rows: [string, string, string][] = [
    ['onTask', 'Editors, terminals, docs, GitHub', 'on task'],
    ['neutral', 'Chat, email, File Explorer', 'neutral'],
    ['offTask', 'Social, video, games, shopping', 'off task'],
  ];
  return (
    <ul className="welcome__art welcome__rules list" aria-hidden>
      {rows.map(([k, what, label]) => (
        <li key={k} className="row">
          <span className={`now__dot now__dot--${k}`} />
          <span style={{ flex: 1 }}>{what}</span>
          <span className="caption">{label}</span>
        </li>
      ))}
    </ul>
  );
}

function Reach() {
  const g = stateColor(0);
  return (
    <svg className="welcome__art" viewBox="0 -4 300 104" width="100%" height="104" aria-hidden>
      <rect x="18" y="8" width="252" height="80" rx="8" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.12)" />
      <defs>
        <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={g} stopOpacity="0" /><stop offset="0.5" stopColor={g} /><stop offset="1" stopColor={g} stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="266" y="18" width="4" height="60" rx="2" fill="url(#wg)" />
      <rect x="226" y="38" width="34" height="20" rx="10" fill="rgba(255,255,255,0.88)" />
      <path d="M150 48 h52 m-8 -6 l8 6 l-8 6" stroke="rgba(255,255,255,0.6)" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M132 38 l0 18 l5 -4 l4 8 l3 -1.5 l-4 -8 l6 -0.5 z" fill="#fff" stroke="#111" strokeWidth="1" />
    </svg>
  );
}

function Sprout() {
  const g = stateColor(0);
  return (
    <svg className="welcome__art" viewBox="0 -4 300 104" width="100%" height="104" aria-hidden>
      <path d="M90 86 h120" stroke="rgba(255,255,255,0.18)" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M150 86 C150 70 150 56 151 40" stroke="rgba(255,255,255,0.75)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M151 52 C138 50 128 42 126 30 C140 30 150 38 151 52 Z" fill={g} opacity="0.85" />
      <path d="M151 44 C162 40 172 30 174 18 C160 20 152 30 151 44 Z" fill={g} />
    </svg>
  );
}

function Lock() {
  return (
    <svg className="welcome__art" viewBox="0 -4 300 104" width="100%" height="104" aria-hidden>
      <rect x="128" y="40" width="44" height="36" rx="8" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.5)" />
      <path d="M137 40 v-8 a13 13 0 0 1 26 0 v8" stroke="rgba(255,255,255,0.7)" strokeWidth="2.4" fill="none" />
      <circle cx="150" cy="56" r="3.5" fill="rgba(255,255,255,0.8)" />
      <path d="M150 59 v6" stroke="rgba(255,255,255,0.8)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
