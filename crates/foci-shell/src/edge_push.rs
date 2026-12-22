//! Edge push detection (ADR 0003): reveal the pill when the cursor is pinned
//! at the right edge and the mouse keeps moving right, like the Dock reveal.
//! Pure: fed with timestamped raw deltas and cursor positions; no OS calls.

use foci_core::Millis;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct EdgeConfig {
    /// Cursor within this many px of the right edge counts as "at the edge".
    pub edge_px: i32,
    /// Vertical band half-height around the glow centre; `None` = anywhere.
    pub band_half: Option<i32>,
    /// Sliding window for accumulating rightward raw deltas.
    pub window_ms: Millis,
    /// Raw counts (already DPI/pointer-speed scaled by the caller) to reveal.
    pub threshold: f64,
    /// Where the cursor can go on past the edge there is nothing to push against:
    /// resting this long on the last few px reveals instead.
    pub dwell_ms: Millis,
    pub dwell_px: i32,
    /// Max cursor speed (px/ms) that still counts as dwelling.
    pub dwell_max_speed: f64,
}

impl Default for EdgeConfig {
    fn default() -> Self {
        Self {
            edge_px: 2,
            band_half: Some(220),
            window_ms: 350,
            threshold: 90.0,
            dwell_ms: 450,
            dwell_px: 6,
            dwell_max_speed: 0.15,
        }
    }
}

