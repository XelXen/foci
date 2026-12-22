// Is a window work for a goal? The rules the app uses, for the windows this page shows:
// crates/foci-core/src/{words,goal,classify}.rs. goals.json holds the app's vocabulary, and
// scripts/judge.test.mjs compares the answers with the app's own.

const WORD = /[\p{L}\p{N}]/u;

/** Lowercase words. `+` and `#` stay when they end a word (c++), apostrophes vanish. */
export function words(text) {
  const out = [];
  let word = '', signed = false;
  const flush = () => { if (word) out.push(word); word = ''; signed = false; };
  for (const c of text) {
    if (c === "'" || c === '\u2019') continue;
    if ((c === '+' || c === '#') && word) { word += c; signed = true; } else if (WORD.test(c)) { if (signed) flush(); word += c.toLowerCase(); } else flush();
  }
  flush();
  return out;
}

/** One or more words in a row; "essay*" also matches words that go on after it. */
class Pattern {
  constructor(text) {
    const t = text.trim();
    this.open = t.endsWith('*');
    this.words = words(this.open ? t.slice(0, -1) : t);
  }
  /** Every place it appears in `text`, as [from, to]. */
  all(text) {
    const n = this.words.length, out = [];
    if (n) for (let i = 0; i + n <= text.length; i++) if (this.words.every((p, k) => (k === n - 1 && this.open ? text[i + k].startsWith(p) : text[i + k] === p))) out.push([i, i + n]);
    return out;
  }
  in(text) { return this.all(text).length > 0; }
}
const patterns = (list = []) => list.map((t) => new Pattern(t)).filter((p) => p.words.length);
const any = (ps, text) => ps.some((p) => p.in(text));

const ENDINGS = new Set(['', 'e', 's', 'es', 'ed', 'd', 'er', 'ers', 'r', 'rs', 'ing', 'ings', 'y', 'ies', 'ied', 'ic', 'ics', 'ical', 'ist', 'ists', 'al', 'ly', 'n', 'ns']);
/** The same word in another form: lifetime/lifetimes, history/historical. Not react/reaction. */
export function sameWord(a, b) {
  if (a === b) return true;
  const A = [...a], B = [...b];
  let stem = 0;
  while (stem < A.length && stem < B.length && A[stem] === B[stem]) stem++;
  const [short, long] = [A.slice(stem).join(''), B.slice(stem).join('')].sort((x, y) => x.length - y.length);
  if (stem < 3) return false;
  if (short === '' && (long === 's' || long === 'es')) return true;
  if (stem < 4) return false;
  return (ENDINGS.has(short) && ENDINGS.has(long)) || (short === 'e' && (long === 'ion' || long === 'ions'));
}

export class Judge {
  constructor(data) {
    this.ignore = new Set(data.ignore);
    for (const [k, list] of Object.entries(data.titles)) this[k] = patterns(list);
    this.works = data.goal.map((w) => ({
      ...w, doing: [...patterns(w.doing).map((p) => [p, false]), ...patterns(w.about).map((p) => [p, true])],
      also: (w.also ?? []).map((a) => a.replace(/\.+$/, '')), shows: patterns(w.shows),
    }));
    this.subjects = data.subject.map((s) => ({ ...s, words: patterns(s.words) }));
  }

  /** What a goal is about: kinds of work, subjects, and words of its own. */
  read(text) {
    const tokens = words(text.replaceAll("'s", '').replaceAll('\u2019s', ''));
    const spent = tokens.map(() => false), known = tokens.map(() => false), works = [], subjects = [], own = [];
    const keep = (type, p, text) => { if (!own.some((o) => o.type === type && o.p === p && o.text === text)) own.push({ type, p, text }); };
    this.works.forEach((w, i) => {
      let hit = false;
      for (const [p, about] of w.doing) for (const [a, b] of p.all(tokens)) {
        hit = true; spent.fill(true, a, b);
        if (about) keep('activity', p, tokens.slice(a, b).join(' '));
      }
      if (hit) works.push(i);
    });
    const named = works.length;
    this.subjects.forEach((s, i) => {
      let hit = false;
      for (const p of s.words) for (const [a, b] of p.all(tokens)) { hit = true; known.fill(true, a, b); keep('subject', p, tokens.slice(a, b).join(' ')); }
      if (!hit) return;
      subjects.push(i);
      const w = this.works.findIndex((x) => x.id === s.implies);
      if (w >= 0 && !works.includes(w)) works.push(w);
    });
    tokens.forEach((t, i) => { if ([...t].length >= 3 && /\p{L}/u.test(t) && !this.ignore.has(t) && !spent[i] && !known[i]) own.push({ type: 'word', text: t }); });
    return {
      words: tokens, works, named, subjects, own, spent, open: !works.length && !own.length,
      kinds: works.map((i) => this.works[i].name), about: [...new Set(own.map((o) => o.text))],
    };
  }

