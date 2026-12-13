//! Daily quests and achievements. Both are pure functions of facts the app
//! collects (minutes, blocks, tasks…); only claims are stored.

use serde::{Deserialize, Serialize};

/// What happened on one day.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct DayFacts {
    pub focused_min: f64,
    pub blocks: u32,
    /// Blocks with quality ≥ 0.8.
    pub clean_blocks: u32,
    /// Minutes past local midnight of the first session start, if any.
    pub first_start_min: Option<u32>,
    pub tasks_done: u32,
    pub thoughts_parked: u32,
    pub breaks: u32,
    pub goal_met: bool,
    pub longest_block_min: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct Quest {
    pub slot: u32,
    pub id: String,
    pub title: String,
    pub icon: String,
    pub target: u32,
    pub progress: u32,
    pub pearls: u32,
    pub xp: u32,
}

impl Quest {
    pub fn done(&self) -> bool {
        self.progress >= self.target
    }
}

struct Template {
    id: &'static str,
    icon: &'static str,
    /// (title, target) per difficulty 0..3.
    tiers: [(&'static str, u32); 3],
    measure: fn(&DayFacts) -> u32,
}

const TEMPLATES: &[Template] = &[
    Template {
        id: "minutes",
        icon: "timer",
        tiers: [
            ("Focus for 30 minutes", 30),
            ("Focus for 60 minutes", 60),
            ("Focus for 2 hours", 120),
        ],
        measure: |f| f.focused_min.floor() as u32,
    },
    Template {
        id: "blocks",
        icon: "layers",
        tiers: [
            ("Finish a block", 1),
            ("Finish 2 blocks", 2),
            ("Finish 3 blocks", 3),
        ],
        measure: |f| f.blocks,
    },
    Template {
        id: "clean",
        icon: "sparkles",
        tiers: [
            ("One block with barely any drift", 1),
            ("Two clean blocks", 2),
            ("Three clean blocks", 3),
        ],
        measure: |f| f.clean_blocks,
    },
    Template {
        id: "early",
        icon: "sunrise",
        tiers: [
            ("Start a session before 11:00", 1),
            ("Start a session before 10:00", 1),
            ("Start a session before 9:00", 1),
        ],
        measure: |f| u32::from(f.first_start_min.is_some()),
    },
    Template {
        id: "tasks",
        icon: "check",
        tiers: [
            ("Check off a task", 1),
            ("Check off 2 tasks", 2),
            ("Check off 3 tasks", 3),
        ],
        measure: |f| f.tasks_done,
    },
    Template {
        id: "park",
        icon: "inbox",
        tiers: [
            ("Park a thought instead of chasing it", 1),
            ("Park 2 thoughts", 2),
            ("Park 3 thoughts", 3),
        ],
        measure: |f| f.thoughts_parked,
    },
    Template {
        id: "break",
        icon: "coffee",
        tiers: [
            ("Take a real break", 1),
            ("Take 2 breaks", 2),
            ("Take 3 breaks", 3),
        ],
        measure: |f| f.breaks,
    },
    Template {
        id: "goal",
        icon: "target",
        tiers: [
            ("Reach your daily goal", 1),
            ("Reach your daily goal", 1),
            ("Reach your daily goal", 1),
        ],
        measure: |f| u32::from(f.goal_met),
    },
    Template {
        id: "deep",
        icon: "waves",
        tiers: [
            ("One 25-minute block", 25),
            ("One 50-minute block", 50),
            ("One 90-minute block", 90),
        ],
        measure: |f| f.longest_block_min.floor() as u32,
    },
];

const EARLY_BEFORE: [u32; 3] = [11 * 60, 10 * 60, 9 * 60];

fn hash(s: &str) -> u64 {
    // FNV-1a: stable across platforms and versions.
    s.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    })
}

