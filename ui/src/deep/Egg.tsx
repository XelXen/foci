// The egg incubating during a block: it warms with progress, cracks near the
// end and wobbles when it is ready. Golden eggs shine.
import { motion } from 'motion/react';
import { useReducedMotion } from '../design/useReducedMotion';

export function Egg({ progress, size = 92, golden = false, ready = false, live: on = true }: { progress: number; size?: number; golden?: boolean; ready?: boolean; live?: boolean }) {
  const still = useReducedMotion();
  const live = on && !still;
  const p = Math.min(1, Math.max(0, progress));
  const base = golden ? ['#fff3c4', '#ffc53d', '#c98a00'] : ['#f4fbff', '#bfe3f2', '#6fa6c4'];
  const glow = golden ? 'rgba(255,197,61,' : 'rgba(120,220,255,';
  const cracks = ready ? 3 : p > 0.92 ? 2 : p > 0.75 ? 1 : 0;
  return (
    <motion.div
      style={{ width: size, height: size * 1.2, position: 'relative' }}
      animate={live && (ready || p > 0.9) ? { rotate: [0, -6, 6, -4, 4, 0] } : { rotate: 0 }}
      transition={live && (ready || p > 0.9) ? { duration: 0.9, repeat: ready ? Infinity : 0, repeatDelay: 1.4 } : { duration: 0.2 }}
    >
      <div style={{ position: 'absolute', inset: '-30%', borderRadius: '50%', background: `radial-gradient(closest-side, ${glow}${0.12 + p * 0.38}), transparent)` }} />
      <svg viewBox="0 0 100 120" width={size} height={size * 1.2} style={{ position: 'relative', overflow: 'visible' }} aria-hidden>
        <defs>
          <radialGradient id={`egg-${golden ? 'g' : 'n'}`} cx="38%" cy="32%" r="75%">
            <stop offset="0" stopColor={base[0]} />
            <stop offset="0.55" stopColor={base[1]} />
            <stop offset="1" stopColor={base[2]} />
          </radialGradient>
        </defs>
        <path d="M50 4 C78 4 94 52 94 76 C94 102 74 116 50 116 C26 116 6 102 6 76 C6 52 22 4 50 4Z" fill={`url(#egg-${golden ? 'g' : 'n'})`} />
        <g fill={golden ? 'rgba(255,255,255,0.45)' : 'rgba(77,163,255,0.35)'}>
          <circle cx="30" cy="60" r="7" /><circle cx="66" cy="44" r="5" /><circle cx="62" cy="88" r="8" /><circle cx="36" cy="96" r="4" />
        </g>
        <ellipse cx="34" cy="30" rx="9" ry="14" fill="rgba(255,255,255,0.55)" transform="rotate(-20 34 30)" />
        <g stroke="rgba(20,40,60,0.55)" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          {cracks >= 1 && <path d="M28 52 L38 60 L33 68 L44 74" />}
          {cracks >= 2 && <path d="M70 58 L62 66 L70 72 L60 82" />}
          {cracks >= 3 && <path d="M44 22 L50 30 L45 36" />}
        </g>
      </svg>
    </motion.div>
  );
}
