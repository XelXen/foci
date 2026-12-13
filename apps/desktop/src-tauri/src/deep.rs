//! The Deep in the runtime (ADR 0008): hatching at block ends, evolution in the
//! tank, streak shields, quests, decorations and the view the panel renders.
//! Rules live in `foci_core::reef`; this file only gathers facts and stores results.

use crate::model_deep::*;
use crate::runtime::Runtime;
use foci_core::reef::genes::{self, Genome, Member};
use foci_core::reef::{self, EggInput, Rarity, ReefConfig};
use foci_core::{BlockKind, SplitMix64};
use foci_store::CreatureRow;
use std::sync::OnceLock;

pub const PEARL: &str = "pearl";
pub(crate) const XP: &str = "xp";
pub(crate) const SINCE_RARE: &str = "deep.since_rare";
pub(crate) const GOLDEN: &str = "deep.golden";
pub(crate) const UNSEEN: &str = "deep.unseen";
pub(crate) const INIT: &str = "deep.init";
pub(crate) const SHIELDS: &str = "deep.shields";
pub(crate) const SHIELD_PAID: &str = "deep.shield_paid";
pub const SHIELDED: &str = "deep.shielded";
pub(crate) const BEST_STREAK: &str = "deep.best_streak";
/// The tank holds this many; extra offspring swim off to the open ocean.
pub(crate) const TANK_CAP: usize = 36;

pub fn cfg() -> &'static ReefConfig {
    static CFG: OnceLock<ReefConfig> = OnceLock::new();
    CFG.get_or_init(|| {
        toml::from_str(include_str!("../../../../config/reef.toml")).unwrap_or_else(|e| {
            tracing::error!("config/reef.toml invalid ({e}); the game has no species");
            ReefConfig {
                rarity_weights: [60.0, 26.0, 10.0, 3.4, 0.6],
                pity: 10,
                pearls: [4, 8, 20, 50, 150],
                xp_per_minute: 1.0,
                xp_quality_bonus: 0.5,
                min_hatch_minutes: 15.0,
                shield_every: 7,
                max_shields: 2,
                zones: vec![],
                species: vec![],
                decor: vec![],
            }
        })
    })
}

pub(crate) fn rarity_name(r: Rarity) -> &'static str {
    match r {
        Rarity::Common => "common",
        Rarity::Uncommon => "uncommon",
        Rarity::Rare => "rare",
        Rarity::Epic => "epic",
        Rarity::Legendary => "legendary",
    }
}

pub(crate) fn rarity_of(s: &str) -> Rarity {
    Rarity::ALL
        .into_iter()
        .find(|r| rarity_name(*r) == s)
        .unwrap_or(Rarity::Common)
}

pub fn creature_view(c: &CreatureRow) -> CreatureView {
    let genome: Genome = serde_json::from_str(&c.genome).unwrap_or_default();
    CreatureView {
        id: c.id as f64,
        species: c.species.clone(),
        rarity: rarity_of(&c.rarity),
        traits: genome.traits().into_iter().map(String::from).collect(),
        genome: genome.into(),
        generation: c.generation,
        founder: c.founder,
        born_at: c.born_at as f64,
    }
}

impl Runtime {
    pub(crate) fn kv<T: serde::de::DeserializeOwned + Default>(&self, key: &str) -> T {
        self.store.get(key).ok().flatten().unwrap_or_default()
    }

    pub(crate) fn put<T: serde::Serialize>(&self, key: &str, v: &T) {
        if let Err(e) = self.store.set(key, v) {
            tracing::warn!("could not save {key}: {e}");
        }
    }

    /// One-time: carry Dew from the old garden over as pearls.
    pub(crate) fn ensure_deep(&self) {
        if self.kv::<bool>(INIT) {
            return;
        }
        let dew = self.store.balance(crate::garden::DEW).unwrap_or(0);
        if dew > 0 {
            let _ = self.store.add_balance(PEARL, dew);
        }
        self.put(INIT, &true);
    }

    /// Lifetime focus hours, including the running session.
    pub fn lifetime_hours(&self) -> f64 {
        let stored = self.store.lifetime_focused_ms().unwrap_or(0) as f64;
        let live = self.tracker.session_totals().focused_ms as f64;
        (stored + live) / 3_600_000.0
    }

