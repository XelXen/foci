//! foci-sense: everything that watches the PC lives here, behind [`Sensor`]: which
//! window is in front, and whether somebody is there. It never looks at the screen's
//! contents, never listens and never records what is typed.

use std::sync::mpsc::Receiver;

pub use foci_core::activity::is_browser;
pub use foci_core::{ActivityEvent, ActivityKind, WindowInfo};

#[cfg(windows)]
mod address_bar;
pub mod calls;
pub mod games;
pub mod mock;
pub mod presence;
#[cfg(windows)]
pub mod signals;
#[cfg(windows)]
pub mod windows;

/// How long it took to notice and read an event, for `examples/sense_probe`.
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
