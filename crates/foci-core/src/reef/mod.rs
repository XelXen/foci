//! The Deep (ADR 0008): the game. Focus hatches creatures and takes you deeper.
//!
//! Pure like the rest of the core: odds, depth and levels are functions of
//! focus facts and an injected [`Rng`]. Pearls appear only as an output here:
//! nothing a player buys is an input to [`hatch`] or [`zone_for_hours`]
//! (`tests/reef.rs` holds that line).

pub mod chronicle;
pub mod genes;
pub mod life;
pub mod names;
pub mod quests;

use crate::Rng;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum Rarity {
    Common,
    Uncommon,
    Rare,
    Epic,
    Legendary,
}

impl Rarity {
    pub const ALL: [Rarity; 5] = [
        Self::Common,
        Self::Uncommon,
        Self::Rare,
        Self::Epic,
        Self::Legendary,
    ];
    pub fn index(self) -> usize {
        self as usize
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Zone {
    pub id: String,
    pub name: String,
    pub hours: f64,
    pub depth: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct Species {
    pub id: String,
    pub name: String,
    pub zone: String,
    pub rarity: Rarity,
    /// Renderer body plan: fish, school, crab, puffer, seahorse, star, turtle, jelly, ray,
    /// octopus, nautilus, eel, angler, squid, whale, shark.
    pub kind: String,
    /// [body, accent] as #RRGGBB.
    pub colors: Vec<String>,
    #[serde(default)]
    pub glow: bool,
    pub blurb: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct Decor {
    pub id: String,
    pub name: String,
    pub price: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ReefConfig {
    pub rarity_weights: [f64; 5],
    pub pity: u32,
    pub pearls: [u32; 5],
    pub xp_per_minute: f64,
    pub xp_quality_bonus: f64,
    pub min_hatch_minutes: f64,
    pub shield_every: u32,
    pub max_shields: u32,
    pub zones: Vec<Zone>,
    pub species: Vec<Species>,
    pub decor: Vec<Decor>,
}

impl ReefConfig {
    /// Index of the deepest zone reached with `hours` of lifetime focus.
    pub fn zone_index(&self, hours: f64) -> usize {
        self.zones
            .iter()
            .rposition(|z| hours >= z.hours)
            .unwrap_or(0)
    }

    /// Depth in metres, interpolated between zones so it moves with every block.
    pub fn depth_m(&self, hours: f64) -> f64 {
        let i = self.zone_index(hours);
        let Some(z) = self.zones.get(i) else {
            return 0.0;
        };
        match self.zones.get(i + 1) {
            Some(n) => {
                let t = ((hours - z.hours) / (n.hours - z.hours)).clamp(0.0, 1.0);
                f64::from(z.depth) + t * f64::from(n.depth - z.depth)
            }
            None => f64::from(z.depth),
        }
    }

    pub fn species(&self, id: &str) -> Option<&Species> {
        self.species.iter().find(|s| s.id == id)
    }
}

/// How clean a stretch of focus was, from its mean drift: 1 = no drift, 0 = drifting half the time.
pub fn quality_of(mean_d: f64) -> f64 {
    if mean_d.is_finite() {
        (1.0 - mean_d / 0.5).clamp(0.0, 1.0)
    } else {
        0.0
    }
}

/// What a finished block brings to the egg.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EggInput {
    pub minutes: f64,
    /// [`quality_of`] the block.
    pub quality: f64,
    pub lifetime_hours: f64,
    /// Hatches since the last rare-or-better.
    pub since_rare: u32,
    /// A golden egg (all daily quests done): rare or better, epic odds up.
    pub golden: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Hatch {
    pub species: String,
    pub rarity: Rarity,
    /// Value for `since_rare` after this hatch.
    pub since_rare: u32,
}

/// Rarity weights after focus has had its say: longer, cleaner blocks lift rare and up.
pub fn rarity_weights(cfg: &ReefConfig, egg: &EggInput) -> [f64; 5] {
    let len = (egg.minutes / 50.0).clamp(0.4, 1.8);
    let lift = (0.4 + 1.2 * egg.quality.clamp(0.0, 1.0)) * len;
    let mut w = cfg.rarity_weights;
    for r in [Rarity::Rare, Rarity::Epic, Rarity::Legendary] {
        w[r.index()] *= lift;
    }
    if egg.golden || egg.since_rare + 1 >= cfg.pity {
        w[Rarity::Common.index()] = 0.0;
        w[Rarity::Uncommon.index()] = 0.0;
        if egg.golden {
            w[Rarity::Epic.index()] *= 2.0;
            w[Rarity::Legendary.index()] *= 1.5;
        }
    }
    w
}

fn pick(weights: &[f64], rng: &mut dyn Rng) -> usize {
    let total: f64 = weights.iter().filter(|w| w.is_finite() && **w > 0.0).sum();
    if total <= 0.0 {
        return 0;
    }
    let mut x = rng.next_f64() * total;
    for (i, w) in weights.iter().enumerate() {
        if !(w.is_finite() && *w > 0.0) {
            continue;
        }
        if x < *w {
            return i;
        }
        x -= w;
    }
    weights
        .iter()
        .rposition(|w| w.is_finite() && *w > 0.0)
        .unwrap_or(0)
}

/// Hatch one egg. Species come from every zone reached so far, the current zone twice as often.
pub fn hatch(cfg: &ReefConfig, egg: &EggInput, rng: &mut dyn Rng) -> Option<Hatch> {
    let reached = cfg.zone_index(egg.lifetime_hours);
    let zone_rank = |id: &str| cfg.zones.iter().position(|z| z.id == id);
    let pool: Vec<(&Species, usize)> = cfg
        .species
        .iter()
        .filter_map(|s| zone_rank(&s.zone).filter(|z| *z <= reached).map(|z| (s, z)))
        .collect();
    if pool.is_empty() {
        return None;
    }
    let mut weights = rarity_weights(cfg, egg);
    // Only rarities that exist in the pool can be drawn.
    for r in Rarity::ALL {
        if !pool.iter().any(|(s, _)| s.rarity == r) {
            weights[r.index()] = 0.0;
        }
    }
    if weights.iter().all(|w| *w <= 0.0) {
        weights = cfg.rarity_weights;
    }
    let rarity = Rarity::ALL[pick(&weights, rng)];
    let candidates: Vec<&(&Species, usize)> =
        pool.iter().filter(|(s, _)| s.rarity == rarity).collect();
    let cw: Vec<f64> = candidates
        .iter()
        .map(|(_, z)| if *z == reached { 2.0 } else { 1.0 })
        .collect();
    let (s, _) = candidates.get(pick(&cw, rng))?;
    let since_rare = if rarity >= Rarity::Rare {
        0
    } else {
        egg.since_rare + 1
    };
    Some(Hatch {
        species: s.id.clone(),
        rarity,
        since_rare,
    })
}

/// XP for a block: minutes, plus a bonus for clean focus.
pub fn xp_for(cfg: &ReefConfig, minutes: f64, quality: f64) -> i64 {
    (minutes.max(0.0) * cfg.xp_per_minute * (1.0 + cfg.xp_quality_bonus * quality.clamp(0.0, 1.0)))
        .round() as i64
}

/// XP needed to go from `level` to `level + 1` (level 1 → 2 takes about an hour).
pub fn xp_to_next(level: u32) -> i64 {
    (60.0 * f64::from(level.max(1)).powf(1.35)).round() as i64
}

/// (level, xp into this level, xp needed for the next).
pub fn level_of(xp: i64) -> (u32, i64, i64) {
    let mut level = 1;
    let mut left = xp.max(0);
    while left >= xp_to_next(level) && level < 999 {
        left -= xp_to_next(level);
        level += 1;
    }
    (level, left, xp_to_next(level))
}

#[cfg(test)]
mod life_tests;
#[cfg(test)]
mod tests;
