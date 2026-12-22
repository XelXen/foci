// What the mock puts in front, and how it reads a goal: a few words of what the real
// classifier does (crates/foci-core, config/goals.toml). `?sees=` picks a window.
import type * as B from './bindings';

type Activity = B.ActivityView_Serialize;

const base = { freeMs: null, label: 'onTask', class: 'onTask', checking: false } as const;

export const WINDOWS: Record<string, Activity> = {
  work: { ...base, place: 'VS Code', placeKey: 'code', kind: 'Code tools', title: 'auth.rs — api', why: { type: 'tool' } },
  fits: { ...base, place: 'Google Docs', placeKey: 'docs.google.com', kind: 'Writing and notes', title: 'Release notes - Google Docs', why: { type: 'fits' } },
  about: { ...base, place: 'YouTube', placeKey: 'youtube.com', kind: 'Video', title: 'The French Revolution explained - YouTube', why: { type: 'about', word: 'revolution' } },
  beside: { ...base, place: 'Gmail', placeKey: 'mail.google.com', kind: 'Email', title: 'Inbox - Gmail', label: 'beside', class: 'neutral', why: { type: 'beside' }, freeMs: 150_000 },
  lure: { ...base, place: 'Reddit', placeKey: 'reddit.com', kind: 'Social feeds', title: 'r/funny - Reddit', label: 'offTask', class: 'offTask', why: { type: 'lure' } },
  new: { ...base, place: 'acme-wiki.example', placeKey: 'acme-wiki.example', kind: null, title: 'Onboarding - Acme Wiki', label: 'unknown', class: 'neutral', why: { type: 'new' } },
  call: { ...base, place: 'Zoom', placeKey: 'zoom', kind: 'Calls', title: 'Zoom Meeting', label: 'neutral', class: 'neutral', why: { type: 'call' } },
  music: { ...base, place: 'Spotify', placeKey: 'spotify', kind: 'Music', title: 'Focus playlist', label: 'neutral', class: 'neutral', why: { type: 'calm' } },
  private: { ...base, place: 'Private window', placeKey: null, kind: null, title: '', label: 'offTask', class: 'offTask', why: { type: 'lure' } },
};

const KINDS: [name: string, words: RegExp][] = [
  ['Coding', /\b(cod\w+|bugs?|debug\w*|deploy\w*|refactor\w*|ship)\b/],
  ['Writing', /\b(writ\w+|draft\w*|essays?|reports?|notes)\b/],
  // The real one knows many more subjects.
  ['Studying', /\b(study\w*|revis\w+|exams?|homework|learn\w*|biology|chemistry|physics|history|math|calculus)\b/],
  ['Email', /\b(e-?mails?|inbox)\b/],
  ['Design', /\b(design\w*|mock-?ups?|logos?)\b/],
];
const SUBJECT = /^(biology|chemistry|physics|history|math|calculus)$/;
const PLAIN = new Set('the a an and or of to for on in at by with from my our your fix make do get finish start continue work new last next login review'.split(' '));

export function readGoal(text: string): B.GoalView {
  const t = text.toLowerCase();
  const kinds = KINDS.filter(([, re]) => re.test(t)).map(([name]) => name);
  const about = (t.match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !PLAIN.has(w) && (SUBJECT.test(w) || !KINDS.some(([, re]) => re.test(w))));
  return { kinds, about };
}
