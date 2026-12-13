// Bottom tab bar with a sliding indicator (iOS-like). A dot marks a tab with
// something waiting (an egg to hatch, a quest to claim).
import { motion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import { spring } from '../design/tokens';

export interface Tab<T extends string> { id: T; label: string; icon: LucideIcon; dot?: boolean }

export function TabBar<T extends string>({ tabs, value, onChange }: { tabs: Tab<T>[]; value: T; onChange: (t: T) => void }) {
  return (
    <nav className="tabbar" role="tablist" aria-label="Sections">
      {tabs.map(({ id, label, icon: Icon, dot }) => {
        const on = id === value;
        return (
          <button key={id} type="button" role="tab" aria-selected={on} className="tabbar__tab" onClick={() => onChange(id)}>
            {on && <motion.span layoutId="tab-pill" className="tabbar__pill" transition={{ type: 'spring', ...spring.snappy }} />}
            <motion.span className="tabbar__icon" animate={{ y: on ? -1 : 0, scale: on ? 1.08 : 1 }} transition={{ type: 'spring', ...spring.bouncy }}>
              <Icon size={20} strokeWidth={on ? 2.3 : 1.9} />
              {dot && <i className="tabbar__dot" />}
            </motion.span>
            <span className="tabbar__label">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
