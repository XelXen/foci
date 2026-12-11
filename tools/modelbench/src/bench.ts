// Full judge benchmark: every candidate model over bench/fixtures/judge.jsonl.
// Scores accuracy (label in the accepted set), strict-JSON validity and
// latency, then writes results JSON and bench/REPORT.md.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { OpenAiCompatClient } from './client.ts';
import { ASK_SYSTEM, askUser, matches, parseAsk, type AskCase } from './ask.ts';
import { JUDGE_SYSTEM, judgeUser, parseVerdict, type JudgeCase } from './judge.ts';

export interface BenchCase extends JudgeCase {
  expect: string[];
}

export interface ModelScore {
  model: string;
  n: number;
  valid: number;
  correct: number;
  accuracy: number;
  validity: number;
  p50Ms: number;
  p95Ms: number;
  errors: number;
}

export function loadCases<T = BenchCase>(path: string): T[] {
  return readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as T);
}

export function quantile(xs: number[], q: number): number {
  if (xs.length === 0) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
}

export function score(model: string, rows: { ms: number; label: string | null; expect: string[]; error: boolean }[]): ModelScore {
  const ok = rows.filter((r) => !r.error);
  const valid = ok.filter((r) => r.label !== null).length;
  const correct = ok.filter((r) => r.label !== null && r.expect.includes(r.label)).length;
  const ms = ok.map((r) => r.ms);
  return {
    model,
    n: rows.length,
    valid,
    correct,
    accuracy: rows.length ? correct / rows.length : 0,
    validity: rows.length ? valid / rows.length : 0,
    p50Ms: Math.round(quantile(ms, 0.5)),
    p95Ms: Math.round(quantile(ms, 0.95)),
    errors: rows.length - ok.length,
  };
}

export function report(scores: ModelScore[], when: string): string {
  const ranked = [...scores].sort((a, b) => b.accuracy - a.accuracy || a.p50Ms - b.p50Ms);
  const lines = [
    '# modelbench: judge',
    '',
    `Run ${when} over \`bench/fixtures/judge.jsonl\` (${scores[0]?.n ?? 0} cases). Accuracy counts a reply as right when its label is in the case's accepted set; validity is strict JSON per \`parseVerdict\`. Latency is the request's own time (network + generation), excluding rate-limiter queueing.`,
    '',
    '| Model | Accuracy | Valid JSON | p50 ms | p95 ms | Errors |',
    '|---|---|---|---|---|---|',
    ...ranked.map((s) => `| ${s.model} | ${(s.accuracy * 100).toFixed(0)}% | ${(s.validity * 100).toFixed(0)}% | ${s.p50Ms} | ${s.p95Ms} | ${s.errors} |`),
    '',
    'Routing (`config/model-routing.json`) takes the most accurate models whose p95 fits the judge budget (2 s), fastest first among ties.',
    '',
  ];
  return lines.join('\n');
}

export async function bench(client: OpenAiCompatClient, root: string, models: string[]): Promise<ModelScore[]> {
  const cases = loadCases(resolve(root, 'bench/fixtures/judge.jsonl'));
  const scores: ModelScore[] = [];
  for (const model of models) {
    const rows = [];
    for (const c of cases) {
      const t0 = performance.now();
      try {
        const r = await client.chat(model, [{ role: 'system', content: JUDGE_SYSTEM }, { role: 'user', content: judgeUser(c) }], { max_tokens: 40, temperature: 0 });
        // The client's own request time: excludes waiting in the rate limiter.
        rows.push({ ms: r.totalMs, label: parseVerdict(r.text)?.label ?? null, expect: c.expect, error: false });
      } catch {
        rows.push({ ms: performance.now() - t0, label: null, expect: c.expect, error: true });
      }
    }
    const s = score(model, rows);
    console.log(`${model}: ${(s.accuracy * 100).toFixed(0)}% acc, ${(s.validity * 100).toFixed(0)}% valid, p50 ${s.p50Ms} ms`);
    scores.push(s);
  }
  const when = new Date().toISOString();
  mkdirSync(resolve(root, 'bench/results'), { recursive: true });
  writeFileSync(resolve(root, `bench/results/judge-${when.replace(/[:.]/g, '-')}.json`), JSON.stringify(scores, null, 2));
  writeFileSync(resolve(root, 'bench/REPORT.md'), report(scores, when));
  return scores;
}

/** Tool-call suite: a reply is correct when its actions match the case exactly. */
export async function benchAsk(client: OpenAiCompatClient, root: string, models: string[]): Promise<ModelScore[]> {
  const cases = loadCases<AskCase>(resolve(root, 'bench/fixtures/ask.jsonl'));
  const scores: ModelScore[] = [];
  for (const model of models) {
    const rows = [];
    for (const c of cases) {
      const t0 = performance.now();
      try {
        const r = await client.chat(model, [{ role: 'system', content: ASK_SYSTEM }, { role: 'user', content: askUser(c) }], { max_tokens: 300, temperature: 0 });
        const p = parseAsk(r.text);
        // Reuse score(): label is 'ok' when the actions match, 'wrong' when valid but not.
        rows.push({ ms: r.totalMs, label: p ? (matches(c.expect, p.actions) ? 'ok' : 'wrong') : null, expect: ['ok'], error: false });
      } catch {
        rows.push({ ms: performance.now() - t0, label: null, expect: ['ok'], error: true });
      }
    }
    const s = score(model, rows);
    console.log(`${model}: ${(s.accuracy * 100).toFixed(0)}% tools, ${(s.validity * 100).toFixed(0)}% valid, p50 ${s.p50Ms} ms`);
    scores.push(s);
  }
  const when = new Date().toISOString();
  mkdirSync(resolve(root, 'bench/results'), { recursive: true });
  writeFileSync(resolve(root, `bench/results/ask-${when.replace(/[:.]/g, '-')}.json`), JSON.stringify(scores, null, 2));
  const ranked = [...scores].sort((a, b) => b.accuracy - a.accuracy || a.p50Ms - b.p50Ms);
  writeFileSync(
    resolve(root, 'bench/REPORT-ask.md'),
    [
      '# modelbench: ask (tool calls)',
      '',
      `Run ${when} over \`bench/fixtures/ask.jsonl\` (${cases.length} cases: single tools, two-tool requests, questions that must not act, and refusals such as blocking sites or deleting data). A case passes only when the actions match exactly (order-free, arg constraints per case).`,
      '',
      '| Model | Tool accuracy | Valid JSON | p50 ms | p95 ms | Errors |',
      '|---|---|---|---|---|---|',
      ...ranked.map((s) => `| ${s.model} | ${(s.accuracy * 100).toFixed(0)}% | ${(s.validity * 100).toFixed(0)}% | ${s.p50Ms} | ${s.p95Ms} | ${s.errors} |`),
      '',
    ].join('\n'),
  );
  return scores;
}
