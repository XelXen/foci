//! The optional game layer (PLAN.md §1.11). Dew buys cosmetics; Rain revives
//! wilted leaves. Nothing here can feed growth: the tree reads only daily
//! aggregates (see `tree::generate`), and the property test in
//! `tests/economy.rs` holds that line.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "snake_case")]
pub struct EconomyConfig {
    pub deep_block_minutes: f64,
    pub deep_block_max_d: f64,
    pub dew_per_deep_block: i64,
    pub dew_per_goal: i64,
    pub dew_per_streak_week: i64,
    pub dew_per_rain: i64,
}

impl Default for EconomyConfig {
    fn default() -> Self {
        Self {
            deep_block_minutes: 50.0,
            deep_block_max_d: 0.15,
            dew_per_deep_block: 10,
            dew_per_goal: 5,
            dew_per_streak_week: 20,
            dew_per_rain: 1000,
        }
    }
}

/// What a finished session earns.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Earnings {
    pub dew: i64,
    pub rain: i64,
}

/// Session end: deep blocks earn Dew; crossing the daily goal earns a bonus once;
/// each 7-day streak earns Dew and one Rain. `lifetime_dew_before` drives the
/// 1-Rain-per-1000-Dew rule.
pub fn earn(
    cfg: &EconomyConfig,
    focused_min: f64,
    mean_d: f64,
    goal_crossed: bool,
    streak_days_after: u32,
    streak_rewarded: bool,
    lifetime_dew_before: i64,
) -> Earnings {
    let mut dew = 0;
    if mean_d < cfg.deep_block_max_d && focused_min >= cfg.deep_block_minutes {
        dew += cfg.dew_per_deep_block * (focused_min / cfg.deep_block_minutes).floor() as i64;
    }
    if goal_crossed {
        dew += cfg.dew_per_goal;
    }
    let mut rain = 0;
    if streak_days_after > 0 && streak_days_after.is_multiple_of(7) && !streak_rewarded {
        dew += cfg.dew_per_streak_week;
        rain += 1;
    }
    let per = cfg.dew_per_rain.max(1);
    rain += (lifetime_dew_before + dew) / per - lifetime_dew_before / per;
    Earnings { dew, rain }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum ItemKind {
    Species,
    Ground,
    Weather,
    Companion,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub name: String,
    pub kind: ItemKind,
    pub price: u32,
}

/// The shop. Cosmetics only, by construction: an `Item` has no growth field.
pub fn catalog() -> Vec<Item> {
    let it = |id: &str, name: &str, kind, price| Item {
        id: id.into(),
        name: name.into(),
        kind,
        price,
    };
    vec![
        it("species.oak", "Oak", ItemKind::Species, 0),
        it("species.cherry", "Cherry", ItemKind::Species, 120),
        it("species.maple", "Maple", ItemKind::Species, 160),
        it("species.pine", "Pine", ItemKind::Species, 160),
        it("species.ginkgo", "Ginkgo", ItemKind::Species, 240),
        it("ground.moss", "Moss", ItemKind::Ground, 40),
        it("ground.stone", "River stones", ItemKind::Ground, 60),
        it("ground.pot", "Clay pot", ItemKind::Ground, 80),
        it("weather.mist", "Morning mist", ItemKind::Weather, 90),
        it("weather.snow", "Soft snow", ItemKind::Weather, 120),
        it("companion.fireflies", "Fireflies", ItemKind::Companion, 150),
        it("companion.bird", "A small bird", ItemKind::Companion, 200),
    ]
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BuyError {
    Unknown,
    Owned,
    Poor,
    /// The garden is closed while you focus.
    Focusing,
}

/// Can this purchase happen? (The store applies it.)
pub fn can_buy(item_id: &str, owned: &[String], dew: i64, focusing: bool) -> Result<u32, BuyError> {
    if focusing {
        return Err(BuyError::Focusing);
    }
    let item = catalog()
        .into_iter()
        .find(|i| i.id == item_id)
        .ok_or(BuyError::Unknown)?;
    if owned.iter().any(|o| o == item_id) || item.price == 0 {
        return Err(BuyError::Owned);
    }
    if dew < i64::from(item.price) {
        return Err(BuyError::Poor);
    }
    Ok(item.price)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deep_blocks_and_goals_earn_dew() {
        let c = EconomyConfig::default();
        assert_eq!(
            earn(&c, 100.0, 0.1, false, 0, false, 0),
            Earnings { dew: 20, rain: 0 }
        );
        assert_eq!(
            earn(&c, 100.0, 0.3, true, 0, false, 0),
            Earnings { dew: 5, rain: 0 }
        );
        assert_eq!(earn(&c, 30.0, 0.0, false, 0, false, 0).dew, 0);
    }

    #[test]
    fn rain_from_streaks_and_dew_milestones() {
        let c = EconomyConfig::default();
        assert_eq!(
            earn(&c, 0.0, 1.0, false, 7, false, 0),
            Earnings { dew: 20, rain: 1 }
        );
        assert_eq!(
            earn(&c, 0.0, 1.0, false, 7, true, 0).rain,
            0,
            "a streak week pays once"
        );
        assert_eq!(
            earn(&c, 50.0, 0.0, false, 0, false, 995).rain,
            1,
            "crossing 1000 lifetime dew"
        );
    }

    #[test]
    fn shop_rules() {
        assert_eq!(
            can_buy("species.cherry", &[], 500, true),
            Err(BuyError::Focusing)
        );
        assert_eq!(
            can_buy("species.cherry", &[], 100, false),
            Err(BuyError::Poor)
        );
        assert_eq!(
            can_buy("species.cherry", &["species.cherry".into()], 500, false),
            Err(BuyError::Owned)
        );
        assert_eq!(can_buy("nope", &[], 500, false), Err(BuyError::Unknown));
        assert_eq!(can_buy("species.cherry", &[], 500, false), Ok(120));
    }
}
