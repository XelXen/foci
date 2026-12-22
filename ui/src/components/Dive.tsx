// A session as a dive: the surface is at the top, calm focus sinks slowly, drifting
// lifts you fast (crates/foci-core/src/dive.rs). One series in one colour; the dashed
// line is where "deep" begins.
import { useId, useState, type PointerEvent } from 'react';
import { duration, timeOfDay } from '../design/format';

/** Same as `DEEP` in dive.rs. */
export const DEEP = 0.65;

/** The profile alone, stretched to the size of its box. */
export function DiveShape({ depth, className }: { depth: number[]; className?: string }) {
  const id = useId();
  const [w, h, pad] = [100, 100, 3];
  const y = (d: number) => pad + d * (h - 2 * pad);
  const line = `M0,${y(0)}${depth.map((d, i) => `L${(((i + 1) / depth.length) * w).toFixed(2)},${y(d).toFixed(2)}`).join('')}`;
  return (
    <svg className={`dive ${className ?? ''}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ocean)" stopOpacity="0.05" />
          <stop offset="1" stopColor="var(--ocean)" stopOpacity="0.34" />
        </linearGradient>
      </defs>
      {depth.length > 0 && (
        <>
          <path d={`${line}L${w},0L0,0Z`} fill={`url(#${id})`} />
          <path d={line} className="dive__line" />
        </>
      )}
    </svg>
  );
}

const place = (d: number) => (d >= DEEP ? 'deep' : d >= 0.3 ? 'going down' : 'near the surface');

/** The profile with its scale, times and a reading under the cursor. */
export function DiveChart({ depth, startedAt, endedAt, deepMs }: { depth: number[]; startedAt: number; endedAt: number; deepMs: number }) {
  const [at, setAt] = useState<number | null>(null);
  const read = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.min(depth.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * depth.length))));
  };
  const d = at === null ? undefined : depth[at];
  const x = at === null ? 0 : (at + 1) / depth.length;
  return (
    <figure className="divechart" role="img" aria-label={`Your dive from ${timeOfDay(startedAt)} to ${timeOfDay(endedAt)}, ${duration(deepMs)} of it deep`}>
      <div className="divechart__plot" onPointerMove={read} onPointerLeave={() => setAt(null)}>
        <DiveShape depth={depth} />
        <span className="divechart__deep" style={{ top: `${3 + DEEP * 94}%` }}>Deep</span>
        {d !== undefined && (
          <>
            <i className="divechart__cross" style={{ left: `${x * 100}%` }} />
            <i className="divechart__dot" style={{ left: `${x * 100}%`, top: `${3 + d * 94}%` }} />
          </>
        )}
      </div>
      <figcaption className="spread t-label t-num">
        <span>{timeOfDay(startedAt)}</span>
        <span className="ink-1">{d === undefined ? '' : `${timeOfDay(startedAt + x * (endedAt - startedAt))} · ${place(d)}`}</span>
        <span>{timeOfDay(endedAt)}</span>
      </figcaption>
    </figure>
  );
}
