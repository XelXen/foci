//! The tree and the optional game layer, on top of the pure core
//! (`foci_core::tree`, `foci_core::economy`). Growth comes only from daily
//! aggregates; the wallet only buys cosmetics and Rain.

use crate::model::{ForestEntry, TreeView};
use crate::runtime::Runtime;
use chrono::{Datelike, NaiveDate};
use foci_core::economy::{self, BuyError, EconomyConfig};
use foci_core::tree::{self, DayInput, TreeConfig};
use foci_core::{Phase, Rng, SplitMix64};

pub const DEW: &str = "dew";
const DEW_LIFETIME: &str = "dew_lifetime";
const RAIN: &str = "rain";
const BONUS_KEY: &str = "tree_bonus_hours";
const STREAK_PAID_KEY: &str = "streak_paid_day";

fn date(s: &str) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").ok()
}

fn stage_name(s: tree::Stage) -> String {
    serde_json::to_value(s)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .unwrap_or_default()
}

impl Runtime {
    fn tree_cfg(&self) -> TreeConfig {
        toml::from_str(include_str!("../../../../config/tree.toml")).unwrap_or_default()
    }

    /// (seed, planted_day, revived); plants a first seed if there is none.
    fn ensure_tree(&self) -> (u64, String, u32) {
        if let Ok(Some(t)) = self.store.tree_state() {
            return t;
        }
        let seed = SplitMix64::new(self.unix_now() as u64 ^ 0xF0C1).next_u64();
        let today = self.today();
        let _ = self.store.plant(seed, &today);
        (seed, today, 0)
    }

    fn tree_days(&self, planted: &str) -> (Vec<DayInput>, u32) {
        let (Some(p), Some(t)) = (date(planted), date(&self.today())) else {
            return (vec![], 0);
        };
        let rows = self.store.days(planted, &self.today()).unwrap_or_default();
        let days = rows
            .into_iter()
            .filter_map(|r| {
                let d = date(&r.day)?;
                Some(DayInput {
                    index: (d - p).num_days().max(0) as u32,
                    weekday: d.weekday().num_days_from_monday() as u8,
                    focused_min: r.focused_ms as f64 / 60_000.0,
                    quality: r.quality,
                    target_min: r.target_minutes as f64,
                })
            })
            .collect();
        (days, (t - p).num_days().max(0) as u32)
    }

    pub fn tree_view(&mut self) -> TreeView {
        let cfg = self.tree_cfg();
        let (mut seed, mut planted, mut revived) = self.ensure_tree();
        let mut bonus: f64 = self.store.get(BONUS_KEY).ok().flatten().unwrap_or(0.0);
        let (mut days, mut today) = self.tree_days(&planted);
        let mut life = tree::live(&cfg, bonus, &days, today);
        if let Some(died) = life.died_on {
            // Stump joins the Forest; a new seed starts with a little of the old tree.
            let died_day = date(&planted)
                .map(|p| {
                    (p + chrono::Days::new(u64::from(died)))
                        .format("%Y-%m-%d")
                        .to_string()
                })
                .unwrap_or_else(|| self.today());
            let _ = self.store.bury(
                seed,
                &planted,
                &died_day,
                life.lifetime_hours,
                &stage_name(life.stage),
            );
            bonus = (life.lifetime_hours * cfg.seed_bonus_frac).min(cfg.seed_bonus_max_hours);
            let _ = self.store.set(BONUS_KEY, &bonus);
            seed = SplitMix64::new(seed).next_u64();
            planted = self.today();
            revived = 0;
            let _ = self.store.plant(seed, &planted);
            (days, today) = self.tree_days(&planted);
            life = tree::live(&cfg, bonus, &days, today);
        }
        let model = tree::generate(seed, &life, &days, revived);
        let owned: Vec<(String, bool)> = self.store.inventory().unwrap_or_default();
        let species = owned
            .iter()
            .find(|(id, on)| *on && id.starts_with("species."))
            .map_or("species.oak".to_string(), |(id, _)| id.clone());
        TreeView {
            stage: life.stage,
            lifetime_hours: life.lifetime_hours,
            vitality: life.vitality,
            wilting: life.wilting,
            planted_day: planted,
            segments: model
                .segments
                .iter()
                .map(|s| [s.x0, s.y0, s.x1, s.y1, s.width, f32::from(s.depth)])
                .collect(),
            leaves: model
                .leaves
                .iter()
                .map(|l| [l.x, l.y, l.r, if l.wilted { 1.0 } else { 0.0 }])
                .collect(),
            species,
            equipped: owned
                .iter()
                .filter(|(_, on)| *on)
                .map(|(id, _)| id.clone())
                .collect(),
            owned: owned.into_iter().map(|(id, _)| id).collect(),
            dew: self.store.balance(DEW).unwrap_or(0) as f64,
            rain: self.store.balance(RAIN).unwrap_or(0).max(0) as u32,
            garden_open: self.phase() != Phase::Focus,
            catalog: economy::catalog(),
            forest: self
                .store
                .forest()
                .unwrap_or_default()
                .into_iter()
                .map(|f| ForestEntry {
                    seed: f.seed.to_string(),
                    planted_day: f.planted_day,
                    died_day: f.died_day,
                    lifetime_hours: f.lifetime_hours,
                    stage: f.stage,
                })
                .collect(),
        }
    }

