//! Helpers for the runtime's tests: a runtime with an empty store, and time that
//! passes when told to.

use crate::runtime::{Outcome, Runtime};
use foci_core::{ActivityKind, Millis, WindowInfo};
use foci_store::Store;

pub const MIN: Millis = 60_000;

pub fn rt() -> Runtime {
    let store = Store::in_memory().unwrap_or_else(|e| panic!("{e}"));
    Runtime::new(store, crate::config::focus())
}

pub fn web(domain: &str, title: &str) -> ActivityKind {
    ActivityKind::Foreground {
        window: WindowInfo {
            app: "chrome.exe".into(),
            title: title.into(),
            domain: Some(domain.into()),
            ..WindowInfo::default()
        },
    }
}

pub fn incognito(domain: &str, title: &str) -> ActivityKind {
    ActivityKind::Foreground {
        window: WindowInfo {
            app: "chrome.exe".into(),
            title: title.into(),
            domain: Some(domain.into()),
            private: true,
            ..WindowInfo::default()
        },
    }
}

pub fn app(exe: &str, title: &str) -> ActivityKind {
    ActivityKind::Foreground {
        window: WindowInfo {
            app: exe.into(),
            title: title.into(),
            ..WindowInfo::default()
        },
    }
}

impl Runtime {
    /// Let time pass, with the ticker running.
    pub fn run(&mut self, ms: Millis) -> Vec<Outcome> {
        let mut out = Vec::new();
        for _ in 0..ms / 1_000 {
            self.clock.skipped += 1_000;
            out.extend(self.tick());
        }
        out
    }

    /// Let time pass while the PC sleeps.
    pub fn sleep(&mut self, ms: Millis) -> Vec<Outcome> {
        self.clock.skipped += ms;
        self.tick()
    }

    /// foci stops, and starts again `ms` later.
    pub fn restart_after(self, ms: Millis) -> Self {
        let clock = self.clock.later(ms);
        Self::with_clock(self.store, self.focus, clock)
    }

    /// Whole minutes of this session so far: focused, drifting, away.
    pub fn minutes(&self) -> (u64, u64, u64) {
        let t = self.tracker.session_totals();
        let min = |ms: u64| (ms + MIN / 2) / MIN;
        (min(t.focused_ms), min(t.drift_ms), min(t.away_ms))
    }
}
