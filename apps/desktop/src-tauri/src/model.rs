//! IPC view types: everything the webviews render from. Generated into
//! `ui/src/bridge/bindings.ts` by tauri-specta; never hand-written on the TS side.
//! `f64` fields are always finite (timestamps, durations, ratios), so they are
//! exported as plain `number` instead of specta's NaN-safe `number | null`.

use foci_core::{BlockKind, GlowState, Item, Observed, Source, Stage};
use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BlockView {
    pub kind: BlockKind,
    /// Unix ms.
    #[specta(type = specta_typescript::Number)]
    pub started_at: f64,
    #[specta(type = specta_typescript::Number)]
    pub planned_ms: f64,
    pub extensions: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionView {
    pub intent: String,
    #[specta(type = specta_typescript::Number)]
    pub started_at: f64,
    pub block: BlockView,
    pub blocks_done: u32,
    #[specta(type = specta_typescript::Number)]
    pub focused_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub mean_d: f64,
    /// The work block ended and a break was offered.
    pub break_offered: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ActivityView {
    pub app: String,
    pub domain: Option<String>,
    /// Empty when titles are redacted.
    pub title: String,
    pub label: Observed,
    pub source: Source,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TodayView {
    pub day: String,
    #[specta(type = specta_typescript::Number)]
    pub focused_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub quality: f64,
    pub target_minutes: u32,
    pub sessions: u32,
    pub streak_days: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum PinnedPill {
    Timer,
    Task {
        label: String,
        steps: u32,
        done: u32,
    },
    Alarm,
    Goal,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AlarmView {
    #[specta(type = specta_typescript::Number)]
    pub id: f64,
    #[specta(type = specta_typescript::Number)]
    pub at: f64,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FociState {
    pub glow: GlowState,
    pub session: Option<SessionView>,
    pub activity: Option<ActivityView>,
    pub today: TodayView,
    pub pinned: Option<PinnedPill>,
    pub alarms: Vec<AlarmView>,
    pub ai_ready: bool,
    /// Presentation / fullscreen: everything is hidden.
    pub quiet: bool,
    /// Suggested intent for the next session (last one).
    pub suggested_intent: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionRecap {
    pub intent: String,
    #[specta(type = specta_typescript::Number)]
    pub focused_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub mean_d: f64,
    #[specta(type = specta_typescript::Number)]
    pub quality: f64,
    pub blocks: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DayView {
    pub day: String,
    #[specta(type = specta_typescript::Number)]
    pub focused_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub quality: f64,
    pub target_minutes: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LedgerEntry {
    #[specta(type = specta_typescript::Number)]
    pub id: f64,
    pub intent: String,
    #[specta(type = specta_typescript::Number)]
    pub started_at: f64,
    #[specta(type = specta_typescript::Number)]
    pub ended_at: f64,
    #[specta(type = specta_typescript::Number)]
    pub focused_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub mean_d: f64,
    pub summary: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ThoughtView {
    #[specta(type = specta_typescript::Number)]
    pub id: f64,
    pub text: String,
    #[specta(type = specta_typescript::Number)]
    pub created_at: f64,
    pub bucket: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum AiProvider {
    /// No AI at all: priors, rules and deterministic layouts only.
    Off,
    /// NVIDIA NIM with the user's key (development / BYOK).
    Nim,
    /// Ollama / LM Studio on localhost.
    Local,
    /// Any OpenAI-compatible endpoint.
    Custom,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", default)]
pub struct AiSettings {
    pub provider: AiProvider,
    pub base_url: String,
    /// Never send titles, URLs or images to a non-local endpoint.
    pub local_only: bool,
    /// Optional per-role model overrides; empty = config/model-routing.json.
    pub judge_model: String,
    pub assistant_model: String,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            provider: AiProvider::Off,
            base_url: String::new(),
            local_only: false,
            judge_model: String::new(),
            assistant_model: String::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub daily_target_minutes: u32,
    pub work_minutes: u32,
    pub break_minutes: u32,
    pub redact_titles: bool,
    pub edge_band_anywhere: bool,
    pub autostart: bool,
    pub sound: bool,
    pub onboarded: bool,
    /// Darker glow over light backgrounds (one brightness sample/s, never stored).
    pub adaptive_ink: bool,
    pub ai: AiSettings,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            daily_target_minutes: 120,
            work_minutes: 50,
            break_minutes: 10,
            redact_titles: false,
            edge_band_anywhere: false,
            autostart: false,
            sound: false,
            onboarded: false,
            adaptive_ink: true,
            ai: AiSettings::default(),
        }
    }
}

/// Which surface the shell should show (UI → Rust).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Surface {
    Pill,
    Panel,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DriftPoint {
    #[specta(type = specta_typescript::Number)]
    pub at: f64,
    #[specta(type = specta_typescript::Number)]
    pub d: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ForestEntry {
    /// u64 as a string (exact in JS).
    pub seed: String,
    pub planted_day: String,
    pub died_day: String,
    #[specta(type = specta_typescript::Number)]
    pub lifetime_hours: f64,
    pub stage: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TreeView {
    pub stage: Stage,
    #[specta(type = specta_typescript::Number)]
    pub lifetime_hours: f64,
    #[specta(type = specta_typescript::Number)]
    pub vitality: f64,
    pub wilting: bool,
    pub planted_day: String,
    /// [x0, y0, x1, y1, width, depth] in tree units (ground y = 0, up +y).
    #[specta(type = Vec<Vec<specta_typescript::Number>>)]
    pub segments: Vec<[f32; 6]>,
    /// [x, y, r, wilted 0|1].
    #[specta(type = Vec<Vec<specta_typescript::Number>>)]
    pub leaves: Vec<[f32; 4]>,
    pub species: String,
    pub equipped: Vec<String>,
    pub owned: Vec<String>,
    #[specta(type = specta_typescript::Number)]
    pub dew: f64,
    pub rain: u32,
    /// Shop and Rain only outside focus.
    pub garden_open: bool,
    pub catalog: Vec<Item>,
    pub forest: Vec<ForestEntry>,
}
