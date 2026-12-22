// What foci has to say, beside the pill: a block that ended, a question about time
// away, a reminder. The usual answers are one tap, and saying nothing is fine too.
import { motion } from 'motion/react';
import type { Commands, Notice } from '../bridge';
import { spring } from '../design/tokens';

export interface Say {
  notice: Notice;
  api: Commands;
  /** While the cursor is on it, it stays. */
  hold: () => void;
  release: () => void;
  /** Answered: it goes, and so does the pill. */
  done: () => void;
}

/** The answers to each kind of message; the first is the usual one. */
function answers(n: Notice, api: Commands): [label: string, act: () => Promise<unknown>][] {
  switch (n.kind) {
    case 'blockEnded': return [['Break', () => api.startBreak(null)], ['+10 min', () => api.extendBlock(10)]];
    case 'breakEnded': return [['5 more min', () => api.startBreak(5)]];
    case 'cameBack': return [['It was work', () => api.answerAway(true)], ['No', () => api.answerAway(false)]];
    case 'backOnBreak': return [['Start now', () => api.resumeWork(null)]];
    case 'endedMeanwhile': return [['See the dive', () => api.showSurface('panel')]];
    case 'reminder': return [['OK', () => Promise.resolve()], ['In 10 min', () => api.addAlarm(n.text, null, 10)]];
    case 'trouble': return [];
  }
}

export function Message({ notice, api, hold, release, done }: Say) {
  const all = answers(notice, api);
  return (
    <motion.div className="message glass" role="status" data-kind={notice.kind} onPointerEnter={hold} onPointerLeave={release}
      initial={{ opacity: 0, x: 26, scale: 0.94 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 18, scale: 0.97 }}
      transition={{ type: 'spring', ...spring.default }} style={{ originX: 1 }}>
      <div className="message__title">{notice.title}</div>
      <div className="message__text">{notice.text}</div>
      {all.length > 0 && (
        <div className="message__acts">
          {all.map(([label, act], i) => (
            <button key={label} type="button" data-first={i === 0 || undefined} onClick={() => void act().finally(done)}>{label}</button>
          ))}
        </div>
      )}
    </motion.div>
  );
}
