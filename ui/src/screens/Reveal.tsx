// The hatch: the egg shakes, cracks in a flash, and the creature arrives with
// its rarity, rewards and what changed in the tank. Opened only by the user.
import { motion } from 'motion/react';
import { ArrowDown, Gem, Sparkles, Star, Waves } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DeepView, HatchView, SpeciesView } from '../bridge';
import { Burst, Button } from '../components/ui';
import { Egg } from '../deep/Egg';
import { Thumb } from '../deep/Thumb';
import { useReducedMotion } from '../design/useReducedMotion';
import { rarityColor, spring } from '../design/tokens';
import { Story } from './Life';

export function Reveal({ hatch, species, deep, onDone }: { hatch: HatchView; species: SpeciesView | undefined; deep?: DeepView; onDone: () => void }) {
  const still = useReducedMotion();
  const [stage, setStage] = useState(still ? 2 : 0);
  useEffect(() => {
    if (still) return;
    const a = window.setTimeout(() => setStage(1), 1100);
    const b = window.setTimeout(() => setStage(2), 1350);
    return () => (window.clearTimeout(a), window.clearTimeout(b));
  }, [still]);
  const col = rarityColor[hatch.creature.rarity];
  const big = hatch.creature.rarity === 'epic' || hatch.creature.rarity === 'legendary';
  // The news of the block; the hatch itself is the headline above.
  const news = (hatch.story ?? []).filter((e) => e.kind !== 'hatch');
  return (
    <motion.div className="reveal" role="dialog" aria-label="A creature hatched" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="reveal__stage">
        {stage >= 1 && (
          <motion.div className="reveal__rays" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }}
            style={{ background: `radial-gradient(closest-side, ${col}55, transparent 70%)` }} />
        )}
        {stage === 0 && (
          <motion.div animate={{ rotate: [0, -8, 8, -10, 10, -6, 6, 0], scale: [1, 1, 1.04, 1.04, 1.08, 1.08, 1.12, 1.15] }} transition={{ duration: 1.1 }}>
            <Egg progress={1} ready={false} golden={hatch.golden} size={100} live={false} />
          </motion.div>
        )}
        {stage === 1 && <motion.div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#fff' }} initial={{ opacity: 0.95, scale: 0.3 }} animate={{ opacity: 0, scale: 1.6 }} transition={{ duration: 0.4 }} />}
        {stage >= 1 && <Burst fire={1} count={big ? 36 : 22} spread={big ? 170 : 130} colors={[col, '#ffffff', col, '#7ee0ff']} />}
        {stage === 2 && (
          <motion.div initial={{ scale: 0.2, opacity: 0, y: 10 }} animate={{ scale: 1, opacity: 1, y: 0 }} transition={{ type: 'spring', ...spring.bouncy }}>
            {species && <Thumb kind={species.kind} colors={species.colors} genome={hatch.creature.genome} glow={species.glow} w={220} h={140} />}
          </motion.div>
        )}
      </div>
      {stage === 2 && (
        <motion.div className="vstack" style={{ alignItems: 'center', width: '100%' }} initial="hidden" animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }}>
          {[
            <div key="r" className="hstack" style={{ justifyContent: 'center' }}>
              <span className={`rarity rarity--${hatch.creature.rarity}`}>{hatch.creature.rarity}</span>
              {hatch.isNew && <span className="chip2 chip2--gold"><Star size={12} fill="currentColor" />New species</span>}
            </div>,
            <div key="n" style={{ textAlign: 'center' }}>
              <div className="t-h1" style={{ fontSize: 26 }}>{hatch.creature.name ?? species?.name ?? 'A new creature'}</div>
              {hatch.creature.name && <div className="t-label">{species?.name ?? 'A new creature'} · founder of a new family</div>}
            </div>,
            <p key="b" className="t-sub" style={{ margin: 0, maxWidth: 300 }}>{species?.blurb}</p>,
            <div key="w" className="hstack" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
              <span className="chip2"><Gem size={12} color="var(--teal)" />+{hatch.pearls} pearls</span>
              <span className="chip2 chip2--green">+{hatch.xp} XP</span>
              {hatch.levelUp && <span className="chip2 chip2--gold"><Sparkles size={12} />Level {hatch.levelUp}</span>}
              {hatch.creature.traits.map((t) => <span key={t} className="chip2 chip2--violet">{t}</span>)}
            </div>,
            news.length > 0 && (
              <div key="e" className="reveal__story" aria-label="While you focused">
                <div className="reveal__storyhead"><Waves size={12} />While you focused</div>
                <Story entries={news} deep={deep} limit={4} />
              </div>
            ),
            hatch.newZone && <div key="z" className="chip2 chip2--ocean"><ArrowDown size={12} />You reached {hatch.newZone}</div>,
            <div key="go" style={{ width: '100%', marginTop: 8 }}><Button variant="primary" size="lg" block onClick={onDone}>Release into the Deep</Button></div>,
          ].filter(Boolean).map((el, i) => (
            <motion.div key={i} style={{ width: '100%', display: 'flex', justifyContent: 'center' }} variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>{el}</motion.div>
          ))}
        </motion.div>
      )}
    </motion.div>
  );
}
