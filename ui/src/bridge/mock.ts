// In-memory stand-in for the Rust runtime with the same contract, for the browser:
// the gallery, Playwright and `vite dev`. The address picks a starting state:
// `?sees=lure` (mockGoals.ts), `?away=24`, `?deep=abyss`, `?hatch=1`, `?firstrun`.
import type * as B from './bindings';
import type { Bridge, Commands } from './index';
import { createMockDeep } from './mockDeep';
import { WINDOWS, readGoal } from './mockGoals';
import { deepMs, depthProfile } from './mockStats';

type State = B.FociState_Serialize;
type Session = B.SessionView_Serialize;
const MIN = 60_000;

const params = () => new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

export function baseState(): State {
  return {
    glow: { d: 0, phase: 'idle' },
    session: null,
    activity: WINDOWS.work ?? null,
    today: { day: new Date().toISOString().slice(0, 10), focusedMs: 0, quality: 0, targetMinutes: 120, sessions: 0, streakDays: 0 },
    pinned: false,
    alarms: [],
    aiReady: false,
    quiet: false,
    recentGoals: ['Fix the login bug', 'Write the release notes'],
    workMinutes: 50,
    recap: null,
  };
}

const block = (kind: B.BlockKind, startedAt: number, minutes: number): B.BlockView => ({ kind, startedAt, plannedMs: minutes * MIN, pausedMs: 0, extensions: 0 });

