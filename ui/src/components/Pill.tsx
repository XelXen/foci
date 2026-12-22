// The glass capsule revealed by pushing against the right edge. It sits
// right-aligned inside a wider transparent window; only the capsule and a message
// beside it take clicks (Rust toggles click-through from the cursor position).
import { motion, AnimatePresence } from 'motion/react';
import { AlarmClock } from 'lucide-react';
import { driftOf, isResting, type FociState } from '../bridge';
import { stateColor, restColor } from '../design/color';
import { minutesLeft, duration, clamp01 } from '../design/format';
import { blockProgress, blockRemaining, reminderSoon } from '../state/useFoci';
import { Message, type Say } from './Message';
import { Ticks } from './Ticks';
import './Pill.css';

/** In the edge: a thin, tall sliver of light, like the glow it came from. */
const SUNK = { x: 12, scaleX: 0.1, scaleY: 1.35, opacity: 0 };
/** Out: springy, a touch of overshoot so it feels poured rather than slid. */
const RISE = {
  default: { type: 'spring' as const, stiffness: 340, damping: 19, mass: 0.8 },
  opacity: { duration: 0.1 },
};
/** Back in: accelerates into the edge, stretching along it; it fades only
 *  while the glow is already taking over at the same size (Glow.css). */
const SINK = {
  // Thin first (into a line like the glow's rim), drift onto the edge, stretch along it.
  scaleX: { duration: 0.22, ease: [0.3, 0, 0.25, 1] as const },
  x: { duration: 0.26, ease: [0.45, 0, 0.6, 1] as const },
  scaleY: { duration: 0.3, ease: [0.3, 0, 0.25, 1] as const },
  opacity: { duration: 0.14, delay: 0.15, ease: 'easeIn' as const },
};

/** The session's clock; without one a reminder that is near, else today's goal. */
function Face({ s, now }: { s: FociState; now: number }) {
  if (s.session) {
    const left = blockRemaining(s, now) ?? 0;
    const onBreak = s.session.block.kind === 'break';
    const over = left < 0;
    return (
      <>
        <span className="pill__num mono">{over ? '+' + minutesLeft(-left) : minutesLeft(left)}</span>
        <span className="pill__unit">{onBreak ? 'break' : over ? 'over' : 'min'}</span>
        <Ticks value={1 - blockProgress(s, now)} label="block remaining" />
      </>
    );
  }
  const soon = reminderSoon(s, now);
  if (soon) {
    return (
      <>
        <span className="pill__num mono">{minutesLeft(soon.at - now)}</span>
        <span className="pill__unit">min</span>
        <AlarmClock className="pill__glyph" size={18} strokeWidth={1.75} aria-label={`until ${soon.label}`} />
      </>
    );
  }
  const goal = clamp01(s.today.focusedMs / (s.today.targetMinutes * 60_000));
  return (
    <>
      <span className="pill__num mono">{Math.round(goal * 100)}<small>%</small></span>
      <span className="pill__unit">goal</span>
      <Ticks value={goal} label={`today ${duration(s.today.focusedMs)} focused`} />
    </>
  );
}

export function Pill({ s, now, visible, near, say, onOpen }: {
  s: FociState;
  now: number;
  visible: boolean;
  near: boolean;
  say?: Say;
  onOpen: () => void;
}) {
  const color = isResting(s.glow) ? restColor : stateColor(driftOf(s.glow));
  const pinned = s.pinned;
  return (
    <div className="pill-stage">
      <AnimatePresence>
        {visible && say && <Message key={`${say.notice.kind} ${say.notice.text}`} {...say} />}
      </AnimatePresence>
      <motion.button
        className="pill glass"
        aria-label="Open foci"
        onClick={onOpen}
        style={{ ['--halo' as string]: color, originX: 1 }}
        data-pinned={pinned || undefined}
        initial={SUNK}
        animate={visible ? { x: 0, scaleX: 1, scaleY: 1, opacity: pinned && !near && !say ? 0.55 : 1 } : SUNK}
        transition={visible ? RISE : SINK}
      >
        {/* The glow's light, carried into the pill: it fills the capsule as it
            leaves the edge and drains as the glass settles; floods back as it
            sinks in, so the glow window can spill it along the edge. */}
        <motion.span
          className="pill__liquid"
          aria-hidden
          initial={{ opacity: 1 }}
          animate={{ opacity: visible ? 0 : 1 }}
          transition={visible ? { duration: 0.42, delay: 0.14, ease: 'easeOut' } : { duration: 0.12, ease: 'easeIn' }}
        />
        <span className="pill__dot" />
        <Face s={s} now={now} />
      </motion.button>
    </div>
  );
}