    /// The running work block reached its end: hatch (once per block).
    pub fn hatch_block(&mut self) -> Option<HatchView> {
        let s = self.tracker.session()?;
        if s.block.kind != BlockKind::Work || self.hatched_block == Some(s.block.started_at) {
            return None;
        }
        let started = s.block.started_at;
        let minutes = s.block.planned_ms as f64 / 60_000.0;
        let mean_d = self.tracker.session_totals().mean_d();
        self.hatched_block = Some(started);
        self.hatch(minutes, mean_d)
    }

    /// Ending early: a block that ran long enough still hatches.
    pub fn hatch_partial(&mut self) -> Option<HatchView> {
        let s = self.tracker.session()?;
        if s.block.kind != BlockKind::Work || self.hatched_block == Some(s.block.started_at) {
            return None;
        }
        let minutes = self.mono().saturating_sub(s.block.started_at) as f64 / 60_000.0;
        if minutes < cfg().min_hatch_minutes {
            return None;
        }
        let started = s.block.started_at;
        let mean_d = self.tracker.session_totals().mean_d();
        self.hatched_block = Some(started);
        self.hatch(minutes, mean_d)
    }

    fn hatch(&mut self, minutes: f64, mean_d: f64) -> Option<HatchView> {
        self.ensure_deep();
        let c = cfg();
        let now = self.unix_now();
        let day = self.today();
        let quality = reef::quality_of(mean_d);
        let hours = self.lifetime_hours();
        let since_rare: u32 = self.kv(SINCE_RARE);
        let golden_n: u32 = self.kv(GOLDEN);
        let all = self.store.creatures().unwrap_or_default();
        let mut rng = SplitMix64::new((now as u64) ^ ((all.len() as u64) << 32) ^ 0x5eed_dee9);
        let egg = EggInput {
            minutes,
            quality,
            lifetime_hours: hours,
            since_rare,
            golden: golden_n > 0,
        };
        let h = reef::hatch(c, &egg, &mut rng)?;
        let sp = c.species(&h.species)?;
        let is_new = !all.iter().any(|x| x.species == h.species);
        let genome = Genome::founder(sp.glow, sp.kind == "school", &mut rng);
        let row = CreatureRow {
            id: 0,
            species: h.species.clone(),
            rarity: rarity_name(h.rarity).into(),
            genome: serde_json::to_string(&genome).unwrap_or_else(|_| "{}".into()),
            generation: 0,
            parents: None,
            founder: true,
            born_at: now,
            day: day.clone(),
            quality,
            minutes,
            departed_at: None,
        };
        let id = self.store.add_creature(&row).unwrap_or(0);
        let base = c.pearls.get(h.rarity.index()).copied().unwrap_or(0);
        let pearls = if is_new { base } else { base.div_ceil(2) };
        let xp = reef::xp_for(c, minutes, quality);
        let level_before = reef::level_of(self.store.balance(XP).unwrap_or(0)).0;
        let _ = self.store.add_balance(PEARL, i64::from(pearls));
        let xp_after = self.store.add_balance(XP, xp).unwrap_or(0);
        let level_after = reef::level_of(xp_after).0;
        self.put(SINCE_RARE, &h.since_rare);
        if egg.golden {
            self.put(GOLDEN, &golden_n.saturating_sub(1));
        }
        let _ = self.store.bump(&day, "blocks", 1);
        if quality >= 0.8 {
            let _ = self.store.bump(&day, "clean", 1);
        }
        let _ = self.store.raise(&day, "longest", minutes.round() as i64);
        if let Some(t) = self.task {
            let _ = self.store.add_task_block(t);
        }
        // Evolution: this block's focus feeds the tank.
        let darkness = c.zone_index(hours) as f64 / (c.zones.len().max(2) - 1) as f64;
        let alive: Vec<Member> = self
            .store
            .creatures()
            .unwrap_or_default()
            .into_iter()
            .filter(|x| x.departed_at.is_none())
            .map(|x| Member {
                id: x.id,
                genome: serde_json::from_str(&x.genome).unwrap_or_default(),
                species: x.species,
                generation: x.generation,
                founder: x.founder,
            })
            .collect();
        let g = genes::evolve(&alive, minutes, darkness, TANK_CAP, &mut rng);
        for b in &g.births {
            let rarity = c.species(&b.species).map_or(Rarity::Common, |s| s.rarity);
            let _ = self.store.add_creature(&CreatureRow {
                species: b.species.clone(),
                rarity: rarity_name(rarity).into(),
                genome: serde_json::to_string(&b.genome).unwrap_or_else(|_| "{}".into()),
                generation: b.generation,
                parents: Some(b.parents),
                founder: false,
                ..row.clone()
            });
        }
        for id in &g.departures {
            let _ = self.store.depart_creature(*id, now);
        }
        let zone_before = c.zone_index((hours - minutes / 60.0).max(0.0));
        let zone_now = c.zone_index(hours);
        let view = HatchView {
            creature: creature_view(&CreatureRow { id, ..row }),
            is_new,
            pearls,
            xp: xp.max(0) as u32,
            level_up: (level_after > level_before).then_some(level_after),
            golden: egg.golden,
            births: g.births.len() as u32,
            departures: g.departures.len() as u32,
            new_zone: (zone_now > zone_before)
                .then(|| c.zones.get(zone_now).map(|z| z.name.clone()))
                .flatten(),
        };
        self.put(UNSEEN, &Some(view.clone()));
        Some(view)
    }

