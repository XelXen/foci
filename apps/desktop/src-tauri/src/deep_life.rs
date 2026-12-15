//! The living Deep in the runtime (ADR 0009): a block's life in the tank, its
//! chronicle and census, and the family views. Rules live in
//! `foci_core::reef::{life, chronicle, names}`; this file gathers and stores.

use crate::deep::{TANK_CAP, cfg, rarity_name};
use crate::deep_families::chronicle_view;
use crate::model_deep::ChronicleView;
use crate::runtime::Runtime;
use foci_core::Rng;
use foci_core::reef::chronicle::{self, Census, Story};
use foci_core::reef::genes::Genome;
use foci_core::reef::life::{self, Being, Fate, Tide};
use foci_core::reef::{Rarity, names};
use foci_store::{ChronicleRow, CreatureRow};
use std::collections::{BTreeMap, HashMap};

pub(crate) const BLOCK: &str = "deep.block";
const FAMILIES: &str = "deep.families";
/// The newest founders that cannot retire yet: about a day and a half of blocks.
const SETTLING: usize = 6;

fn genome(c: &CreatureRow) -> Genome {
    serde_json::from_str(&c.genome).unwrap_or_default()
}

fn fate_name(f: Fate) -> &'static str {
    match f {
        Fate::Crowded => "crowded",
        Fate::Eaten { .. } => "eaten",
        Fate::Starved => "starved",
        Fate::Retired => "retired",
    }
}

fn census_of(alive: &[CreatureRow]) -> Census {
    let mut c = Census::new();
    for x in alive {
        *c.entry(x.family.unwrap_or(x.id)).or_default() += 1;
    }
    c
}

impl Runtime {
    /// One-time: give a tank from before families its lines and its founders names.
    pub(crate) fn ensure_families(&self) {
        if self.kv::<bool>(FAMILIES) {
            return;
        }
        let mut all = self.store.creatures().unwrap_or_default();
        all.sort_by_key(|c| c.id);
        let mut fam: HashMap<i64, i64> = HashMap::new();
        let mut taken: Vec<String> = all.iter().filter_map(|c| c.name.clone()).collect();
        let mut rng = foci_core::SplitMix64::new(0xfa31_11e5 ^ all.len() as u64);
        for c in &all {
            let f = if c.founder {
                c.id
            } else {
                c.parents
                    .and_then(|(a, b)| fam.get(&a).or_else(|| fam.get(&b)).copied())
                    .unwrap_or(c.id)
            };
            fam.insert(c.id, f);
            if c.family != Some(f) {
                let _ = self.store.set_creature_family(c.id, f);
            }
            if c.founder && c.name.is_none() {
                let n = names::pick(names::FOUNDERS, &taken, &mut rng);
                let _ = self.store.name_creature(c.id, &n);
                taken.push(n);
            }
        }
        self.put(FAMILIES, &true);
    }

