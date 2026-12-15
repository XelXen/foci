// The living Deep on screen (ADR 0009): the tide of families, a card per leading
// family, and the chronicle as a timeline of what happened while you focused.
import { Baby, ChevronDown, CloudFog, Crown, Egg, Hourglass, Moon, Shell, Sparkles, Swords, TrendingDown, TrendingUp, Trophy, Waves } from 'lucide-react';
import { useState, type ComponentType } from 'react';
import type { ChronicleView, CreatureView, DeepView, FamilyView } from '../bridge';
import { NEUTRAL, Thumb } from '../deep/Thumb';
import { OTHERS, Tide, familyColors } from './Tide';
import './life.css';

const JAWS = { ...NEUTRAL, bite: 0.85 };

const ICON: Record<string, [ComponentType<{ size?: number }>, string]> = {
  hatch: [Egg, 'var(--gold)'],
  mutant: [Sparkles, 'var(--violet)'],
  first: [Sparkles, 'var(--gold)'],
  hunt: [Swords, 'var(--coral)'],
  starve: [Hourglass, 'var(--ink-3)'],
  boom: [TrendingUp, 'var(--green)'],
  crash: [TrendingDown, 'var(--coral)'],
  collapse: [TrendingDown, 'var(--ink-3)'],
  lead: [Crown, 'var(--gold)'],
  record: [Trophy, 'var(--gold)'],
  births: [Baby, 'var(--teal)'],
  crowd: [Waves, 'var(--ocean)'],
  retire: [Shell, 'var(--ink-3)'],
  murk: [CloudFog, 'var(--ink-3)'],
  quiet: [Moon, 'var(--ink-3)'],
};

/** The newcomer, then the most striking news. */
const RANK = ['hatch', 'first', 'mutant', 'hunt', 'lead', 'boom', 'crash', 'collapse', 'record', 'starve', 'murk', 'births', 'retire', 'crowd', 'quiet'];
const FEATURED = new Set(['first', 'mutant']);

export function StoryLine({ e }: { e: ChronicleView }) {
  const [Icon, color] = ICON[e.kind] ?? [Waves, 'var(--ink-3)'];
  return (
    <div className="story" data-kind={e.kind}>
      <span className="story__icon" style={{ color }}><Icon size={13} /></span>
      <span className="story__text">{e.text}</span>
    </div>
  );
}

/** A named mutant gets its portrait. */
function Feature({ e, deep }: { e: ChronicleView; deep?: DeepView }) {
  const c: CreatureView | undefined = deep?.tank.find((x) => x.id === e.creature);
  const sp = c ? deep?.species.find((s) => s.id === c.species) : undefined;
  const gold = e.kind === 'first';
  return (
    <div className="feature" data-gold={gold || undefined}>
      <div className="feature__art">
        {sp && c ? <Thumb kind={sp.kind} colors={sp.colors} genome={c.genome} glow={sp.glow} w={84} h={58} /> : <Sparkles size={26} color={gold ? 'var(--gold)' : 'var(--violet)'} />}
      </div>
      <div className="feature__body">
        <div className="feature__kicker">{gold ? 'A first for your tank' : 'A mutation'}{c?.name ? ` · ${c.name}` : ''}</div>
        <div className="feature__text">{e.text}</div>
      </div>
    </div>
  );
}

/** One block's story: the headline gets room, the rest are lines. */
export function Story({ entries, deep, limit = 99 }: { entries: ChronicleView[]; deep?: DeepView; limit?: number }) {
  const sorted = [...entries].sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind)).slice(0, limit);
  return (
    <>
      {sorted.map((e, i) => (FEATURED.has(e.kind) ? <Feature key={i} e={e} deep={deep} /> : <StoryLine key={i} e={e} />))}
    </>
  );
}