export function createMockBridge(initial: State = baseState()): Bridge {
  const q = params();
  let state: State = { ...structuredClone(initial), activity: WINDOWS[q.get('sees') ?? 'work'] ?? initial.activity };
  let settings: B.Settings_Serialize = {
    dailyTargetMinutes: 120, workMinutes: 50, breakMinutes: 10, redactTitles: false, edgeBandAnywhere: false, autostart: false, flow: true, sound: false,
    onboarded: !q.has('firstrun'), adaptiveInk: true, ai: { provider: 'off', baseUrl: '', localOnly: false, judgeModel: '', assistantModel: '' },
  };
  let thoughts: B.ThoughtView_Serialize[] = [];
  let corrections: B.CorrectionView_Serialize[] = [];
  let aiKey = false;
  const said = state.activity;
  const subs = { glow: new Set<(s: B.GlowState) => void>(), state: new Set<(s: State) => void>(), surface: new Set<(s: B.SurfaceChanged) => void>(), notice: new Set<(n: B.Notice) => void>(), ink: new Set<(dark: boolean) => void>() };
  const now = () => Date.now();

  /** The session as it stands now: all time so far was calm focus. */
  const grown = (s: Session): Session => {
    if (s.block.kind === 'break') return s;
    const ms = now() - s.startedAt;
    const over = now() >= s.block.startedAt + s.block.plannedMs;
    return { ...s, focusedMs: ms, depth: depthProfile(ms / MIN), breakOffered: over };
  };
  const live = (): State => {
    const session = state.session && grown(state.session);
    const today = { ...state.today, ...deep.today() };
    return { ...state, session, today: { ...today, focusedMs: today.focusedMs + (session?.focusedMs ?? 0) } };
  };
  const push = () => {
    subs.state.forEach((f) => f(live()));
    subs.glow.forEach((f) => f(state.glow));
  };
  if (typeof window !== 'undefined') window.setInterval(() => state.session && push(), 30_000);
  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    push();
  };
  const sub = <T,>(set: Set<(x: T) => void>) => async (cb: (x: T) => void) => {
    set.add(cb);
    return () => void set.delete(cb);
  };
  const deep = createMockDeep(() => state.glow.phase);

  /** What is in front, after a correction or without it. */
  const inFront = (label: B.Observed | null, always: boolean): State['activity'] => {
    const a = state.activity;
    if (!a || label === null) return said;
    return { ...a, label, class: label === 'onTask' || label === 'offTask' ? label : 'neutral', why: { type: 'youSaid', always }, freeMs: null };
  };
  const drop = (place: string, goal: string | null) => corrections.filter((c) => c.place !== place || c.goal !== goal);
  const keep = (c: B.CorrectionView_Serialize) => (corrections = [c, ...drop(c.place, c.goal)]);

  const api: Commands = {
    ...deep.api,
    ask: async () => ({ reply: '', done: [], source: 'help' }),
    getInk: async () => q.get('ink') === 'dark',
    getState: async () => live(),
    getGlowState: async () => state.glow,
    setDrift: async (d, phase) => {
      set({ glow: { d: d === null || Number.isNaN(d) ? 0 : Math.min(1, Math.max(0, d)), phase } });
      return state.glow;
    },
    appInfo: async () => ({ version: '0.1.0', debug: false }),
    openLogs: async () => null,
    openReleases: async () => null,
    readGoal: async (text) => readGoal(text),
    startSession: async (intent, minutes, task) => {
      const [t, work] = [now(), minutes ?? settings.workMinutes];
      settings = { ...settings, workMinutes: work };
      deep.markActive(task);
      const away = Number(q.get('away') ?? 0);
      set({
        glow: { d: 0, phase: 'focus' },
        workMinutes: work,
        recap: null,
        recentGoals: [intent, ...state.recentGoals.filter((g) => g !== intent)].filter(Boolean).slice(0, 4),
        session: { intent, startedAt: t, block: block('work', t, work), blocksDone: 0, focusedMs: 0, driftMs: 0, meanD: 0, breakOffered: false, awaySince: null, wasAwayMs: away ? away * MIN : null, depth: [] },
      });
    },
    endSession: async () => {
      if (!state.session) return null;
      const s = grown(state.session);
      const [endedAt, minutes] = [now(), s.focusedMs / MIN];
      deep.markActive(null);
      deep.hatch(Math.max(25, Math.round(minutes)));
      const drift = Math.min(s.focusedMs, 4 * MIN);
      const depth = depthProfile(minutes, minutes > 15 ? [[minutes * 0.45, minutes * 0.45 + 3]] : []);
      const recap: B.SessionRecap_Serialize = {
        id: 1, intent: s.intent, startedAt: s.startedAt, endedAt, focusedMs: s.focusedMs - drift, driftMs: drift, awayMs: 0, meanD: 0.08, quality: 0.84, blocks: s.blocksDone,
        depth, deepMs: deepMs(depth, minutes), pulls: drift < MIN ? [] : [{ name: 'YouTube', ms: drift * 0.75 }, { name: 'Reddit', ms: drift * 0.25 }],
      };
      set({ session: null, recap, glow: { d: 0, phase: 'idle' } });
      return recap;
    },
    dismissRecap: async () => set({ recap: null }),
    startBreak: async (minutes) => {
      const s = state.session;
      if (!s) return;
      const done = s.blocksDone + (s.block.kind === 'work' ? 1 : 0);
      set({ glow: { d: 0, phase: 'break' }, session: { ...grown(s), blocksDone: done, breakOffered: false, wasAwayMs: null, block: block('break', now(), minutes ?? settings.breakMinutes) } });
    },
    resumeWork: async (minutes) => {
      if (state.session) set({ glow: { d: 0, phase: 'focus' }, session: { ...state.session, block: block('work', now(), minutes ?? settings.workMinutes) } });
    },
    extendBlock: async (minutes) => {
      const b = state.session?.block;
      if (!state.session || !b) return;
      const least = Math.max(b.plannedMs, now() - b.startedAt);
      set({ session: { ...state.session, breakOffered: false, block: { ...b, plannedMs: least + minutes * MIN } } });
    },
    answerAway: async (wasWork) => {
      if (state.session) set({ session: { ...state.session, wasAwayMs: null, focusedMs: state.session.focusedMs + (wasWork ? (state.session.wasAwayMs ?? 0) : 0) } });
    },
    correctActivity: async (label) => {
      const [a, goal] = [state.activity, state.session?.intent ?? null];
      if (!a) return null;
      set({ activity: inFront(label, false), glow: { ...state.glow, d: 0 } });
      if (!a.placeKey) return null;
      const c = { place: a.placeKey, name: a.place, goal, label };
      keep(c);
      return c;
    },
    corrections: async () => corrections,
    setCorrection: async (place, goal, label) => {
      if (goal === null) corrections = corrections.filter((c) => c.place !== place || c.label !== label);
      keep({ place, name: state.activity?.placeKey === place ? state.activity.place : place, goal, label });
      set({ activity: inFront(label, goal === null) });
      return corrections;
    },
    removeCorrection: async (place, goal) => {
      corrections = drop(place, goal);
      set({ activity: inFront(null, false) });
      return corrections;
    },
    setPinned: async (pinned) => set({ pinned }),
    getSettings: async () => settings,
    saveSettings: async (s) => {
      settings = { ...settings, ...s, ai: { ...settings.ai, ...s.ai } } as B.Settings_Serialize;
      set({ workMinutes: settings.workMinutes, today: { ...state.today, targetMinutes: settings.dailyTargetMinutes } });
    },
    parkThought: async (text) => {
      if (text.trim()) thoughts = [{ id: thoughts.length + 1, text: text.trim(), createdAt: now(), bucket: null }, ...thoughts];
      return thoughts;
    },
    listThoughts: async () => thoughts,
    deleteThought: async (id) => (thoughts = thoughts.filter((t) => t.id !== id)),
    addAlarm: async (label, at, inMinutes) => {
      const when = at ?? (inMinutes !== null ? now() + inMinutes * MIN : null);
      if (when === null) return false;
      set({ alarms: [...state.alarms, { id: state.alarms.length + 1, at: when, label }].sort((a, b) => a.at - b.at) });
      return true;
    },
    deleteAlarm: async (id) => set({ alarms: state.alarms.filter((a) => a.id !== id) }),
    showSurface: async (surface) => subs.surface.forEach((f) => f({ surface, visible: true, near: true })),
    hideSurface: async (surface) => subs.surface.forEach((f) => f({ surface, visible: false, near: false })),
    exportData: async () => 'C:/Users/you/Documents/foci-export.json',
    deleteAllData: async () => ((thoughts = []), (corrections = []), null),
    setAiKey: async (_provider, key) => ((aiKey = key.trim() !== ''), null),
    hasAiKey: async () => aiKey,
  };

  // A small mirror of foci-ai's quick_parse, enough for flows and screenshots.
  api.ask = async (text) => {
    const t = text.trim();
    const lower = t.toLowerCase();
    const hours = /(\d+)\s*(h|hour|hr)/.exec(lower);
    const mins = /(\d+)\s*m/.exec(lower);
    const m = hours ? Number(hours[1]) * 60 : mins ? Number(mins[1]) : null;
    const quick = (done: string): B.AskResult => ({ reply: '', done: [done], source: 'quick' });
    if (/^(park|note)/.test(lower)) {
      const what = (t.split(':')[1] ?? t.split(' ').slice(1).join(' ')).trim();
      await api.parkThought(what);
      return quick(`Parked “${what}”`);
    }
    if (/^(remind me|alarm|timer)/.test(lower) && m !== null) {
      const label = t.split(/ to /i)[1]?.trim() ?? 'Reminder';
      await api.addAlarm(label, null, m);
      return quick(`Reminder in ${m} min: ${label}`);
    }
    if (/^(break|pause)/.test(lower)) {
      await api.startBreak(m);
      return quick(`Break, ${m ?? settings.breakMinutes} min`);
    }
    if (/^(stop|end|done|finish)/.test(lower)) {
      const r = await api.endSession();
      return quick(r ? `Ended: ${Math.round(r.focusedMs / MIN)} min focused` : 'No session running');
    }
    if (/^(start|focus|begin|work on)/.test(lower)) {
      const intent = t.split(/ on /i)[1]?.trim() ?? '';
      await api.startSession(intent, m, null);
      return quick(`Started ${m ?? settings.workMinutes} min${intent && ` on ${intent}`}`);
    }
    return state.aiReady
      ? { reply: `You've focused ${Math.round(live().today.focusedMs / MIN)} min today.`, done: [], source: 'ai' }
      : { reply: 'Try “start 25 min on the report”, “break 10 min” or “park: email Sam”. To ask anything else, turn on AI in Settings.', done: [], source: 'help' };
  };

  // For tests and the browser's console: every command, and what only the shell can say.
  if (typeof window !== 'undefined') Object.assign(window, { __mock: { api, say: (n: B.Notice) => subs.notice.forEach((f) => f(n)) } });

  return {
    kind: 'mock',
    api,
    on: { glow: sub(subs.glow), state: sub(subs.state), surface: sub(subs.surface), notice: sub(subs.notice), ink: sub(subs.ink), hatched: async (cb) => deep.onHatch(cb) },
  };
}
