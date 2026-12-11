//! The tree (PLAN.md §1.10). Two pure functions over daily aggregates:
//!
//! - [`live`] replays the days into a life: lifetime hours, stage, vitality
//!   (3-day smoothed ratio of Q to target), wilting, and death after
//!   `death_days` consecutive days under `death_frac` of target.
//! - [`generate`] grows the geometry: each focused day extends one tip, with
//!   length ∝ that day's Q, sometimes splitting; trunk girth follows a pipe
//!   model, so it thickens with lifetime. Same seed + same days = same tree.
//!
//! Nothing here reads purchases: the economy can't make the tree grow.

use crate::rng::{Rng, SplitMix64};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "snake_case")]
pub struct TreeConfig {
    /// Lifetime hours to reach Sprout, Sapling, Young, Tree, Elder, Ancient.
    pub stage_hours: [f64; 6],
    pub death_days: u32,
    pub death_frac: f64,
    /// A young tree can't die: no death before this many days since planting.
    pub grace_days: u32,
    pub wilt_frac: f64,
    /// Days that don't count toward death (e.g. weekends), as weekday 0=Mon..6=Sun.
    pub rest_weekdays: Vec<u8>,
    /// Fraction of the old tree's hours the next seed starts with (capped).
    pub seed_bonus_frac: f64,
    pub seed_bonus_max_hours: f64,
}

