import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { loadCases, quantile, report, score } from './bench.ts';

describe('bench', () => {
  it('fixtures parse and every case has an accepted label', () => {
    const cases = loadCases(resolve(import.meta.dirname, '../../../bench/fixtures/judge.jsonl'));
    expect(cases.length).toBeGreaterThanOrEqual(30);
    for (const c of cases) expect(c.expect.every((e) => ['on_task', 'off_task', 'neutral'].includes(e))).toBe(true);
  });
  it('scores accuracy, validity and latency', () => {
    const s = score('m', [
      { ms: 100, label: 'on_task', expect: ['on_task'], error: false },
      { ms: 300, label: null, expect: ['on_task'], error: false },
      { ms: 0, label: null, expect: ['off_task'], error: true },
    ]);
    expect(s).toMatchObject({ n: 3, valid: 1, correct: 1, errors: 1 });
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(3);
    expect(report([s], 'now')).toContain('| m | 33% |');
  });
});
