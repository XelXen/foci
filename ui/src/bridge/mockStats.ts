// The mock's history: dives, twelve weeks of days and where the time went. All of it
// is made up and always the same, so screens can be compared picture by picture.
import type * as B from './bindings';

const MIN = 60_000;
const DAY = 86_400_000;
const BUCKET_S = 30;

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Depth per half minute, as crates/foci-core/src/dive.rs works it out. `up` are the
 *  stretches (from, to in minutes) spent drifting or on a break. */
export function depthProfile(minutes: number, up: [from: number, to: number][] = []): number[] {
  let at = 0;
  return Array.from({ length: Math.floor((minutes * 60) / BUCKET_S) }, (_, i) => {
    const m = (i * BUCKET_S) / 60;
    const to = up.some(([a, b]) => m >= a && m < b) ? 0 : 1;
    at += (to - at) * (1 - Math.exp(-BUCKET_S / (to > at ? 480 : 60)));
    return Math.round(at * 1000) / 1000;
  });
}

export const deepMs = (depth: number[], minutes: number): number => (depth.filter((d) => d >= 0.65).length / Math.max(1, depth.length)) * minutes * MIN;

function dive(id: number, intent: string, start: string, minutes: number, up: [number, number][], drift: number, mood: number | null): B.DiveView_Serialize {
  const startedAt = Date.parse(start);
  const depth = depthProfile(minutes, up);
  const quality = Math.max(0, 1 - drift / minutes / 0.35);
  return {
    id, intent, startedAt, endedAt: startedAt + minutes * MIN, focusedMs: (minutes - drift) * MIN, driftMs: drift * MIN, quality, mood,
    summary: null, depth, deepMs: deepMs(depth, minutes),
  };
}

export function insights(empty: boolean, hours: number, todayMs: number, now = Date.now()): B.InsightsView_Serialize {
  const r = rng(99);
  const wave = (h: number) => Math.max(0, Math.round(Math.sin(((h - 7) / 12) * Math.PI) * 140 + (h === 10 ? 80 : 0) + r() * 30 - 15));
  const byHour = Array.from({ length: 24 }, (_, h) => wave(h)).map((v, h) => (empty || h < 7 || h > 21 ? 0 : v));
  // The last fourteen days by hand, the ones before from a wave.
  const lately = [80, 90, 100, 70, 120, 20, 10, 95.38333, 120, 64, 150, 110, 30];
  const days: B.DayStat[] = Array.from({ length: 84 }, (_, i) => {
    const ago = 83 - i;
    const t = new Date(now - ago * DAY);
    const w = Math.sin(ago * 0.7) * 0.5 + 0.5;
    const weekend = t.getDay() === 0 || t.getDay() === 6;
    const before = ago % 11 === 5 ? 0 : weekend ? w * 60 : 60 + w * 110;
    const minutes = ago === 0 ? todayMs / MIN : (lately[13 - ago] ?? before);
    const day = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    return { day, focusedMs: empty ? 0 : minutes * MIN, targetMinutes: 120 };
  });
  const place = (name: string, on: number, off: number): B.PlaceStat => ({ name, onMs: on * MIN, offMs: off * MIN });
  return {
    days,
    byHour,
    places: empty ? [] : [place('VS Code', 262, 0), place('Google Docs', 128, 0), place('YouTube', 41, 23), place('Gmail', 22, 9), place('Reddit', 0, 17), place('Something else', 31, 4)],
    lifetimeHours: hours,
    sessions: empty ? 0 : 48,
    quality: empty ? 0 : 0.82,
    bestDayMs: empty ? 0 : 4.6 * 3_600_000,
    bestStreak: empty ? 0 : 12,
    longestBlockMin: empty ? 0 : 90,
    moods: empty ? [0, 0, 0, 0] : [2, 6, 18, 11],
    recent: empty ? [] : [
      dive(4, 'Fix the login bug', '2026-12-10T09:10:00Z', 55, [[21, 24]], 3, 4),
      dive(3, 'Write the release notes', '2026-12-09T14:00:00Z', 66, [[25, 35], [48, 54]], 6, 3),
      dive(2, 'Read the RFC', '2026-12-09T10:30:00Z', 34, [[7, 11], [18, 23]], 9, 2),
      dive(1, 'History essay', '2026-12-08T16:20:00Z', 92, [[50, 60]], 1, null),
    ],
  };
}
