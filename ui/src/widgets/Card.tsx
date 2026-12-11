import type { ReactNode } from 'react';

export function Card({ label, aside, children, className = '' }: { label: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`} aria-label={label}>
      <header className="card__head">
        <span className="caption">{label}</span>
        {aside}
      </header>
      {children}
    </section>
  );
}
