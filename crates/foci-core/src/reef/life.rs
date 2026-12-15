//! Life in the tank (ADR 0009). A block's focus is lived at its end in 5-minute
//! ticks: food (scaled by focus quality) lets grazers breed, hunters catch
//! smaller creatures of other families and breed from what they catch, hungry
//! hunters may starve, and a crowded tank makes room: first a settled founder whose
//! line never took hold retires to the reef (oldest first), then the young that fit
//! least swim off. Founders are never eaten and never starve. Pure: the same population,
//! tide and seed give the same story.

use super::genes::{Genome, draw, fitness};
use crate::Rng;

/// Focused minutes per tick.
pub const TICK_MIN: f64 = 5.0;
/// A tick of clean focus feeds about this many grazer births.
const FOOD_PER_TICK: f64 = 1.2;
/// What one catch is worth towards a hunter's next child.
const CATCH_FEEDS: f64 = 1.0;
const STARVE: f64 = 0.07;

/// Body length by kind, as drawn (ui/src/deep/sim.ts): who can swallow whom.
pub fn body(kind: &str) -> f64 {
    match kind {
        "school" => 13.0,
        "star" => 20.0,
        "seahorse" | "crab" => 22.0,
        "puffer" => 24.0,
        "jelly" | "nautilus" => 26.0,
        "angler" => 30.0,
        "octopus" => 32.0,
        "squid" => 36.0,
        "turtle" => 40.0,
        "ray" => 44.0,
        "eel" => 50.0,
        "shark" => 72.0,
        "whale" => 92.0,
        _ => 26.0,
    }
}

/// Kinds that are born biting.
pub fn born_hunter(kind: &str) -> bool {
    matches!(kind, "shark" | "eel" | "angler" | "squid" | "octopus")
}

#[derive(Debug, Clone, PartialEq)]
pub struct Being {
    pub id: i64,
    pub species: String,
    pub kind: String,
    /// The founder this line descends from.
    pub family: i64,
    pub genome: Genome,
    pub generation: u32,
    pub founder: bool,
    /// A founder still settling in (hatched in the last few blocks): it never retires.
    pub fresh: bool,
}

impl Being {
    fn size(&self) -> f64 {
        body(&self.kind) * (0.65 + f64::from(self.genome.size) * 0.7)
    }
}

