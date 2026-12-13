// The Deep's three drawers: field guide, decor shop and awards.
import { motion } from 'motion/react';
import { Check, Gem, Lock } from 'lucide-react';
import type { Commands, DeepView, SpeciesView } from '../bridge';
import { Bar, Button, Toggle, item, list } from '../components/ui';
import { Thumb } from '../deep/Thumb';
import { rarityColor } from '../design/tokens';
import { iconFor } from './icons';

export function Guide({ deep, onSpecies }: { deep: DeepView; onSpecies: (s: SpeciesView) => void }) {
  return (
    <div>
      {deep.zones.map((z, i) => {
        const sp = deep.species.filter((s) => s.zone === i);
        const found = sp.filter((s) => s.found > 0).length;
        const locked = i > deep.zone;
        return (
          <div key={z.id}>
            <div className="guide__zone">
              <span className="t-h2" style={{ color: locked ? 'var(--ink-3)' : undefined }}>{locked && <Lock size={13} style={{ marginRight: 6, verticalAlign: -1 }} />}{z.name}</span>
              <span className="t-label t-num">{locked ? `${z.hours} h` : `${found}/${sp.length}`}</span>
            </div>
            <motion.div className="guide" variants={list} initial="hidden" animate="show">
              {sp.map((s) => {
                const has = s.found > 0;
                return (
                  <motion.button key={s.id} type="button" variants={item} className="guide__tile" data-found={has} disabled={!has} onClick={() => onSpecies(s)}
                    style={{ boxShadow: has ? `inset 0 0 0 1px ${rarityColor[s.rarity]}55` : undefined }} aria-label={has ? s.name : 'Undiscovered'}>
                    <Thumb kind={s.kind} colors={s.colors} glow={s.glow} hidden={!has} w={60} h={42} />
                    <span className="guide__name">{has ? s.name : '???'}</span>
                    {has && s.found > 1 && <span className="t-label t-num" style={{ fontSize: 10 }}>×{s.found}</span>}
                  </motion.button>
                );
              })}
            </motion.div>
          </div>
        );
      })}
    </div>
  );
}

export function Decor({ deep, api, onDeep }: { deep: DeepView; api: Commands; onDeep: (d: DeepView) => void }) {
  return (
    <div className="surface">
      {!deep.shopOpen && <p className="t-label" style={{ margin: '0 0 8px' }}>The shop opens between sessions, so nothing pulls you out of focus.</p>}
      <div className="rows">
        {deep.decor.map((d) => (
          <div key={d.id} className="row2">
            <span className="row2__icon" style={{ background: 'var(--violet-soft)', color: 'var(--violet)' }}><Gem size={16} /></span>
            <div className="grow">
              <div className="t-body">{d.name}</div>
              <div className="t-label">{d.owned ? (d.placed ? 'In your tank' : 'In storage') : `${d.price} pearls`}</div>
            </div>
            {d.owned ? (
              <Toggle label={`Show ${d.name}`} on={d.placed} set={(on) => void api.placeDecor(d.id, on).then(onDeep)} />
            ) : (
              <Button size="sm" variant="gold" disabled={!deep.shopOpen || deep.pearls < d.price} onClick={() => void api.buyDecor(d.id).then(onDeep).catch(() => undefined)}>
                <Gem size={13} />{d.price}
              </Button>
            )}
          </div>
        ))}
      </div>
      <p className="t-label" style={{ margin: '10px 0 0' }}>Decor is just for looks. Only focus hatches creatures and takes you deeper.</p>
    </div>
  );
}

export function Awards({ deep }: { deep: DeepView }) {
  return (
    <motion.div className="surface rows" variants={list} initial="hidden" animate="show">
      {deep.achievements.map((a) => {
        const Icon = iconFor(a.icon);
        const done = a.progress >= a.target;
        return (
          <motion.div key={a.id} className="row2" variants={item}>
            <span className="row2__icon" style={done ? { background: 'var(--gold-soft)', color: 'var(--gold)' } : undefined}><Icon size={17} /></span>
            <div className="grow" style={{ display: 'grid', gap: 5 }}>
              <div className="spread">
                <span className="t-body">{a.title}</span>
                {done ? <Check size={16} color="var(--gold)" /> : <span className="t-label t-num">{Math.floor(a.progress)}/{a.target}</span>}
              </div>
              <div className="t-label">{a.detail}</div>
              {!done && <Bar value={a.progress / a.target} tone="gold" thin label={a.title} />}
            </div>
          </motion.div>
        );
      })}
    </motion.div>
  );
}
