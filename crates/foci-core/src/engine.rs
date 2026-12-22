//! The focus engine: a pure function of (config, observations, time).
//!
//! Callers report what the classifier observed (`observe`) and move time forward
//! (`advance`, typically at 1 Hz). Every curve is closed-form, so the result does
//! not depend on how often `advance` is called (except the D integral, which is
//! trapezoidal and assumes ≤ 1 s steps for exact Q).

use crate::clock::Millis;
use crate::config::DriftConfig;
use crate::drift::{recover, rise};
use crate::state::ActivityClass;
use crate::totals::{Moment, Totals};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

/// What classification reports.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum Observed {
    OnTask,
    Neutral,
    /// Work, but not this goal's (email while writing): free for a few minutes,
    /// then off task. Time on task earns the minutes back.
    Beside,
    OffTask,
    Away,
    Break,
    /// Nobody has decided yet: neutral for a moment, then the benefit of the doubt.
    Unknown,
}

/// How far back [`Engine::rewind`] can go.
const REMEMBERS: Millis = 10 * 60_000;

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
    /// Free time spent beside the goal, in ms.
    beside_used: f64,
    totals: Totals,
    /// The last minutes, oldest first.
    recent: VecDeque<Moment>,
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
            beside_used: 0.0,
            totals: Totals::default(),
            recent: VecDeque::new(),
        }
    }

    /// Pick up where a saved session was left, with nobody at the screen since.
    pub fn resume(cfg: DriftConfig, at: Millis, d: f64, totals: Totals) -> Self {
        Self {
            d: if d.is_finite() {
                d.clamp(0.0, 1.0)
            } else {
                0.0
            },
            observed: Observed::Away,
            totals,
            ..Self::new(cfg, at)
        }
    }

    /// A clean slate: what was before `at` is no part of what comes.
    pub fn restart(&mut self, at: Millis, obs: Observed) {
        self.advance(at);
        *self = Self {
            observed: obs,
            totals: self.totals,
            ..Self::new(self.cfg, self.now)
        };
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

    /// Since when nobody is at the screen.
    pub fn away_since(&self) -> Option<Millis> {
        (self.observed == Observed::Away).then_some(self.observed_since)
    }

    pub fn class(&self) -> ActivityClass {
        match self.observed {
            Observed::OnTask => ActivityClass::OnTask,
            Observed::Neutral => ActivityClass::Neutral,
            Observed::OffTask => ActivityClass::OffTask,
            Observed::Away => ActivityClass::Away,
            Observed::Break => ActivityClass::Break,
            Observed::Beside if self.beside_left() > 0.0 => ActivityClass::Neutral,
            Observed::Beside => ActivityClass::OffTask,
            Observed::Unknown if self.now < self.doubt_ends() => ActivityClass::Neutral,
            Observed::Unknown => ActivityClass::OnTask,
        }
    }

    /// Free milliseconds left for work beside the goal.
    pub fn beside_left(&self) -> f64 {
        (self.cfg.beside_free_s * 1000.0 - self.beside_used).max(0.0)
    }

    fn doubt_ends(&self) -> Millis {
        self.observed_since + (self.cfg.unknown_neutral_s * 1000.0) as Millis
    }

    /// When the current observation starts to mean something else.
    fn turns_at(&self) -> Option<Millis> {
        match self.observed {
            Observed::Unknown => Some(self.doubt_ends()),
            Observed::Beside => Some(self.now + self.beside_left().ceil() as Millis),
            _ => None,
        }
    }

    /// Report a new observation at `at` (time first advances to `at`).
    pub fn observe(&mut self, at: Millis, obs: Observed) {
        self.advance(at);
        if obs == Observed::Away && self.observed == Observed::Away {
            return; // still away since the first time
        }
        let before = self.class();
        self.observed = obs;
        self.observed_since = self.now;
        if obs == Observed::Break {
            self.beside_used = 0.0;
        }
        self.on_effective_change(before, self.class());
    }

    /// Correction: relabel what is happening now without treating it as a context
    /// switch.
    pub fn relabel(&mut self, at: Millis, obs: Observed) {
        self.advance(at);
        self.observed = obs;
        self.observed_since = self.now;
        self.offtask_since = (self.class() == ActivityClass::OffTask).then_some(self.now);
        if obs == Observed::OnTask {
            self.floor_level = 0.0;
            self.beside_used = 0.0;
        }
    }

    fn moment(&self) -> Moment {
        Moment {
            at: self.now,
            d: self.d,
            beside_used: self.beside_used,
            totals: self.totals,
        }
    }

    /// Go back to how things stood at `to`, a few minutes ago at most: what was
    /// observed since was nobody's doing. Say next what was the case instead.
    pub fn rewind(&mut self, to: Millis) {
        let mut then = self.moment();
        while then.at > to
            && let Some(before) = self.recent.back().copied()
        {
            if before.at < to {
                then = before.toward(&then, to);
            } else {
                self.recent.pop_back();
                then = before;
            }
        }
        self.now = then.at;
        self.d = then.d;
        self.beside_used = then.beside_used;
        self.totals = then.totals;
    }

    /// Time away turned out to be work, on paper for example.
    pub fn claim(&mut self, away_ms: u64) {
        let ms = away_ms.min(self.totals.away_ms);
        self.totals.away_ms -= ms;
        self.totals.focused_ms += ms;
    }

    /// Time that was counted as drifting turned out to be work.
    pub fn forgive(&mut self, drift_ms: u64, d_seconds: f64) {
        let ms = drift_ms.min(self.totals.drift_ms);
        self.totals.drift_ms -= ms;
        self.totals.focused_ms += ms;
        self.totals.d_seconds = (self.totals.d_seconds - d_seconds).max(0.0);
    }

    /// Move time forward to `to` (no-op if `to` is in the past).
    pub fn advance(&mut self, to: Millis) {
        while self.now < to {
            // Stop where the observation changes meaning, so that is handled exactly.
            let end = match self.turns_at() {
                Some(t) if t > self.now && t < to => t,
                _ => to,
            };
            let class = self.class();
            self.step(class, end);
            let after = self.class();
            if after != class {
                self.on_effective_change(class, after);
            }
        }
    }

    fn step(&mut self, class: ActivityClass, to: Millis) {
        self.recent.push_back(self.moment());
        while (self.recent.get(1)).is_some_and(|m| m.at + REMEMBERS <= to) {
            self.recent.pop_front();
        }
        let (t0, ms) = (self.now, to - self.now);
        let dt = secs(ms);
        let d0 = self.d;
        let floor = self.floor_at(to);
        let mut drifted = 0;
        self.d = match class {
            ActivityClass::OnTask | ActivityClass::Break => recover(&self.cfg, d0, dt).max(floor),
            ActivityClass::OffTask => {
                let streak_start = self.offtask_since.unwrap_or(t0);
                let grace_end = streak_start + (self.cfg.grace_s * 1000.0) as Millis;
                drifted = to.saturating_sub(grace_end.max(t0));
                rise(&self.cfg, d0, secs(drifted)).max(floor)
            }
            ActivityClass::Neutral | ActivityClass::Away => d0,
        }
        .clamp(0.0, 1.0);
        match class {
            ActivityClass::Away => self.totals.away_ms += ms,
            ActivityClass::Break => {}
            _ => {
                self.totals.focused_ms += ms - drifted;
                self.totals.drift_ms += drifted;
                self.totals.d_seconds += (d0 + self.d) / 2.0 * dt;
            }
        }
        match class {
            ActivityClass::OnTask => {
                self.beside_used = (self.beside_used - ms as f64 * self.cfg.beside_refill).max(0.0);
            }
            ActivityClass::Neutral if self.observed == Observed::Beside => {
                self.beside_used += (ms as f64).min(self.beside_left());
            }
            _ => {}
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
#[path = "engine_tests.rs"]
mod tests;
