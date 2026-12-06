//! Opt-in foreground-application observation.
//!
//! Privacy posture:
//! - Only the foreground process image name is read. Window titles are read only
//!   when the user separately opts in, and are never written to the database.
//! - Nothing is sampled while `observation_enabled` is off.
//! - Samples are aggregated to a single "consecutive minutes in an app the user
//!   marked off-task" counter; snapshots keep only the current label.
//! - No keystrokes, clipboard, screenshots, or window text history.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use serde::Serialize;

use crate::core::now_ms;
use crate::platform::{self, ForegroundApp};

/// Sampling cadence. Five seconds is frequent enough for minute-level drift and
/// cheap enough to leave the machine idle (one Win32 query per tick).
pub const SAMPLE_SECONDS: i64 = 5;
const MAX_EXCLUDED_SECONDS: i64 = 6 * 3600;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivitySnapshot {
    /// Current foreground app label, or None when observation is off or the
    /// foreground window is not readable.
    pub foreground_app: Option<String>,
    /// How long the current foreground app has been continuously one the user
    /// declared off-task. Resets as soon as a different app is observed.
    pub excluded_app_seconds: i64,
    pub idle_seconds: i64,
    pub sampled_at_ms: i64,
}

/// Pure accumulation over samples. Kept separate from the sampling thread so the
/// rules are unit-testable without touching the OS.
#[derive(Debug, Clone, Default)]
pub struct Accumulator {
    pub foreground_app: Option<String>,
    pub excluded_app_seconds: i64,
    pub idle_seconds: i64,
    pub sampled_at_ms: i64,
}

impl Accumulator {
    pub fn observe(
        &mut self,
        app: Option<&ForegroundApp>,
        excluded: &[String],
        self_exe: Option<&str>,
        dt_seconds: i64,
    ) {
        // foci's own overlay must never count as evidence in either direction.
        let app = app.filter(|sample| {
            !sample.exe.trim().is_empty()
                && !self_exe
                    .map(|own| sample.exe.eq_ignore_ascii_case(own))
                    .unwrap_or(false)
        });

        let Some(sample) = app else {
            self.foreground_app = None;
            self.excluded_app_seconds = 0;
            return;
        };

        self.foreground_app = Some(sample.label());
        if is_excluded(sample, excluded) {
            self.excluded_app_seconds =
                (self.excluded_app_seconds + dt_seconds.max(0)).min(MAX_EXCLUDED_SECONDS);
        } else {
            self.excluded_app_seconds = 0;
        }
    }

    pub fn reset(&mut self) {
        self.foreground_app = None;
        self.excluded_app_seconds = 0;
        self.sampled_at_ms = now_ms();
    }
}

fn normalize(value: &str) -> String {
    value.trim().to_ascii_lowercase()
}

/// A declared exclusion matches the process name or, when titles are enabled,
/// the window title. Matching is a deliberate substring test so "chrome" covers
/// "chrome.exe"; it is shown that way in the UI.
pub fn is_excluded(app: &ForegroundApp, excluded: &[String]) -> bool {
    let exe = normalize(&app.exe);
    let title = app.title.as_deref().map(normalize).unwrap_or_default();
    excluded.iter().any(|entry| {
        let entry = normalize(entry);
        if entry.is_empty() {
            return false;
        }
        (exe == entry || exe.contains(&entry)) || (!title.is_empty() && title.contains(&entry))
    })
}

pub struct ActivityWatch {
    enabled: AtomicBool,
    titles: AtomicBool,
    self_exe: Option<String>,
    excluded: Mutex<Vec<String>>,
    /// Apps the user explicitly defended during the current session. Cleared
    /// with the accumulator, so a correction never leaks into a later session.
    relevant: Mutex<Vec<String>>,
    state: Mutex<Accumulator>,
}

impl ActivityWatch {
    pub fn new() -> Self {
        ActivityWatch {
            enabled: AtomicBool::new(false),
            titles: AtomicBool::new(false),
            self_exe: std::env::current_exe().ok().and_then(|path| {
                path.file_name()
                    .map(|name| name.to_string_lossy().into_owned())
            }),
            excluded: Mutex::new(Vec::new()),
            relevant: Mutex::new(Vec::new()),
            state: Mutex::new(Accumulator::default()),
        }
    }

