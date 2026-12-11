import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { alongMask, paintGlow } from '../design/glowPaint';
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
  /** The pill is out: the light gathers into it; when it goes back in, it
   *  spills back along the edge. Undefined = no pill choreography. */
  pill?: boolean;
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

interface Target {
  d: number;
  resting: boolean;
  dark: boolean;
  /** Bumps when the canvas remounts, so it is painted straight away. */
  epoch: number;
}

/** One full turn of the hue flow along the edge. */
const FLOW_PERIOD_MS = 24_000;
const MASK = alongMask();
/** Rows are painted at half CSS resolution: the light changes slowly along the
 *  edge, and the canvas scales up smoothly. Columns keep full device resolution
 *  for a crisp rim. */
const ROW_SCALE = 0.5;

function canvasPainter(canvas: HTMLCanvasElement | null) {
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return () => {};
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(glowConfig.width * dpr);
  const period = Math.round(glowConfig.height.max * ROW_SCALE);
  canvas.width = w;
  canvas.height = period * 2; // two periods: translate by up to one for the flow
  const img = ctx.createImageData(w, period * 2);
  let last = '';
  return (color: string, dark: boolean) => {
    const key = `${color}|${dark}`;
    if (key === last) return; // nothing changed: no raster, no upload
    last = key;
    paintGlow(img.data, w, period * 2, dpr, { color, dark }, period);
    ctx.putImageData(img, 0, 0);
  };
}

/** One 2 Hz tick drives everything that moves slowly: breathing, the hue flow,
 *  and easing the shown drift toward the engine's. CSS transitions/animations
 *  render at 60 fps in software compositing for as long as they run, which cost
 *  up to 1.5 cores (ADR 0006); two repaints a second of a small canvas cost ~0. */
function useGlowTick(target: Target, pulse: boolean, animate: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const breath = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // The canvas remounts when a one-shot effect restarts; the painter must follow it.
  const draw = useRef<{ el: HTMLCanvasElement | null; fn: ReturnType<typeof canvasPainter> } | null>(null);
  const shown = useRef<number | null>(null);
  const phase = useRef(0);
  const want = useRef(target);
  useEffect(() => {
    want.current = target;
  });

  const render = (d: number, w: Target) => {
    const r = root.current;
    if (!r) return;
    if (!draw.current || draw.current.el !== canvas.current) draw.current = { el: canvas.current, fn: canvasPainter(canvas.current) };
    const color = w.resting ? restColor : stateColor(d);
    draw.current.fn(color, w.dark);
    // Flow: slide the seamless strip (half its height = one period). Compositor only.
    canvas.current?.style.setProperty('translate', `0 ${(-phase.current * 50).toFixed(2)}%`);
    if (r.style.getPropertyValue('--glow-color') !== color) r.style.setProperty('--glow-color', color);
    r.style.setProperty('--glow-o', glowOpacity(w.resting ? 0.1 : d).toFixed(3));
    r.style.setProperty('--glow-sy', (glowHeight(w.resting ? 0 : d) / glowConfig.height.max).toFixed(4));
  };

  useEffect(() => {
    if (!animate || shown.current === null) shown.current = target.d;
    render(shown.current, target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate, target.d, target.resting, target.dark, target.epoch]);

  useEffect(() => {
    const b = breath.current;
    if (!b) return;
    if (!animate) {
      b.style.opacity = '';
      b.style.scale = '';
      return;
    }
    const t0 = performance.now();
    const tick = () => {
      const w = want.current;
      const cur = shown.current ?? w.d;
      // Ease toward the target; snap the last bit so it settles.
      const next = Math.abs(w.d - cur) < 0.004 ? w.d : cur + (w.d - cur) * 0.3;
      shown.current = next;
      phase.current = ((performance.now() - t0) / FLOW_PERIOD_MS) % 1;
      render(next, w);
      const br = breathAt(performance.now() - t0, pulse);
      b.style.opacity = br.opacity.toFixed(3);
      b.style.scale = `1 ${br.scaleY.toFixed(3)}`;
    };
    tick();
    const id = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(id);
  }, [pulse, animate]);

  return { root, breath, canvas };
}

/** L1: the peripheral glow. No rAF loop or infinite CSS animation, so it idles near 0 fps. */
/** The bead that carries light between glow and pill: 'gather' as the pill
 *  comes out, 'spill' as it sinks back in. One-shot animations only. */
function useBead(pill: boolean | undefined, enabled: boolean) {
  const [bead, setBead] = useState<{ run: 'gather' | 'spill' | null; key: number }>({ run: null, key: 0 });
  const prev = useRef(pill);
  useEffect(() => {
    const was = prev.current;
    prev.current = pill;
    if (!enabled || pill === undefined || was === undefined || was === pill) return;
    setBead((b) => ({ run: pill ? 'gather' : 'spill', key: b.key + 1 }));
  }, [pill, enabled]);
  return [bead, () => setBead((b) => ({ ...b, run: null }))] as const;
}

export function Glow({ d, resting = false, reducedMotion = false, still = false, darkInk = false, pill }: GlowProps) {
  const model = useRef(initialGlowModel);
  const [effect, setEffect] = useState<{ kind: GlowEffect; key: number }>({ kind: null, key: 0 });
  const pulse = !still && !resting && shouldPulse(d, reducedMotion);
  const { root, breath, canvas } = useGlowTick({ d, resting, dark: darkInk, epoch: effect.key }, pulse, !still && !reducedMotion);
  const [bead, beadDone] = useBead(pill, !still && !reducedMotion);

  useEffect(() => {
    const r = stepGlow(model.current, d);
    model.current = r.model;
    if (r.effect && !reducedMotion && !still) setEffect((e) => ({ kind: r.effect, key: e.key + 1 }));
  }, [d, reducedMotion, still]);

  // Colour, opacity and size are written by useGlowTick; only static values here.
  const style = {
    '--glow-hmax': `${glowConfig.height.max}px`,
    '--glow-w': `${glowConfig.width}px`,
  } as CSSProperties;

  const cls = ['glow'];
  if (pulse) cls.push('glow--pulse');
  if (effect.kind) cls.push(`glow--${effect.kind}`);

  return (
    <div ref={root} className={cls.join(' ')} style={style} aria-hidden data-drift={d.toFixed(2)}
      data-ink={darkInk ? 'dark' : undefined} data-pill={pill ? 'out' : undefined} data-motion={reducedMotion || still ? 'off' : undefined}>
      <div className="glow__morph">
        <div className="glow__breath" ref={breath}>
          <div key={effect.key} className="glow__light" style={{ maskImage: MASK }} onAnimationEnd={() => setEffect((e) => ({ ...e, kind: null }))}>
            <canvas ref={canvas} className="glow__flow" />
          </div>
        </div>
      </div>
      {bead.run && <div key={bead.key} className={`glow__bead glow__bead--${bead.run}`} onAnimationEnd={beadDone} />}
    </div>
  );
}
