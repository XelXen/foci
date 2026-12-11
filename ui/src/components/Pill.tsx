// The glass capsule revealed by pushing against the right edge. It sits
// right-aligned inside a wider transparent window; only the capsule is
// hit-testable (Rust toggles click-through from the cursor position).
import { motion, AnimatePresence } from 'motion/react';
import type { FociState, Notice } from '../bridge';
import { stateColor, restColor } from '../design/color';
import { minutesLeft, duration, clamp01 } from '../design/format';
import { spring } from '../design/tokens';
import { blockProgress, blockRemaining } from '../state/useFoci';
import { Ticks } from './Ticks';
import './Pill.css';

export type PillVariant = 'timer' | 'goal' | 'alarm' | 'task';

export function pillVariant(s: FociState): PillVariant {
  if (s.pinned) return s.pinned.kind;
  return s.session ? 'timer' : 'goal';
}

function Face({ s, now }: { s: FociState; now: number }) {
  const v = pillVariant(s);
  if (v === 'timer' && s.session) {
    const left = blockRemaining(s, now) ?? 0;
    const onBreak = s.session.block.kind === 'break';
    const over = left < 0;
    return (
      <>
        <span className="pill__num mono">{over ? '+' + minutesLeft(-left) : minutesLeft(left)}</span>
        <span className="pill__unit">{onBreak ? 'break' : over ? 'over' : 'min'}</span>
        <Ticks vertical value={1 - blockProgress(s, now)} count={22} length={12} label="block remaining" />
      </>
    );
  }
  if (v === 'alarm') {
    const next = s.alarms[0];
    return (
      <>
        <span className="pill__num mono">{next ? minutesLeft(next.at - now) : '–'}</span>
        <span className="pill__unit">{next ? 'min' : 'alarm'}</span>
        <span className="pill__glyph" aria-hidden>◔</span>
      </>
    );
  }
  if (v === 'task' && s.pinned?.kind === 'task') {
    const { done, steps } = s.pinned;
    return (
      <>
        <span className="pill__num mono">{done}</span>
        <span className="pill__unit">of {steps}</span>
        <Ticks vertical value={steps ? done / steps : 0} count={Math.max(1, Math.min(22, steps))} length={12} label="task steps" />
      </>
    );
  }
  const goal = clamp01(s.today.focusedMs / (s.today.targetMinutes * 60_000));
  return (
    <>
      <span className="pill__num mono">{Math.round(goal * 100)}<small>%</small></span>
      <span className="pill__unit">goal</span>
      <Ticks vertical value={goal} count={22} length={12} label={`today ${duration(s.today.focusedMs)} focused`} />
    </>
  );
}

export function Pill({ s, now, visible, near, notice, onOpen }: {
  s: FociState;
  now: number;
  visible: boolean;
  near: boolean;
  notice?: Notice;
  onOpen: () => void;
}) {
  const d = s.glow.d ?? 0;
  const color = s.glow.phase === 'break' || s.glow.phase === 'idle' ? restColor : stateColor(d);
  const pinned = !!s.pinned;
  return (
    <div className="pill-stage">
      <AnimatePresence>
        {visible && notice && (
          <motion.div
            key={notice.text}
            className="pill__notice glass"
            role="status"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 12 }}
            transition={{ type: 'spring', ...spring.default }}
          >
            {notice.text}
          </motion.div>
        )}
      </AnimatePresence>
      <motion.button
        className="pill glass"
        aria-label="Open foci"
        onClick={onOpen}
        style={{ ['--halo' as string]: color }}
        data-pinned={pinned || undefined}
        initial={{ x: 64, opacity: 0 }}
        animate={visible ? { x: 0, opacity: pinned && !near ? 0.55 : 1 } : { x: 64, opacity: 0 }}
        transition={{ type: 'spring', ...spring.reveal }}
      >
        <span className="pill__dot" />
        <Face s={s} now={now} />
      </motion.button>
    </div>
  );
}
