// Tree card + Garden. The Garden (shop, Rain) opens only outside focus.
import { useEffect, useState } from 'react';
import type { Commands, FociState, TreeView } from '../bridge';
import { Ticks } from '../components/Ticks';
import { useReducedMotion } from '../design/useReducedMotion';
import { TreeCanvas } from '../plant/TreeCanvas';
import { Card } from './Card';

const STAGE: Record<TreeView['stage'], string> = { seed: 'Seed', sprout: 'Sprout', sapling: 'Sapling', young: 'Young tree', tree: 'Tree', elder: 'Elder', ancient: 'Ancient' };

export function Tree({ s, api }: { s: FociState; api: Commands }) {
  const [tree, setTree] = useState<TreeView>();
  const [garden, setGarden] = useState(false);
  const [msg, setMsg] = useState('');
  const reduced = useReducedMotion();
  const focusing = s.glow.phase === 'focus';
  useEffect(() => void api.getTree().then(setTree), [api, s.today.sessions, s.today.day, focusing]);
  if (!tree) return <Card label="Tree"><div style={{ height: 220 }} /></Card>;
  const act = (p: Promise<TreeView>) => void p.then((t) => (setTree(t), setMsg('')), (e) => setMsg(String(e)));

  return (
    <Card
      label="Tree"
      aside={
        <button className="chip" disabled={!tree.gardenOpen} title={tree.gardenOpen ? undefined : 'The garden opens on breaks'} aria-pressed={garden} onClick={() => setGarden(!garden)}>
          {garden ? 'Done' : 'Garden'}
        </button>
      }
    >
      <div className="tree__stage">
        <TreeCanvas tree={tree} drift={focusing ? (s.glow.d ?? 0) : 0} width={360} height={220} reducedMotion={reduced} />
      </div>
      <div className="row tree__meta">
        <span className="title">{STAGE[tree.stage]}</span>
        <span className="dim mono">{tree.lifetimeHours.toFixed(1)} h</span>
        <span className="dim" style={{ marginLeft: 'auto' }}>{tree.wilting ? 'wilting' : 'vitality'}</span>
        <Ticks value={tree.vitality} count={20} length={9} label="vitality" />
      </div>
      {garden && tree.gardenOpen && (
        <div className="garden">
          <div className="row">
            <span className="mono">{tree.dew} Dew</span>
            <span className="mono dim">· {tree.rain} Rain</span>
            <button className="chip" style={{ marginLeft: 'auto' }} disabled={tree.rain < 1 || !tree.wilting} onClick={() => act(api.useRain())}>Use Rain</button>
          </div>
          <ul className="list">
            {tree.catalog.map((it) => {
              const owned = it.price === 0 || tree.owned.includes(it.id);
              const on = tree.equipped.includes(it.id) || (it.id === 'species.oak' && tree.species === 'species.oak');
              return (
                <li key={it.id} className="ledger__row">
                  <span className="ledger__what">{it.name}<span className="dim small">{it.kind}</span></span>
                  {owned ? (
                    <button className="chip" data-on={on || undefined} aria-pressed={on} onClick={() => act(api.equipItem(it.id, !on || it.kind === 'species'))}>{on ? 'On' : 'Use'}</button>
                  ) : (
                    <button className="chip" disabled={tree.dew < it.price} onClick={() => act(api.buyItem(it.id))}>{it.price} Dew</button>
                  )}
                </li>
              );
            })}
          </ul>
          {tree.forest.length > 0 && (
            <>
              <span className="caption">Forest</span>
              <ul className="list">
                {tree.forest.map((f) => (
                  <li key={f.seed + f.diedDay} className="ledger__row">
                    <span className="ledger__what">{STAGE[f.stage as TreeView['stage']] ?? f.stage} stump</span>
                    <span className="dim mono">{f.plantedDay} → {f.diedDay}</span>
                    <span className="mono">{f.lifetimeHours.toFixed(0)} h</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="dim small">Dew comes from deep blocks, daily goals and streaks. Nothing here makes the tree grow; only focus does.</p>
          {msg && <p className="dim small" role="status">{msg}</p>}
        </div>
      )}
    </Card>
  );
}
