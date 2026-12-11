//! Types that cross the IPC boundary. Keep them small: the glow only needs `{d, phase}`.

use serde::{Deserialize, Serialize};

/// What the user is doing right now, as decided by classification.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum ActivityClass {
    OnTask,
    Neutral,
    OffTask,
    Away,
    Break,
}

/// Session phase as seen by the UI.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Idle,
    Focus,
    Break,
    Away,
}

/// The whole payload the glow window renders from.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct GlowState {
    /// Drift level, always within [0, 1].
    pub d: f32,
    pub phase: Phase,
}

impl GlowState {
    pub fn new(d: f32, phase: Phase) -> Self {
        // NaN would serialize as null and poison the UI; treat it as "no drift".
        let d = if d.is_nan() { 0.0 } else { d.clamp(0.0, 1.0) };
        Self { d, phase }
    }
}

impl Default for GlowState {
    fn default() -> Self {
        Self::new(0.0, Phase::Idle)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn glow_state_clamps_d() {
        assert_eq!(GlowState::new(1.7, Phase::Focus).d, 1.0);
        assert_eq!(GlowState::new(-0.2, Phase::Focus).d, 0.0);
        assert_eq!(GlowState::new(f32::NAN, Phase::Focus).d, 0.0);
    }

    #[test]
    fn serializes_camel_case() {
        let s = serde_json::to_string(&GlowState::new(0.5, Phase::Focus)).unwrap_or_default();
        assert_eq!(s, r#"{"d":0.5,"phase":"focus"}"#);
    }
}
