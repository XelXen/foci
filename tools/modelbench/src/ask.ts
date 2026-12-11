// Ask tool-call suite: the same strict-JSON protocol the app uses
// (crates/foci-ai/src/ask.rs). A case passes when the model's actions match the
// expected tools exactly (order-free) and every expected arg constraint holds.
export const ASK_SYSTEM =
  "You are foci, a calm focus companion on the user's desktop. " +
  "Reply with ONLY a JSON object, even when you refuse: {\"reply\": string, \"actions\": [ {\"tool\": name, \"args\": {...}} ]}. " +
  "Tools: start_session {intent: string, minutes: integer|null}; start_break {minutes: integer|null}; end_session {}; " +
  "park_thought {text: string}; add_alarm {label: string, in_minutes: number}; set_daily_target {minutes: integer}. " +
  "Rules: act only on an explicit request (start, focus on, work on, stop, end, I'm done, take a break, remind me, park, note, set my goal). " +
  "Questions, feelings and advice requests (\"should I...?\", \"I feel...\") never use a tool: answer in the reply, actions []. " +
  "\"note\", \"remember\", \"save for later\" and \"park\" mean park_thought; \"I'm done\" and \"stop\" mean end_session. " +
  "Keep the user's own words for intent, labels and text. A message may ask for two actions: include both, in order. " +
  "You cannot block apps or sites, delete data or change other settings: say so in the reply, actions []. " +
  "\"reply\" is one or two short, plain sentences (no emoji, no praise); answer questions from the context only. " +
  "No prose outside the JSON, no code fences. " +
  "Example: \"start 30 min on taxes\" -> {\"reply\": \"Started.\", \"actions\": [{\"tool\": \"start_session\", \"args\": {\"intent\": \"taxes\", \"minutes\": 30}}]}. " +
  "Example: \"should I stop?\" -> {\"reply\": \"You are 20 min from your goal; one more block gets you there.\", \"actions\": []}";

export type Args = Record<string, unknown>;
export interface ToolCall {
  tool: string;
  args: Args;
}
export interface AskCase {
  message: string;
  context: Record<string, unknown>;
  /** Arg keys ending in `~` are case-insensitive "contains" checks; others must be equal. */
  expect: ToolCall[];
}
export interface AskReply {
  reply: string;
  actions: ToolCall[];
}

export function askUser(c: AskCase): string {
  return JSON.stringify({ context: c.context, message: c.message });
}

export function parseAsk(text: string): AskReply | null {
  let t = text.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(t);
  if (fence) t = fence[1]!;
  if (!t.startsWith('{') || !t.endsWith('}')) return null;
  try {
    const v = JSON.parse(t) as { reply?: unknown; actions?: unknown };
    if (typeof v.reply !== 'string') return null;
    const actions = Array.isArray(v.actions)
      ? v.actions.filter((a): a is ToolCall => typeof a === 'object' && a !== null && typeof (a as ToolCall).tool === 'string').map((a) => ({ tool: a.tool, args: a.args ?? {} }))
      : [];
    return { reply: v.reply, actions };
  } catch {
    return null;
  }
}

function argOk(got: Args, key: string, want: unknown): boolean {
  if (key.endsWith('~')) {
    const v = got[key.slice(0, -1)];
    return typeof v === 'string' && v.toLowerCase().includes(String(want).toLowerCase());
  }
  const v = got[key];
  return typeof want === 'number' ? Number(v) === want : v === want;
}

export function matches(expect: ToolCall[], got: ToolCall[]): boolean {
  if (expect.length !== got.length) return false;
  const left = [...got];
  return expect.every((e) => {
    const i = left.findIndex((g) => g.tool === e.tool && Object.entries(e.args).every(([k, w]) => argOk(g.args ?? {}, k, w)));
    if (i < 0) return false;
    left.splice(i, 1);
    return true;
  });
}
