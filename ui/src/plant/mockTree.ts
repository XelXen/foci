// Mock-bridge trees are real foci-core output (see crates/foci-core/examples/
// tree_fixtures.rs), so previews and the showcase show the actual algorithm.
import type { Item, TreeView } from '../bridge';
import diligent from './fixtures/diligent.json';
import weekend from './fixtures/weekend.json';
import recovering from './fixtures/recovering.json';
import sapling from './fixtures/sapling.json';
import sprout from './fixtures/sprout.json';
import seed from './fixtures/seed.json';
import collapsing from './fixtures/collapsing.json';

type Fixture = Pick<TreeView, 'stage' | 'lifetimeHours' | 'vitality' | 'wilting' | 'segments' | 'leaves'>;
export const fixtures: Record<string, Fixture> = { diligent, weekend, recovering, sapling, sprout, seed, collapsing } as Record<string, Fixture>;

const CATALOG: Item[] = [
  { id: 'species.oak', name: 'Oak', kind: 'species', price: 0 },
  { id: 'species.cherry', name: 'Cherry', kind: 'species', price: 120 },
  { id: 'species.ginkgo', name: 'Ginkgo', kind: 'species', price: 240 },
  { id: 'ground.moss', name: 'Moss', kind: 'ground', price: 40 },
  { id: 'companion.fireflies', name: 'Fireflies', kind: 'companion', price: 150 },
];

export function mockTree(name = 'diligent'): TreeView {
  const f = fixtures[name] ?? fixtures.diligent!;
  return {
    ...f, plantedDay: '2026-09-11', species: 'species.oak', equipped: [], owned: [], dew: 180, rain: 1, gardenOpen: true, catalog: CATALOG,
    forest: name === 'diligent' ? [] : [{ seed: '9', plantedDay: '2026-05-02', diedDay: '2026-08-30', lifetimeHours: 101, stage: 'young' }],
  };
}
