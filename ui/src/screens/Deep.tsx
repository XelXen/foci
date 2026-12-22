// The Deep: the living tank, how far down you are, and your collection.
import { ArrowDown, Dna, Fish, Users, Waves } from 'lucide-react';
import { useState } from 'react';
import type { Commands, CreatureView, DeepView, FociState, SpeciesView } from '../bridge';
import { Bar, Segmented } from '../components/ui';
import { Tank } from '../deep/Tank';
import { plural } from '../design/format';
import { Awards, Decor, Guide } from './Collection';
import { Life } from './Life';

type Drawer = 'life' | 'guide' | 'decor' | 'awards';

/** Set once a creature was met or fed: then the tank needs no words. */
const MET = 'foci.met';

export function Deep({ deep, s, api, live, spotlight, onDeep, onCreature, onSpecies }: {
  deep: DeepView;
  s: FociState;
  api: Commands;
  live: boolean;
  spotlight: number | null;
  onDeep: (d: DeepView) => void;
  onCreature: (c: CreatureView) => void;
  onSpecies: (sp: SpeciesView) => void;
}) {
  const [drawer, setDrawer] = useState<Drawer>(deep.families.length ? 'life' : 'guide');
  const [met, setMet] = useState(() => localStorage.getItem(MET) !== null);
  const zone = deep.zones[deep.zone];
  const next = deep.zones[deep.zone + 1];
  const murk = s.session && s.glow.phase === 'focus' ? (s.glow.d ?? 0) : 0;
  const found = deep.species.filter((x) => x.found > 0).length;
  const pick = (id: number | null) => {
    if (deep.tank.length) {
      localStorage.setItem(MET, '1');
      setMet(true);
    }
    const c = id === null ? undefined : deep.tank.find((x) => x.id === id);
    if (c) onCreature(c);
  };
  return (
    <>
      <div className="tankwrap">
        <Tank deep={deep} murk={murk} active={live} height={268} onPick={pick} spotlight={spotlight} />
        <div className="tankwrap__hud">
          <span className="glasschip"><ArrowDown size={13} />{zone?.name} · {Math.round(deep.depthM).toLocaleString()} m</span>
          <span className="glasschip"><Fish size={13} />{deep.tank.length}</span>
        </div>
        {!(met && deep.tank.length) && (
          <div className="tankwrap__hint">
            <span className="glasschip" style={{ fontWeight: 500, opacity: 0.85 }}>{deep.tank.length ? 'Tap a creature to meet it · tap water to feed' : 'Finish a focus block to hatch your first creature'}</span>
          </div>
        )}
      </div>
      <section className="surface">
        <div className="spread" style={{ marginBottom: 10 }}>
          <span className="t-h2">{next ? `Next: ${next.name}` : 'The very bottom'}</span>
          <span className="t-label t-num">{deep.hours.toFixed(1)} h{next ? ` / ${next.hours} h` : ''}</span>
        </div>
        <Bar tone="ocean" value={next && zone ? (deep.hours - zone.hours) / (next.hours - zone.hours) : 1} label="Depth progress" />
        <div className="hstack" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <span className="chip2"><Waves size={13} />{found}/{deep.species.length} species</span>
          <span className="chip2"><Dna size={13} />Generation {deep.generations}</span>
          {deep.families.length > 0 && <span className="chip2"><Users size={13} />{plural(deep.families.length, 'family', 'families')}</span>}
        </div>
      </section>
      <Segmented<Drawer> label="Collection" value={drawer} onChange={setDrawer} options={[{ value: 'life', label: 'Life' }, { value: 'guide', label: 'Field guide' }, { value: 'decor', label: 'Decor' }, { value: 'awards', label: 'Awards' }]} />
      {drawer === 'life' && <Life deep={deep} onFounder={pick} />}
      {drawer === 'guide' && <Guide deep={deep} onSpecies={onSpecies} />}
      {drawer === 'decor' && <Decor deep={deep} api={api} onDeep={onDeep} />}
      {drawer === 'awards' && <Awards deep={deep} />}
    </>
  );
}