/// What a block brings.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Tide {
    pub minutes: f64,
    /// 0 murky … 1 clean (`reef::quality_of`).
    pub quality: f64,
    /// 0 sunlit … 1 trench.
    pub darkness: f64,
    pub cap: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fate {
    /// Swam off to the open ocean: the tank was full.
    Crowded,
    /// Caught by a hunter of this family.
    Eaten {
        by: i64,
    },
    Starved,
    /// A founder with no line left, retired to make room (kept in the collection).
    Retired,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Newborn {
    /// Its id within this block (negative); a parent may be one born earlier
    /// in the same block, named by this key.
    pub key: i64,
    pub species: String,
    pub kind: String,
    pub family: i64,
    pub genome: Genome,
    pub generation: u32,
    pub parents: (i64, i64),
    /// Traits neither parent had: a mutation worth a name.
    pub new_traits: Vec<&'static str>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Death {
    pub id: i64,
    pub family: i64,
    pub fate: Fate,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Outcome {
    /// Born this block and still alive at its end.
    pub born: Vec<Newborn>,
    /// Creatures that were alive before the block and are gone now.
    pub died: Vec<Death>,
    /// Every death, young ones included (for the story).
    pub fates: Vec<Death>,
}

struct Alive {
    b: Being,
    /// Index into `born` for those born this block.
    young: Option<usize>,
    fed: f64,
}

/// Live through a block's focus.
pub fn live(pop: &[Being], tide: Tide, rng: &mut dyn Rng) -> Outcome {
    let mut out = Outcome::default();
    let mut tank: Vec<Alive> = pop
        .iter()
        .cloned()
        .map(|b| Alive {
            b,
            young: None,
            fed: 0.0,
        })
        .collect();
    let mut next = -1i64;
    let ticks = (tide.minutes.max(0.0) / TICK_MIN).round() as usize;
    for _ in 0..ticks {
        if tank.is_empty() {
            break;
        }
        // Food: grazers breed. A murky block feeds less.
        let want = FOOD_PER_TICK * (0.3 + 0.7 * tide.quality.clamp(0.0, 1.0));
        let n = want.floor() as usize + usize::from(rng.next_f64() < want.fract());
        for _ in 0..n {
            let grazers: Vec<usize> = (0..tank.len())
                .filter(|&i| tank.get(i).is_some_and(|a| !a.b.genome.hunts()))
                .collect();
            if let Some(i) = pick(&tank, &grazers, tide.darkness, rng) {
                breed(&mut tank, i, &mut out, &mut next, rng);
            }
        }
        hunt(&mut tank, tide, &mut out, &mut next, rng);
        crowd(&mut tank, tide, &mut out);
    }
    let kept: Vec<usize> = tank.iter().filter_map(|a| a.young).collect();
    out.born = out
        .born
        .into_iter()
        .enumerate()
        .filter(|(k, _)| kept.contains(k))
        .map(|(_, nb)| nb)
        .collect();
    out.died = out.fates.iter().copied().filter(|d| d.id > 0).collect();
    out
}

/// A parent drawn by fitness from `among`. Each species has its niche and its
/// members share it, so a common species does not simply out-breed everyone else.
fn pick(tank: &[Alive], among: &[usize], darkness: f64, rng: &mut dyn Rng) -> Option<usize> {
    let kin = |a: &Alive| {
        among
            .iter()
            .filter(|&&j| tank.get(j).is_some_and(|x| x.b.species == a.b.species))
            .count()
            .max(1) as f64
    };
    let w: Vec<f64> = among
        .iter()
        .map(|&i| {
            tank.get(i)
                .map_or(0.0, |a| fitness(&a.b.genome, darkness) / kin(a).sqrt())
        })
        .collect();
    draw(&w, rng).and_then(|j| among.get(j).copied())
}

fn breed(tank: &mut Vec<Alive>, i: usize, out: &mut Outcome, next: &mut i64, rng: &mut dyn Rng) {
    let Some(pa) = tank.get(i).map(|a| a.b.clone()) else {
        return;
    };
    // A mate of the same species and way of life if there is one; otherwise alone.
    let mates: Vec<usize> = (0..tank.len())
        .filter(|&j| {
            j != i
                && tank.get(j).is_some_and(|m| {
                    m.b.species == pa.species && m.b.genome.hunts() == pa.genome.hunts()
                })
        })
        .collect();
    let pb = mates
        .get((rng.next_f64() * mates.len() as f64) as usize)
        .and_then(|&j| tank.get(j))
        .map_or_else(|| pa.clone(), |a| a.b.clone());
    let genome = Genome::child(&pa.genome, &pb.genome, rng);
    let had: Vec<&str> = pa
        .genome
        .traits()
        .into_iter()
        .chain(pb.genome.traits())
        .collect();
    let new_traits = genome
        .traits()
        .into_iter()
        .filter(|t| !had.contains(t))
        .collect();
    let b = Being {
        id: *next,
        species: pa.species.clone(),
        kind: pa.kind.clone(),
        family: pa.family,
        genome,
        generation: pa.generation.max(pb.generation) + 1,
        founder: false,
        fresh: false,
    };
    *next -= 1;
    out.born.push(Newborn {
        key: b.id,
        species: b.species.clone(),
        kind: b.kind.clone(),
        family: b.family,
        genome: b.genome,
        generation: b.generation,
        parents: (pa.id, pb.id),
        new_traits,
    });
    tank.push(Alive {
        b,
        young: Some(out.born.len() - 1),
        fed: 0.0,
    });
}

fn hunt(tank: &mut Vec<Alive>, tide: Tide, out: &mut Outcome, next: &mut i64, rng: &mut dyn Rng) {
    let mut order: Vec<i64> = tank
        .iter()
        .filter(|a| a.b.genome.hunts())
        .map(|a| a.b.id)
        .collect();
    for k in (1..order.len()).rev() {
        let j = (rng.next_f64() * (k + 1) as f64) as usize;
        order.swap(k, j.min(k));
    }
    for hid in order {
        let Some(hi) = tank.iter().position(|a| a.b.id == hid) else {
            continue;
        };
        let Some(h) = tank.get(hi).map(|a| a.b.clone()) else {
            continue;
        };
        let tries = 0.55 + 0.6 * (f64::from(h.genome.bite) - 0.5);
        let mut caught = false;
        if rng.next_f64() < tries {
            let fits = |a: &Alive| !a.b.founder && a.b.id != h.id && a.b.size() < h.size() * 1.15;
            let mut prey: Vec<usize> = (0..tank.len())
                .filter(|&i| {
                    tank.get(i)
                        .is_some_and(|a| fits(a) && a.b.family != h.family)
                })
                .collect();
            // With nothing else in reach, they turn on their own.
            if prey.is_empty() && rng.next_f64() < 0.5 {
                prey = (0..tank.len())
                    .filter(|&i| tank.get(i).is_some_and(fits))
                    .collect();
            }
            if let Some(&pi) = prey.get((rng.next_f64() * prey.len() as f64) as usize)
                && let Some(p) = tank.get(pi).map(|a| a.b.clone())
            {
                let kin = tank.iter().filter(|a| a.b.family == p.family).count();
                let shoal = if kin >= 3 {
                    0.15 * f64::from(p.genome.schooling)
                } else {
                    0.0
                };
                let see = 0.2 * tide.darkness * (f64::from(h.genome.eyes) - 0.5);
                // Scarce prey is hard to find: hunters cannot eat the tank empty.
                let plenty = (prey.len() as f64 / 8.0).min(1.0);
                let odds = ((0.55 + 0.3 * f64::from(h.genome.speed)
                    - 0.35 * f64::from(p.genome.speed)
                    - shoal
                    + see)
                    * plenty)
                    .clamp(0.02, 0.9);
                if rng.next_f64() < odds {
                    tank.remove(pi);
                    out.fates.push(Death {
                        id: p.id,
                        family: p.family,
                        fate: Fate::Eaten { by: h.family },
                    });
                    caught = true;
                }
            }
        }
        let Some(hi) = tank.iter().position(|a| a.b.id == hid) else {
            continue;
        };
        if caught {
            let full = tank.get_mut(hi).map(|a| {
                a.fed += CATCH_FEEDS;
                a.fed >= 1.0
            });
            if full == Some(true) {
                if let Some(a) = tank.get_mut(hi) {
                    a.fed -= 1.0;
                }
                breed(tank, hi, out, next, rng);
            }
        } else if !h.founder && rng.next_f64() < STARVE {
            tank.remove(hi);
            out.fates.push(Death {
                id: h.id,
                family: h.family,
                fate: Fate::Starved,
            });
        }
    }
}

/// Over the cap: a lone founder that has settled retires (oldest first); else the
/// young that fit the water least leave, those of crowded families sooner.
fn crowd(tank: &mut Vec<Alive>, tide: Tide, out: &mut Outcome) {
    while tank.len() > tide.cap {
        let size = |f: i64| tank.iter().filter(|x| x.b.family == f).count() as f64;
        let retire = tank
            .iter()
            .enumerate()
            .filter(|(_, a)| a.b.founder && !a.b.fresh && size(a.b.family) <= 1.0)
            .min_by_key(|(_, a)| a.b.id)
            .map(|(i, _)| i);
        let (i, fate) = match retire {
            Some(i) => (i, Fate::Retired),
            None => {
                let keep =
                    |a: &Alive| fitness(&a.b.genome, tide.darkness) / size(a.b.family).sqrt();
                let worst = tank
                    .iter()
                    .enumerate()
                    .filter(|(_, a)| !a.b.founder)
                    .min_by(|x, y| keep(x.1).total_cmp(&keep(y.1)))
                    .map(|(i, _)| i);
                let Some(i) = worst else { break };
                (i, Fate::Crowded)
            }
        };
        let a = tank.remove(i);
        out.fates.push(Death {
            id: a.b.id,
            family: a.b.family,
            fate,
        });
    }
}
