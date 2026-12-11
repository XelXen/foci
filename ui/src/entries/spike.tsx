// Glass spike (ADR 0002). Modes: backdrop (detailed wallpaper stand-in) and
// glass variants rendered over a system backdrop effect.
import { createRoot } from 'react-dom/client';
import { backdrops, busyLines, type BackdropName } from '../gallery/backdrops';
import { glass } from '../design/tokens';
import '../design/base.css';

const q = new URLSearchParams(location.search);
const mode = q.get('mode') ?? 'glass';
const label = q.get('label') ?? '';
const shape = q.get('shape') ?? 'pill';
const tint = q.get('tint') ?? 'none';

function Backdrop({ name }: { name: BackdropName }) {
  // Detail so blur quality is visible: text, shapes and hard edges.
  const ink = name === 'light' ? '#1d2430' : '#e8edf5';
  return (
    <div style={{ position: 'fixed', inset: 0, ...backdrops[name], overflow: 'hidden' }}>
      {name === 'busy' && <div style={busyLines} />}
      <div style={{ position: 'absolute', right: 40, top: 80, width: 900, color: ink, fontSize: 22, lineHeight: 1.5, opacity: 0.85 }}>
        {Array.from({ length: 22 }, (_, i) => (
          <p key={i} style={{ margin: '0 0 10px' }}>
            {i % 3 === 0 ? '■ ' : ''}The quick brown fox jumps over the lazy dog · 0123456789 · focus is a muscle.
          </p>
        ))}
      </div>
      {[['#ff5a5f', 300, 200], ['#2b8cff', 600, 900], ['#ffd400', 160, 1200]].map(([c, top, s]) => (
        <div key={String(c)} style={{ position: 'absolute', right: Number(s) / 6, top: Number(top), width: 220, height: 220, borderRadius: 40, background: String(c) }} />
      ))}
    </div>
  );
}

function GlassContent() {
  const pill = shape === 'pill';
  const fill = tint === 'css' ? 'rgba(28,32,38,0.42)' : 'transparent';
  return (
    <div style={{ position: 'fixed', inset: 0, borderRadius: pill ? 999 : 28, background: fill, boxShadow: glass.rim, display: 'grid', placeItems: 'center', color: 'rgba(255,255,255,0.92)' }}>
      {pill ? (
        <div style={{ display: 'grid', gap: 4, justifyItems: 'center' }}>
          <span style={{ width: 8, height: 8, borderRadius: 9, background: '#1ED47A', boxShadow: '0 0 10px #1ED47A' }} />
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} style={{ width: 14, height: 1.5, background: `rgba(255,255,255,${i < 9 ? 0.9 : 0.2})` }} />
          ))}
        </div>
      ) : (
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 64, fontWeight: 200, letterSpacing: '-0.03em' }}>78<span style={{ fontSize: 18, opacity: 0.4 }}> / 100</span></div>
          <div style={{ fontSize: 11, opacity: 0.6, fontFamily: 'Geist Mono Variable' }}>{label}</div>
        </div>
      )}
    </div>
  );
}

document.body.classList.add('transparent');
createRoot(document.getElementById('root')!).render(
  mode === 'backdrop' ? <Backdrop name={(q.get('b') as BackdropName) ?? 'light'} /> : <GlassContent />,
);
