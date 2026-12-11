import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASK_SYSTEM, matches, parseAsk } from './ask.ts';

describe('ask protocol', () => {
  it('matches the prompt the app sends', () => {
    const rs = readFileSync(resolve(import.meta.dirname, '../../../crates/foci-ai/src/ask.rs'), 'utf8');
    const raw = /pub const ASK_SYSTEM: &str = "([\s\S]*?)";\r?\n/.exec(rs)?.[1] ?? '';
    const rust = raw.replace(/\\\r?\n\s*/g, '').replace(/\\"/g, '"');
    expect(rust).toBe(ASK_SYSTEM);
  });

  it('parses strict replies only', () => {
    expect(parseAsk('{"reply":"ok","actions":[{"tool":"end_session","args":{}}]}')?.actions).toEqual([{ tool: 'end_session', args: {} }]);
    expect(parseAsk('```json\n{"reply":"ok","actions":[]}\n```')?.reply).toBe('ok');
    expect(parseAsk('Sure, starting now')).toBeNull();
    expect(parseAsk('{"actions":[]}')).toBeNull();
  });

  it('scores tool sets order-free with arg constraints', () => {
    const e = [{ tool: 'start_session', args: { 'intent~': 'report', minutes: 25 } }, { tool: 'park_thought', args: {} }];
    expect(matches(e, [{ tool: 'park_thought', args: { text: 'x' } }, { tool: 'start_session', args: { intent: 'Q4 Report', minutes: 25 } }])).toBe(true);
    expect(matches(e, [{ tool: 'start_session', args: { intent: 'Q4 Report', minutes: 50 } }, { tool: 'park_thought', args: {} }])).toBe(false);
    expect(matches([], [{ tool: 'end_session', args: {} }])).toBe(false);
    expect(matches([], [])).toBe(true);
  });
});
