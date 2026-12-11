// Spike 4: list models, run judge calls on a few small models, measure TTFT.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { OpenAiCompatClient, isChatModel, isVisionModel } from './client.ts';
import { JUDGE_SYSTEM, judgeUser, parseVerdict, type JudgeCase } from './judge.ts';
import { TokenBucket } from './ratelimit.ts';

const cases: (JudgeCase & { expect: string })[] = [
  { intent: 'Fix the login bug in our Rust API', app: 'code.exe', title: 'auth.rs - api - Visual Studio Code', expect: 'on_task' },
  { intent: 'Fix the login bug in our Rust API', app: 'chrome.exe', domain: 'youtube.com', title: 'lofi hip hop radio - beats to relax/study to - YouTube', expect: 'off_task' },
  { intent: 'Learn Rust lifetimes', app: 'chrome.exe', domain: 'youtube.com', title: 'Rust Lifetimes Explained in 20 Minutes - YouTube', expect: 'on_task' },
];

/** Prefer small/fast instruct models for the judge role; chosen from the live catalog. */
export function pickJudgeCandidates(ids: string[], max = 10): string[] {
  // Judge needs a fast, non-reasoning model: reasoning models burn the token budget before answering.
  const small = ids.filter(
    (id) =>
      isChatModel(id) &&
      !/reason/i.test(id) &&
      /(^|[-_/])(1b|2b|3b|4b|7b|8b|9b|12b|e4b|a3b|mini|small|nano|flash|lite|bolt|lightning|xs)([-_.]|$)/i.test(id),
  );
  return small.slice(0, max);
}

export async function smoke(client: OpenAiCompatClient, outDir: string, only?: string[]): Promise<void> {
  const models = await client.listModels();
  const ids = models.map((m) => m.id).sort();
  const chat = ids.filter(isChatModel);
  console.log(`catalog: ${ids.length} models, ${chat.length} chat-capable, ${ids.filter(isVisionModel).length} vision-ish`);
  const picks = only?.length ? only : pickJudgeCandidates(chat);
  console.log(`judge candidates: ${picks.join(', ')}`);

  const rows = [];
  for (const model of picks) {
    for (const c of cases) {
      try {
        const r = await client.chat(model, [
          { role: 'system', content: JUDGE_SYSTEM },
          { role: 'user', content: judgeUser(c) },
        ], { temperature: 0, max_tokens: 64 });
        const v = parseVerdict(r.text);
        rows.push({ model, expect: c.expect, label: v?.label ?? null, validJson: v !== null, ttftMs: Math.round(r.ttftMs), totalMs: Math.round(r.totalMs), retries: r.retries });
        console.log(`${model.padEnd(48)} ttft=${String(Math.round(r.ttftMs)).padStart(5)}ms total=${String(Math.round(r.totalMs)).padStart(5)}ms json=${v ? 'ok ' : 'BAD'} ${v?.label ?? JSON.stringify(r.text.slice(0, 40))} (want ${c.expect})`);
      } catch (e) {
        rows.push({ model, expect: c.expect, error: redact(String(e)).slice(0, 200) });
        console.log(`${model.padEnd(48)} ERROR ${String(e).slice(0, 120)}`);
      }
    }
  }
  mkdirSync(outDir, { recursive: true });
  const file = resolve(outDir, `smoke-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), catalogSize: ids.length, chatModels: chat, rows }, null, 2));
  console.log(`wrote ${file}`);
}

export function defaultBucket(): TokenBucket {
  // Free tier is commonly ~40 RPM; run at 80% until a 429 teaches us otherwise.
  return new TokenBucket(32, 4);
}

/** Provider error bodies can name the account; never write that to results. */
export function redact(msg: string): string {
  return msg.replace(/for account '[^']*'/g, "for account '<redacted>'").replace(/nvapi-[\w-]+/g, 'nvapi-<redacted>');
}
