// Home: the hero, what foci sees while you focus, and between blocks the quests.
import { motion } from 'motion/react';
import { Check, Egg as EggIcon, Gem } from 'lucide-react';
import { useState } from 'react';
import type { Commands, DeepView, FociState, TaskView } from '../bridge';
import { Bar, Burst, Button, item, list } from '../components/ui';
import { duration, plural } from '../design/format';
import { EggCard, Hero } from './Hero';
import { iconFor } from './icons';
import { Sees } from './Sees';

function Quests({ deep, api, onDeep }: { deep: DeepView; api: Commands; onDeep: (d: DeepView) => void }) {
  const [burst, setBurst] = useState(0);
  const claimedAll = deep.claimed.length >= 3;
  const claim = (slot: number) => void api.claimQuest(slot).then((d) => (onDeep(d), setBurst((b) => b + 1))).catch(() => undefined);
  return (
    <section className="surface" aria-label="Daily quests">
      <Burst fire={burst} />
      <div className="spread" style={{ marginBottom: 6 }}>
        <span className="t-h2">Daily quests</span>
        <span className={`chip2 ${claimedAll ? 'chip2--gold' : ''}`} title="Claim all three for a golden egg"><EggIcon size={13} />{claimedAll ? 'Golden egg earned' : `${deep.claimed.length}/3 · golden egg`}</span>
      </div>
      <motion.div variants={list} initial="hidden" animate="show">
        {deep.quests.map((q) => {
          const Icon = iconFor(q.icon);
          const done = q.progress >= q.target;
          const got = deep.claimed.includes(q.slot);
          return (
            <motion.div key={q.slot} className="quest" variants={item}>
              <span className="quest__icon" data-done={got || undefined}>{got ? <Check size={18} strokeWidth={2.6} /> : <Icon size={18} />}</span>
              <div className="quest__body">
                <div className="spread">
                  <span className="t-body ellipsis" style={{ color: got ? 'var(--ink-3)' : undefined }}>{q.title}</span>
                  <span className="t-label t-num">{Math.min(q.progress, q.target)}/{q.target}</span>
                </div>
                <Bar value={q.progress / q.target} tone="gold" thin label={q.title} />
              </div>
              {done && !got ? (
                <Button size="sm" variant="gold" onClick={() => claim(q.slot)}>Claim</Button>
              ) : (
                <span className="chip2" title={plural(q.pearls, 'pearl')} style={{ opacity: got ? 0.45 : 1 }}><Gem size={12} color="var(--teal)" />{q.pearls}</span>
              )}
            </motion.div>
          );
        })}
      </motion.div>
    </section>
  );
}

function Today({ s }: { s: FociState }) {
  const goal = s.today.targetMinutes * 60_000;
  const v = goal ? s.today.focusedMs / goal : 0;
  // What is left counts from the whole minutes shown above it.
  const left = s.today.targetMinutes - Math.floor(s.today.focusedMs / 60_000);
  return (
    <section className="surface" aria-label="Today">
      <div className="spread" style={{ marginBottom: 10 }}>
        <span className="t-h2">Today</span>
        <span className="t-label t-num">{duration(s.today.focusedMs)} of {duration(goal)}</span>
      </div>
      <Bar value={v} label="Daily goal" />
      <div className="t-label" style={{ marginTop: 8 }}>{v >= 1 ? 'Goal reached. Anything more is a bonus dive.' : `${duration(left * 60_000)} to your goal`}{s.today.sessions > 0 && ` · ${plural(s.today.sessions, 'session')}`}</div>
    </section>
  );
}

export function Home(p: { s: FociState; api: Commands; deep: DeepView | undefined; now: number; live: boolean; tasks: TaskView[]; onEnd: () => void; onHatch: () => void; onDeep: (d: DeepView) => void }) {
  const working = p.s.session?.block.kind === 'work';
  return (
    <>
      {p.deep?.unseen && !working && <EggCard golden={p.deep.unseen.golden} live={p.live} onHatch={p.onHatch} />}
      <Hero {...p} />
      {working && <Sees s={p.s} api={p.api} live={p.live} />}
      {p.deep && !working && <Quests deep={p.deep} api={p.api} onDeep={p.onDeep} />}
      <Today s={p.s} />
    </>
  );
}
