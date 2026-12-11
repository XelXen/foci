import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { restColor, stateColor } from '../design/color';
import { glowHeight, glowOpacity, initialGlowModel, shouldPulse, stepGlow, type GlowEffect } from '../design/glowModel';
import glowConfig from '../../../config/glow.json';
import './Glow.css';

export interface GlowProps {
  d: number;
  resting?: boolean;
  reducedMotion?: boolean;
  /** Freeze one-shot effects (gallery screenshots must be deterministic). */
  still?: boolean;
}

/** L1: the peripheral glow. CSS-only motion; no rAF loop, so it idles at 0 fps. */
export function Glow({ d, resting = false, reducedMotion = false, still = false }: GlowProps) {
  const model = useRef(initialGlowModel);
  const [effect, setEffect] = useState<{ kind: GlowEffect; key: number }>({ kind: null, key: 0 });

  useEffect(() => {
    const r = stepGlow(model.current, d);
    model.current = r.model;
    if (r.effect && !reducedMotion && !still) setEffect((e) => ({ kind: r.effect, key: e.key + 1 }));
  }, [d, reducedMotion, still]);

  const style = {
    '--glow-color': resting ? restColor : stateColor(d),
    '--glow-o': String(glowOpacity(resting ? 0.1 : d)),
    '--glow-h': `${glowHeight(resting ? 0 : d)}px`,
    '--glow-w': `${glowConfig.width}px`,
  } as CSSProperties;

  const cls = ['glow'];
  if (!still && shouldPulse(d, reducedMotion) && !resting) cls.push('glow--pulse');
  if (effect.kind) cls.push(`glow--${effect.kind}`);

  return (
    <div className={cls.join(' ')} style={style} aria-hidden data-drift={d.toFixed(2)}>
      <div className="glow__breath" style={still ? { animation: 'none' } : undefined}>
        <div key={effect.key} className="glow__light" onAnimationEnd={() => setEffect((e) => ({ ...e, kind: null }))} />
      </div>
    </div>
  );
}