/// Today's three quests: picked from the date, so everyone's day is stable across restarts.
/// `level` nudges difficulty up as the player grows.
pub fn daily(day: &str, level: u32, facts: &DayFacts) -> Vec<Quest> {
    let mut h = hash(day);
    let mut picked: Vec<usize> = Vec::with_capacity(3);
    while picked.len() < 3 {
        h = h
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        let i = (h >> 33) as usize % TEMPLATES.len();
        if !picked.contains(&i) {
            picked.push(i);
        }
    }
    let base = usize::from(level >= 5) + usize::from(level >= 15);
    picked
        .into_iter()
        .enumerate()
        .filter_map(|(slot, i)| {
            let t = TEMPLATES.get(i)?;
            let tier = (base + slot / 2).min(2);
            let (title, target) = t.tiers[tier];
            let progress = if t.id == "early" {
                u32::from(
                    facts
                        .first_start_min
                        .is_some_and(|m| m < EARLY_BEFORE[tier]),
                )
            } else {
                (t.measure)(facts)
            };
            Some(Quest {
                slot: slot as u32,
                id: t.id.into(),
                title: title.into(),
                icon: t.icon.into(),
                target,
                progress: progress.min(target),
                pearls: 10 + 5 * tier as u32,
                xp: 20 + 10 * tier as u32,
            })
        })
        .collect()
}

/// Lifetime facts for achievements.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct LifeFacts {
    pub hours: f64,
    pub hatches: u32,
    pub species: u32,
    pub legendaries: u32,
    pub best_streak: u32,
    pub longest_block_min: f64,
    pub tasks_done: u32,
    pub early_starts: u32,
    pub late_sessions: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct Achievement {
    pub id: String,
    pub title: String,
    pub detail: String,
    pub icon: String,
    pub progress: u32,
    pub target: u32,
}

pub fn achievements(f: &LifeFacts) -> Vec<Achievement> {
    let a =
        |id: &str, title: &str, detail: &str, icon: &str, progress: f64, target: u32| Achievement {
            id: id.into(),
            title: title.into(),
            detail: detail.into(),
            icon: icon.into(),
            progress: (progress.max(0.0).floor() as u32).min(target),
            target,
        };
    vec![
        a(
            "first-hatch",
            "First Dive",
            "Hatch your first creature",
            "egg",
            f64::from(f.hatches),
            1,
        ),
        a(
            "hours-10",
            "Getting Wet",
            "Focus for 10 hours",
            "droplet",
            f.hours,
            10,
        ),
        a(
            "hours-100",
            "Deep Diver",
            "Focus for 100 hours",
            "anchor",
            f.hours,
            100,
        ),
        a(
            "hours-1000",
            "Ten Thousand Leagues",
            "Focus for 1,000 hours",
            "mountain",
            f.hours,
            1000,
        ),
        a(
            "species-10",
            "Naturalist",
            "Discover 10 species",
            "book",
            f64::from(f.species),
            10,
        ),
        a(
            "species-25",
            "Marine Biologist",
            "Discover 25 species",
            "microscope",
            f64::from(f.species),
            25,
        ),
        a(
            "legend",
            "Myth Made Real",
            "Hatch a legendary",
            "crown",
            f64::from(f.legendaries),
            1,
        ),
        a(
            "streak-7",
            "Tidal",
            "Keep a 7-day streak",
            "flame",
            f64::from(f.best_streak),
            7,
        ),
        a(
            "streak-30",
            "Unbroken Current",
            "Keep a 30-day streak",
            "flame",
            f64::from(f.best_streak),
            30,
        ),
        a(
            "block-90",
            "Ninety Under",
            "Finish a 90-minute block",
            "waves",
            f.longest_block_min,
            90,
        ),
        a(
            "tasks-50",
            "Closer",
            "Check off 50 tasks",
            "check",
            f64::from(f.tasks_done),
            50,
        ),
        a(
            "early",
            "Early Tide",
            "Start 10 sessions before 8:00",
            "sunrise",
            f64::from(f.early_starts),
            10,
        ),
        a(
            "late",
            "Night Swim",
            "Focus after 22:00 five times",
            "moon",
            f64::from(f.late_sessions),
            5,
        ),
    ]
}
