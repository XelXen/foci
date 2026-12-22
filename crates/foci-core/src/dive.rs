//! A session as a dive. Calm focus sinks slowly, drifting lifts fast, a break is at
//! the surface and time away just floats. Its trace is one character per half
//! minute: how much you drifted (0-9), `b` for a break, `a` for away.

use crate::state::Phase;
use serde::{Deserialize, Serialize};

pub const BUCKET_MS: u64 = 30_000;

/// From this depth on (0 is the surface, 1 the bottom) you are deep in it. Calm
/// focus gets there in eight and a half minutes.
pub const DEEP: f64 = 0.65;

/// Seconds to cover about two thirds of the way down, and up.
const SINK_S: f64 = 480.0;
const RISE_S: f64 = 60.0;

/// Collects the trace of a running session.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recorder {
    trace: String,
    /// The half minute under way: time per phase, and ∫ D over the focused part.
    focus_ms: u64,
    break_ms: u64,
    away_ms: u64,
    d_ms: f64,
}

impl Recorder {
    pub fn add(&mut self, mut ms: u64, d: f64, phase: Phase) {
        while ms > 0 {
            let part = ms.min(BUCKET_MS - self.filled());
            match phase {
                Phase::Break => self.break_ms += part,
                Phase::Away => self.away_ms += part,
                Phase::Idle | Phase::Focus => {
                    self.focus_ms += part;
                    self.d_ms += d * part as f64;
                }
            }
            ms -= part;
            if self.filled() == BUCKET_MS {
                let c = self.letter();
                *self = Self {
                    trace: std::mem::take(&mut self.trace),
                    ..Self::default()
                };
                self.trace.push(c);
            }
        }
    }

    /// The last `ms` of time away turned out to be work.
    pub fn claim(&mut self, ms: u64) {
        let last = (ms / BUCKET_MS) as usize;
        let mut letters: Vec<char> = self.trace.chars().collect();
        for c in letters.iter_mut().rev().filter(|c| **c == 'a').take(last) {
            *c = '0';
        }
        self.trace = letters.into_iter().collect();
    }

    /// Take the last `ms` back. The half minute this ends in is taken to have been
    /// the same throughout.
    pub fn rewind(&mut self, ms: u64) {
        let recorded = self.trace.len() as u64 * BUCKET_MS + self.filled();
        let to = recorded.saturating_sub(ms);
        let whole = (to / BUCKET_MS) as usize;
        let c = self.trace.chars().nth(whole);
        let c = c.unwrap_or_else(|| self.letter());
        *self = Self {
            trace: self.trace.chars().take(whole).collect(),
            ..Self::default()
        };
        let (d, phase) = match c {
            'a' => (0.0, Phase::Away),
            'b' => (0.0, Phase::Break),
            c => (drift_of(c), Phase::Focus),
        };
        self.add(to % BUCKET_MS, d, phase);
    }

    /// The trace so far, starting a new one.
    pub fn take(&mut self) -> String {
        let t = self.trace();
        *self = Self::default();
        t
    }

    fn filled(&self) -> u64 {
        self.focus_ms + self.break_ms + self.away_ms
    }

    fn letter(&self) -> char {
        if self.focus_ms >= self.break_ms.max(self.away_ms) {
            let d = self.d_ms / self.focus_ms.max(1) as f64;
            char::from_digit((d.clamp(0.0, 1.0) * 9.0).round() as u32, 10).unwrap_or('0')
        } else if self.break_ms >= self.away_ms {
            'b'
        } else {
            'a'
        }
    }

    /// The trace so far, with the half minute under way once it says something.
    pub fn trace(&self) -> String {
        let mut t = self.trace.clone();
        if self.filled() * 3 >= BUCKET_MS {
            t.push(self.letter());
        }
        t
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dive {
    /// Depth at the end of each half minute, 0 (surface) to 1.
    pub depth: Vec<f64>,
    /// Focused time spent deeper than [`DEEP`].
    pub deep_ms: u64,
}

fn drift_of(letter: char) -> f64 {
    f64::from(letter.to_digit(10).unwrap_or(0)) / 9.0
}

/// The depth profile of a trace.
pub fn dive(trace: &str) -> Dive {
    let step = BUCKET_MS as f64 / 1000.0;
    let mut at = 0.0_f64;
    let mut out = Dive::default();
    for c in trace.chars() {
        let to = match c {
            'a' => at,
            'b' => 0.0,
            c => (1.0 - drift_of(c)).powi(2),
        };
        let pace = if to > at { SINK_S } else { RISE_S };
        at += (to - at) * (1.0 - (-step / pace).exp());
        out.depth.push(at);
        if at >= DEEP && c.is_ascii_digit() {
            out.deep_ms += BUCKET_MS;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_trace_has_a_letter_per_half_minute() {
        let mut r = Recorder::default();
        for _ in 0..60 {
            r.add(1_000, 0.0, Phase::Focus);
        }
        for _ in 0..30 {
            r.add(1_000, 1.0, Phase::Focus);
        }
        r.add(45_000, 0.0, Phase::Break);
        r.add(15_000, 0.0, Phase::Away);
        assert_eq!(r.trace(), "009bb");
        r.add(9_000, 0.0, Phase::Focus);
        assert_eq!(r.trace(), "009bb", "nine seconds say nothing yet");
        r.add(1_000, 0.0, Phase::Focus);
        assert_eq!(r.trace(), "009bb0");
        // A long gap fills as many as it covers.
        r.add(20_000 + 90_000, 0.0, Phase::Away);
        assert_eq!(r.trace(), "009bbaaaa");
        r.claim(60_000);
        assert_eq!(r.trace(), "009bbaa00");
        assert_eq!(r.take(), "009bbaa00");
        assert_eq!(r.trace(), "");
    }

    #[test]
    fn the_last_minutes_can_be_taken_back() {
        let mut r = Recorder::default();
        r.add(60_000, 0.0, Phase::Focus);
        r.add(100_000, 1.0, Phase::Focus);
        assert_eq!(r.trace(), "009999");
        r.rewind(75_000);
        assert_eq!(r.trace(), "009", "85 seconds");
        r.add(35_000, 0.0, Phase::Away);
        assert_eq!(r.trace(), "009a", "two minutes in all");
        r.rewind(5_000);
        assert_eq!(r.trace(), "009a");
        r.rewind(1_000_000);
        assert_eq!(r.trace(), "");
    }

    #[test]
    fn calm_focus_sinks_slowly_and_drifting_lifts_fast() {
        let calm = dive(&"0".repeat(60));
        assert!(calm.depth.windows(2).all(|w| w[1] > w[0]));
        assert!(calm.depth[59] > 0.95);
        // Deep after eight and a half of the thirty minutes.
        assert_eq!(calm.deep_ms, (60 - 16) * BUCKET_MS);

        let lifted = dive(&format!("{}9999", "0".repeat(60)));
        assert!(lifted.depth[63] < 0.2, "{}", lifted.depth[63]);
        let away = dive(&format!("{}aaaa", "0".repeat(60)));
        assert_eq!(away.depth[63], away.depth[59]);
        assert_eq!(away.deep_ms, calm.deep_ms, "floating is not focus");
        assert_eq!(dive(""), Dive::default());
    }
}
