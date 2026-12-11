// Small, pure formatters shared by pill and panel.

/** 1_500_000 → "25:00"; negative clamps to 0. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m % 60).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** 5_400_000 → "1h 30m", 600_000 → "10m", 20_000 → "0m". */
export function duration(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(m / 60);
  return h > 0 ? (m % 60 ? `${h}h ${m % 60}m` : `${h}h`) : `${m}m`;
}

/** Whole minutes left, rounded up so "1" shows until the very end. */
export function minutesLeft(ms: number): number {
  return Math.max(0, Math.ceil(ms / 60_000));
}

export function timeOfDay(unixMs: number): string {
  const d = new Date(unixMs);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
