//! The living Deep's views (ADR 0009): families with their census, and the
//! chronicle, read from the store for the Deep screen.

use crate::model_deep::{ChronicleView, FamilyView};
use crate::runtime::Runtime;
use foci_core::reef::genes::Genome;
use foci_store::{ChronicleRow, CreatureRow};

/// Blocks of census the family view shows.
const CENSUS_SPAN: u32 = 12;

fn genome(c: &CreatureRow) -> Genome {
    serde_json::from_str(&c.genome).unwrap_or_default()
}

pub(crate) fn chronicle_view(r: &ChronicleRow) -> ChronicleView {
    ChronicleView {
        block: r.block as f64,
        at: r.at as f64,
        kind: r.kind.clone(),
        text: r.text.clone(),
        family: r.family.map(|f| f as f64),
        creature: r.creature.map(|c| c as f64),
    }
}

impl Runtime {
    /// Families alive in the tank, largest first.
    pub(crate) fn families_view(&self, all: &[CreatureRow]) -> Vec<FamilyView> {
        let census = self.store.census(CENSUS_SPAN).unwrap_or_default();
        let mut blocks: Vec<i64> = census.iter().map(|r| r.block).collect();
        blocks.dedup();
        let mut fams: Vec<FamilyView> = all
            .iter()
            .filter(|x| x.founder)
            .filter_map(|f| {
                let line: Vec<&CreatureRow> = all
                    .iter()
                    .filter(|x| x.family.unwrap_or(x.id) == f.id)
                    .collect();
                let alive: Vec<&&CreatureRow> =
                    line.iter().filter(|x| x.departed_at.is_none()).collect();
                if alive.is_empty() {
                    return None;
                }
                Some(FamilyView {
                    id: f.id as f64,
                    name: f.name.clone().unwrap_or_else(|| "A founder".into()),
                    species: f.species.clone(),
                    alive: alive.len() as u32,
                    ever: line.len() as u32,
                    generations: alive.iter().map(|x| x.generation).max().unwrap_or(0),
                    hunters: alive.iter().filter(|x| genome(x).hunts()).count() as u32,
                    founder_here: f.departed_at.is_none(),
                    census: blocks
                        .iter()
                        .map(|b| {
                            census
                                .iter()
                                .find(|r| r.block == *b && r.family == f.id)
                                .map_or(0, |r| r.n)
                        })
                        .collect(),
                })
            })
            .collect();
        fams.sort_by(|a, b| b.alive.cmp(&a.alive).then(a.id.total_cmp(&b.id)));
        fams
    }

    /// The whole tank's size after each of the last blocks, oldest first (the
    /// families' census lines plus those that have since died out).
    pub(crate) fn tide(&self) -> Vec<u32> {
        let census = self.store.census(CENSUS_SPAN).unwrap_or_default();
        let mut out: Vec<(i64, u32)> = Vec::new();
        for r in census {
            match out.last_mut() {
                Some((b, n)) if *b == r.block => *n += r.n,
                _ => out.push((r.block, r.n)),
            }
        }
        out.into_iter().map(|(_, n)| n).collect()
    }

    pub(crate) fn chronicle_recent(&self) -> Vec<ChronicleView> {
        self.store
            .chronicle(60)
            .unwrap_or_default()
            .iter()
            .map(chronicle_view)
            .collect()
    }
}
