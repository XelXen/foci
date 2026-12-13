// Home's hero slot. One fixed place that shows, in turn: the start form, the
// focus ring with the incubating egg, the break with guided breathing, or an
// egg waiting to hatch. The slot itself never moves.
import { motion } from 'motion/react';
import { Coffee, Egg as EggIcon, Pause, Play, Sparkles, Square, Wind } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Commands, DeepView, FociState, TaskView } from '../bridge';
import { Button, Ring, Segmented } from '../components/ui';
import { Egg } from '../deep/Egg';
import { clock } from '../design/format';
import { spring } from '../design/tokens';
import { blockProgress, blockRemaining } from '../state/useFoci';
import { onScape, play, scape, type Scape } from './sound';

const MODES = [
  { value: 25, label: '25', sub: 'Pomodoro' },
  { value: 50, label: '50', sub: 'Deep' },
  { value: 90, label: '90', sub: 'Flow' },
];

function Breathe({ live }: { live: boolean }) {
  const steps = ['Breathe in', 'Hold', 'Breathe out', 'Hold'];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!live) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % 4), 4000);
    return () => window.clearInterval(t);
  }, [live]);
  const scale = i === 0 || i === 1 ? 1 : 0.62;
  return (
    <motion.div className="breathe" animate={{ scale }} transition={{ duration: i % 2 === 0 ? 4 : 0.3, ease: 'easeInOut' }}>
      <span className="t-h2" style={{ scale: 1 / scale }}>{steps[i]}</span>
    </motion.div>
  );
}

export function SoundPicker() {
  const [s, setS] = useState<Scape>(scape());
  useEffect(() => onScape(setS), []);
  return (
    <Segmented<Scape>
      label="Soundscape"
      value={s}
      onChange={play}
      options={[{ value: 'off', label: 'Silent' }, { value: 'rain', label: 'Rain' }, { value: 'waves', label: 'Waves' }, { value: 'brown', label: 'Brown' }]}
    />
  );
}

export function Hero({ s, api, deep, now, live, tasks, onEnd, onHatch }: {
  s: FociState;
  api: Commands;
  deep: DeepView | undefined;
  now: number;
  live: boolean;
  tasks: TaskView[];
  onEnd: () => void;
  onHatch: () => void;
}) {
  const [intent, setIntent] = useState('');
  const [mins, setMins] = useState(50);
  const [task, setTask] = useState<number | null>(null);
  const [breathe, setBreathe] = useState(false);
  const session = s.session;
  const kind = deep?.unseen ? 'egg' : !session ? 'start' : session.block.kind === 'break' ? 'break' : 'focus';
  const left = blockRemaining(s, now) ?? 0;
  const prog = blockProgress(s, now);
  const open = tasks.filter((t) => !t.done).slice(0, 3);
  const start = () => void api.startSession(intent.trim() || open.find((t) => t.id === task)?.title || s.suggestedIntent || 'Focus', mins, task);
  const rareIn = deep ? Math.max(1, deep.pity - deep.sinceRare) : 10;
  const activeTask = tasks.find((t) => t.active);

  return (
    <section className={`surface ${kind === 'break' ? 'surface--break' : 'surface--hero'}`} aria-label="Focus">
      {/* Enter-only: a new state never waits on the old one's exit (which a hidden window would pause). */}
        <motion.div key={kind} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', ...spring.sheet }}>
          {kind === 'egg' && deep?.unseen && (
            <div className="hero">
              <span className="t-micro c-gold">Your egg is ready</span>
              <button type="button" className="btn--ghost" style={{ all: 'unset', cursor: 'pointer' }} onClick={onHatch} aria-label="Hatch your egg">
                <Egg progress={1} ready golden={deep.unseen.golden} live={live} size={96} />
              </button>
              <div className="t-h1">Tap to hatch</div>
              <div className="hero__sub">Your last dive paid off. Let's see who it brought.</div>
              <Button variant="gold" size="lg" block icon={<Sparkles size={18} />} onClick={onHatch}>Hatch</Button>
            </div>
          )}
          {kind === 'focus' && session && (
            <div className="hero">
              <Ring value={prog} size={208} stroke={10}>
                <div style={{ display: 'grid', justifyItems: 'center', gap: 6 }}>
                  <Egg progress={prog} live={live} size={58} />
                  <span className="hero__time">{clock(Math.abs(left))}</span>
                  <span className="hero__sub">{left < 0 ? 'overtime' : 'until it hatches'}</span>
                </div>
              </Ring>
              <div className="t-h2 ellipsis" style={{ maxWidth: '100%' }}>{session.intent}</div>
              <div className="hero__sub">{activeTask ? `Task · block ${activeTask.doneBlocks + 1} of ${activeTask.estBlocks} · ` : ''}{session.blocksDone} block{session.blocksDone === 1 ? '' : 's'} done</div>
              <div className="hero__actions">
                <Button icon={<Coffee size={16} />} variant={session.breakOffered ? 'ocean' : 'secondary'} onClick={() => void api.startBreak(null)}>Break</Button>
                <Button icon={<Square size={14} />} onClick={onEnd}>End</Button>
              </div>
              <SoundPicker />
            </div>
          )}
          {kind === 'break' && session && (
            <div className="hero">
              {breathe ? <Breathe live={live} /> : (
                <Ring value={prog} size={170} stroke={8} color="var(--ocean)">
                  <div style={{ display: 'grid', justifyItems: 'center', gap: 4 }}>
                    <Pause size={22} color="var(--ocean)" />
                    <span className="hero__time" style={{ fontSize: 38 }}>{clock(Math.abs(left))}</span>
                  </div>
                </Ring>
              )}
              <div className="t-h2">{breathe ? clock(Math.abs(left)) + ' of break left' : 'Break time'}</div>
              <div className="hero__sub">Look away from the screen. Your egg keeps warm.</div>
              <div className="hero__actions">
                <Button icon={<Wind size={16} />} pressed={breathe} onClick={() => setBreathe((b) => !b)}>{breathe ? 'Stop' : 'Breathe'}</Button>
                <Button variant="primary" icon={<Play size={16} />} onClick={() => void api.resumeWork(null)}>Back to work</Button>
              </div>
            </div>
          )}
          {kind === 'start' && (
            <div className="start" style={{ padding: 2 }}>
              <div className="spread">
                <span className="t-h1">Start a dive</span>
                <span className="chip2 chip2--violet"><EggIcon size={13} />Rare in {rareIn}</span>
              </div>
              <input className="input" aria-label="What are you focusing on?" placeholder={s.suggestedIntent ? `Again: ${s.suggestedIntent}` : 'What are you focusing on?'} value={intent}
                onChange={(e) => (setIntent(e.target.value), setTask(null))} onKeyDown={(e) => e.key === 'Enter' && start()} />
              {open.length > 0 && (
                <div className="start__tasks" aria-label="Your tasks">
                  {open.map((t) => (
                    <button key={t.id} type="button" className="chip2" aria-pressed={task === t.id} onClick={() => (setTask(task === t.id ? null : t.id), setIntent(''))}>
                      <span className="ellipsis" style={{ maxWidth: 150 }}>{t.title}</span>
                    </button>
                  ))}
                </div>
              )}
              <Segmented label="Session length" value={mins} onChange={setMins} options={MODES} />
              <div className="oddsline"><Sparkles size={14} color="var(--gold)" />Longer, cleaner dives hatch rarer creatures.</div>
              <Button variant="primary" size="lg" block icon={<Play size={18} fill="currentColor" />} onClick={start}>Start focus</Button>
            </div>
          )}
        </motion.div>
    </section>
  );
}
