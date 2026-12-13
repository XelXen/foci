// What the user sees after tapping a creature in the tank or the field guide.
import { Sparkles } from 'lucide-react';
import type { CreatureView, SpeciesView } from '../bridge';
import { Bar } from '../components/ui';
import { Thumb } from '../deep/Thumb';
import { rarityColor } from '../design/tokens';

const GENES: [keyof CreatureView['genome'], string][] = [['size', 'Size'], ['speed', 'Speed'], ['glow', 'Glow'], ['eyes', 'Eyes'], ['fins', 'Fins'], ['schooling', 'Schooling']];

export function CreatureCard({ species, creature }: { species: SpeciesView; creature?: CreatureView }) {
  const born = creature ? new Date(creature.bornAt) : null;
  return (
    <div className="vstack" style={{ gap: 14 }}>
      <div style={{ display: 'grid', placeItems: 'center', padding: '8px 0', borderRadius: 18, background: `radial-gradient(closest-side, ${rarityColor[species.rarity]}22, transparent)` }}>
        <Thumb kind={species.kind} colors={species.colors} genome={creature?.genome} glow={species.glow} w={200} h={120} />
      </div>
      <div style={{ textAlign: 'center' }}>
        <div className={`rarity rarity--${species.rarity}`}>{species.rarity}</div>
        <div className="t-h1" style={{ marginTop: 4 }}>{species.name}</div>
        <p className="t-sub" style={{ margin: '6px 0 0' }}>{species.blurb}</p>
      </div>
      {creature ? (
        <>
          <div className="hstack" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            <span className="chip2">{creature.founder ? 'Hatched' : `Generation ${creature.generation}`}</span>
            {born && <span className="chip2">{born.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>}
            {creature.traits.map((t) => <span key={t} className="chip2 chip2--violet"><Sparkles size={12} />{t}</span>)}
          </div>
          <div className="vstack" style={{ gap: 8 }}>
            {GENES.map(([k, label]) => (
              <div key={k} className="gene">
                <span className="t-label">{label}</span>
                <Bar value={creature.genome[k]} tone="ocean" thin label={label} />
                <span className="t-label t-num" style={{ textAlign: 'right' }}>{Math.round(creature.genome[k] * 100)}</span>
              </div>
            ))}
          </div>
          <p className="t-label" style={{ margin: 0, textAlign: 'center' }}>{creature.founder ? 'Founders stay in your tank for good.' : 'Born in your tank. Its genes come from two parents, with a mutation or two.'}</p>
        </>
      ) : (
        <p className="t-label" style={{ margin: 0, textAlign: 'center' }}>You have {species.found} in your tank.</p>
      )}
    </div>
  );
}
