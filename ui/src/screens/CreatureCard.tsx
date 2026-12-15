// What the user sees after tapping a creature in the tank or the field guide.
import { Sparkles } from 'lucide-react';
import type { CreatureView, FamilyView, SpeciesView } from '../bridge';
import { Bar } from '../components/ui';
import { Thumb } from '../deep/Thumb';
import { rarityColor } from '../design/tokens';

const GENES: [keyof CreatureView['genome'], string][] = [['size', 'Size'], ['speed', 'Speed'], ['glow', 'Glow'], ['eyes', 'Eyes'], ['fins', 'Fins'], ['schooling', 'Schooling'], ['bite', 'Bite']];

export function CreatureCard({ species, creature, family }: { species: SpeciesView; creature?: CreatureView; family?: FamilyView }) {
  const born = creature ? new Date(creature.bornAt) : null;
  return (
    <div className="vstack" style={{ gap: 14 }}>
      <div style={{ display: 'grid', placeItems: 'center', padding: '8px 0', borderRadius: 18, background: `radial-gradient(closest-side, ${rarityColor[species.rarity]}22, transparent)` }}>
        <Thumb kind={species.kind} colors={species.colors} genome={creature?.genome} glow={species.glow} w={200} h={120} />
      </div>
      <div style={{ textAlign: 'center' }}>
        <div className={`rarity rarity--${species.rarity}`}>{species.rarity}</div>
        <div className="t-h1" style={{ marginTop: 4 }}>{creature?.name ?? species.name}</div>
        {creature?.name && <div className="t-label">{species.name}</div>}
        <p className="t-sub" style={{ margin: '6px 0 0' }}>{species.blurb}</p>
      </div>
      {creature ? (
        <>
          <div className="hstack" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            <span className="chip2">{creature.founder ? 'Founder' : `Generation ${creature.generation}`}</span>
            {family && !creature.founder && <span className="chip2">{family.name}'s family</span>}
            {family && creature.founder && family.alive > 1 && <span className="chip2">{family.alive - 1} descendants alive</span>}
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
          <p className="t-label" style={{ margin: 0, textAlign: 'center' }}>{creature.founder
              ? 'A founder stays while its line lives on. If its family dies out and the tank is full, it retires to the reef.'
              : creature.genome.bite >= 0.5
                ? 'A hunter: it eats smaller creatures of other families, and starves when it catches nothing.'
                : 'Born in your tank. Its genes come from its parents, with a mutation or two.'}</p>
        </>
      ) : (
        <p className="t-label" style={{ margin: 0, textAlign: 'center' }}>You have {species.found} in your tank.</p>
      )}
    </div>
  );
}
