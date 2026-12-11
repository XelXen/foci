// The judge prompt contract (PLAN.md §1.4): {intent, app, domain, title} → {label, confidence}.

export interface JudgeCase {
  intent: string;
  app: string;
  domain?: string;
  title: string;
}

export interface JudgeVerdict {
  label: 'on_task' | 'off_task' | 'neutral';
  confidence: number;
}

export const JUDGE_SYSTEM =
  'You classify whether the user\'s current window matches their stated work intent. ' +
  'Reply with ONLY a JSON object: {"label":"on_task"|"off_task"|"neutral","confidence":0..1}. ' +
  'neutral = system UI, file pickers, meetings, or truly ambiguous. ' +
  'Social feeds, entertainment, shopping and news are off_task unless the title itself clearly serves the intent. ' +
  'No prose, no code fences.';

export function judgeUser(c: JudgeCase): string {
  return JSON.stringify({ intent: c.intent, app: c.app, domain: c.domain ?? null, title: c.title });
}

/** Strict parse: the whole reply must be one JSON object with the right shape. */
export function parseVerdict(text: string): JudgeVerdict | null {
  const t = text.trim();
  if (!t.startsWith('{') || !t.endsWith('}')) return null;
  try {
    const v = JSON.parse(t) as Partial<JudgeVerdict>;
    const okLabel = v.label === 'on_task' || v.label === 'off_task' || v.label === 'neutral';
    const okConf = typeof v.confidence === 'number' && v.confidence >= 0 && v.confidence <= 1;
    return okLabel && okConf ? { label: v.label!, confidence: v.confidence! } : null;
  } catch {
    return null;
  }
}