impl Default for TreeConfig {
    fn default() -> Self {
        Self {
            stage_hours: [1.0, 10.0, 40.0, 120.0, 400.0, 1000.0],
            death_days: 7,
            death_frac: 0.3,
            grace_days: 14,
            wilt_frac: 0.5,
            rest_weekdays: vec![],
            seed_bonus_frac: 0.05,
            seed_bonus_max_hours: 10.0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum Stage {
    Seed,
    Sprout,
    Sapling,
    Young,
    Tree,
    Elder,
    Ancient,
}

impl Stage {
    pub fn of(hours: f64, cfg: &TreeConfig) -> Self {
        const ALL: [Stage; 6] = [
            Stage::Sprout,
            Stage::Sapling,
            Stage::Young,
            Stage::Tree,
            Stage::Elder,
            Stage::Ancient,
        ];
        let n = cfg.stage_hours.iter().take_while(|&&h| hours >= h).count();
        if n == 0 { Stage::Seed } else { ALL[n - 1] }
    }
}

/// One day of the tree's life. `index` counts days since planting (gaps allowed:
/// missing days are zero days).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DayInput {
    pub index: u32,
    pub weekday: u8,
    pub focused_min: f64,
    /// Q = focused minutes × (1 − mean D).
    pub quality: f64,
    pub target_min: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TreeLife {
    pub lifetime_hours: f64,
    pub stage: Stage,
    /// 0..1: smoothed Q / target over the last 3 days.
    pub vitality: f64,
    pub wilting: bool,
    /// Day index the tree died on.
    pub died_on: Option<u32>,
    /// Consecutive counted low days so far.
    pub low_streak: u32,
    /// Days that had any focus.
    pub growth_days: u32,
}

/// Replay days up to and including `today` (a day index).
pub fn live(cfg: &TreeConfig, bonus_hours: f64, days: &[DayInput], today: u32) -> TreeLife {
    let mut by_index = vec![None; today as usize + 1];
    for d in days.iter().filter(|d| d.index <= today) {
        by_index[d.index as usize] = Some(*d);
    }
    let mut hours = bonus_hours.max(0.0);
    let mut ratios: Vec<f64> = Vec::new();
    let mut low = 0u32;
    let mut died_on = None;
    let mut growth_days = 0;
    for (i, d) in by_index.iter().enumerate() {
        let i = i as u32;
        let (q, target, weekday, focused) = match d {
            Some(d) => (
                d.quality.max(0.0),
                d.target_min.max(1.0),
                d.weekday,
                d.focused_min.max(0.0),
            ),
            // Missing day: weekday unknown → derive from neighbours is overkill; treat as counted.
            None => (0.0, 1.0, u8::MAX, 0.0),
        };
        if died_on.is_some() {
            break;
        }
        hours += focused / 60.0;
        if focused > 0.0 {
            growth_days += 1;
        }
        let ratio = (q / target).min(1.5);
        ratios.push(ratio);
        // Today is still in progress: it can't count against the tree.
        let counted = i < today && !cfg.rest_weekdays.contains(&weekday);
        if counted {
            if ratio < cfg.death_frac {
                low += 1
            } else {
                low = 0
            }
            if low >= cfg.death_days && i >= cfg.grace_days {
                died_on = Some(i);
            }
        }
    }
    // Smooth over the last 3 *finished* days plus today if it's already ahead.
    let finished = &ratios[..ratios.len().saturating_sub(1)];
    let today_ratio = ratios.last().copied().unwrap_or(0.0);
    let recent: Vec<f64> = finished.iter().rev().take(3).copied().collect();
    let base = if recent.is_empty() {
        1.0
    } else {
        recent.iter().sum::<f64>() / recent.len() as f64
    };
    let vitality = base.max(today_ratio).clamp(0.0, 1.0);
    let wilting = !finished.is_empty() && vitality < cfg.wilt_frac;
    TreeLife {
        lifetime_hours: hours,
        stage: Stage::of(hours, cfg),
        vitality,
        wilting,
        died_on,
        low_streak: low,
        growth_days,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct Segment {
    pub x0: f32,
    pub y0: f32,
    pub x1: f32,
    pub y1: f32,
    pub width: f32,
    pub depth: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct Leaf {
    pub x: f32,
    pub y: f32,
    pub r: f32,
    /// Wilted leaves droop and lose colour.
    pub wilted: bool,
}

/// Geometry in tree units: ground at y = 0, up is +y, x centred on 0.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct TreeModel {
    pub segments: Vec<Segment>,
    pub leaves: Vec<Leaf>,
}

const MAX_SEGMENTS: usize = 1400;
const MAX_TIPS: usize = 96;

struct Tip {
    x: f32,
    y: f32,
    angle: f32,
    depth: u8,
    /// Index of the segment this tip grows from (None at the root).
    parent: Option<usize>,
}

/// Grow the tree. `revived` = how many wilted leaves Rain has restored.
pub fn generate(seed: u64, life: &TreeLife, days: &[DayInput], revived: u32) -> TreeModel {
    let mut rng = SplitMix64::new(seed ^ 0x7EE5_EED5);
    let mut segs: Vec<Segment> = Vec::new();
    let mut parents: Vec<Option<usize>> = Vec::new();
    let mut tips = vec![Tip {
        x: 0.0,
        y: 0.0,
        angle: std::f32::consts::FRAC_PI_2,
        depth: 0,
        parent: None,
    }];
    let mut sorted: Vec<&DayInput> = days.iter().filter(|d| d.focused_min > 0.0).collect();
    sorted.sort_by_key(|d| d.index);
    let cut = life.died_on.unwrap_or(u32::MAX);

    for d in sorted.iter().filter(|d| d.index <= cut) {
        let q = (d.quality / d.target_min.max(1.0)).clamp(0.05, 1.5) as f32;
        // Longer days grow more shoots (one per ~40 min, up to 6), each a bit shorter.
        let steps = (1.0 + d.focused_min / 40.0).floor().min(6.0) as usize;
        for _ in 0..steps {
            if segs.len() >= MAX_SEGMENTS {
                break;
            }
            // Young trees grow the leader; older ones spread.
            let pick = if segs.len() < 6 {
                0
            } else {
                (rng.next_u64() % tips.len() as u64) as usize
            };
            let tip = &mut tips[pick];
            let len = (0.025 + 0.05 * q) * 0.9f32.powi(i32::from(tip.depth));
            let jitter = (rng.next_f64() as f32 - 0.5) * 0.35;
            // Gentle phototropism: bend back toward vertical.
            tip.angle += jitter
                + (std::f32::consts::FRAC_PI_2 - tip.angle) * (0.14 / (1.0 + f32::from(tip.depth)));
            let (x1, y1) = (tip.x + len * tip.angle.cos(), tip.y + len * tip.angle.sin());
            segs.push(Segment {
                x0: tip.x,
                y0: tip.y,
                x1,
                y1,
                width: 0.0,
                depth: tip.depth,
            });
            parents.push(tip.parent);
            let me = segs.len() - 1;
            tip.x = x1;
            tip.y = y1;
            tip.parent = Some(me);
            let split_p = if segs.len() < 4 {
                0.0
            } else {
                0.22 + 0.12 * f64::from(q.min(1.0))
            };
            let room = tips.len() < MAX_TIPS;
            let tip = &mut tips[pick];
            if room && tip.depth < 10 && rng.next_f64() < split_p {
                let side = if rng.next_u64() & 1 == 0 { 1.0 } else { -1.0 };
                let spread = 0.5 + rng.next_f64() as f32 * 0.5;
                let (base_angle, depth) = (tip.angle, tip.depth + 1);
                tip.angle -= side * spread * 0.35;
                tips.push(Tip {
                    x: x1,
                    y: y1,
                    angle: base_angle + side * spread,
                    depth,
                    parent: Some(me),
                });
            }
        }
    }

    // Pipe model: a segment's width² = sum of its children's widths² (tips = 1).
    let mut load = vec![0f32; segs.len()];
    let mut has_child = vec![false; segs.len()];
    for p in parents.iter().flatten() {
        has_child[*p] = true;
    }
    for i in (0..segs.len()).rev() {
        if !has_child[i] {
            load[i] += 1.0;
        }
        if let Some(p) = parents[i] {
            load[p] += load[i];
        }
    }
    let girth = 0.003 + 0.0012 * (life.lifetime_hours.max(0.0) as f32).powf(0.35);
    for (s, l) in segs.iter_mut().zip(&load) {
        s.width = (girth * l.powf(0.42).max(0.6) / (1.0 + 0.15 * f32::from(s.depth))).min(0.045);
    }

    // Leaves on the outer segments; density follows consistency (share of days with focus).
    let mut leaves = Vec::new();
    if life.died_on.is_none() {
        let consistency = if days.is_empty() {
            0.0
        } else {
            (life.growth_days as f32 / (days.iter().map(|d| d.index).max().unwrap_or(0) + 1) as f32)
                .min(1.0)
        };
        let per_tip = 1 + (consistency * 2.0) as usize;
        let wilt_share = if life.wilting {
            (1.0 - life.vitality as f32 / 0.5).clamp(0.2, 1.0)
        } else {
            0.0
        };
        let mut wilted_left = 0u32;
        for (i, s) in segs.iter().enumerate() {
            if has_child[i] && (s.depth < 3 || i % 2 == 0) {
                continue;
            }
            for _ in 0..per_tip {
                let t = 0.4 + rng.next_f64() as f32 * 0.6;
                let off = (rng.next_f64() as f32 - 0.5) * 0.05;
                let wilted = rng.next_f64() < f64::from(wilt_share);
                wilted_left += u32::from(wilted);
                leaves.push(Leaf {
                    x: s.x0 + (s.x1 - s.x0) * t + off,
                    y: s.y0 + (s.y1 - s.y0) * t + off * 0.6,
                    r: 0.012 + rng.next_f64() as f32 * 0.012,
                    wilted,
                });
            }
        }
        // Rain revives wilted leaves, first to last. Never adds geometry.
        let mut rain = revived.min(wilted_left);
        for l in leaves.iter_mut().filter(|l| l.wilted) {
            if rain == 0 {
                break;
            }
            l.wilted = false;
            rain -= 1;
        }
    } else {
        // Stump: keep only the base of the trunk.
        segs.truncate(3);
    }
    TreeModel {
        segments: segs,
        leaves,
    }
}

/// Stable fingerprint for snapshot tests (coordinates quantized to 1e-2).
pub fn fingerprint(m: &TreeModel) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut eat = |v: f32| {
        let q = (v * 100.0).round() as i64;
        for b in q.to_le_bytes() {
            h ^= u64::from(b);
            h = h.wrapping_mul(0x0100_0000_01b3);
        }
    };
    for s in &m.segments {
        for v in [s.x0, s.y0, s.x1, s.y1] {
            eat(v);
        }
    }
    eat(m.leaves.len() as f32);
    h
}

#[cfg(test)]
mod tests {
    use super::*;

    pub fn history(kind: &str, n: u32) -> Vec<DayInput> {
        (0..n)
            .map(|i| {
                let weekday = (i % 7) as u8;
                let weekend = weekday >= 5;
                let min = match kind {
                    "diligent" => 180.0,
                    "weekend" => {
                        if weekend {
                            240.0
                        } else {
                            20.0
                        }
                    }
                    "collapsing" => {
                        if i < 40 {
                            150.0
                        } else {
                            10.0
                        }
                    }
                    "recovering" => {
                        if i < 30 {
                            75.0
                        } else {
                            160.0
                        }
                    } // 35% of target: wilting, alive
                    _ => 0.0,
                };
                DayInput {
                    index: i,
                    weekday,
                    focused_min: min,
                    quality: min * 0.85,
                    target_min: 180.0,
                }
            })
            .collect()
    }

    #[test]
    fn stages() {
        let c = TreeConfig::default();
        assert_eq!(Stage::of(0.5, &c), Stage::Seed);
        assert_eq!(Stage::of(1.0, &c), Stage::Sprout);
        assert_eq!(Stage::of(45.0, &c), Stage::Young);
        assert_eq!(Stage::of(5000.0, &c), Stage::Ancient);
    }

    #[test]
    fn diligent_grows_healthy() {
        let c = TreeConfig::default();
        let days = history("diligent", 90);
        let life = live(&c, 0.0, &days, 89);
        assert_eq!(life.stage, Stage::Tree); // 270 h: Tree is 120–400 h
        assert!(life.died_on.is_none() && !life.wilting && life.vitality > 0.8);
    }

    #[test]
    fn collapsing_dies_after_a_week_below_threshold() {
        let c = TreeConfig::default();
        let life = live(&c, 0.0, &history("collapsing", 90), 89);
        assert_eq!(life.died_on, Some(46), "days 40..=46 are the 7 low days");
    }

    #[test]
    fn weekend_warrior_survives_and_wilts_midweek() {
        let c = TreeConfig::default();
        let days = history("weekend", 90);
        let life = live(&c, 0.0, &days, 89);
        assert!(life.died_on.is_none(), "5 low weekdays never reach 7");
        let midweek = live(&c, 0.0, &days, 88); // index 88 is a Friday; Mon-Thu were low
        assert!(midweek.wilting);
    }

    #[test]
    fn a_new_tree_survives_its_first_two_weeks() {
        let c = TreeConfig::default();
        let days: Vec<DayInput> = (0..14)
            .map(|i| DayInput {
                index: i,
                weekday: (i % 7) as u8,
                focused_min: 20.0,
                quality: 10.0,
                target_min: 180.0,
            })
            .collect();
        assert!(live(&c, 0.0, &days, 13).died_on.is_none());
        let more: Vec<DayInput> = (0..16)
            .map(|i| DayInput {
                index: i,
                weekday: (i % 7) as u8,
                focused_min: 20.0,
                quality: 10.0,
                target_min: 180.0,
            })
            .collect();
        assert_eq!(
            live(&c, 0.0, &more, 15).died_on,
            Some(14),
            "low streak carries over once grace ends"
        );
    }

    #[test]
    fn rest_days_dont_count_toward_death() {
        let c = TreeConfig {
            rest_weekdays: vec![5, 6],
            ..TreeConfig::default()
        };
        let days: Vec<DayInput> = history("diligent", 30)
            .into_iter()
            .map(|mut d| {
                if d.index >= 20 && d.weekday < 5 {
                    d.focused_min = 200.0;
                    d.quality = 180.0
                } else if d.index >= 20 {
                    d.focused_min = 0.0;
                    d.quality = 0.0
                }
                d
            })
            .collect();
        assert!(live(&c, 0.0, &days, 29).died_on.is_none());
    }

    #[test]
    fn recovering_tree_heals() {
        let c = TreeConfig::default();
        let days = history("recovering", 90);
        let early = live(&c, 0.0, &days, 20);
        assert!(early.wilting && early.died_on.is_none());
        let late = live(&c, 0.0, &days, 89);
        assert!(!late.wilting && late.vitality > 0.7);
    }

    #[test]
    fn generation_is_deterministic_and_seeded() {
        let c = TreeConfig::default();
        let days = history("diligent", 90);
        let life = live(&c, 0.0, &days, 89);
        let a = generate(42, &life, &days, 0);
        assert_eq!(a, generate(42, &life, &days, 0));
        assert_ne!(fingerprint(&a), fingerprint(&generate(43, &life, &days, 0)));
        assert!(a.segments.len() > 30 && !a.leaves.is_empty());
        assert!(a.segments.iter().all(|s| s.y1 > -0.5 && s.width > 0.0));
    }

    #[test]
    fn dead_trees_are_stumps() {
        let c = TreeConfig::default();
        let days = history("collapsing", 90);
        let life = live(&c, 0.0, &days, 89);
        let m = generate(7, &life, &days, 0);
        assert!(m.segments.len() <= 3 && m.leaves.is_empty());
    }

    #[test]
    fn snapshots() {
        // Same data → same tree. Update deliberately if the algorithm changes.
        let c = TreeConfig::default();
        let got: Vec<(String, u64)> = ["diligent", "weekend", "collapsing", "recovering"]
            .iter()
            .map(|k| {
                let days = history(k, 90);
                let life = live(&c, 0.0, &days, 89);
                (
                    (*k).to_string(),
                    fingerprint(&generate(2026, &life, &days, 0)),
                )
            })
            .collect();
        let want = [
            ("diligent", 5_687_136_897_227_759_927u64),
            ("weekend", 812_690_655_038_501_166),
            ("collapsing", 11_274_806_653_020_429_302),
            ("recovering", 830_919_745_739_183_606),
        ];
        for ((k, h), (wk, wh)) in got.iter().zip(want) {
            assert_eq!(k, wk);
            assert_eq!(
                *h, wh,
                "{k}: tree changed ({h}); update the snapshot only if intended"
            );
        }
        println!("{got:?}");
    }
}
