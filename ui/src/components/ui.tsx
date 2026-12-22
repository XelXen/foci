// The controls everything in the panel is built from, so spacing, motion and feedback
// are the same everywhere.
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useId, type ReactNode } from 'react';
import { spring } from '../design/tokens';

type BtnProps = {
  children?: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'gold' | 'ocean' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
  label?: string;
  title?: string;
  pressed?: boolean;
  className?: string;
};

export function Button({ children, onClick, variant = 'secondary', size = 'md', block, icon, disabled, label, title, pressed, className = '' }: BtnProps) {
  const cls = ['btn', variant !== 'secondary' && `btn--${variant}`, size !== 'md' && `btn--${size}`, block && 'btn--block', !children && icon && 'btn--icon', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={cls} onClick={onClick} disabled={disabled} aria-label={label} title={title ?? label} aria-pressed={pressed}>
      {icon}
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label, small }: {
  value: T;
  options: { value: T; label: string; sub?: string }[];
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
}) {
  const id = useId();
  return (
    <div className={`seg ${small ? 'seg--sm' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className="seg__opt" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.value === value && <motion.span layoutId={`seg-${id}`} className="seg__pill" transition={{ type: 'spring', ...spring.snappy }} />}
          <span className="seg__txt">{o.label}</span>
          {o.sub && <span className="seg__sub">{o.sub}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="toggle" onClick={() => set(!on)}>
      <motion.span className="toggle__knob" animate={{ x: on ? 18 : 0 }} transition={{ type: 'spring', ...spring.snappy }} />
    </button>
  );
}

export function Bar({ value, tone, thin, label }: { value: number; tone?: 'gold' | 'ocean'; thin?: boolean; label?: string }) {
  const v = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  return (
    <div className={`bar ${tone ? `bar--${tone}` : ''} ${thin ? 'bar--thin' : ''}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}>
      <motion.div className="bar__fill" initial={false} animate={{ width: `${Math.max(v * 100, v > 0 ? 6 : 0)}%` }} transition={{ type: 'spring', ...spring.smooth }} />
    </div>
  );
}

/** A progress ring; children sit in the middle. */
export function Ring({ value, size = 220, stroke = 10, color = 'var(--green)', track = 'rgba(255,255,255,0.07)', children, glow = true }: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: ReactNode;
  glow?: boolean;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} style={{ position: 'absolute', inset: 0, rotate: '-90deg', overflow: 'visible' }} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ type: 'spring', ...spring.smooth }}
          style={glow ? { filter: `drop-shadow(0 0 8px ${color})` } : undefined}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>{children}</div>
    </div>
  );
}

/** A number that rolls to its new value. */
export function Num({ value, format = (n) => Math.round(n).toLocaleString(), className }: { value: number; format?: (n: number) => string; className?: string }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    const a = animate(mv, value, { type: 'spring', stiffness: 90, damping: 20 });
    return () => a.stop();
  }, [mv, value]);
  return <motion.span className={className}>{text}</motion.span>;
}

/** Bottom sheet inside the panel. Only ever opened by the user. */
export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.section
            className="sheet"
            role="dialog"
            aria-label={label}
            initial={{ y: '105%' }}
            animate={{ y: 0 }}
            exit={{ y: '105%' }}
            transition={{ type: 'spring', ...spring.sheet }}
          >
            <div className="sheet__grab" />
            {children}
          </motion.section>
        </>
      )}
    </AnimatePresence>
  );
}

/** A one-shot burst of particles (celebrations). Re-fires when `fire` changes;
 *  the pieces fade out and stay inert until the next one. */
export function Burst({ fire, colors = ['#22d683', '#ffc53d', '#4da3ff', '#b48cff', '#ff6b5b'], count = 22, spread = 120 }: { fire: number; colors?: string[]; count?: number; spread?: number }) {
  if (!fire) return null;
  const r = (i: number) => {
    const x = Math.sin(fire * 91.7 + i * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };
  return (
    <div key={fire} aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', pointerEvents: 'none', zIndex: 5 }}>
      {Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + r(i) * 0.4;
        const d = spread * (0.5 + r(i + 50) * 0.6);
        const s = 4 + r(i + 100) * 5;
        return (
          <motion.i
            key={i}
            initial={{ x: 0, y: 0, scale: 0.4, opacity: 1, rotate: 0 }}
            animate={{ x: Math.cos(a) * d, y: Math.sin(a) * d + 40, scale: 1, opacity: 0, rotate: r(i + 150) * 360 }}
            transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
            style={{ position: 'absolute', width: s, height: s * 0.6, borderRadius: 2, background: colors[i % colors.length] }}
          />
        );
      })}
    </div>
  );
}

/** Staggered entrance for lists. */
export const list = {
  hidden: {},
  show: { transition: { staggerChildren: 0.035 } },
};
export const item = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { type: 'spring' as const, ...spring.smooth } },
};
