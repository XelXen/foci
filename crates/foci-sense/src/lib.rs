//! foci-sense: everything that observes the OS lives here, behind [`Sensor`].
//!
//! Sensors are event-driven where the OS allows it. They never capture the
//! screen on their own; capture is a separate, explicit, user-requested path.

use std::sync::mpsc::Receiver;

pub use foci_core::{ActivityEvent, ActivityKind, WindowInfo};

pub mod mock;
#[cfg(windows)]
pub mod windows;

/// Timing data attached to each event by real sensors, for spikes and the dev inspector.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Timing {
    /// OS event time → our callback, in ms (WinEvent `dwmsEventTime` based).
    pub hook_latency_ms: u32,
    /// Time spent resolving process name + title, in µs.
    pub resolve_us: u32,
    /// Time spent reading the browser URL via UI Automation, in µs (0 if not a browser).
    pub url_us: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Sensed {
    pub event: ActivityEvent,
    pub timing: Timing,
}

pub trait Sensor {
    /// Start delivering events. Each call returns a fresh receiver.
    fn subscribe(&self) -> Receiver<Sensed>;
}

/// Browsers whose address bar we try to read via UI Automation.
pub fn is_browser(app: &str) -> bool {
    matches!(
        app,
        "chrome.exe"
            | "msedge.exe"
            | "firefox.exe"
            | "brave.exe"
            | "opera.exe"
            | "arc.exe"
            | "vivaldi.exe"
    )
}
