// The website's copy of the goal rules (site/js/judge.js) against the app's own answers
// (tests/goals/site.json, written by crates/foci-core/tests/site.rs). `node --test scripts/judge.test.mjs`
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Judge, sameWord, words } from '../site/js/judge.js';

const read = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));
const LETTER = { work: 'w', beside: 'b', away: 'x', wait: 'n' };

test('the page says what the app says', async () => {
  const [data, page, says] = await Promise.all(['site/js/goals.json', 'site/js/windows.json', 'tests/goals/site.json'].map(read));
  const judge = new Judge(data);
  for (const want of says) {
    const goal = judge.read(want.goal);
    assert.deepEqual({ kinds: goal.kinds, about: goal.about }, { kinds: want.kinds, about: want.about }, want.goal);
    page.windows.forEach((w, i) => {
      const v = judge.weigh(goal, w, data.places[i]);
      const got = [LETTER[v.label], v.why, v.word ?? null];
      assert.deepEqual(got, [want.says[i], want.why[i].type, want.why[i].word ?? null], `${want.goal} / ${w.title}`);
    });
  }
  assert.ok(says.length > 50);
});

test('words, and the same word in another form', () => {
  assert.deepEqual(words('Let\u2019s Play: #8 a+b, C++/C#'), ['lets', 'play', '8', 'a+', 'b', 'c++', 'c#']);
  assert.ok(sameWord('history', 'historical') && !sameWord('react', 'reaction') && !sameWord('car', 'care'));
});
