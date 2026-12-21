// In-memory stand-in for the Rust runtime with the same contract. Used by the
// gallery, Playwright and `vite dev`; `?mock=<preset>` picks a starting state.
import type * as B from './bindings';
import type { Bridge, Commands } from './index';
import { mockTree } from '../plant/mockTree';
import { createMockDeep } from './mockDeep';

type State = B.FociState_Serialize;
const DAY = 86_400_000;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function baseState(): State {
  return {
    glow: { d: 0, phase: 'idle' },
    session: null,
    activity: { app: 'code.exe', domain: null, title: 'auth.rs — api', label: 'onTask', source: 'prior' },
    today: { day: today(), focusedMs: 0, quality: 0, targetMinutes: 120, sessions: 0, streakDays: 0 },
    pinned: null,
    alarms: [],
    aiReady: false,
    quiet: false,
    suggestedIntent: 'Fix the login bug',
  };
}

/** Deterministic fake history so the grid has texture. */
export function fakeHistory(days: number, now = Date.parse('2026-12-10T12:00:00Z')): B.DayView[] {
  const out: B.DayView[] = [];
  for (let i = days; i >= 0; i--) {
    const t = new Date(now - i * DAY);
    const dow = t.getUTCDay();
    const wave = Math.sin(i * 0.7) * 0.5 + 0.5;
    const weekend = dow === 0 || dow === 6;
    const minutes = weekend ? wave * 60 : 90 + wave * 150;
    if (i % 11 === 5) continue;
    out.push({ day: t.toISOString().slice(0, 10), focusedMs: minutes * 60_000, quality: minutes * (0.75 + wave * 0.2), targetMinutes: 180 });
  }
  return out;
}

