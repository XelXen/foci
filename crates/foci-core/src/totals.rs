//! What a session adds up to, and how things stood at one moment of it.

use crate::clock::Millis;
use serde::{Deserialize, Serialize};

/// Running totals. Breaks are in none of them.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct Totals {
    /// At the screen and not drifting. A glance within the grace period counts here.
    pub focused_ms: u64,
    /// Off task for longer than a glance.
    #[serde(default)]
    pub drift_ms: u64,
    #[serde(default)]
    pub away_ms: u64,
    /// ∫ D dt over focused and drifting time, in D·seconds.
    pub d_seconds: f64,
}

impl Totals {
    pub fn at_screen_ms(&self) -> u64 {
        self.focused_ms + self.drift_ms
    }

    pub fn mean_d(&self) -> f64 {
        match self.at_screen_ms() {
            0 => 0.0,
            ms => (self.d_seconds / (ms as f64 / 1000.0)).clamp(0.0, 1.0),
        }
    }

    /// Q = minutes at the screen × (1 − mean D).
    pub fn quality(&self) -> f64 {
        self.at_screen_ms() as f64 / 60_000.0 * (1.0 - self.mean_d())
    }

    /// What was added after `earlier`. Never negative: a correction can hand back
    /// drift from before `earlier`.
    pub fn since(&self, earlier: &Totals) -> Totals {
        Totals {
            focused_ms: self.focused_ms.saturating_sub(earlier.focused_ms),
            drift_ms: self.drift_ms.saturating_sub(earlier.drift_ms),
            away_ms: self.away_ms.saturating_sub(earlier.away_ms),
            d_seconds: (self.d_seconds - earlier.d_seconds).max(0.0),
        }
    }
}

/// How things stood at one moment.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Moment {
    pub at: Millis,
    pub d: f64,
    pub beside_used: f64,
    pub totals: Totals,
}

impl Moment {
    /// Somewhere between this moment and the `next` one.
    pub fn toward(&self, next: &Self, at: Millis) -> Self {
        let share = (at - self.at) as f64 / (next.at - self.at) as f64;
        let mix = |a: f64, b: f64| a + (b - a) * share;
        let ms = |a: u64, b: u64| mix(a as f64, b as f64).round() as u64;
        let (a, b) = (&self.totals, &next.totals);
        Self {
            at,
            d: mix(self.d, next.d),
            beside_used: mix(self.beside_used, next.beside_used),
            totals: Totals {
                focused_ms: ms(a.focused_ms, b.focused_ms),
                drift_ms: ms(a.drift_ms, b.drift_ms),
                away_ms: ms(a.away_ms, b.away_ms),
                d_seconds: mix(a.d_seconds, b.d_seconds),
            },
        }
    }
}
