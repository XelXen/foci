// Home's hero: the start form, the running block with its egg, or the break. It
// changes only when you start, stop or go on.
import { motion } from 'motion/react';
import { Coffee, Pause, Play, Plus, Sparkles, Square, Wind } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Commands, DeepView, FociState, SessionView, TaskView } from '../bridge';
import { DEEP } from '../components/Dive';
import { Button, Ring } from '../components/ui';
import { Egg } from '../deep/Egg';
import { clock, plural } from '../design/format';
import { spring } from '../design/tokens';
import { blockProgress, blockRemaining } from '../state/useFoci';
import { SoundPicker } from './SoundPicker';
import { Start } from './Start';
import './focus.css';

/** A thought is written down and gone, without leaving the work. */
function Park({ api, live }: { api: Commands; live: boolean }) {
  const [text, setText] = useState('');
  const [parked, setParked] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (live) field.current?.focus({ preventScroll: true });
  }, [live]);
  useEffect(() => {
    if (!parked) return;
    const t = window.setTimeout(() => setParked(false), 2500);
    return () => window.clearTimeout(t);
  }, [parked]);
  const park = () => text.trim() && void api.parkThought(text).then(() => (setText(''), setParked(true)));
  return (
    <input ref={field} className="input input--sm input--quiet" aria-label="Park a thought" value={text}
      placeholder={parked ? 'Parked. It waits for you in Plan.' : 'Something on your mind? Park it here'}
      onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && park()} />
  );
}

/** The ring is a porthole: the deeper you are, the higher the water stands. */
function Water({ depth }: { depth: number[] }) {
  const at = depth.at(-1) ?? 0;
  const wave = Array.from({ length: 8 }, () => 'q25 -7 50 0t50 0').join('');
  return (
    <div className="water" role="img" aria-label={at >= DEEP ? 'You are deep' : at >= 0.3 ? 'You are going down' : 'You are near the surface'}>
      {/* The waves move on with every new half minute, and only then. */}
      <svg viewBox="0 0 400 200" preserveAspectRatio="none" style={{ transform: `translate(${-((depth.length * 7) % 25)}%, ${(1 - at) * 96 + 1}%)` }}>
        <path d={`M0 8${wave}V200H0Z`} />
      </svg>
    </div>
  );
}

function Focus({ s, x, api, now, live, tasks, egg, onEnd, onHatch }: {
  s: FociState; x: SessionView; api: Commands; now: number; live: boolean; tasks: TaskView[]; egg: boolean; onEnd: () => void; onHatch: () => void;
}) {
  const left = blockRemaining(s, now) ?? 0;
  const progress = blockProgress(s, now);
  const task = tasks.find((t) => t.active);
  const state = x.awaySince !== null ? 'waiting for you' : left < 0 ? 'time for a break?' : egg ? 'left in this block' : 'until it hatches';
  return (
    <div className="hero">
      <Ring value={progress} size={188} stroke={9}>
        <Water depth={x.depth} />
        <div className="hero__ring">
          <Egg progress={progress} live={live && x.awaySince === null} size={50} />
          <span className="hero__time">{left < 0 ? '+' : ''}{clock(Math.abs(left))}</span>
          <span className="hero__sub">{state}</span>
        </div>
      </Ring>
      <div className="hero__goal">
        <div className="t-h2 ellipsis" title={x.intent}>{x.intent || 'Focus'}</div>
        {egg ? (
          <button type="button" className="hero__egg" onClick={onHatch}><Sparkles size={13} />An egg is ready. Hatch it</button>
        ) : (
          <div className="hero__sub">{task ? `Block ${task.doneBlocks + 1} of ${Math.max(task.estBlocks, task.doneBlocks + 1)}` : x.blocksDone ? `${plural(x.blocksDone, 'block')} done` : 'First block'}{x.block.extensions ? ` · ${x.block.extensions * 10} min of flow added` : ''}</div>
        )}
      </div>
      <div className="hero__actions" style={{ ['--n' as string]: 3 }}>
        <Button icon={<Coffee size={16} />} variant={x.breakOffered ? 'ocean' : 'secondary'} onClick={() => void api.startBreak(null)}>Break</Button>
        <Button icon={<Plus size={15} />} title="Ten more minutes" onClick={() => void api.extendBlock(10)}>10 min</Button>
        <Button icon={<Square size={13} />} onClick={onEnd}>End</Button>
      </div>
      <Park api={api} live={live} />
      <SoundPicker />
    </div>
  );
}

