// A finished dive: how deep it went, what it came to, what pulled you away, and one
// tap for how it felt. The same view opens from the log in Stats.
import { motion } from 'motion/react';
import { Frown, Laugh, Meh, Smile } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Commands, DiveView, PullView, SessionRecap } from '../bridge';
import { DiveChart } from '../components/Dive';
import { Button } from '../components/ui';
import { duration, longDate } from '../design/format';

export const MOODS = [
  { v: 1, icon: Frown, label: 'Rough' },
  { v: 2, icon: Meh, label: 'Okay' },
  { v: 3, icon: Smile, label: 'Good' },
  { v: 4, icon: Laugh, label: 'Great' },
];

function Tile({ v, k }: { v: string; k: string }) {
  return <div className="stat"><span className="stat__v">{v}</span><span className="stat__k">{k}</span></div>;
}

function Pulls({ pulls, driftMs }: { pulls: PullView[]; driftMs: number }) {
  if (pulls.length === 0) return <p className="t-sub">{driftMs < 60_000 ? 'Nothing pulled you away.' : `You drifted for ${duration(driftMs)} in all.`}</p>;
  return (
    <div className="pulls" aria-label="What pulled you away">
      <span className="t-label">Pulled away by</span>
      {pulls.map((p) => <span key={p.name} className="chip2">{p.name}<span className="ink-2 t-num">{duration(Math.max(60_000, p.ms))}</span></span>)}
    </div>
  );
}

function Dive({ d, title, children }: { d: Pick<DiveView, 'intent' | 'startedAt' | 'endedAt' | 'focusedMs' | 'driftMs' | 'depth' | 'deepMs'>; title: string; children: ReactNode }) {
  return (
    <div className="vstack reflect">
      <div>
        <div className="t-micro">{title}</div>
        <div className="t-h1" title={d.intent}>{d.intent || 'Focus'}</div>
      </div>
      {d.depth.length > 1 && <DiveChart {...d} />}
      <div className="grid3">
        <Tile v={duration(d.focusedMs)} k="Focused" />
        <Tile v={duration(d.deepMs)} k="Deep" />
        <Tile v={duration(d.driftMs)} k="Drifting" />
      </div>
      {children}
    </div>
  );
}

function Feel({ mood, onRate }: { mood: number | null; onRate: (m: number) => void }) {
  return (
    <div className="grid4" role="group" aria-label="How did it feel?">
      {MOODS.map(({ v, icon: I, label }) => (
        <motion.button key={v} type="button" className="btn feel" aria-pressed={mood === v} whileTap={{ scale: 0.94 }} onClick={() => onRate(v)}>
          <I size={22} />
          <span>{label}</span>
        </motion.button>
      ))}
    </div>
  );
}

export function Reflect({ recap, api, onClose }: { recap: SessionRecap; api: Commands; onClose: () => void }) {
  const rate = (m: number) => void (recap.id === null ? Promise.resolve() : api.setMood(recap.id, m)).finally(onClose);
  return (
    <Dive d={recap} title="Dive complete">
      <Pulls pulls={recap.pulls} driftMs={recap.driftMs} />
      {recap.awayMs >= 60_000 && <p className="t-sub">You were away for {duration(recap.awayMs)}, which doesn't count.</p>}
      <div className="t-h2">How did it feel?</div>
      <Feel mood={null} onRate={rate} />
      <Button variant="ghost" onClick={onClose}>Skip</Button>
    </Dive>
  );
}

/** A dive from the log. */
export function LoggedDive({ dive, onRate }: { dive: DiveView; onRate: (m: number) => void }) {
  return (
    <Dive d={dive} title={longDate(dive.startedAt)}>
      {dive.summary && <p className="t-sub">{dive.summary}</p>}
      <Feel mood={dive.mood} onRate={onRate} />
    </Dive>
  );
}
