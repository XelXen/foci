// After a session ends: what it was worth, and one tap for how it felt.
import { motion } from 'motion/react';
import type { Commands, SessionRecap } from '../bridge';
import { Button } from '../components/ui';
import { duration } from '../design/format';
import { MOODS } from './Stats';

export function Reflect({ recap, api, onClose }: { recap: SessionRecap; api: Commands; onClose: () => void }) {
  const q = Math.round(Math.min(1, Math.max(0, 1 - recap.meanD / 0.5)) * 100);
  const rate = (m: number) => void api.setMood(null, m).finally(onClose);
  return (
    <div className="vstack" style={{ gap: 16, textAlign: 'center' }}>
      <div>
        <div className="t-micro">Dive complete</div>
        <div className="t-h1 ellipsis" style={{ marginTop: 6 }}>{recap.intent}</div>
      </div>
      <div className="grid3">
        <div className="stat"><span className="stat__v">{duration(recap.focusedMs)}</span><span className="stat__k">Focused</span></div>
        <div className="stat"><span className="stat__v">{q}%</span><span className="stat__k">Clear water</span></div>
        <div className="stat"><span className="stat__v">{recap.blocks}</span><span className="stat__k">Blocks</span></div>
      </div>
      <div className="t-h2">How did it feel?</div>
      <div className="grid2" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {MOODS.map(({ v, icon: I, label }) => (
          <motion.button key={v} type="button" className="btn" style={{ height: 64, flexDirection: 'column', gap: 6 }} whileTap={{ scale: 0.94 }} onClick={() => rate(v)}>
            <I size={22} />
            <span style={{ fontSize: 12 }}>{label}</span>
          </motion.button>
        ))}
      </div>
      <Button variant="ghost" onClick={onClose}>Skip</Button>
    </div>
  );
}
