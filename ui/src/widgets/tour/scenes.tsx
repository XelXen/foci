// The tour's hands-on moments. Each sits in the water above the text and drives
// the sea (glow, murk, creatures) through `sea`. Sizes are fixed: trying things
// never moves the layout.
import { AnimatePresence, motion } from 'motion/react';
import { Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CreatureView, SpeciesView } from '../../bridge';
import { Pill } from '../../components/Pill';
import { Burst, Button, Segmented } from '../../components/ui';
import { Egg } from '../../deep/Egg';
import { stateColor } from '../../design/color';
import { driftAfter, GOALS, SAMPLE_STATE, WINDOWS } from './demo';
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

const VERDICT = { onTask: 'Work', neutral: 'Beside it', offTask: 'Not work' } as const;

export function DecideScene({ sea }: { sea: SetSea }) {
  const [goal, setGoal] = useState<(typeof GOALS)[number]>(GOALS[0]);
  const [at, setAt] = useState(1);
  const [tone, why] = WINDOWS[at]!.says[goal];
  const d = tone === 'offTask' ? 0.8 : 0;
  useEffect(() => sea({ d, resting: false }), [d, sea]);
  return (
    <div className="scene scene--decide">
      <p className="scene__hint">Pick a goal, then a window to bring to the front:</p>
      <Segmented small label="Your goal" value={goal} onChange={setGoal} options={GOALS.map((g) => ({ value: g, label: g }))} />
      <div className="scene__card scene__windows" role="radiogroup" aria-label="Window in front">
        {WINDOWS.map((x, i) => (
          <button key={x.app} type="button" role="radio" aria-checked={i === at} className="scene__win" onClick={() => setAt(i)}>
            <span className="dot" data-c={x.says[goal][0]} />
            <span className="scene__app">{x.app}<span className="ink-3"> · {x.what}</span></span>
            <span className="t-label">{VERDICT[x.says[goal][0]]}</span>
          </button>
        ))}
        <p className="scene__why" aria-live="polite">{why}</p>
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
      {!out && <Button size="sm" className="scene__show" onClick={() => setOut(true)}>Show me</Button>}
    </div>
  );
}

export function TeachScene({ sea }: { sea: SetSea }) {
  const [said, setSaid] = useState<null | 'here' | 'always'>(null);
  useEffect(() => sea({ d: said ? 0 : 0.62, resting: false }), [said, sea]);
  return (
    <div className="scene">
      <p className="scene__hint">Your goal: <b>Plan the garden</b>. Here foci is wrong:</p>
      <div className="scene__card">
        <div className="scene__row">
          <span className="dot" data-c={said ? 'onTask' : 'offTask'} />
          <span className="grow">
            <span className="t-body">Pinterest<span className="ink-3"> · Raised bed ideas</span></span>
          </span>
          {!said && <Button size="sm" onClick={() => setSaid('here')}>It's work</Button>}
          {said === 'here' && <Button size="sm" onClick={() => setSaid('always')}>Always</Button>}
        </div>
        <p className="scene__why" aria-live="polite">
          {!said ? 'Pulls away from your goal' : said === 'here' ? 'Got it. Pinterest is work for goals like this one, and the glow cools.' : 'Got it. Pinterest is work for every goal.'}
        </p>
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
          <motion.button key="egg" type="button" className="scene__egg" onClick={hatch} aria-label="Hatch the egg"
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
