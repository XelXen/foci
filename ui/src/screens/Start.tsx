// The start of a dive: what you are working on, how foci reads that, and for how long.
import { Circle, Egg as EggIcon, History, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Commands, DeepView, FociState, GoalView, TaskView } from '../bridge';
import { Button } from '../components/ui';

const PRESETS = [
  { value: 25, sub: 'Short' },
  { value: 50, sub: 'Deep' },
  { value: 90, sub: 'Long' },
];
const [LEAST, MOST] = [5, 180];

const list = (words: string[], word: 'and' | 'or') => words.slice(0, 2).join(words.some((w) => w.includes(' and ')) ? ', ' : ` ${word} `);

export function meaning(g: GoalView): string {
  const kinds = list(g.kinds.map((k) => k.toLowerCase()), 'and');
  const about = list(g.about.map((w) => `“${w}”`), 'or');
  if (kinds && about) return `Reads as ${kinds}. Pages on ${about} count too.`;
  if (kinds) return `Reads as ${kinds}.`;
  if (about) return `Pages on ${about} count, and so does any work app.`;
  return 'Any work app counts for this one.';
}

/** One line that shows what the goal means to foci. Its place is always there. */
export function GoalLine({ text, api }: { text: string; api: Commands }) {
  const [goal, setGoal] = useState<GoalView | null>(null);
  useEffect(() => {
    if (!text.trim()) return;
    const t = window.setTimeout(() => void api.readGoal(text).then(setGoal).catch(() => undefined), 150);
    return () => window.clearTimeout(t);
  }, [text, api]);
  const line = !text.trim() ? 'Your goal decides what counts as work.' : goal ? meaning(goal) : '';
  return <p className="goalline ellipsis" aria-live="polite" title={line}>{line}</p>;
}

/** Three usual lengths and one of your own. */
export function Length({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const own = !PRESETS.some((p) => p.value === value);
  const [draft, setDraft] = useState(own ? String(value) : '');
  const type = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 3);
    setDraft(digits);
    if (Number(digits) >= LEAST) onChange(Math.min(MOST, Number(digits)));
  };
  return (
    <div className="seg" role="group" aria-label="Session length">
      {PRESETS.map((p) => (
        <button key={p.value} type="button" className="seg__opt" aria-pressed={value === p.value} onClick={() => (onChange(p.value), setDraft(''))}>
          {value === p.value && <span className="seg__pill" />}
          <span className="seg__txt">{p.value}</span>
          <span className="seg__sub">{p.sub}</span>
        </button>
      ))}
      <label className="seg__opt" data-on={own || undefined}>
        {own && <span className="seg__pill" />}
        <input className="seg__own seg__txt" inputMode="numeric" aria-label="Your own length in minutes" placeholder="···" value={draft}
          onChange={(e) => type(e.target.value)} onBlur={() => setDraft(own ? String(value) : '')} />
        <span className="seg__sub">Your own</span>
      </label>
    </div>
  );
}

export function Start({ s, api, deep, tasks, live }: { s: FociState; api: Commands; deep: DeepView | undefined; tasks: TaskView[]; live: boolean }) {
  const [goal, setGoal] = useState('');
  const [task, setTask] = useState<number | null>(null);
  const [mins, setMins] = useState(s.workMinutes);
  const field = useRef<HTMLInputElement>(null);
  // Open the panel, type, press Enter.
  useEffect(() => {
    if (live) field.current?.focus({ preventScroll: true });
  }, [live]);
  const open = tasks.filter((t) => !t.done).slice(0, 3);
  const again = s.recentGoals.filter((g) => !open.some((t) => t.title === g)).slice(0, 5 - open.length);
  const start = () => void api.startSession(goal.trim(), mins, task);
  const pick = (title: string, id: number | null) => (setGoal(title), setTask(id), field.current?.focus());
  return (
    <div className="start">
      <div className="spread">
        <span className="t-h1">Start a dive</span>
        {deep && <span className="chip2 chip2--violet" title="A rare creature hatches by then at the latest"><EggIcon size={13} />Rare in {Math.max(1, deep.pity - deep.sinceRare)}</span>}
      </div>
      <div>
        <input ref={field} className="input" aria-label="What are you focusing on?" placeholder="What are you focusing on?" value={goal}
          onChange={(e) => (setGoal(e.target.value), setTask(null))} onKeyDown={(e) => e.key === 'Enter' && start()} />
        <GoalLine text={goal} api={api} />
      </div>
      {open.length + again.length > 0 && (
        <div className="start__picks" role="group" aria-label="Your tasks and last goals">
          {open.map((t) => (
            <button key={t.id} type="button" className="chip2" aria-pressed={task === t.id} onClick={() => pick(t.title, t.id)}><Circle size={11} /><span className="ellipsis">{t.title}</span></button>
          ))}
          {again.map((g) => (
            <button key={g} type="button" className="chip2" aria-pressed={task === null && goal === g} onClick={() => pick(g, null)}><History size={12} /><span className="ellipsis">{g}</span></button>
          ))}
        </div>
      )}
      <Length value={mins} onChange={setMins} />
      <Button variant="primary" size="lg" block icon={<Play size={18} fill="currentColor" />} onClick={start}>Start focus</Button>
    </div>
  );
}
