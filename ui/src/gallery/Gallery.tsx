import type { ReactNode } from 'react';
import { Glow } from '../components/Glow';
import { backdrops, busyLines, type BackdropName } from './backdrops';

const drifts = [0, 0.2, 0.4, 0.6, 0.8, 1];
const names: BackdropName[] = ['light', 'dark', 'busy'];

/** A native-window-sized frame on a backdrop: what the glow looks like in place. */
function Cell({ id, backdrop, children }: { id: string; backdrop: BackdropName; children: ReactNode }) {
  return (
    <figure data-cell={id} style={{ margin: 0 }}>
      <div style={{ position: 'relative', width: 140, height: 560, overflow: 'hidden', ...backdrops[backdrop] }}>
        {backdrop === 'busy' && <div style={busyLines} />}
        {children}
      </div>
      <figcaption style={{ font: '11px var(--mono, monospace)', opacity: 0.6, paddingTop: 6 }}>{id}</figcaption>
    </figure>
  );
}

export function Gallery() {
  return (
    <main style={{ padding: 24, background: '#111', color: '#ddd', minHeight: '100%' }}>
      {names.map((b) => (
        <section key={b} style={{ display: 'flex', gap: 16, marginBottom: 24 }}>
          {drifts.map((d) => (
            <Cell key={d} id={`glow-${b}-d${d.toFixed(1)}`} backdrop={b}>
              <Glow d={d} still darkInk={b === 'light'} />
            </Cell>
          ))}
          <Cell id={`glow-${b}-rest`} backdrop={b}>
            <Glow d={0} resting still darkInk={b === 'light'} />
          </Cell>
        </section>
      ))}
    </main>
  );
}
