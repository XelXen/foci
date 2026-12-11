//! The focus engine (PLAN.md §1.3): a pure function of (config, observations, time).
//!
//! Callers report what the classifier observed (`observe`) and move time forward
//! (`advance`, typically at 1 Hz). Every curve is closed-form, so the result does
//! not depend on how often `advance` is called (except the D integral, which is
//! trapezoidal and assumes ≤ 1 s steps for exact Q).

use crate::clock::Millis;
use crate::config::DriftConfig;
use crate::drift::{recover, rise};
use crate::state::ActivityClass;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

/// What classification reports. `Unknown` = the judge hasn't decided yet.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum Observed {
    OnTask,
    Neutral,
    OffTask,
    Away,
    Break,
    Unknown,
}

/// Running totals over focused (non-away, non-break) time.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct Totals {
    pub focused_ms: u64,
    /// ∫ D dt over focused time, in D·seconds.
    pub d_seconds: f64,
}

impl Totals {
    pub fn mean_d(&self) -> f64 {
        if self.focused_ms == 0 {
            0.0
        } else {
            self.d_seconds / (self.focused_ms as f64 / 1000.0)
        }
    }

    /// Q = focused_minutes × (1 − mean D).
    pub fn quality(&self) -> f64 {
        self.focused_ms as f64 / 60_000.0 * (1.0 - self.mean_d())
    }