/// The monitor hosting the glow, in physical px.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EdgeMonitor {
    pub right: i32,
    pub top: i32,
    pub bottom: i32,
    /// Vertical centre of the glow band.
    pub band_center: i32,
    /// The cursor can pass through: another monitor or the taskbar is behind it.
    pub open_right: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum EdgeInput {
    /// Relative device motion (Raw Input), delivered even while the cursor is clamped.
    Raw {
        at: Millis,
        dx: i32,
    },
    Cursor {
        at: Millis,
        x: i32,
        y: i32,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RevealReason {
    Push,
    Dwell,
}

#[derive(Debug)]
pub struct EdgePush {
    cfg: EdgeConfig,
    deltas: VecDeque<(Millis, i32)>,
    at_edge: bool,
    edge_since: Millis,
    last_cursor: Option<(Millis, i32, i32)>,
    still_since: Option<Millis>,
    fired: bool,
}

impl EdgePush {
    pub fn new(cfg: EdgeConfig) -> Self {
        Self {
            cfg,
            deltas: VecDeque::new(),
            at_edge: false,
            edge_since: 0,
            last_cursor: None,
            still_since: None,
            fired: false,
        }
    }

    pub fn config(&self) -> EdgeConfig {
        self.cfg
    }

    fn in_zone(&self, m: &EdgeMonitor, x: i32, y: i32) -> bool {
        let at_right = if m.open_right {
            (m.right - self.cfg.dwell_px..m.right).contains(&x)
        } else {
            x >= m.right - 1 - self.cfg.edge_px
        };
        let in_band = match self.cfg.band_half {
            Some(h) => (y - m.band_center).abs() <= h,
            None => true,
        };
        at_right && in_band && y >= m.top && y < m.bottom
    }

    /// Feed one input; returns `Some` exactly once per visit to the edge.
    pub fn feed(&mut self, input: EdgeInput, m: &EdgeMonitor) -> Option<RevealReason> {
        match input {
            EdgeInput::Cursor { at, x, y } => {
                let zone = self.in_zone(m, x, y);
                if !zone {
                    self.leave();
                } else if !self.at_edge {
                    self.at_edge = true;
                    self.edge_since = at;
                    self.still_since = Some(at);
                }
                let speed = self.last_cursor.map(|(t, lx, ly)| {
                    let dt = at.saturating_sub(t).max(1) as f64;
                    (((x - lx).pow(2) + (y - ly).pow(2)) as f64).sqrt() / dt
                });
                self.last_cursor = Some((at, x, y));
                if zone && speed.is_some_and(|s| s > self.cfg.dwell_max_speed) {
                    self.still_since = Some(at);
                }
                if zone && m.open_right {
                    self.check_dwell(at)
                } else {
                    None
                }
            }
            EdgeInput::Raw { at, dx } => {
                if !self.at_edge || self.fired || m.open_right {
                    return None;
                }
                if dx > 0 {
                    self.deltas.push_back((at, dx));
                }
                while self
                    .deltas
                    .front()
                    .is_some_and(|(t, _)| at.saturating_sub(*t) > self.cfg.window_ms)
                {
                    self.deltas.pop_front();
                }
                let sum: i64 = self.deltas.iter().map(|(_, d)| i64::from(*d)).sum();
                (sum as f64 >= self.cfg.threshold).then(|| self.fire(RevealReason::Push))
            }
        }
    }

    /// The cursor has not moved for `ms`: no events come from a mouse at rest.
    pub fn rest(&mut self, ms: Millis, m: &EdgeMonitor) -> Option<RevealReason> {
        let (at, x, y) = self.last_cursor?;
        (m.open_right && self.at_edge && self.in_zone(m, x, y))
            .then(|| self.check_dwell(at + ms))
            .flatten()
    }

    fn check_dwell(&mut self, at: Millis) -> Option<RevealReason> {
        let still = self.still_since?;
        (!self.fired && at.saturating_sub(still) >= self.cfg.dwell_ms)
            .then(|| self.fire(RevealReason::Dwell))
    }

    fn fire(&mut self, r: RevealReason) -> RevealReason {
        self.fired = true;
        self.deltas.clear();
        r
    }

    fn leave(&mut self) {
        self.at_edge = false;
        self.fired = false;
        self.deltas.clear();
        self.still_since = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const M: EdgeMonitor = EdgeMonitor {
        right: 2560,
        top: 0,
        bottom: 1440,
        band_center: 720,
        open_right: false,
    };

    fn at_edge(e: &mut EdgePush, t: Millis) {
        assert_eq!(
            e.feed(
                EdgeInput::Cursor {
                    at: t,
                    x: 2559,
                    y: 700
                },
                &M
            ),
            None
        );
    }

    #[test]
    fn a_firm_push_reveals_once() {
        let mut e = EdgePush::new(EdgeConfig::default());
        at_edge(&mut e, 0);
        let mut fired = vec![];
        for i in 0..20 {
            if let Some(r) = e.feed(EdgeInput::Raw { at: i * 10, dx: 8 }, &M) {
                fired.push((i, r));
            }
        }
        assert_eq!(fired, vec![(11, RevealReason::Push)]);
    }

    #[test]
    fn a_light_nudge_does_not_reveal() {
        let mut e = EdgePush::new(EdgeConfig::default());
        at_edge(&mut e, 0);
        for i in 0..5 {
            assert_eq!(e.feed(EdgeInput::Raw { at: i * 10, dx: 8 }, &M), None);
        }
    }

    #[test]
    fn slow_drift_outside_the_window_does_not_accumulate() {
        let mut e = EdgePush::new(EdgeConfig::default());
        at_edge(&mut e, 0);
        for i in 0..40 {
            assert_eq!(e.feed(EdgeInput::Raw { at: i * 100, dx: 8 }, &M), None);
        }
    }

    #[test]
    fn outside_the_band_or_away_from_the_edge_never_reveals() {
        let mut e = EdgePush::new(EdgeConfig::default());
        e.feed(
            EdgeInput::Cursor {
                at: 0,
                x: 2559,
                y: 50,
            },
            &M,
        );
        for i in 0..30 {
            assert_eq!(e.feed(EdgeInput::Raw { at: i * 10, dx: 20 }, &M), None);
        }
        e.feed(
            EdgeInput::Cursor {
                at: 400,
                x: 2500,
                y: 720,
            },
            &M,
        );
        assert_eq!(e.feed(EdgeInput::Raw { at: 410, dx: 200 }, &M), None);
    }

    #[test]
    fn leaving_the_edge_rearms() {
        let mut e = EdgePush::new(EdgeConfig::default());
        at_edge(&mut e, 0);
        assert_eq!(
            e.feed(EdgeInput::Raw { at: 10, dx: 100 }, &M),
            Some(RevealReason::Push)
        );
        assert_eq!(e.feed(EdgeInput::Raw { at: 20, dx: 100 }, &M), None);
        e.feed(
            EdgeInput::Cursor {
                at: 500,
                x: 2000,
                y: 700,
            },
            &M,
        );
        at_edge(&mut e, 600);
        assert_eq!(
            e.feed(EdgeInput::Raw { at: 610, dx: 100 }, &M),
            Some(RevealReason::Push)
        );
    }

    #[test]
    fn an_open_edge_reveals_when_the_cursor_rests_on_it() {
        let m = EdgeMonitor {
            open_right: true,
            ..M
        };
        let cursor = |at, x| EdgeInput::Cursor { at, x, y: 700 };
        let mut e = EdgePush::new(EdgeConfig::default());
        assert_eq!(e.feed(cursor(0, 2556), &m), None);
        assert_eq!(e.feed(EdgeInput::Raw { at: 10, dx: 500 }, &m), None);
        assert_eq!(e.rest(200, &m), None);
        assert_eq!(e.rest(460, &m), Some(RevealReason::Dwell));
        assert_eq!(e.rest(900, &m), None, "once per visit");

        // On the other monitor it can rest wherever it likes.
        let mut e = EdgePush::new(EdgeConfig::default());
        assert_eq!(e.feed(cursor(0, 2570), &m), None);
        assert_eq!(e.rest(5_000, &m), None);
        // A wall wants a push, however long the cursor rests on it.
        let mut e = EdgePush::new(EdgeConfig::default());
        at_edge(&mut e, 0);
        assert_eq!(e.rest(5_000, &M), None);
    }

    #[test]
    fn dwell_resets_while_the_cursor_moves_fast() {
        let m = EdgeMonitor {
            open_right: true,
            ..M
        };
        let mut e = EdgePush::new(EdgeConfig::default());
        for i in 0..10 {
            // sliding 40 px per 50 ms along the edge: too fast to dwell
            assert_eq!(
                e.feed(
                    EdgeInput::Cursor {
                        at: i * 50,
                        x: 2559,
                        y: 600 + i as i32 * 40 % 200
                    },
                    &m
                ),
                None
            );
        }
    }
}
