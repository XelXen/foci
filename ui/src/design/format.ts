// Small, pure formatters shared by all windows.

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

/** Whole minutes left, rounded up so "1" shows until the very end. The windows' clock
 *  ticks once a second: the part of a second it is behind must not make 25 into 26. */
export function minutesLeft(ms: number): number {
  return ms <= 0 ? 0 : Math.max(1, Math.ceil(Math.floor(ms / 1000) / 60));
}

/** "1 block", "3 blocks". */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function timeOfDay(unixMs: number): string {
  const d = new Date(unixMs);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Dates in the language of the interface, not of the system. */
const inEnglish = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en', o);
  return (d: Date | number): string => f.format(d);
};
/** "Mon" */
export const weekday = inEnglish({ weekday: 'short' });
/** "Mon, Dec 21" */
export const shortDate = inEnglish({ weekday: 'short', month: 'short', day: 'numeric' });
/** "Monday, Dec 21" */
export const longDate = inEnglish({ weekday: 'long', month: 'short', day: 'numeric' });

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
