use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::sync::Arc;

use serde::Serialize;

/// Shared edge-observation state. The poll thread reads these atomics; settings
/// changes update them without restarting the thread.
#[derive(Default)]
pub struct EdgeWatch {
    pub enabled: AtomicBool,
    pub activation_px: AtomicI32,
    pub near: AtomicBool,
}

impl EdgeWatch {
    pub fn configure(&self, enabled: bool, activation_px: i32) {
        self.enabled.store(enabled, Ordering::Relaxed);
        self.activation_px.store(activation_px, Ordering::Relaxed);
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EdgeEvent {
    pub near: bool,
    /// Vertical pointer position on the active monitor, 0..1.
    pub y_ratio: f64,
    pub at_ms: i64,
}

/// Foreground application identity. `title` stays empty unless the user has
/// explicitly opted into title matching.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ForegroundApp {
    pub exe: String,
    pub title: Option<String>,
}

impl ForegroundApp {
    pub fn label(&self) -> String {
        match self.title.as_deref().map(str::trim) {
            Some(title) if !title.is_empty() => format!("{} · {}", self.exe, title),
            _ => self.exe.clone(),
        }
    }
}

#[cfg(windows)]
mod windows;

pub fn start_edge_watch(app: tauri::AppHandle, state: Arc<EdgeWatch>) {
    #[cfg(windows)]
    windows::spawn_poll_loop(app, state);
    #[cfg(not(windows))]
    {
        let _ = (app, state);
    }
}

/// Marks an overlay window as never-activating so showing or clicking it does
/// not pull focus from the user's work. Returns whether the OS call succeeded.
pub fn set_no_activate(window: &tauri::WebviewWindow) -> bool {
    #[cfg(windows)]
    {
        windows::set_no_activate(window)
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        false
    }
}

/// Foreground process image name (and title only when `with_title` is true).
/// Returns None when the platform cannot provide it or the window has no owner.
pub fn foreground_app(with_title: bool) -> Option<ForegroundApp> {
    #[cfg(windows)]
    {
        windows::foreground_app(with_title)
    }
    #[cfg(not(windows))]
    {
        let _ = with_title;
        None
    }
}

/// Seconds since the last keyboard/mouse input, or None when unavailable.
/// Ambiguous by nature: reading or thinking looks identical to being away.
pub fn idle_seconds() -> Option<i64> {
    #[cfg(windows)]
    {
        windows::idle_seconds()
    }
    #[cfg(not(windows))]
    {
        None
    }
}
