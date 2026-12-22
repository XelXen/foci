// Hairline ticks, lit from the bottom: how the pill shows progress.
import { tick } from '../design/tokens';

const LENGTH = 12;

export function Ticks({ value, count = 22, label }: { value: number; count?: number; label: string }) {
  const lit = Math.round(Math.min(1, Math.max(0, value)) * count);
  const step = tick.width + tick.gap;
  const height = count * step - tick.gap;
  return (
    <svg width={LENGTH} height={height} viewBox={`0 0 ${LENGTH} ${height}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} style={{ display: 'block' }}>
      {Array.from({ length: count }, (_, i) => (
        <rect key={i} x={0} y={i * step} width={LENGTH} height={tick.width} rx={0.6} fill="currentColor" opacity={i >= count - lit ? tick.litAlpha : tick.unlitAlpha} />
      ))}
    </svg>
  );
}
