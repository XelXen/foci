// Hairline ticks: the house way to show progress (lit vs unlit), never bars.
import { tick } from '../design/tokens';

export function Ticks({ value, count = 30, color = 'currentColor', vertical = false, length = 10, label, fill = false }: {
  value: number;
  count?: number;
  color?: string;
  vertical?: boolean;
  length?: number;
  label?: string;
  /** Stretch to the container's width (horizontal only). */
  fill?: boolean;
}) {
  const lit = Math.round(Math.min(1, Math.max(0, value)) * count);
  const step = tick.width + tick.gap;
  const span = count * step - tick.gap;
  const w = vertical ? length : span;
  const h = vertical ? span : length;
  return (
    <svg width={fill && !vertical ? '100%' : w} height={h} preserveAspectRatio={fill ? 'none' : undefined} viewBox={`0 0 ${w} ${h}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} style={{ display: 'block', color }}>
      {Array.from({ length: count }, (_, i) => {
        // Vertical ticks fill from the bottom.
        const p = i * step;
        const on = vertical ? i >= count - lit : i < lit;
        return vertical
          ? <rect key={i} x={0} y={p} width={length} height={tick.width} rx={0.6} fill="currentColor" opacity={on ? tick.litAlpha : tick.unlitAlpha} />
          : <rect key={i} x={p} y={0} width={tick.width} height={length} rx={0.6} fill="currentColor" opacity={on ? tick.litAlpha : tick.unlitAlpha} />;
      })}
    </svg>
  );
}
