//! IPC view types: everything the webviews render from. Generated into
//! `ui/src/bridge/bindings.ts` by tauri-specta; never hand-written on the TS side.
//! `f64` fields are always finite (timestamps, durations, ratios), so they are
//! exported as plain `number` instead of specta's NaN-safe `number | null`.

use foci_core::{ActivityClass, BlockKind, GlowState, Observed, Why};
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
    /// Time away that a work block has waited out, without the absence under way.
    #[specta(type = specta_typescript::Number)]
    pub paused_ms: f64,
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
    /// At the screen and not drifting.
    #[specta(type = specta_typescript::Number)]
    pub focused_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub drift_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub mean_d: f64,
    /// The work block ended and a break is on offer.
    pub break_offered: bool,
    /// Nobody has been here since (unix ms): the block's clock stands still.
    #[specta(type = Option<specta_typescript::Number>)]
    pub away_since: Option<f64>,
    /// You were away this long just now, and can say that it was work.
    #[specta(type = Option<specta_typescript::Number>)]
    pub was_away_ms: Option<f64>,
    /// The dive so far: depth over time, 0 (surface) to 1.
    #[specta(type = Vec<specta_typescript::Number>)]
    pub depth: Vec<f64>,
}

/// The window in front and what foci makes of it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ActivityView {
    /// The app or site as people know it: "YouTube".
    pub place: String,
    /// What a correction is filed under. `None` for a page foci cannot name.
    pub place_key: Option<String>,
    /// What kind of place it is: "Video". `None` if foci does not know it.
    pub kind: Option<String>,
    /// Empty when titles are hidden, and for a private window.
    pub title: String,
    pub label: Observed,
    /// What it counts as right now.
    pub class: ActivityClass,
    pub why: Why,
    /// The AI has been asked about it and has not answered yet.
    pub checking: bool,
    /// Work beside the goal: how long it is still fine.
    #[specta(type = Option<specta_typescript::Number>)]
    pub free_ms: Option<f64>,
}

/// "It's work" or "Not work" about a place.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CorrectionView {
    pub place: String,
    pub name: String,
    /// For goals like this one; `None` for every goal.
    pub goal: Option<String>,
    pub label: Observed,
}

/// How foci reads a goal.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GoalView {
    /// Kinds of work it names: "Writing", "Studying".
    pub kinds: Vec<String>,
    /// Its own words: a page about them counts.
    pub about: Vec<String>,
}

/// Off-task time at one place.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PullView {
    pub name: String,
    #[specta(type = specta_typescript::Number)]
    pub ms: f64,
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
    /// The pill stays out instead of the glow.
    pub pinned: bool,
    pub alarms: Vec<AlarmView>,
    pub ai_ready: bool,
    /// Presentation / fullscreen: everything is hidden.
    pub quiet: bool,
    /// The last goals, newest first.
    pub recent_goals: Vec<String>,
    /// Length of a work block, as last chosen.
    pub work_minutes: u32,
    /// The last session, until you have looked at it.
    pub recap: Option<SessionRecap>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionRecap {
    /// The stored session. `None` if it was too short to keep.
    #[specta(type = Option<specta_typescript::Number>)]
    pub id: Option<f64>,
    pub intent: String,
    #[specta(type = specta_typescript::Number)]
    pub started_at: f64,
    #[specta(type = specta_typescript::Number)]
    pub ended_at: f64,
    #[specta(type = specta_typescript::Number)]
    pub focused_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub drift_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub away_ms: f64,
    #[specta(type = specta_typescript::Number)]
    pub mean_d: f64,
    #[specta(type = specta_typescript::Number)]
    pub quality: f64,
    pub blocks: u32,
    /// The dive: depth over time, 0 (surface) to 1.
    #[specta(type = Vec<specta_typescript::Number>)]
    pub depth: Vec<f64>,
    /// Focused time deep down.
    #[specta(type = specta_typescript::Number)]
    pub deep_ms: f64,
    /// What pulled you away, the longest first.
    pub pulls: Vec<PullView>,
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
    /// No AI at all: foci decides by the goal, the place and the title.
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
    /// A block grows by ten minutes, up to twice, while you are in flow.
    pub flow: bool,
    /// A soft chime when a block or a break ends.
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
            flow: true,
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