    fn lock_state(&self) -> MutexGuard<'_, Accumulator> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn configure(&self, enabled: bool, titles: bool, excluded: Vec<String>) {
        self.enabled.store(enabled, Ordering::Relaxed);
        self.titles.store(enabled && titles, Ordering::Relaxed);
        *self
            .excluded
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = excluded;
        if !enabled {
            self.reset();
        }
    }

    /// Called when a session starts or ends so minutes spent in another app
    /// before the session cannot be mistaken for drift inside it.
    pub fn reset(&self) {
        self.lock_state().reset();
        self.relevant
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clear();
    }

    pub fn relevant_list(&self) -> Vec<String> {
        self.relevant
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    /// "That's my work": the current foreground process joins this session's
    /// allowlist immediately. Returns false when there is nothing to defend.
    pub fn allow_current(&self) -> bool {
        let Some(app) = self.lock_state().foreground_app.clone() else {
            return false;
        };
        let exe = app.split(" · ").next().unwrap_or(&app).trim().to_string();
        if exe.is_empty() {
            return false;
        }
        let mut relevant = self
            .relevant
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if !relevant
            .iter()
            .any(|entry| entry.eq_ignore_ascii_case(&exe))
        {
            relevant.push(exe);
        }
        true
    }

    pub fn snapshot(&self) -> ActivitySnapshot {
        if !self.enabled.load(Ordering::Relaxed) {
            return ActivitySnapshot::default();
        }
        let state = self.lock_state();
        ActivitySnapshot {
            foreground_app: state.foreground_app.clone(),
            excluded_app_seconds: state.excluded_app_seconds,
            idle_seconds: state.idle_seconds,
            sampled_at_ms: state.sampled_at_ms,
        }
    }
}

impl Default for ActivityWatch {
    fn default() -> Self {
        Self::new()
    }
}

/// Background sampler. Every other thread only reads atomics/locks, so this
/// never blocks the UI or IPC.
pub fn spawn_sampler(watch: Arc<ActivityWatch>) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(SAMPLE_SECONDS as u64));
        if !watch.enabled.load(Ordering::Relaxed) {
            continue;
        }
        let titles = watch.titles.load(Ordering::Relaxed);
        let sample = platform::foreground_app(titles);
        let idle = platform::idle_seconds().unwrap_or(0);
        let excluded = watch
            .excluded
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone();
        let mut state = watch.lock_state();
        state.observe(
            sample.as_ref(),
            &excluded,
            watch.self_exe.as_deref(),
            SAMPLE_SECONDS,
        );
        state.idle_seconds = idle;
        state.sampled_at_ms = now_ms();
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app(exe: &str, title: Option<&str>) -> ForegroundApp {
        ForegroundApp {
            exe: exe.into(),
            title: title.map(str::to_string),
        }
    }

    #[test]
    fn excluded_match_covers_process_and_optional_title() {
        let excluded = vec!["steam".into(), "YouTube".into()];
        assert!(is_excluded(&app("steam.exe", None), &excluded));
        assert!(is_excluded(
            &app("chrome.exe", Some("YouTube - Video")),
            &excluded
        ));
        assert!(!is_excluded(&app("Code.exe", Some("main.rs")), &excluded));
        assert!(!is_excluded(&app("Code.exe", None), &[]));
    }

    #[test]
    fn allowed_app_resets_the_counter() {
        let mut acc = Accumulator::default();
        let excluded = vec!["steam".into()];
        for _ in 0..6 {
            acc.observe(Some(&app("steam.exe", None)), &excluded, None, 5);
        }
        assert_eq!(acc.excluded_app_seconds, 30);
        acc.observe(Some(&app("Code.exe", None)), &excluded, None, 5);
        assert_eq!(acc.excluded_app_seconds, 0);
        assert_eq!(acc.foreground_app.as_deref(), Some("Code.exe"));
    }

    #[test]
    fn unreadable_foreground_produces_no_estimate() {
        let mut acc = Accumulator::default();
        acc.observe(Some(&app("steam.exe", None)), &["steam".into()], None, 5);
        acc.observe(None, &["steam".into()], None, 5);
        assert_eq!(acc.excluded_app_seconds, 0);
        assert_eq!(acc.foreground_app, None);
    }

    #[test]
    fn foci_own_window_is_ignored() {
        let mut acc = Accumulator::default();
        acc.observe(
            Some(&app("foci.exe", None)),
            &["foci".into()],
            Some("foci.exe"),
            5,
        );
        assert_eq!(acc.foreground_app, None);
        assert_eq!(acc.excluded_app_seconds, 0);
    }

    #[test]
    fn counter_is_capped() {
        let mut acc = Accumulator {
            excluded_app_seconds: MAX_EXCLUDED_SECONDS - 5,
            ..Default::default()
        };
        acc.observe(Some(&app("steam.exe", None)), &["steam".into()], None, 60);
        assert_eq!(acc.excluded_app_seconds, MAX_EXCLUDED_SECONDS);
    }

    #[test]
    fn disabled_watch_reports_nothing() {
        let watch = ActivityWatch::new();
        watch.configure(false, false, vec!["steam".into()]);
        let snapshot = watch.snapshot();
        assert_eq!(snapshot.foreground_app, None);
        assert_eq!(snapshot.excluded_app_seconds, 0);
    }
}
