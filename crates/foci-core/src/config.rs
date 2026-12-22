//! Tunables. Parsed from `config/focus.toml` by the host; defaults mirror that file.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct DriftConfig {
    pub grace_s: f64,
    pub rise_mid_s: f64,
    pub rise_full_s: f64,
    pub recovery_half_life_s: f64,
    pub flicker_switches: usize,
    pub flicker_window_s: f64,
    pub flicker_floor: f64,
    pub flicker_decay_s: f64,
    pub unknown_neutral_s: f64,
    pub beside_free_s: f64,
    pub beside_refill: f64,
}

impl Default for DriftConfig {
    fn default() -> Self {
        Self {
            grace_s: 15.0,
            rise_mid_s: 60.0,
            rise_full_s: 150.0,
            recovery_half_life_s: 6.0,
            flicker_switches: 6,
            flicker_window_s: 300.0,
            flicker_floor: 0.15,
            flicker_decay_s: 180.0,
            unknown_neutral_s: 20.0,
            beside_free_s: 240.0,
            beside_refill: 0.5,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct SessionConfig {
    pub default_minutes: u32,
    pub break_minutes: u32,
    pub flow_extension_minutes: u32,
    pub flow_extension_max: u32,
    pub flow_quiet_s: f64,
    pub offer_minutes: u32,
    pub block_counts_minutes: u32,
    pub away_ends_minutes: u32,
}

impl Default for SessionConfig {
    fn default() -> Self {
        Self {
            default_minutes: 50,
            break_minutes: 10,
            flow_extension_minutes: 10,
            flow_extension_max: 2,
            flow_quiet_s: 300.0,
            offer_minutes: 5,
            block_counts_minutes: 15,
            away_ends_minutes: 60,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct FocusConfig {
    pub drift: DriftConfig,
    pub session: SessionConfig,
}

impl FocusConfig {
    /// Reject values that would break engine invariants.
    pub fn validate(&self) -> Result<(), String> {
        let d = &self.drift;
        let ok = d.grace_s >= 0.0
            && d.rise_mid_s > d.grace_s
            && d.rise_full_s > d.rise_mid_s
            && d.recovery_half_life_s > 0.0
            && (0.0..=1.0).contains(&d.flicker_floor)
            && d.flicker_decay_s > 0.0
            && d.flicker_window_s > 0.0
            && d.beside_free_s >= 0.0
            && d.beside_refill >= 0.0;
        if ok {
            Ok(())
        } else {
            Err(format!("invalid drift config: {d:?}"))
        }
    }
}
