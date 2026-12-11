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
  /** Dark ink over light backgrounds (ADR 0002 adaptive ink). */
  darkInk?: boolean;
}

const BREATH_PERIOD_MS = 10_000;
const TICK_MS = 500;

/** Slow breathing (±4%) or, while actively distracted, a deeper pulse (−28%,
 *  +4% height). Two discrete updates a second, applied straight to the DOM:
 *  no React renders, no rAF loop, no CSS animation keeping the compositor awake. */
export function breathAt(t: number, pulse: boolean): { opacity: number; scaleY: number } {
  const wave = (1 - Math.cos((2 * Math.PI * t) / BREATH_PERIOD_MS)) / 2;
  return pulse ? { opacity: 1 - 0.28 * wave, scaleY: 1 + 0.04 * wave } : { opacity: 1 - 0.04 * wave, scaleY: 1 };
}

function useBreath(pulse: boolean, enabled: boolean) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    if (!enabled) {
      node.style.opacity = '';
      node.style.scale = '';
      return;
    }
    const t0 = performance.now();
    const apply = () => {
      const b = breathAt(performance.now() - t0, pulse);
      node.style.opacity = b.opacity.toFixed(3);
      node.style.scale = `1 ${b.scaleY.toFixed(3)}`;
    };
    apply();
    const id = window.setInterval(apply, TICK_MS);
    return () => window.clearInterval(id);
  }, [pulse, enabled]);
  return el;
}

/** L1: the peripheral glow. No rAF loop or infinite CSS animation, so it idles near 0 fps. */
export function Glow({ d, resting = false, reducedMotion = false, still = false, darkInk = false }: GlowProps) {
  const model = useRef(initialGlowModel);
  const [effect, setEffect] = useState<{ kind: GlowEffect; key: number }>({ kind: null, key: 0 });
  const pulse = !still && !resting && shouldPulse(d, reducedMotion);
  const breath = useBreath(pulse, !still && !reducedMotion);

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
  if (pulse) cls.push('glow--pulse');
  if (effect.kind) cls.push(`glow--${effect.kind}`);

  return (
    <div className={cls.join(' ')} style={style} aria-hidden data-drift={d.toFixed(2)} data-ink={darkInk ? 'dark' : undefined}>
      <div className="glow__breath" ref={breath}>
        <div key={effect.key} className="glow__light" onAnimationEnd={() => setEffect((e) => ({ ...e, kind: null }))} />
      </div>
    </div>
  );
}
