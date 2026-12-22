import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { JUDGE_SYSTEM, parseVerdict } from './judge.ts';

it('the benchmark measures the prompt the app sends', () => {
  const rs = readFileSync(resolve(import.meta.dirname, '../../../crates/foci-ai/src/judge.rs'), 'utf8');
  const raw = /pub const JUDGE_SYSTEM: &str = "([\s\S]*?)";\r?\n/.exec(rs)?.[1] ?? '';
  expect(raw.replace(/\\\r?\n\s*/g, '').replace(/\\"/g, '"')).toBe(JUDGE_SYSTEM);
});

describe('parseVerdict', () => {
  it('accepts exactly the contract', () => {
    expect(parseVerdict('{"label":"on_task","confidence":0.9}')).toEqual({ label: 'on_task', confidence: 0.9 });
    expect(parseVerdict(' {"label":"neutral","confidence":0} ')).toEqual({ label: 'neutral', confidence: 0 });
  });
  it('rejects fences, prose, bad labels and out-of-range confidence', () => {
    expect(parseVerdict('```json\n{"label":"on_task","confidence":0.9}\n```')).toBeNull();
    expect(parseVerdict('Sure! {"label":"on_task","confidence":0.9}')).toBeNull();
    expect(parseVerdict('{"label":"work","confidence":0.9}')).toBeNull();
    expect(parseVerdict('{"label":"on_task","confidence":1.5}')).toBeNull();
  });
});

import { redact } from './smoke.ts';
describe('redact', () => {
  it('drops account ids and keys from error text', () => {
    expect(redact("Not found for account 'abc-123'")).toBe("Not found for account '<redacted>'");
    expect(redact('bad key nvapi-AbC_12-x')).toBe('bad key nvapi-<redacted>');
  });
});
