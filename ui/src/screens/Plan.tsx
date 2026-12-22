// Plan: tell foci, tasks, the inbox for stray thoughts, and reminders.
import { AnimatePresence, motion } from 'motion/react';
import { AlarmClock, Check, Inbox as InboxIcon, ListPlus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Commands, FociState, TaskView, ThoughtView } from '../bridge';
import { Button } from '../components/ui';
import { duration, minutesLeft, timeOfDay } from '../design/format';
import { Ask } from '../widgets/Ask';
import { Tasks } from './Tasks';

function Inbox({ api, onTasks, stamp }: { api: Commands; onTasks: (t: TaskView[]) => void; stamp: number }) {
  const [items, setItems] = useState<ThoughtView[]>([]);
  const [text, setText] = useState('');
  useEffect(() => void api.listThoughts().then(setItems), [api, stamp]);
  const park = () => text.trim() && void api.parkThought(text).then((t) => (setItems(t), setText('')));
  const promote = (t: ThoughtView) => void api.addTask(t.text, 1).then(onTasks).then(() => api.deleteThought(t.id)).then(setItems);
  return (
    <section className="surface" aria-label="Inbox">
      <div className="spread" style={{ marginBottom: 12 }}>
        <span className="t-h2">Inbox</span>
        <span className="t-label">Park it, stay in the flow</span>
      </div>
      <div className="inputwrap">
        <InboxIcon size={16} />
        <input className="input input--sm" aria-label="Park a thought" placeholder="A thought for later…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && park()} />
      </div>
      <div className="rows" style={{ marginTop: 4 }}>
        <AnimatePresence initial={false}>
          {items.slice(0, 12).map((t) => (
            <motion.div key={t.id} className="row2" layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }}>
              <span className="t-body grow ellipsis">{t.text}</span>
              <Button size="sm" variant="ghost" icon={<ListPlus size={15} />} label="Make it a task" onClick={() => promote(t)} />
              <Button size="sm" variant="ghost" icon={<Check size={15} />} label={`Done: ${t.text}`} onClick={() => void api.deleteThought(t.id).then(setItems)} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </section>
  );
}

function Reminders({ s, api, now }: { s: FociState; api: Commands; now: number }) {
  const [label, setLabel] = useState('');
  const [mins, setMins] = useState('15');
  const add = () => {
    const m = Number(mins);
    if (!Number.isFinite(m) || m <= 0) return;
    void api.addAlarm(label.trim() || `Reminder (${m} min)`, null, m).then(() => setLabel(''));
  };
  return (
    <section className="surface" aria-label="Reminders">
      <div className="spread" style={{ marginBottom: 12 }}>
        <span className="t-h2">Reminders</span>
      </div>
      <div className="hstack">
        <input className="input input--sm grow" aria-label="Reminder" placeholder="Remind me to…" value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <input className="input input--sm t-num" style={{ width: 54, textAlign: 'center', padding: 0 }} aria-label="Minutes from now" inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value.replace(/[^\d.]/g, ''))} />
        <span className="t-label">min</span>
        <Button size="sm" variant="primary" icon={<Plus size={15} />} label="Add reminder" onClick={add} />
      </div>
      <div className="rows" style={{ marginTop: 4 }}>
        {s.alarms.map((a) => (
          <div key={a.id} className="row2">
            <span className="row2__icon"><AlarmClock size={16} /></span>
            <div className="grow">
              <div className="t-body ellipsis">{a.label}</div>
              <div className="t-label t-num">{timeOfDay(a.at)} · in {a.at - now < 3_600_000 ? `${minutesLeft(a.at - now)} min` : duration(a.at - now)}</div>
            </div>
            <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} label={`Delete ${a.label}`} onClick={() => void api.deleteAlarm(a.id)} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function Plan({ s, api, now, tasks, setTasks, onStart }: { s: FociState; api: Commands; now: number; tasks: TaskView[]; setTasks: (t: TaskView[]) => void; onStart: (t: TaskView) => void }) {
  const [stamp, setStamp] = useState(0);
  return (
    <>
      <Ask api={api} onActed={() => (setStamp((n) => n + 1), void api.tasks().then(setTasks))} />
      <Tasks api={api} tasks={tasks} set={setTasks} busy={!!s.session} onStart={onStart} />
      <Inbox api={api} onTasks={setTasks} stamp={stamp} />
      <Reminders s={s} api={api} now={now} />
    </>
  );
}
