// The user guide's "reading the glow" figure (docs/images/glow-key.png), drawn
// with the real Glow component. Open gallery.html?key; `just showcase` shoots it.
import { Glow } from '../components/Glow';
import { backdrops } from './backdrops';

const H = 560;
const cells: { d: number; resting?: boolean; name: string; note: string }[] = [
  { d: 0, name: 'Green', note: 'focused' },
  { d: 0.5, name: 'Amber', note: 'drifting, ~1 min off task' },
  { d: 1, name: 'Red', note: 'drifted, ~2½ min' },
  { d: 0, resting: true, name: 'Soft blue', note: 'on a break' },
];

const label = { font: '600 13px var(--f-ui, system-ui)', color: '#e8edf3' } as const;
const small = { font: '12px var(--f-ui, system-ui)', color: '#9aa6b4', lineHeight: 1.35 } as const;

export function GlowKey() {
  return (
    <main data-key style={{ display: 'inline-flex', gap: 14, padding: 20, background: '#0b0e14' }}>
      <div style={{ width: 150, height: H, display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, textAlign: 'right', display: 'grid', gap: 10 }}>
          <span style={label}>Judge the overall colour</span>
          <span style={small}>The light is a few neighbouring shades that flow slowly along the edge. Which shade is where means nothing.</span>
        </div>
        <span style={{ height: 360, width: 6, borderTop: '1px solid #9aa6b4', borderBottom: '1px solid #9aa6b4', borderRight: '1px solid #9aa6b4' }} />
      </div>
      {cells.map((c) => (
        <figure key={c.name} style={{ margin: 0, width: 140 }}>
          <div style={{ position: 'relative', height: H, overflow: 'hidden', borderRadius: 10, ...backdrops.dark }}>
            <Glow d={c.d} resting={c.resting} still />
          </div>
          <figcaption style={{ paddingTop: 10 }}>
            <div style={label}>{c.name}</div>
            <div style={small}>{c.note}</div>
          </figcaption>
        </figure>
      ))}
    </main>
  );
}
