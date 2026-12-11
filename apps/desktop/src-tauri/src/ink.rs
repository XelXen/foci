//! Adaptive ink (ADR 0002): while the glow is showing, read one brightness
//! number for the screen strip behind it and tell the glow whether to draw with
//! dark ink. A sample costs 3–8 ms (screen readback), so it runs within a second
//! of a window change and otherwise every 5 s. Off in quiet mode and when the
//! setting is off.

use crate::commands::{Shared, lock};
use foci_shell::ink::{InkConfig, next_ink};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_specta::Event;

/// The background behind the glow is light (`dark: true`) or not.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct InkChanged {
    pub dark: bool,
}

static DARK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static DIRTY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(true);
const IDLE_PERIOD: Duration = Duration::from_secs(5);

/// Something in front changed: sample at the next tick.
pub fn mark_dirty() {
    DIRTY.store(true, std::sync::atomic::Ordering::Relaxed);
}

/// Current ink, for a window that just loaded.
pub fn current() -> bool {
    DARK.load(std::sync::atomic::Ordering::Relaxed)
}

pub fn spawn(app: AppHandle, rt: Shared) {
    std::thread::Builder::new()
        .name("foci-ink".into())
        .spawn(move || {
            let cfg = InkConfig::default();
            let mut last = std::time::Instant::now();
            loop {
                std::thread::sleep(Duration::from_secs(1));
                let due = DIRTY.load(std::sync::atomic::Ordering::Relaxed)
                    || last.elapsed() >= IDLE_PERIOD;
                if !due {
                    continue;
                }
                let (enabled, quiet) = {
                    let r = lock(&rt);
                    (r.settings.adaptive_ink, r.quiet)
                };
                let Some(glow) = app.get_webview_window("glow") else {
                    continue;
                };
                let showing = glow.is_visible().unwrap_or(false);
                let dark = current();
                let next = if !enabled {
                    false
                } else if quiet || !showing {
                    continue;
                } else {
                    DIRTY.store(false, std::sync::atomic::Ordering::Relaxed);
                    last = std::time::Instant::now();
                    match sample_behind(&glow) {
                        Some(l) => next_ink(dark, l, cfg),
                        None => continue,
                    }
                };
                if next != dark {
                    DARK.store(next, std::sync::atomic::Ordering::Relaxed);
                    let _ = InkChanged { dark: next }.emit(&app);
                }
            }
        })
        .map_err(|e| tracing::error!("ink thread: {e}"))
        .ok();
}

/// The outer 60% of the glow window, where the light actually falls.
#[cfg(windows)]
fn sample_behind(w: &tauri::WebviewWindow) -> Option<f32> {
    let pos = w.outer_position().ok()?;
    let size = w.outer_size().ok()?;
    let width = (size.width as f64 * 0.6) as i32;
    let height = size.height as i32;
    foci_shell::ink::sample(pos.x + size.width as i32 - width, pos.y, width, height)
}

#[cfg(not(windows))]
fn sample_behind(_: &tauri::WebviewWindow) -> Option<f32> {
    None
}

#[tauri::command]
pub fn get_ink() -> bool {
    current()
}
