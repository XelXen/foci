//! IPC view types for The Deep, tasks and insights (ADR 0008). Generated into
//! `ui/src/bridge/bindings.ts`. Ids and times are `f64` (specta refuses i64).

use foci_core::reef::Rarity;
use foci_core::reef::genes::Genome;
use foci_core::reef::quests::{Achievement, Quest};
use serde::{Deserialize, Serialize};
use specta::Type;

/// Genes for the renderer (finite numbers in [0, 1]).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GenomeView {
    #[specta(type = specta_typescript::Number)]
    pub size: f64,
    #[specta(type = specta_typescript::Number)]
    pub speed: f64,
    #[specta(type = specta_typescript::Number)]
    pub hue: f64,
    #[specta(type = specta_typescript::Number)]
    pub saturation: f64,
    #[specta(type = specta_typescript::Number)]
    pub pattern: f64,
    #[specta(type = specta_typescript::Number)]
    pub fins: f64,
    #[specta(type = specta_typescript::Number)]
    pub tail: f64,
    #[specta(type = specta_typescript::Number)]
    pub eyes: f64,
    #[specta(type = specta_typescript::Number)]
    pub glow: f64,
    #[specta(type = specta_typescript::Number)]
    pub schooling: f64,
}

impl From<Genome> for GenomeView {
    fn from(g: Genome) -> Self {
        Self {
            size: f64::from(g.size),
            speed: f64::from(g.speed),
            hue: f64::from(g.hue),
            saturation: f64::from(g.saturation),
            pattern: f64::from(g.pattern),
            fins: f64::from(g.fins),
            tail: f64::from(g.tail),
            eyes: f64::from(g.eyes),
            glow: f64::from(g.glow),
            schooling: f64::from(g.schooling),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CreatureView {
    #[specta(type = specta_typescript::Number)]
    pub id: f64,
    pub species: String,
    pub rarity: Rarity,
    pub genome: GenomeView,
    pub generation: u32,
    pub founder: bool,
    #[specta(type = specta_typescript::Number)]
    pub born_at: f64,
    pub traits: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SpeciesView {
    pub id: String,
    pub name: String,
    pub zone: u32,
    pub rarity: Rarity,
    pub kind: String,
    pub colors: Vec<String>,
    pub glow: bool,
    pub blurb: String,
    /// How many have ever lived in your tank (0 = undiscovered).
    pub found: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ZoneView {
    pub id: String,
    pub name: String,
    #[specta(type = specta_typescript::Number)]
    pub hours: f64,
    pub depth: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DecorView {
    pub id: String,
    pub name: String,
    pub price: u32,
    pub owned: bool,
    pub placed: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HatchView {
    pub creature: CreatureView,
    pub is_new: bool,
    pub pearls: u32,
    pub xp: u32,
    /// The new level, when this hatch crossed one.
    pub level_up: Option<u32>,
    pub golden: bool,
    /// Offspring born in the tank from this block's focus.
    pub births: u32,
    pub departures: u32,
    /// Newly entered zone, if any.
    pub new_zone: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DeepView {
    pub zone: u32,
    pub zones: Vec<ZoneView>,
    #[specta(type = specta_typescript::Number)]
    pub depth_m: f64,
    #[specta(type = specta_typescript::Number)]
    pub hours: f64,
    pub level: u32,
    #[specta(type = specta_typescript::Number)]
    pub xp_into: f64,
    #[specta(type = specta_typescript::Number)]
    pub xp_need: f64,
    #[specta(type = specta_typescript::Number)]
    pub pearls: f64,
    pub streak: u32,
    pub best_streak: u32,
    pub shields: u32,
    pub golden_eggs: u32,
    pub since_rare: u32,
    pub pity: u32,
    /// Alive, newest first.
    pub tank: Vec<CreatureView>,
    pub species: Vec<SpeciesView>,
    pub quests: Vec<Quest>,
    pub claimed: Vec<u32>,
    pub achievements: Vec<Achievement>,
    pub decor: Vec<DecorView>,
    /// Deepest generation reached by any line.
    pub generations: u32,
    pub departed: u32,
    /// Decorations can be bought and placed (outside focus).
    pub shop_open: bool,
    /// A hatch the player has not seen yet.
    pub unseen: Option<HatchView>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TaskView {
    #[specta(type = specta_typescript::Number)]
    pub id: f64,
    pub title: String,
    pub est_blocks: u32,
    pub done_blocks: u32,
    pub done: bool,
    /// The running session works on this task.
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionRow2 {
    #[specta(type = specta_typescript::Number)]
    pub id: f64,
    pub intent: String,
    #[specta(type = specta_typescript::Number)]
    pub started_at: f64,
    #[specta(type = specta_typescript::Number)]
    pub focused_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub quality: f64,
    pub mood: Option<u32>,
    pub summary: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct InsightsView {
    /// Focused minutes by local hour of day (24).
    #[specta(type = Vec<specta_typescript::Number>)]
    pub by_hour: Vec<f64>,
    /// Focused minutes by weekday, Monday first (7).
    #[specta(type = Vec<specta_typescript::Number>)]
    pub by_weekday: Vec<f64>,
    /// Focused minutes per day for the last 7 days, oldest first.
    #[specta(type = Vec<specta_typescript::Number>)]
    pub week: Vec<f64>,
    #[specta(type = Vec<specta_typescript::Number>)]
    pub last_week: Vec<f64>,
    #[specta(type = specta_typescript::Number)]
    pub lifetime_hours: f64,
    pub sessions: u32,
    /// Mean focus quality (0..1) over the window.
    #[specta(type = specta_typescript::Number)]
    pub quality: f64,
    #[specta(type = specta_typescript::Number)]
    pub best_day_ms: f64,
    pub best_streak: u32,
    #[specta(type = specta_typescript::Number)]
    pub longest_block_min: f64,
    /// Counts of moods 1..4.
    pub moods: Vec<u32>,
    pub recent: Vec<SessionRow2>,
}