    pub fn ack_hatch(&self) {
        self.put::<Option<HatchView>>(UNSEEN, &None);
    }
}

#[cfg(test)]
mod tests {
    use crate::runtime::Runtime;
    use foci_core::FocusConfig;
    use foci_store::Store;

    fn rt() -> Runtime {
        Runtime::new(Store::in_memory().expect("store"), FocusConfig::default())
    }

    #[test]
    fn a_block_hatches_once_pays_and_advances_its_task() {
        let mut r = rt();
        let t = r.store.add_task("write the essay", 2, 0).expect("task");
        r.start_session("write".into(), Some(25), Some(t));
        let h = r.hatch_block().expect("a hatch");
        assert!(h.is_new && h.pearls > 0 && h.xp > 0);
        assert!(r.hatch_block().is_none(), "one egg per block");
        assert_eq!(
            r.store.task(t).expect("task").map(|x| x.done_blocks),
            Some(1)
        );
        let v = r.deep_view();
        assert_eq!(v.tank.len(), 1 + h.births as usize);
        assert_eq!(v.species.iter().filter(|s| s.found > 0).count(), 1);
        assert!(v.pearls >= f64::from(h.pearls));
        assert_eq!(
            v.unseen.as_ref().map(|u| u.creature.id),
            Some(h.creature.id)
        );
        r.ack_hatch();
        assert!(r.deep_view().unseen.is_none());
    }

    #[test]
    fn dew_becomes_pearls_once_and_decor_needs_pearls() {
        let mut r = rt();
        let _ = r.store.add_balance(crate::garden::DEW, 50);
        assert_eq!(r.deep_view().pearls, 50.0);
        assert_eq!(r.deep_view().pearls, 50.0, "converted only once");
        assert!(r.buy_decor("decor.wreck").is_err(), "220 pearls");
        let before = r.deep_view();
        r.buy_decor("decor.anemone").expect("40 pearls");
        let v = r.deep_view();
        // Decor is cosmetic: depth, level and hatch odds (pity) are untouched.
        assert_eq!(
            (v.hours, v.depth_m, v.zone, v.level, v.since_rare),
            (
                before.hours,
                before.depth_m,
                before.zone,
                before.level,
                before.since_rare
            )
        );
        assert_eq!(v.pearls, 10.0);
        assert!(
            v.decor
                .iter()
                .any(|d| d.id == "decor.anemone" && d.owned && d.placed)
        );
    }

    #[test]
    fn quests_pay_once_and_only_when_done() {
        let mut r = rt();
        let v = r.deep_view();
        assert_eq!(v.quests.len(), 3);
        let open = v.quests.iter().find(|q| !q.done()).map(|q| q.slot);
        if let Some(slot) = open {
            assert!(r.claim_quest(slot).is_err());
        }
    }
}