function FamilyCard({ f, color, lead, deep, onFounder }: { f: FamilyView; color: string; lead: boolean; deep: DeepView; onFounder: (id: number) => void }) {
  const sp = deep.species.find((s) => s.id === f.species);
  const prev = f.census.at(-2);
  const delta = prev === undefined ? 0 : f.alive - prev;
  return (
    <button type="button" className="fam" style={{ ['--fam' as string]: color }} disabled={!f.founderHere} onClick={() => onFounder(f.id)}
      aria-label={`${f.name}'s family: ${f.alive} alive, generation ${f.generations}${f.hunters ? `, ${f.hunters} hunters` : ''}`}>
      <div className="fam__art">
        {sp && <Thumb kind={sp.kind} colors={sp.colors} glow={sp.glow} genome={f.hunters > 0 ? JAWS : NEUTRAL} w={76} h={50} />}
        {lead && <span className="fam__crown"><Crown size={12} /></span>}
      </div>
      <div className="fam__name">{f.name}</div>
      <div className="fam__sp">{sp?.name ?? f.species}</div>
      <div className="fam__foot">
        <span className="fam__n">{f.alive}</span>
        <span className="fam__delta" data-dir={delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}>
          {delta > 0 ? <TrendingUp size={11} /> : delta < 0 ? <TrendingDown size={11} /> : null}{delta > 0 ? `+${delta}` : delta < 0 ? delta : 'steady'}
        </span>
      </div>
      <div className="fam__tags">
        <span>Gen {f.generations}</span>
        {f.hunters > 0 && <span className="fam__teeth"><Swords size={10} />{f.hunters}</span>}
        {!f.founderHere && <span>founder retired</span>}
      </div>
    </button>
  );
}

function Families({ deep, colors, onFounder }: { deep: DeepView; colors: Map<number, string>; onFounder: (id: number) => void }) {
  const lead = deep.families[0];
  const top = deep.families.filter((f) => colors.has(f.id));
  const rest = deep.families.filter((f) => !colors.has(f.id));
  return (
    <>
      <div className="fams">
        {top.map((f) => <FamilyCard key={f.id} f={f} color={colors.get(f.id) ?? OTHERS} lead={f === lead && f.alive > 2} deep={deep} onFounder={onFounder} />)}
      </div>
      {rest.length > 0 && (
        <div className="minifams" aria-label="Smaller families">
          {rest.slice(0, 10).map((f) => {
            const sp = deep.species.find((s) => s.id === f.species);
            return (
              <button key={f.id} type="button" className="minifam" disabled={!f.founderHere} onClick={() => onFounder(f.id)}>
                {sp && <Thumb kind={sp.kind} colors={sp.colors} glow={sp.glow} genome={f.hunters > 0 ? JAWS : NEUTRAL} w={26} h={18} />}
                <span>{f.name}</span><b>{f.alive}</b>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

const when = (at: number) => new Date(at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

function Chronicle({ deep }: { deep: DeepView }) {
  const [all, setAll] = useState(false);
  const blocks: ChronicleView[][] = [];
  for (const e of deep.chronicle) {
    const cur = blocks.at(-1);
    if (cur && cur[0]?.block === e.block) cur.push(e);
    else blocks.push([e]);
  }
  const shown = all ? blocks : blocks.slice(0, 5);
  return (
    <section className="surface" aria-label="Chronicle">
      <div className="spread" style={{ marginBottom: 12 }}>
        <span className="t-h2">Chronicle</span>
        <span className="t-label">one focus block at a time</span>
      </div>
      <ol className="chron">
        {shown.map((b, i) => (
          <li key={b[0]?.block} className="chron__block" data-now={i === 0 || undefined}>
            <div className="chron__when t-num">{i === 0 ? 'Latest' : b[0] ? when(b[0].at) : ''}<span>Block {b[0]?.block}</span></div>
            <div className="chron__items"><Story entries={b} deep={deep} /></div>
          </li>
        ))}
      </ol>
      {blocks.length > shown.length && (
        <button type="button" className="chron__more" onClick={() => setAll(true)}><ChevronDown size={14} />Earlier blocks</button>
      )}
    </section>
  );
}

export function Life({ deep, onFounder }: { deep: DeepView; onFounder: (id: number) => void }) {
  if (!deep.families.length) {
    return <p className="t-label" style={{ margin: 0, textAlign: 'center' }}>Each creature you hatch founds a family. Focus feeds them; the chronicle tells what happens.</p>;
  }
  const colors = familyColors(deep.families);
  const total = deep.families.reduce((s, f) => s + f.alive, 0);
  return (
    <>
      <section className="surface tidecard" aria-label="Families">
        <div className="t-h2">The tide of families</div>
        <div className="t-label">{deep.families.length} {deep.families.length === 1 ? 'line' : 'lines'} · {total} creatures in your tank</div>
        <Tide families={deep.families} tide={deep.tide} colors={colors} />
        <Families deep={deep} colors={colors} onFounder={onFounder} />
      </section>
      <Chronicle deep={deep} />
    </>
  );
}