function Breathe({ live }: { live: boolean }) {
  const steps = ['Breathe in', 'Hold', 'Breathe out', 'Hold'];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!live) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % 4), 4000);
    return () => window.clearInterval(t);
  }, [live]);
  const scale = i < 2 ? 1 : 0.62;
  return (
    <motion.div className="breathe" animate={{ scale }} transition={{ duration: i % 2 === 0 ? 4 : 0.3, ease: 'easeInOut' }}>
      <span className="t-h2" style={{ scale: 1 / scale }}>{steps[i]}</span>
    </motion.div>
  );
}

const IDEAS = ['Stand up and stretch.', 'Look at something far away.', 'Get yourself some water.', 'Walk to a window.', 'Roll your shoulders.', 'Leave the phone where it is.'];

function Break({ s, x, api, now, live }: { s: FociState; x: SessionView; api: Commands; now: number; live: boolean }) {
  const [breathe, setBreathe] = useState(false);
  const left = clock(blockRemaining(s, now) ?? 0);
  return (
    <div className="hero">
      <div className="hero__stage">
        {breathe ? <Breathe live={live} /> : (
          <Ring value={blockProgress(s, now)} size={170} stroke={8} color="var(--ocean)">
            <div className="hero__ring">
              <Pause size={22} color="var(--ocean)" />
              <span className="hero__time">{left}</span>
            </div>
          </Ring>
        )}
      </div>
      <div className="hero__goal">
        <div className="t-h2">{breathe ? `${left} of break left` : 'Break'}</div>
        <div className="hero__sub">{breathe ? 'Four seconds each, all the way round.' : `${IDEAS[Math.floor(x.block.startedAt / 60_000) % IDEAS.length]} The next block starts by itself.`}</div>
      </div>
      <div className="hero__actions" style={{ ['--n' as string]: 2 }}>
        <Button icon={<Wind size={16} />} pressed={breathe} onClick={() => setBreathe((b) => !b)}>{breathe ? 'Stop' : 'Breathe'}</Button>
        <Button icon={<Plus size={15} />} title="Five more minutes" onClick={() => void api.extendBlock(5)}>5 min</Button>
      </div>
      <Button variant="primary" block icon={<Play size={16} />} onClick={() => void api.resumeWork(null)}>Back to work</Button>
    </div>
  );
}

/** Between blocks an egg gets its own card; the start of the next dive never waits for it. */
export function EggCard({ golden, live, onHatch }: { golden: boolean; live: boolean; onHatch: () => void }) {
  return (
    <section className="surface eggcard" aria-label="An egg is ready">
      <button type="button" className="eggcard__egg" onClick={onHatch} aria-label="Hatch your egg"><Egg progress={1} ready golden={golden} live={live} size={54} /></button>
      <div className="grow">
        <div className="t-h2">Your egg is ready</div>
        <div className="t-label">See who your last block brought.</div>
      </div>
      <Button variant="gold" onClick={onHatch}>Hatch</Button>
    </section>
  );
}

export function Hero({ s, api, deep, now, live, tasks, onEnd, onHatch }: {
  s: FociState; api: Commands; deep: DeepView | undefined; now: number; live: boolean; tasks: TaskView[]; onEnd: () => void; onHatch: () => void;
}) {
  const x = s.session;
  const kind = !x ? 'start' : x.block.kind;
  return (
    <section className={`surface ${kind === 'break' ? 'surface--break' : 'surface--hero'}`} aria-label="Focus">
      {/* Enter-only: a new state never waits on the old one's exit (which a hidden window would pause). */}
      <motion.div key={kind} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', ...spring.sheet }}>
        {!x ? <Start s={s} api={api} deep={deep} tasks={tasks} live={live} />
          : x.block.kind === 'break' ? <Break s={s} x={x} api={api} now={now} live={live} />
          : <Focus s={s} x={x} api={api} now={now} live={live} tasks={tasks} egg={!!deep?.unseen} onEnd={onEnd} onHatch={onHatch} />}
      </motion.div>
    </section>
  );
}