    /// Session end: pay Dew/Rain. `focused_before_ms` = today's total before this session.
    pub fn reward_session(
        &mut self,
        focused_min: f64,
        mean_d: f64,
        focused_before_ms: f64,
        focused_after_ms: f64,
    ) {
        let cfg: EconomyConfig =
            toml::from_str(include_str!("../../../../config/economy.toml")).unwrap_or_default();
        let target = f64::from(self.settings.daily_target_minutes) * 60_000.0;
        let goal_crossed = focused_before_ms < target && focused_after_ms >= target;
        let streak = self.streak();
        let today = self.today();
        let paid: Option<String> = self.store.get(STREAK_PAID_KEY).ok().flatten();
        let streak_rewarded = paid.as_deref() == Some(today.as_str());
        let lifetime = self.store.balance(DEW_LIFETIME).unwrap_or(0);
        let e = economy::earn(
            &cfg,
            focused_min,
            mean_d,
            goal_crossed,
            streak,
            streak_rewarded,
            lifetime,
        );
        if e.dew > 0 {
            let _ = self.store.add_balance(DEW, e.dew);
            let _ = self.store.add_balance(DEW_LIFETIME, e.dew);
        }
        if e.rain > 0 {
            let _ = self.store.add_balance(RAIN, e.rain);
        }
        if streak > 0 && streak.is_multiple_of(7) && !streak_rewarded {
            let _ = self.store.set(STREAK_PAID_KEY, &today);
        }
    }

    pub fn buy(&mut self, item: &str) -> Result<(), String> {
        let owned: Vec<String> = self
            .store
            .inventory()
            .unwrap_or_default()
            .into_iter()
            .map(|(id, _)| id)
            .collect();
        let dew = self.store.balance(DEW).unwrap_or(0);
        let price = economy::can_buy(item, &owned, dew, self.phase() == Phase::Focus).map_err(
            |e| match e {
                BuyError::Focusing => "The garden opens on breaks.".to_string(),
                BuyError::Poor => "Not enough Dew yet.".to_string(),
                BuyError::Owned => "Already yours.".to_string(),
                BuyError::Unknown => "Unknown item.".to_string(),
            },
        )?;
        self.store
            .add_balance(DEW, -i64::from(price))
            .map_err(|e| e.to_string())?;
        self.store
            .own(item, self.unix_now())
            .map_err(|e| e.to_string())?;
        self.equip(item)
    }

    /// Equip an owned item (one per kind).
    pub fn equip(&mut self, item: &str) -> Result<(), String> {
        let kind = item.split('.').next().unwrap_or_default().to_string();
        if item == "species.oak" {
            let _ = self.store.own(item, self.unix_now());
        }
        for (id, on) in self.store.inventory().unwrap_or_default() {
            if on && id.split('.').next() == Some(kind.as_str()) {
                let _ = self.store.equip(&id, false);
            }
        }
        self.store.equip(item, true).map_err(|e| e.to_string())
    }

    pub fn unequip(&mut self, item: &str) {
        let _ = self.store.equip(item, false);
    }

    /// Spend one Rain to revive one wilted leaf cluster.
    pub fn use_rain(&mut self) -> Result<(), String> {
        if self.phase() == Phase::Focus {
            return Err("The garden opens on breaks.".into());
        }
        if self.store.balance(RAIN).unwrap_or(0) <= 0 {
            return Err("No Rain yet.".into());
        }
        let (_, _, revived) = self.ensure_tree();
        self.store
            .add_balance(RAIN, -1)
            .map_err(|e| e.to_string())?;
        // One Rain revives a cluster of leaves (a "branch").
        self.store
            .set_revived(revived + 8)
            .map_err(|e| e.to_string())
    }
}