    pub fn since(&self, earlier: &Totals) -> Totals {
        Totals {
            focused_ms: self.focused_ms - earlier.focused_ms,
            d_seconds: self.d_seconds - earlier.d_seconds,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Engine {
    cfg: DriftConfig,
    now: Millis,
    d: f64,
    observed: Observed,
    observed_since: Millis,
    offtask_since: Option<Millis>,
    last_polar: Option<ActivityClass>,
    switches: VecDeque<Millis>,
    floor_level: f64,
    floor_set_at: Millis,
    totals: Totals,
}

impl Engine {
    pub fn new(cfg: DriftConfig, start: Millis) -> Self {
        Self {
            cfg,
            now: start,
            d: 0.0,
            observed: Observed::Neutral,
            observed_since: start,
            offtask_since: None,
            last_polar: None,
            switches: VecDeque::new(),
            floor_level: 0.0,
            floor_set_at: start,
            totals: Totals::default(),
        }
    }

    pub fn d(&self) -> f64 {
        self.d
    }

    pub fn now(&self) -> Millis {
        self.now
    }

    pub fn totals(&self) -> Totals {
        self.totals
    }

    pub fn class(&self) -> ActivityClass {
        self.effective_at(self.now)
    }

    /// Effective class: Unknown is Neutral while judged, then benefit of the doubt.
    fn effective_at(&self, t: Millis) -> ActivityClass {
        match self.observed {
            Observed::OnTask => ActivityClass::OnTask,
            Observed::Neutral => ActivityClass::Neutral,
            Observed::OffTask => ActivityClass::OffTask,
            Observed::Away => ActivityClass::Away,
            Observed::Break => ActivityClass::Break,
            Observed::Unknown => {
                if secs(t.saturating_sub(self.observed_since)) < self.cfg.unknown_neutral_s {
                    ActivityClass::Neutral
                } else {
                    ActivityClass::OnTask
                }
            }
        }
    }

    /// Report a new observation at `at` (time first advances to `at`).
    pub fn observe(&mut self, at: Millis, obs: Observed) {
        self.advance(at);
        let before = self.class();
        self.observed = obs;
        self.observed_since = self.now;
        self.on_effective_change(before, self.class());
    }

    /// Correction (PLAN.md §1.4): relabel what is happening now without
    /// treating it as a context switch.
    pub fn relabel(&mut self, at: Millis, obs: Observed) {
        self.advance(at);
        self.observed = obs;
        self.offtask_since = (self.class() == ActivityClass::OffTask).then_some(self.now);
        if obs == Observed::OnTask {
            self.floor_level = 0.0;
        }
    }

    /// Move time forward to `to` (no-op if `to` is in the past).
    pub fn advance(&mut self, to: Millis) {
        while self.now < to {
            // Split at the Unknown → OnTask boundary so the transition is handled exactly.
            let mut seg_end = to;
            if self.observed == Observed::Unknown {
                let boundary =
                    self.observed_since + (self.cfg.unknown_neutral_s * 1000.0) as Millis;
                if boundary > self.now && boundary < to {
                    seg_end = boundary;
                }
            }
            let class = self.class();
            self.step(class, seg_end);
            let after = self.class();
            if after != class {
                self.on_effective_change(class, after);
            }
        }
    }

    fn step(&mut self, class: ActivityClass, to: Millis) {
        let (t0, dt) = (self.now, secs(to - self.now));
        let d0 = self.d;
        let floor = self.floor_at(to);
        self.d = match class {
            ActivityClass::OnTask | ActivityClass::Break => recover(&self.cfg, d0, dt).max(floor),
            ActivityClass::OffTask => {
                let streak_start = self.offtask_since.unwrap_or(t0);
                let grace_end = streak_start + (self.cfg.grace_s * 1000.0) as Millis;
                let exposed = secs(to.saturating_sub(grace_end.max(t0)));
                rise(&self.cfg, d0, exposed).max(floor)
            }
            ActivityClass::Neutral | ActivityClass::Away => d0,
        }
        .clamp(0.0, 1.0);
        if !matches!(class, ActivityClass::Away | ActivityClass::Break) {
            self.totals.focused_ms += to - t0;
            self.totals.d_seconds += (d0 + self.d) / 2.0 * dt;
        }
        self.now = to;
    }

    fn on_effective_change(&mut self, before: ActivityClass, after: ActivityClass) {
        self.offtask_since = match (before, after) {
            (ActivityClass::OffTask, ActivityClass::OffTask) => self.offtask_since,
            (_, ActivityClass::OffTask) => Some(self.now),
            _ => None,
        };
        if matches!(after, ActivityClass::OnTask | ActivityClass::OffTask) {
            // A "switch" is a visit to OffTask from OnTask: glances count once, not twice.
            if after == ActivityClass::OffTask && self.last_polar == Some(ActivityClass::OnTask) {
                self.record_switch();
            }
            self.last_polar = Some(after);
        }
    }

    fn record_switch(&mut self) {
        let window = (self.cfg.flicker_window_s * 1000.0) as Millis;
        self.switches.push_back(self.now);
        while self.switches.front().is_some_and(|t| self.now - t > window) {
            self.switches.pop_front();
        }
        if self.switches.len() > self.cfg.flicker_switches {
            self.floor_level = self.cfg.flicker_floor;
            self.floor_set_at = self.now;
            self.d = self.d.max(self.floor_level);
        }
    }

    fn floor_at(&self, t: Millis) -> f64 {
        if self.floor_level <= 0.0 {
            return 0.0;
        }
        let age = secs(t.saturating_sub(self.floor_set_at));
        (self.floor_level * (1.0 - age / self.cfg.flicker_decay_s)).max(0.0)
    }
}

fn secs(ms: Millis) -> f64 {
    ms as f64 / 1000.0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(steps: &[(u64, Observed)], until_s: u64) -> Engine {
        let mut e = Engine::new(DriftConfig::default(), 0);
        let mut i = 0;
        for t in 0..=until_s {
            while i < steps.len() && steps[i].0 == t {
                e.observe(t * 1000, steps[i].1);
                i += 1;
            }
            e.advance(t * 1000);
        }
        e
    }

    #[test]
    fn a_ten_second_blip_costs_nothing() {
        let e = run(
            &[
                (0, Observed::OnTask),
                (30, Observed::OffTask),
                (40, Observed::OnTask),
            ],
            60,
        );
        assert_eq!(e.d(), 0.0);
    }

    #[test]
    fn doom_scroll_reaches_half_at_one_minute() {
        let e = run(&[(0, Observed::OffTask)], 60);
        assert!((e.d() - 0.5).abs() < 1e-6, "{}", e.d());
    }

    #[test]
    fn neutral_freezes() {
        let mut e = run(&[(0, Observed::OffTask)], 90);
        let d = e.d();
        e.observe(90_000, Observed::Neutral);
        e.advance(400_000);
        assert_eq!(e.d(), d);
    }

    #[test]
    fn unknown_becomes_on_task_after_judging_window() {
        let mut e = run(&[(0, Observed::OffTask)], 90);
        e.observe(90_000, Observed::Unknown);
        e.advance(109_000);
        assert_eq!(e.class(), ActivityClass::Neutral);
        e.advance(140_000);
        assert_eq!(e.class(), ActivityClass::OnTask);
        assert!(e.d() < 0.1);
    }

    #[test]
    fn q_is_minutes_times_one_minus_mean_d() {
        let e = run(&[(0, Observed::OnTask)], 600);
        assert!((e.totals().quality() - 10.0).abs() < 1e-6);
    }
}
