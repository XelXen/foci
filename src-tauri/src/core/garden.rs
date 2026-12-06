use serde::{Deserialize, Serialize};

/// Growth thresholds are cumulative and monotonic: a bad day changes vitality,
/// never accumulated growth.
pub const STAGE_THRESHOLDS: [(&str, i64); 5] = [
    ("seed", 0),
    ("sprout", 90),
    ("sapling", 300),
    ("leafy", 720),
    ("bloom", 1500),
];

pub const VITALITY_FLOOR: i64 = 20;
const VITALITY_GRACE_MS: i64 = 2 * 24 * 60 * 60 * 1000;
const VITALITY_DECAY_PER_DAY: i64 = 6;
const DAY_MS: i64 = 24 * 60 * 60 * 1000;

/// Reward pacing. The cap is disclosed in the UI, not hidden.
pub const POINTS_PER_FOCUS_MINUTE: i64 = 2;
pub const INTENTION_BONUS: i64 = 12;
pub const DAILY_POINT_CAP: i64 = 300;

pub fn points_for_session(credited_s: i64, intention_completed: bool) -> i64 {
    let base = (credited_s.max(0) / 60) * POINTS_PER_FOCUS_MINUTE;
    base + if intention_completed {
        INTENTION_BONUS
    } else {
        0
    }
}

pub fn stage_index(growth_points: i64) -> usize {
    let mut index = 0;
    for (i, (_, threshold)) in STAGE_THRESHOLDS.iter().enumerate() {
        if growth_points >= *threshold {
            index = i;
        }
    }
    index
}

pub fn stage_for(growth_points: i64) -> &'static str {
    STAGE_THRESHOLDS[stage_index(growth_points)].0
}

pub fn next_stage_at(growth_points: i64) -> Option<i64> {
    STAGE_THRESHOLDS
        .iter()
        .map(|(_, threshold)| *threshold)
        .find(|threshold| *threshold > growth_points)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlantView {
    pub species: String,
    pub growth_points: i64,
    pub vitality: i64,
    pub stage: String,
    pub stage_index: usize,
    pub next_stage_at: Option<i64>,
    /// Progress toward the next stage, 0..1. A fully grown plant reports 1.0.
    pub stage_progress: f64,
    pub dormant: bool,
    pub strict_mode: bool,
    pub daily_point_cap: i64,
}

impl PlantView {
    pub fn build(species: &str, growth_points: i64, vitality: i64, strict_mode: bool) -> Self {
        let index = stage_index(growth_points);
        let current_floor = STAGE_THRESHOLDS[index].1;
        let next = next_stage_at(growth_points);
        let progress = match next {
            Some(next_at) => {
                let span = (next_at - current_floor).max(1);
                ((growth_points - current_floor) as f64 / span as f64).clamp(0.0, 1.0)
            }
            None => 1.0,
        };
        PlantView {
            species: species.to_string(),
            growth_points,
            vitality,
            stage: stage_for(growth_points).to_string(),
            stage_index: index,
            next_stage_at: next,
            stage_progress: progress,
            dormant: vitality <= VITALITY_FLOOR,
            strict_mode,
            daily_point_cap: DAILY_POINT_CAP,
        }
    }
}

/// Vitality declines slowly after a grace period of inactivity and recovers on
/// the next completed session. It never reaches zero and never erases growth.
pub fn vitality_after(last_activity_ms: i64, now_ms: i64, current: i64) -> i64 {
    let idle_ms = now_ms.saturating_sub(last_activity_ms);
    if idle_ms <= VITALITY_GRACE_MS {
        return current.clamp(VITALITY_FLOOR, 100);
    }
    let days = (idle_ms - VITALITY_GRACE_MS) / DAY_MS;
    let decayed = current - days * VITALITY_DECAY_PER_DAY;
    decayed.clamp(VITALITY_FLOOR, 100)
}

pub fn vitality_after_session(current: i64, credited_s: i64) -> i64 {
    let recovery = (credited_s / 60).max(0) * 2;
    (current + recovery).clamp(VITALITY_FLOOR, 100)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stages_are_monotonic_and_bounded() {
        assert_eq!(stage_for(0), "seed");
        assert_eq!(stage_for(89), "seed");
        assert_eq!(stage_for(90), "sprout");
        assert_eq!(stage_for(299), "sprout");
        assert_eq!(stage_for(300), "sapling");
        assert_eq!(stage_for(720), "leafy");
        assert_eq!(stage_for(1_500), "bloom");
        assert_eq!(stage_for(99_999), "bloom");
    }

    #[test]
    fn stage_progress_is_bounded() {
        let view = PlantView::build("fern", 195, 80, false);
        assert_eq!(view.stage, "sprout");
        assert!((view.stage_progress - 0.5).abs() < 0.001);
        let full = PlantView::build("fern", 5_000, 80, false);
        assert_eq!(full.stage_progress, 1.0);
        assert_eq!(full.next_stage_at, None);
    }

    #[test]
    fn vitality_only_decays_after_grace_and_never_dies() {
        let day = DAY_MS;
        assert_eq!(vitality_after(0, day, 100), 100);
        assert_eq!(vitality_after(0, 2 * day, 100), 100);
        assert_eq!(vitality_after(0, 3 * day, 100), 94);
        assert_eq!(vitality_after(0, 400 * day, 100), VITALITY_FLOOR);
        assert!(PlantView::build("fern", 100, VITALITY_FLOOR, false).dormant);
    }

    #[test]
    fn session_rewards_are_paced() {
        assert_eq!(points_for_session(1_500, false), 50);
        assert_eq!(points_for_session(1_500, true), 62);
        assert_eq!(points_for_session(30, false), 0);
        assert_eq!(vitality_after_session(70, 1_500), 100);
    }
}
