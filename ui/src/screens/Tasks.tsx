// Tasks: estimate in blocks, drag to reorder, start a dive on one, check it off.
import { AnimatePresence, Reorder, motion, useDragControls } from 'motion/react';
import { Check, GripVertical, Minus, Play, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Commands, TaskView } from '../bridge';
import { Burst, Button } from '../components/ui';
import { plural } from '../design/format';
import { spring } from '../design/tokens';

function Row({ t, api, busy, set, onStart }: { t: TaskView; api: Commands; busy: boolean; set: (x: TaskView[]) => void; onStart: (t: TaskView) => void }) {
  const drag = useDragControls();
  const [pop, setPop] = useState(0);
  const toggle = () => {
    if (!t.done) setPop((n) => n + 1);
    void api.completeTask(t.id, !t.done).then(set);
  };
  return (
    <Reorder.Item value={t} dragListener={false} dragControls={drag} className="task" data-done={t.done || undefined}
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ type: 'spring', ...spring.smooth }}
      style={{ position: 'relative' }}>
      {!t.done && <span className="grip" onPointerDown={(e) => drag.start(e)} aria-hidden><GripVertical size={16} /></span>}
      <span style={{ position: 'relative' }}>
        <Burst fire={pop} count={12} spread={40} />
        <motion.button type="button" className="check" role="checkbox" aria-checked={t.done} aria-label={`Done: ${t.title}`} onClick={toggle} whileTap={{ scale: 0.85 }}>
          {t.done && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', ...spring.bouncy }}><Check size={15} strokeWidth={3} /></motion.span>}
        </motion.button>
      </span>
      <div className="task__title">
        <div className="t-body ellipsis">{t.title}</div>
        <div className="hstack" style={{ gap: 6, marginTop: 3 }}>
          <span className="pips" aria-label={`${t.doneBlocks} of ${t.estBlocks} blocks`}>
            {Array.from({ length: Math.max(t.estBlocks, t.doneBlocks) }, (_, i) => <i key={i} data-on={i < t.doneBlocks || undefined} />)}
          </span>
          {t.active && <span className="t-label c-green">Diving now</span>}
        </div>
      </div>
      {!t.done && <Button size="sm" variant="ghost" icon={<Play size={14} />} label={`Focus on ${t.title}`} disabled={busy} onClick={() => onStart(t)} />}
      <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} label={`Delete ${t.title}`} onClick={() => void api.deleteTask(t.id).then(set)} />
    </Reorder.Item>
  );
}

export function Tasks({ api, tasks, set, busy, onStart }: { api: Commands; tasks: TaskView[]; set: (t: TaskView[]) => void; busy: boolean; onStart: (t: TaskView) => void }) {
  const [title, setTitle] = useState('');
  const [est, setEst] = useState(1);
  const [showDone, setShowDone] = useState(false);
  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done);
  const add = () => {
    if (!title.trim()) return;
    void api.addTask(title, est).then((x) => (set(x), setTitle(''), setEst(1)));
  };
  return (
    <section className="surface" aria-label="Tasks">
      <div className="spread" style={{ marginBottom: 12 }}>
        <span className="t-h2">Tasks</span>
        <span className="t-label t-num">{plural(open.reduce((n, t) => n + Math.max(0, t.estBlocks - t.doneBlocks), 0), 'block')} left</span>
      </div>
      <div className="hstack">
        <input className="input input--sm grow" aria-label="New task" placeholder="Add a task…" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <span className="stepper" aria-label="Estimated blocks">
          <button type="button" aria-label="Fewer blocks" onClick={() => setEst((n) => Math.max(1, n - 1))}><Minus size={13} /></button>
          <span className="t-label t-num ink-1" style={{ minWidth: 26, textAlign: 'center' }} title={plural(est, 'block')}>{est}×</span>
          <button type="button" aria-label="More blocks" onClick={() => setEst((n) => Math.min(12, n + 1))}><Plus size={13} /></button>
        </span>
        <Button variant="primary" size="sm" icon={<Plus size={15} />} label="Add task" disabled={!title.trim()} onClick={add} />
      </div>
      {open.length === 0 && done.length === 0 && <p className="t-label" style={{ margin: '12px 0 0' }}>Break work into blocks. Each block you finish on a task moves it forward.</p>}
      <Reorder.Group axis="y" values={open} onReorder={(o) => (set([...o, ...done]), void api.reorderTasks(o.map((t) => t.id)))} style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
        <AnimatePresence initial={false}>
          {open.map((t) => <Row key={t.id} t={t} api={api} busy={busy} set={set} onStart={onStart} />)}
        </AnimatePresence>
      </Reorder.Group>
      {done.length > 0 && (
        <>
          <button type="button" className="chip2" style={{ marginTop: 10 }} onClick={() => setShowDone((v) => !v)}>{showDone ? 'Hide' : 'Show'} done ({done.length})</button>
          {showDone && (
            <Reorder.Group axis="y" values={done} onReorder={() => undefined} style={{ listStyle: 'none', margin: '4px 0 0', padding: 0 }}>
              {done.map((t) => <Row key={t.id} t={t} api={api} busy={busy} set={set} onStart={onStart} />)}
            </Reorder.Group>
          )}
        </>
      )}
    </section>
  );
}