    /// A name for a new founder.
    pub(crate) fn founder_name(&self, rng: &mut dyn Rng) -> String {
        let taken: Vec<String> = self
            .store
            .creatures()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|c| c.name)
            .collect();
        names::pick(names::FOUNDERS, &taken, rng)
    }

    /// Live a block's focus in the tank, store what happened and return its story.
    /// `hatched` is the founder this block brought (already in the store).
    pub(crate) fn live_block(
        &self,
        hatched: i64,
        minutes: f64,
        quality: f64,
        darkness: f64,
        rng: &mut dyn Rng,
    ) -> (u32, u32, Vec<ChronicleView>) {
        self.ensure_families();
        let c = cfg();
        let now = self.unix_now();
        let block = self.kv::<i64>(BLOCK) + 1;
        self.put(BLOCK, &block);
        let all = self.store.creatures().unwrap_or_default();
        let alive: Vec<CreatureRow> = all
            .iter()
            .filter(|x| x.departed_at.is_none())
            .cloned()
            .collect();
        let kind = |sp: &str| {
            c.species(sp)
                .map_or_else(|| "fish".to_string(), |s| s.kind.clone())
        };
        // The newest founders are still settling in: they never retire yet.
        let mut founders: Vec<i64> = alive.iter().filter(|x| x.founder).map(|x| x.id).collect();
        founders.sort_unstable_by(|a, b| b.cmp(a));
        let fresh: Vec<i64> = founders.into_iter().take(SETTLING).collect();
        let pop: Vec<Being> = alive
            .iter()
            .map(|x| Being {
                id: x.id,
                species: x.species.clone(),
                kind: kind(&x.species),
                family: x.family.unwrap_or(x.id),
                genome: genome(x),
                generation: x.generation,
                founder: x.founder,
                fresh: fresh.contains(&x.id),
            })
            .collect();
        let before = census_of(&alive);
        let seen: Vec<&'static str> = all.iter().flat_map(|x| genome(x).traits()).collect();
        let max_gen = all.iter().map(|x| x.generation).max().unwrap_or(0);
        let out = life::live(
            &pop,
            Tide {
                minutes,
                quality,
                darkness,
                cap: TANK_CAP,
            },
            rng,
        );

        for d in &out.died {
            let _ = self.store.end_creature(d.id, now, fate_name(d.fate));
        }
        // Births, in order: a parent may be one born earlier in this block.
        let mut ids: HashMap<i64, i64> = HashMap::new();
        let mut taken: Vec<String> = all.iter().filter_map(|x| x.name.clone()).collect();
        let mut named: Vec<(usize, String)> = Vec::new();
        let mut mutant_ids: HashMap<usize, i64> = HashMap::new();
        // A parent born this block may itself have been eaten or crowded out before
        // the block ended: the line still traces to its founder.
        let real = |k: i64, family: i64, ids: &HashMap<i64, i64>| {
            if k < 0 {
                ids.get(&k).copied().unwrap_or(family)
            } else {
                k
            }
        };
        let day = self.today();
        for (i, nb) in out.born.iter().enumerate() {
            let name = nb
                .new_traits
                .first()
                .map(|t| names::pick(names::for_trait(t), &taken, rng));
            let rarity = c.species(&nb.species).map_or(Rarity::Common, |s| s.rarity);
            let id = self
                .store
                .add_creature(&CreatureRow {
                    id: 0,
                    species: nb.species.clone(),
                    rarity: rarity_name(rarity).into(),
                    genome: serde_json::to_string(&nb.genome).unwrap_or_else(|_| "{}".into()),
                    generation: nb.generation,
                    parents: Some((
                        real(nb.parents.0, nb.family, &ids),
                        real(nb.parents.1, nb.family, &ids),
                    )),
                    founder: false,
                    born_at: now,
                    day: day.clone(),
                    quality,
                    minutes,
                    departed_at: None,
                    family: Some(nb.family),
                    name: name.clone(),
                    fate: None,
                })
                .unwrap_or(0);
            ids.insert(nb.key, id);
            if let Some(n) = name {
                taken.push(n.clone());
                named.push((i, n));
                mutant_ids.insert(i, id);
            }
        }
        let now_alive: Vec<CreatureRow> = self
            .store
            .creatures()
            .unwrap_or_default()
            .into_iter()
            .filter(|x| x.departed_at.is_none())
            .collect();
        let after = census_of(&now_alive);
        let sizes: Vec<(i64, u32)> = after.iter().map(|(f, n)| (*f, *n)).collect();
        let _ = self.store.add_census(block, now, &sizes);

        let names_by_family: BTreeMap<i64, String> = all
            .iter()
            .chain(now_alive.iter())
            .filter(|x| x.founder)
            .map(|x| (x.id, x.name.clone().unwrap_or_else(|| "A founder".into())))
            .collect();
        let family = |f: i64| {
            names_by_family
                .get(&f)
                .cloned()
                .unwrap_or_else(|| "A lost founder".into())
        };
        let species = |s: &str| {
            c.species(s)
                .map_or_else(|| s.to_string(), |x| x.name.clone())
        };
        let firsts: Vec<&'static str> = out
            .born
            .iter()
            .flat_map(|b| b.new_traits.iter().copied())
            .filter(|t| !seen.contains(t))
            .collect();
        let entries = chronicle::narrate(&Story {
            before: &before,
            after: &after,
            outcome: &out,
            family: &family,
            species: &species,
            named: &named,
            firsts: &firsts,
            max_generation_before: max_gen,
            quality,
        });
        let hatched_row = all.iter().find(|x| x.id == hatched);
        let mut rows: Vec<ChronicleRow> = Vec::new();
        if let Some(h) = hatched_row {
            rows.push(ChronicleRow {
                id: 0,
                at: now,
                block,
                kind: "hatch".into(),
                text: format!(
                    "{} the {} hatched and founded a family.",
                    family(h.id),
                    species(&h.species)
                ),
                family: Some(h.id),
                creature: Some(h.id),
            });
        }
        rows.extend(entries.into_iter().map(|e| ChronicleRow {
            id: 0,
            at: now,
            block,
            kind: e.kind.into(),
            text: e.text,
            family: e.family,
            creature: e.born.and_then(|i| mutant_ids.get(&i).copied()),
        }));
        let _ = self.store.add_chronicle(&rows);
        (
            out.born.len() as u32,
            out.died.len() as u32,
            rows.iter().map(chronicle_view).collect(),
        )
    }
}

#[cfg(test)]
#[path = "deep_life_tests.rs"]
mod tests;
