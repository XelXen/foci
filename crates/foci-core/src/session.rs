//! Sessions, pomodoro blocks and breaks on top of the engine (PLAN.md §1.3, §1.9).
//! Pure: time comes in as arguments; outputs are snapshots plus discrete events.

use crate::clock::Millis;
use crate::config::FocusConfig;
use crate::engine::{Engine, Observed, Totals};
use crate::state::{ActivityClass, GlowState, Phase};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum BlockKind {
    Work,
    Break,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct Block {
    pub kind: BlockKind,
    pub started_at: Millis,
    pub planned_ms: Millis,
    /// Flow-aware extensions already granted to this block.
    pub extensions: u32,
}

impl Block {
    pub fn ends_at(&self) -> Millis {
        self.started_at + self.planned_ms
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct ActiveSession {
    pub intent: String,
    pub started_at: Millis,
    pub block: Block,
    /// Completed work blocks in this session (notches on the pill).
    pub blocks_done: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub intent: String,
    pub started_at: Millis,
    pub ended_at: Millis,
    pub focused_ms: Millis,
    pub mean_d: f64,
    pub quality: f64,
    pub blocks_done: u32,
}

/// Discrete things that happened during a tick; the shell turns them into UI.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum CoreEvent {
    /// Work block reached its planned end; a break is offered (never forced).
    BlockEnded {
        blocks_done: u32,
    },
    /// The user was in flow: the block silently grew.
    FlowExtended {
        extensions: u32,
    },
    BreakEnded,
}

#[derive(Debug, Clone)]
pub struct Tracker {
    cfg: FocusConfig,
    engine: Engine,
    session: Option<ActiveSession>,
    session_base: Totals,
    /// Totals when the current work block began.
    block_base: Totals,
    /// Last time D was > 0 or the user was away (flow detection).
    last_unsettled: Millis,
    block_end_announced: bool,
}

impl Tracker {
    pub fn new(cfg: FocusConfig, start: Millis) -> Self {
        Self {
            cfg,
            engine: Engine::new(cfg.drift, start),
            session: None,
            session_base: Totals::default(),
            block_base: Totals::default(),
            last_unsettled: start,
            block_end_announced: false,
        }
    }

    pub fn engine(&self) -> &Engine {
        &self.engine
    }

    pub fn session(&self) -> Option<&ActiveSession> {
        self.session.as_ref()
    }

    pub fn observe(&mut self, at: Millis, obs: Observed) {
        self.engine.observe(at, self.mask(obs));
        self.note_unsettled();
    }

    /// One-tap correction: relabel the current activity.
    pub fn correct(&mut self, at: Millis, obs: Observed) {
        self.engine.relabel(at, self.mask(obs));
    }

    /// During a break nothing counts as distraction.
    fn mask(&self, obs: Observed) -> Observed {
        let on_break = self
            .session
            .as_ref()
            .is_some_and(|s| s.block.kind == BlockKind::Break);
        if on_break && obs != Observed::Away {
            Observed::Break
        } else {
            obs
        }
    }

    fn note_unsettled(&mut self) {
        if self.engine.d() > 0.0 || self.engine.class() == ActivityClass::Away {
            self.last_unsettled = self.engine.now();
        }
    }

    pub fn start_session(&mut self, at: Millis, intent: impl Into<String>, minutes: Option<u32>) {
        self.engine.advance(at);
        let minutes = minutes.unwrap_or(self.cfg.session.default_minutes);
        self.session_base = self.engine.totals();
        self.block_base = self.session_base;
        self.block_end_announced = false;
        self.session = Some(ActiveSession {
            intent: intent.into(),
            started_at: at,
            block: Block {
                kind: BlockKind::Work,
                started_at: at,
                planned_ms: min_to_ms(minutes),
                extensions: 0,
            },
            blocks_done: 0,
        });
    }

    pub fn start_break(&mut self, at: Millis, minutes: Option<u32>) {
        self.engine.advance(at);
        let minutes = minutes.unwrap_or(self.cfg.session.break_minutes);
        if let Some(s) = self.session.as_mut() {
            if s.block.kind == BlockKind::Work {
                s.blocks_done += 1;
            }
            s.block = Block {
                kind: BlockKind::Break,
                started_at: at,
                planned_ms: min_to_ms(minutes),
                extensions: 0,
            };
            self.engine.observe(at, Observed::Break);
        }
    }

    pub fn resume_work(&mut self, at: Millis, minutes: Option<u32>) {
        self.engine.advance(at);
        let minutes = minutes.unwrap_or(self.cfg.session.default_minutes);
        if let Some(s) = self.session.as_mut() {
            self.block_base = self.engine.totals();
            s.block = Block {
                kind: BlockKind::Work,
                started_at: at,
                planned_ms: min_to_ms(minutes),
                extensions: 0,
            };
            self.block_end_announced = false;
            self.engine.observe(at, Observed::Unknown);
        }
    }

    pub fn end_session(&mut self, at: Millis) -> Option<SessionSummary> {
        self.engine.advance(at);
        let s = self.session.take()?;
        let t = self.engine.totals().since(&self.session_base);
        let worked = u32::from(s.block.kind == BlockKind::Work && at >= s.block.ends_at());
        Some(SessionSummary {
            intent: s.intent,
            started_at: s.started_at,
            ended_at: at,
            focused_ms: t.focused_ms,
            mean_d: t.mean_d(),
            quality: t.quality(),
            blocks_done: s.blocks_done + worked,
        })
    }

    /// Advance to `at` and report what happened.
    pub fn tick(&mut self, at: Millis) -> Vec<CoreEvent> {
        self.engine.advance(at);
        self.note_unsettled();
        let mut events = Vec::new();
        let quiet_ms = (self.cfg.session.flow_quiet_s * 1000.0) as Millis;
        let cfg = self.cfg.session;
        let Some(s) = self.session.as_mut() else {
            return events;
        };
        if at < s.block.ends_at() {
            return events;
        }
        match s.block.kind {
            BlockKind::Work if !self.block_end_announced => {
                let in_flow = at.saturating_sub(self.last_unsettled) >= quiet_ms;
                if in_flow && s.block.extensions < cfg.flow_extension_max {
                    s.block.extensions += 1;
                    s.block.planned_ms += min_to_ms(cfg.flow_extension_minutes);
                    events.push(CoreEvent::FlowExtended {
                        extensions: s.block.extensions,
                    });
                } else {
                    self.block_end_announced = true;
                    events.push(CoreEvent::BlockEnded {
                        blocks_done: s.blocks_done + 1,
                    });
                }
            }
            BlockKind::Break => {
                // Break over: back to work, judged afresh.
                self.block_base = self.engine.totals();
                s.block = Block {
                    kind: BlockKind::Work,
                    started_at: at,
                    planned_ms: min_to_ms(cfg.default_minutes),
                    extensions: 0,
                };
                self.block_end_announced = false;
                self.engine.observe(at, Observed::Unknown);
                events.push(CoreEvent::BreakEnded);
            }
            BlockKind::Work => {}
        }
        events
    }

    pub fn phase(&self) -> Phase {
        match (&self.session, self.engine.class()) {
            (_, ActivityClass::Away) => Phase::Away,
            (None, _) => Phase::Idle,
            (Some(s), _) if s.block.kind == BlockKind::Break => Phase::Break,
            (Some(_), _) => Phase::Focus,
        }
    }

    /// Totals of the current work block only.
    pub fn block_totals(&self) -> Totals {
        if self.session.is_some() {
            self.engine.totals().since(&self.block_base)
        } else {
            Totals::default()
        }
    }

    pub fn glow(&self) -> GlowState {
        GlowState::new(self.engine.d() as f32, self.phase())
    }

    /// Totals for the current session (zero when idle).
    pub fn session_totals(&self) -> Totals {
        if self.session.is_some() {
            self.engine.totals().since(&self.session_base)
        } else {
            Totals::default()
        }
    }
}

fn min_to_ms(m: u32) -> Millis {
    u64::from(m) * 60_000
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flow_extends_twice_then_offers_a_break() {
        let mut t = Tracker::new(FocusConfig::default(), 0);
        t.start_session(0, "write the essay", Some(25));
        t.observe(0, Observed::OnTask);
        let mut events = vec![];
        for s in 1..=60 * 60 {
            events.extend(t.tick(s * 1000));
        }
        assert_eq!(
            events,
            vec![
                CoreEvent::FlowExtended { extensions: 1 },
                CoreEvent::FlowExtended { extensions: 2 },
                CoreEvent::BlockEnded { blocks_done: 1 },
            ]
        );
    }

    #[test]
    fn drifting_blocks_end_without_extension() {
        let mut t = Tracker::new(FocusConfig::default(), 0);
        t.start_session(0, "x", Some(25));
        t.observe(0, Observed::OnTask);
        t.observe(23 * 60_000, Observed::OffTask);
        let mut events = vec![];
        for s in 1..=26 * 60 {
            events.extend(t.tick(s * 1000));
        }
        assert_eq!(events, vec![CoreEvent::BlockEnded { blocks_done: 1 }]);
    }

    #[test]
    fn breaks_forgive_and_end_on_their_own() {
        let mut t = Tracker::new(FocusConfig::default(), 0);
        t.start_session(0, "x", Some(1));
        t.observe(0, Observed::OffTask);
        t.tick(120_000);
        assert!(t.engine().d() > 0.5);
        t.start_break(120_000, Some(5));
        t.observe(121_000, Observed::OffTask); // youtube during a break is fine
        assert_eq!(t.phase(), Phase::Break);
        let ev = t.tick(421_000);
        assert_eq!(ev, vec![CoreEvent::BreakEnded]);
        assert_eq!(t.engine().d(), 0.0);
        assert_eq!(t.phase(), Phase::Focus);
    }

    #[test]
    fn summary_reports_quality() {
        let mut t = Tracker::new(FocusConfig::default(), 0);
        t.start_session(0, "x", None);
        t.observe(0, Observed::OnTask);
        for s in 1..=600 {
            t.tick(s * 1000);
        }
        let sum = t.end_session(600_000).unwrap_or_else(|| unreachable!());
        assert_eq!(sum.focused_ms, 600_000);
        assert!((sum.quality - 10.0).abs() < 1e-6);
    }

    #[test]
    fn a_new_block_forgets_the_drift_of_the_one_before() {
        let mut t = Tracker::new(FocusConfig::default(), 0);
        // The drift average needs one-second steps, as the app's ticker takes.
        let run = |t: &mut Tracker, from: u64, to: u64| {
            for s in from..=to {
                t.tick(s * 1000);
            }
        };
        t.start_session(0, "x", Some(25));
        t.observe(0, Observed::OffTask);
        run(&mut t, 1, 300);
        assert!(t.block_totals().mean_d() > 0.5);
        t.start_break(300_000, Some(5));
        t.resume_work(600_000, Some(25));
        t.observe(600_000, Observed::OnTask);
        // Drift cools within a minute; measure a long clean block.
        run(&mut t, 601, 1_800);
        assert!(t.block_totals().mean_d() < 0.05);
        assert!(t.session_totals().mean_d() > 0.1);
    }
}
