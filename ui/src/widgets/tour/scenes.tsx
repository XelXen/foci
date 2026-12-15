// The tour's hands-on moments. Each sits in the water above the text and drives
// the sea (glow, murk, creatures) through `sea`. Sizes are fixed: trying things
// never moves the layout.
import { AnimatePresence, motion } from 'motion/react';
import { Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CreatureView, SpeciesView } from '../../bridge';
import { Pill } from '../../components/Pill';
import { Burst } from '../../components/ui';
import { Egg } from '../../deep/Egg';
import { stateColor } from '../../design/color';
import { driftAfter, SAMPLE_STATE } from './demo';
import type { SeaState } from './Sea';

export type SetSea = (patch: Partial<SeaState>) => void;

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export function DriftScene({ sea }: { sea: SetSea }) {
  const [sec, setSec] = useState(0);
  const [rest, setRest] = useState(false);
  const d = driftAfter(sec);
  useEffect(() => sea({ d, resting: rest }), [d, rest, sea]);
  const word = rest ? 'On a break' : sec <= 15 ? 'A glance is free' : d < 0.4 ? 'Warming' : d < 0.65 ? 'Amber: drifting' : d < 0.88 ? 'Ember: well off task' : 'Red: drifted';
  return (
    <div className="scene scene--drift">
      <p className="scene__hint">Drag to wander off task, and watch the edge →</p>
      <div className="scene__card">
        <div className="spread">
          <span className="t-label">{fmt(sec)} off task</span>
          <span className="scene__state" style={{ color: rest ? '#9CC8F0' : stateColor(d) }}>{word}</span>
        </div>
        <input type="range" className="scene__range" min={0} max={180} step={5} value={sec} disabled={rest}
          aria-label="Time off task" aria-valuetext={`${fmt(sec)} off task: ${word}`}
          style={{ ['--fill' as string]: `${(sec / 180) * 100}%`, ['--tone' as string]: stateColor(d) }}
          onChange={(e) => setSec(Number(e.target.value))} />
        <label className="scene__check">
          <input type="checkbox" checked={rest} onChange={(e) => setRest(e.target.checked)} /> Take a break
        </label>
      </div>
    </div>
  );
}

const WINDOWS = [
  { app: 'VS Code', what: 'parser.rs', verdict: 'On task', why: 'An editor, while you code', d: 0, tone: 'onTask' },
  { app: 'YouTube', what: 'Rust lifetimes explained', verdict: 'On task', why: 'A video, but it matches your goal', d: 0, tone: 'onTask' },
  { app: 'Slack', what: '#general', verdict: 'Neutral', why: 'Chat: no drift for a while', d: 0.12, tone: 'neutral' },
  { app: 'Reddit', what: 'r/funny', verdict: 'Off task', why: 'Warms the glow the longer you stay', d: 0.8, tone: 'offTask' },
] as const;

export function DecideScene({ sea }: { sea: SetSea }) {
  const [at, setAt] = useState(0);
  const w = WINDOWS[at]!;
  useEffect(() => sea({ d: w.d, resting: false }), [w.d, sea]);
  return (
    <div className="scene">
      <p className="scene__hint">Your goal: <b>Ship the Rust parser</b>. Pick a window to bring to the front:</p>
      <div className="scene__card scene__windows" role="radiogroup" aria-label="Window in front">
        {WINDOWS.map((x, i) => (
          <button key={x.app} role="radio" aria-checked={i === at} className="scene__win" onClick={() => setAt(i)}>
            <span className={`now__dot now__dot--${x.tone}`} />
            <span className="scene__app">{x.app}<span className="ink-3"> · {x.what}</span></span>
            <span className="t-micro">{i === at ? x.verdict : ''}</span>
          </button>
        ))}
        <p className="scene__why" aria-live="polite">{w.why}</p>
      </div>
    </div>
  );
}

export function ReachScene({ sea, now }: { sea: SetSea; now: number }) {
  const [out, setOut] = useState(false);
  const [opened, setOpened] = useState(false);
  useEffect(() => sea({ d: 0, resting: false }), [sea]);
  return (
    <div className="scene scene--reach" onPointerLeave={() => setOut(false)}>
      <p className="scene__hint">{opened ? 'That click opens this panel. Click anywhere else to put it away.' : 'Move your mouse into the glowing edge and keep pushing →'}</p>
      <div className="scene__edge" onPointerMove={(e) => e.movementX > 0 && setOut(true)} onPointerEnter={() => setOut(true)} />
      <div className="scene__pill">
        <Pill s={SAMPLE_STATE} now={now} visible={out} near onOpen={() => setOpened(true)} />
      </div>
      {!out && <button className="btn btn--sm btn--ghost scene__show" onClick={() => setOut(true)}>Show me</button>}
    </div>
  );
}

export function TeachScene({ sea }: { sea: SetSea }) {
  const [fixed, setFixed] = useState<null | 'work' | 'neutral'>(null);
  useEffect(() => sea({ d: fixed ? 0 : 0.62, resting: false }), [fixed, sea]);
  const tone = fixed === 'work' ? 'onTask' : fixed === 'neutral' ? 'neutral' : 'offTask';
  return (
    <div className="scene">
      <p className="scene__hint">Your goal: <b>Learn Rust</b>. foci guessed this one wrong:</p>
      <div className="scene__card">
        <div className="row">
          <span className={`now__dot now__dot--${tone}`} />
          <span style={{ flex: 1 }}>reddit.com<span className="ink-3"> · r/rust</span></span>
          <span className="t-micro">{fixed === 'work' ? 'on task' : fixed ?? 'off task'}</span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          {fixed ? (
            <motion.p key="ok" className="scene__why" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              Remembered. r/rust counts as {fixed === 'work' ? 'work' : 'neutral'} from now on, and the glow cools.
            </motion.p>
          ) : (
            <motion.div key="ask" className="row scene__fix" exit={{ opacity: 0 }}>
              <span className="ink-3">Wrong?</span>
              <button className="btn btn--sm btn--primary" onClick={() => setFixed('work')}>It's work</button>
              <button className="btn btn--sm" onClick={() => setFixed('neutral')}>Neutral</button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function HatchScene({ species, baby, onHatch, live }: { species: SpeciesView[]; baby: CreatureView | null; onHatch: () => void; live: boolean }) {
  const [done, setDone] = useState(false);
  const sp = species.find((x) => x.id === baby?.species);
  const hatch = () => (setDone(true), onHatch());
  return (
    <div className="scene scene--hatch">
      <AnimatePresence mode="wait" initial={false}>
        {!done ? (
          <motion.button key="egg" className="scene__egg" onClick={hatch} aria-label="Hatch the egg"
            exit={{ scale: 1.25, opacity: 0, transition: { duration: 0.25 } }}>
            <Egg progress={1} ready size={72} live={live} />
            <span className="scene__hint">Tap to hatch</span>
          </motion.button>
        ) : (
          <motion.p key="born" className="scene__born" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.3 } }}>
            <b>{sp?.name ?? 'A new creature'}</b> joined your tank<span className="ink-3"> · {sp?.rarity}</span>
          </motion.p>
        )}
      </AnimatePresence>
      <Burst fire={done ? 1 : 0} colors={['#9CC8F0', '#7ef0ff', '#b48cff', '#ffffff']} />
    </div>
  );
}

export function PrivacyScene() {
  return (
    <div className="scene scene--privacy">
      <div className="scene__lock"><Lock size={30} strokeWidth={1.6} /></div>
      <p className="scene__hint">Down here, nothing leaves this PC.</p>
    </div>
  );
}
