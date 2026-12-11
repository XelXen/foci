import { describe, expect, it } from 'vitest';
import { parseVerdict } from './judge.ts';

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