  /** This window, for this goal. `label`: work, beside, away or wait. */
  weigh(goal, window, place) {
    const say = (label, why, word) => ({ label, why, word });
    const title = words(window.title), ownName = [...words(place.name), ...words(window.site ?? place.name)];
    const desk = place.stance === 'tool' || place.stance === 'helper' || place.stance === 'contact';
    if (desk && this.isElsewhere(goal, place, title.filter((t) => !ownName.includes(t)))) return say('beside', 'beside');
    if (this.fits(goal, place, title)) return say('work', 'fits');
    if (place.calls && any(this.call, title)) return say('wait', 'call');
    const fun = this.leisure.some((p) => p.in(title) && !p.in(goal.words)), about = fun ? null : this.about(goal, title, ownName), named = this.named(goal, place);
    if (place.stance === 'calm') { const a = this.about(goal, title, []); return a && !a.aside ? say('work', 'about', a.word) : say('wait', 'calm'); }
    if (place.stance === 'helper') return say('work', 'helps');
    if (place.stance === 'tool' && this.isBroad(goal)) return say('work', 'tool');
    if (place.stance === 'contact' && goal.open) return say('wait', 'calm');
    if (place.stance !== 'lure') {
      if (named === 'yes') return say('work', 'named');
      return about && (!about.aside || place.stance === 'tool') ? say('work', 'about', about.word) : say('beside', 'beside');
    }
    if (named === 'yes' && !fun) return say('work', 'named');
    if (place.mixed && !fun && any(this.calm, title)) return say('wait', 'calm');
    if (about) return say('work', 'about', about.word);
    const lesson = place.mixed && !fun && any(this.teaching, title);
    if (lesson && this.helpsByTeaching(goal, title)) return say('work', 'lesson');
    return named !== 'no' || lesson ? say('beside', 'beside') : say('away', 'lure');
  }

  fits(goal, place, title) {
    return goal.works.some((i) => { const w = this.works[i]; return w.work.includes(place.kind) || w.also.includes(place.key) || (place.stance === 'tool' && any(w.shows, title)); });
  }

  helpsByTeaching(goal, title) {
    const about = this.subjects.filter((s) => any(s.words, title));
    const other = goal.subjects.length ? about.length > 0 : this.isNarrow(goal) && about.some((s) => s.apart);
    return goal.works.slice(0, goal.named || undefined).some((i) => { const w = this.works[i]; return w.learns ? !other : w.doing.some(([p]) => p.in(title)); });
  }

  isBroad(goal) { return !goal.works.length || (!goal.subjects.length && goal.works.some((i) => this.works[i].broad)); }
  isNarrow(goal) { return goal.works.length > 0 && goal.works.every((i) => this.works[i].narrow); }

  /** The right tool with something else in it: a biology essay while fixing a bug. */
  isElsewhere(goal, place, title) {
    const ours = (w) => w.work[0] === place.kind || w.doing.some(([p]) => p.in(title));
    if (this.isNarrow(goal) ? goal.works.some((i) => ours(this.works[i])) : !goal.subjects.length) return false;
    if (this.about(goal, title, [])) return false;
    const apart = title.map(() => false);
    for (const s of this.subjects) for (const p of s.words) for (const [a, b] of p.all(title)) { if (!s.apart) return false; apart.fill(true, a, b); }
    const enough = place.schoolwork || (place.stance === 'helper' && title.length <= 2);
    return apart.some((x, i) => x && (apart[i + 1] || enough || any(this.schoolwork, title.slice(Math.max(0, i - 2), i + 3))));
  }

  /** The word of the goal a title shares. `aside`: it alone says little. */
  about(goal, title, not) {
    const o = goal.own.filter((x) => !words(x.text).every((w) => not.includes(w))).find((x) => (x.type === 'word' ? title.some((t) => sameWord(x.text, t)) : x.p.in(title)));
    if (o) return { word: o.text, aside: o.type === 'word' && goal.own.some((x) => x.type === 'subject') };
    for (const i of goal.subjects) for (const p of this.subjects[i].words) { const [r] = p.all(title); if (r) return { word: title.slice(...r).join(' '), aside: true }; }
    return null;
  }

  /** Does the goal name the place? "Edit my YouTube video" does so only in passing. */
  named(goal, place) {
    for (const n of place.names) {
      const [r] = new Pattern(n).all(goal.words);
      if (r) return goal.spent.slice(...r).every(Boolean) && goal.words.length > r[1] - r[0] ? 'passing' : 'yes';
    }
    return 'no';
  }
}

/** The reasons, in the words the app uses for them. */
export function reason({ why, word }) {
  return {
    fits: 'Fits your goal', named: 'Your goal names it', about: `About “${word}”, like your goal`, lesson: 'A lesson, so it counts', helps: 'Helps with any goal', tool: 'A work tool',
    beside: 'Not this goal, fine for 4 min', lure: 'Pulls away from your goal', calm: 'The glow waits here', call: 'On a call, so the glow waits',
  }[why];
}