export function createMockBridge(initial: State = baseState()): Bridge {
  let state = structuredClone(initial);
  let settings: B.Settings_Serialize = {
    dailyTargetMinutes: 120, workMinutes: 50, breakMinutes: 10, redactTitles: false, edgeBandAnywhere: false,
    autostart: false, sound: false, onboarded: !(typeof location !== 'undefined' && new URLSearchParams(location.search).has('firstrun')), adaptiveInk: true,
    ai: { provider: 'off', baseUrl: '', localOnly: false, judgeModel: '', assistantModel: '' },
  };
  let thoughts: B.ThoughtView_Serialize[] = [];
  let aiKey = false;
  let tree = mockTree(typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('tree') ?? undefined) : undefined);
  const ledger: B.LedgerEntry_Serialize[] = [];
  const subs = { glow: new Set<(s: B.GlowState) => void>(), state: new Set<(s: State) => void>(), surface: new Set<(s: B.SurfaceChanged) => void>(), notice: new Set<(n: B.Notice) => void>(), ink: new Set<(dark: boolean) => void>() };
  const push = () => {
    subs.state.forEach((f) => f(state));
    subs.glow.forEach((f) => f(state.glow));
  };
  const sub = <T,>(set: Set<(x: T) => void>) => async (cb: (x: T) => void) => {
    set.add(cb);
    return () => void set.delete(cb);
  };
  const now = () => Date.now();
  const deep = createMockDeep(() => state.glow.phase);

  const api: Commands = {
    ...deep.api,
    ask: async () => ({ reply: '', done: [], source: 'help' }),
    getInk: async () => typeof location !== 'undefined' && new URLSearchParams(location.search).get('ink') === 'dark',
    getState: async () => state,
    getGlowState: async () => state.glow,
    setDrift: async (d, phase) => {
      const v = d === null || Number.isNaN(d) ? 0 : Math.min(1, Math.max(0, d));
      state = { ...state, glow: { d: v, phase } };
      push();
      return state.glow;
    },
    appInfo: async () => ({ version: '0.1.0', debug: false }),
    openLogs: async () => null,
    openReleases: async () => null,
    startSession: async (intent, minutes, task) => {
      const t = now();
      deep.markActive(task);
      state = {
        ...state,
        glow: { d: 0, phase: 'focus' },
        session: { intent, startedAt: t, block: { kind: 'work', startedAt: t, plannedMs: (minutes ?? settings.workMinutes) * 60_000, extensions: 0 }, blocksDone: 0, focusedMs: 0, meanD: 0, breakOffered: false },
      };
      push();
    },
    endSession: async () => {
      const s = state.session;
      if (!s) return null;
      const focusedMs = now() - s.startedAt;
      deep.markActive(null);
      deep.hatch(Math.max(25, Math.round(focusedMs / 60_000)));
      ledger.push({ id: ledger.length + 1, intent: s.intent, startedAt: s.startedAt, endedAt: now(), focusedMs, meanD: s.meanD, summary: null });
      state = { ...state, session: null, glow: { d: 0, phase: 'idle' }, today: { ...state.today, focusedMs: state.today.focusedMs + focusedMs, sessions: state.today.sessions + 1 } };
      push();
      return { intent: s.intent, focusedMs, meanD: s.meanD, quality: focusedMs / 60_000, blocks: s.blocksDone };
    },
    startBreak: async (minutes) => {
      if (!state.session) return;
      state = { ...state, glow: { d: 0, phase: 'break' }, session: { ...state.session, blocksDone: state.session.blocksDone + 1, breakOffered: false, block: { kind: 'break', startedAt: now(), plannedMs: (minutes ?? settings.breakMinutes) * 60_000, extensions: 0 } } };
      push();
    },
    resumeWork: async (minutes) => {
      if (!state.session) return;
      state = { ...state, glow: { d: 0, phase: 'focus' }, session: { ...state.session, block: { kind: 'work', startedAt: now(), plannedMs: (minutes ?? settings.workMinutes) * 60_000, extensions: 0 } } };
      push();
    },
    correctActivity: async (label) => {
      if (state.activity) state = { ...state, activity: { ...state.activity, label, source: 'rule' } };
      push();
    },
    setPinned: async (pinned) => {
      state = { ...state, pinned };
      push();
    },
    getSettings: async () => settings,
    saveSettings: async (s) => {
      settings = { ...settings, ...s, ai: { ...settings.ai, ...s.ai } } as B.Settings_Serialize;
      state = { ...state, today: { ...state.today, targetMinutes: settings.dailyTargetMinutes } };
      push();
    },
    history: async (days) => fakeHistory(days),
    ledger: async () => ledger,
    driftTrace: async () => [],
    parkThought: async (text) => {
      if (text.trim()) thoughts = [{ id: thoughts.length + 1, text: text.trim(), createdAt: now(), bucket: null }, ...thoughts];
      return thoughts;
    },
    listThoughts: async () => thoughts,
    deleteThought: async (id) => (thoughts = thoughts.filter((t) => t.id !== id)),
    addAlarm: async (label, at, inMinutes) => {
      const when = at ?? (inMinutes !== null ? now() + inMinutes * 60_000 : null);
      if (when === null) return false;
      state = { ...state, alarms: [...state.alarms, { id: state.alarms.length + 1, at: when, label }].sort((a, b) => a.at - b.at) };
      push();
      return true;
    },
    deleteAlarm: async (id) => {
      state = { ...state, alarms: state.alarms.filter((a) => a.id !== id) };
      push();
    },
    showSurface: async (surface) => subs.surface.forEach((f) => f({ surface, visible: true, near: true })),
    hideSurface: async (surface) => subs.surface.forEach((f) => f({ surface, visible: false, near: false })),
    exportData: async () => 'C:/Users/you/Documents/foci-export.json',
    deleteAllData: async () => null,
    setAiKey: async (_provider, key) => ((aiKey = key.trim() !== ''), null),
    hasAiKey: async () => aiKey,
    getTree: async () => ({ ...tree, gardenOpen: state.glow.phase !== 'focus' }),
    buyItem: async (id) => {
      const it = tree.catalog.find((i) => i.id === id);
      if (!it || tree.dew < it.price) throw new Error('Not enough Dew yet.');
      const kind = id.split('.')[0];
      tree = { ...tree, dew: tree.dew - it.price, owned: [...tree.owned, id], equipped: [...tree.equipped.filter((e) => !e.startsWith(`${kind}.`)), id], species: kind === 'species' ? id : tree.species };
      return tree;
    },
    equipItem: async (id, on) => {
      const kind = id.split('.')[0];
      const rest = tree.equipped.filter((e) => !e.startsWith(`${kind}.`));
      tree = { ...tree, equipped: on ? [...rest, id] : rest, species: kind === 'species' ? (on ? id : 'species.oak') : tree.species };
      return tree;
    },
    useRain: async () => {
      if (tree.rain < 1) throw new Error('No Rain yet.');
      tree = { ...tree, rain: tree.rain - 1 };
      return tree;
    },
  };

  // A small mirror of foci-ai's quick_parse, enough for flows and screenshots.
  api.ask = async (text) => {
    const t = text.trim();
    const lower = t.toLowerCase();
    const mins = /(\d+)\s*(h|hour|hr)/.exec(lower) ? Number(/(\d+)\s*(h|hour|hr)/.exec(lower)?.[1]) * 60 : Number(/(\d+)\s*m/.exec(lower)?.[1] ?? NaN);
    const m = Number.isNaN(mins) ? null : mins;
    if (/^(park|note)/.test(lower)) {
      const what = (t.split(':')[1] ?? t.split(' ').slice(1).join(' ')).trim();
      await api.parkThought(what);
      return { reply: 'Parked for later.', done: [`Parked “${what}”`], source: 'quick' };
    }
    if (/^(remind me|alarm|timer)/.test(lower) && m !== null) {
      const label = t.split(/ to /i)[1]?.trim() ?? 'Reminder';
      await api.addAlarm(label, null, m);
      return { reply: `I'll remind you in ${m} min.`, done: [`Alarm in ${m} min: ${label}`], source: 'quick' };
    }
    if (/^(break|pause)/.test(lower)) {
      await api.startBreak(m);
      return { reply: 'Enjoy the break.', done: [`Break, ${m ?? settings.breakMinutes} min`], source: 'quick' };
    }
    if (/^(stop|end|done|finish)/.test(lower)) {
      const r = await api.endSession();
      return { reply: 'Session ended.', done: [r ? `Ended: ${Math.round(r.focusedMs / 60_000)} min focused` : 'No session running'], source: 'quick' };
    }
    if (/^(start|focus|begin|work on)/.test(lower)) {
      const intent = t.split(/ on /i)[1]?.trim() || 'Focus';
      await api.startSession(intent, m, null);
      return { reply: "Started. I'll stay out of the way.", done: [`Started ${m ?? settings.workMinutes} min on ${intent}`], source: 'quick' };
    }
    return state.aiReady
      ? { reply: `You've focused ${Math.round(state.today.focusedMs / 60_000)} min today.`, done: [], source: 'ai' }
      : { reply: 'I can start a session, take a break, park a thought or set an alarm. Turn on AI in Settings for anything else.', done: [], source: 'help' };
  };

  return {
    kind: 'mock',
    api,
    on: { glow: sub(subs.glow), state: sub(subs.state), surface: sub(subs.surface), notice: sub(subs.notice), ink: sub(subs.ink), hatched: async (cb) => deep.onHatch(cb) },
  };
}
