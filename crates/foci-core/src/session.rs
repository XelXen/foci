//! Sessions, focus blocks and breaks on top of the engine. Pure: time comes in as
//! arguments; outputs are snapshots plus discrete events.
//!
//! When nobody is there, a work block waits until you are back, and a break is a
//! break wherever you spend it. Walking away from a finished block is taking the
//! break.

use crate::block::{
    ActiveSession, Block, BlockKind, CoreEvent, SessionSummary, Snapshot, min_to_ms,
};
use crate::clock::Millis;
use crate::config::{FocusConfig, SessionConfig};
use crate::dive::Recorder;
use crate::engine::{Engine, Observed};
use crate::state::{ActivityClass, GlowState, Phase};
use crate::totals::Totals;

#[derive(Debug, Clone)]
pub struct Tracker {
    cfg: FocusConfig,
    engine: Engine,
    session: Option<ActiveSession>,
    session_base: Totals,
    /// Totals when the current block began.
    block_base: Totals,
    /// Last time D was > 0 or the user was away (flow detection).
    last_unsettled: Millis,
    /// Totals when the block reached its end, while a break is on offer.
    offered: Option<Totals>,
    /// When a finished block last ran on into the next one.
    rolled_at: Millis,
    /// Since when nobody is there, whatever runs meanwhile.
    gone_since: Option<Millis>,
    /// A break began because you left, which the next tick reports.
    break_taken: bool,
    trace: Recorder,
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
            offered: None,
            rolled_at: 0,
            gone_since: None,
            break_taken: false,
            trace: Recorder::default(),
        }
    }

    /// Continue a saved session. Nobody was there since it was saved.
    pub fn restore(cfg: FocusConfig, s: Snapshot, now: Millis) -> Self {
        let mut t = Self {
            engine: Engine::resume(cfg.drift, s.at, s.d, s.totals),
            session: Some(s.session),
            block_base: s.before_block,
            trace: s.trace,
            ..Self::new(cfg, s.at)
        };
        t.observe(s.at, Observed::Away);
        t.advance(now);
        t
    }

    pub fn snapshot(&self) -> Option<Snapshot> {
        let session = self.session.clone()?;
        let all = self.engine.totals();
        Some(Snapshot {
            at: self.engine.now(),
            session,
            d: self.engine.d(),
            totals: all.since(&self.session_base),
            before_block: self.block_base.since(&self.session_base),
            trace: self.trace.clone(),
        })
    }

    pub fn engine(&self) -> &Engine {
        &self.engine
    }

    /// Lengths and habits from here on. The running block stays as it is.
    pub fn configure(&mut self, cfg: SessionConfig) {
        self.cfg.session = cfg;
    }

    pub fn session(&self) -> Option<&ActiveSession> {
        self.session.as_ref()
    }

    /// Move the clock, and let a work block wait while nobody is there.
    pub fn advance(&mut self, at: Millis) {
        let (from, phase) = (self.engine.now(), self.phase());
        self.engine.advance(at);
        if self.session.is_some() {
            let ms = self.engine.now() - from;
            self.trace.add(ms, self.engine.d(), phase);
        }
        self.settle();
    }

    fn settle(&mut self) {
        let away = self.engine.totals().since(&self.block_base).away_ms;
        if let Some(s) = self.session.as_mut()
            && s.block.kind == BlockKind::Work
        {
            s.block.paused_ms = away;
        }
        if self.engine.d() > 0.0 || self.is_away() {
            self.last_unsettled = self.engine.now();
        }
    }

    /// Since when nobody is there, at work or on a break.
    pub fn gone_since(&self) -> Option<Millis> {
        self.gone_since
    }

    pub fn is_away(&self) -> bool {
        self.gone_since.is_some()
    }

    pub fn observe(&mut self, at: Millis, obs: Observed) {
        self.advance(at);
        if obs == Observed::Away {
            self.gone_since.get_or_insert(at);
            // It may have run on since they left.
            if self.offered.is_some() || at < self.rolled_at {
                self.start_break(at, None);
                self.break_taken = true;
            }
        } else {
            self.gone_since = None;
        }
        self.engine.observe(at, self.mask(obs));
        self.advance(at);
    }

    /// Nobody has been here since `ago` before `at`. Whatever was counted since then
    /// is taken back, and the glow is as they left it.
    pub fn leave(&mut self, at: Millis, ago: Millis) {
        self.advance(at);
        if self.is_away() {
            return;
        }
        let left = at.saturating_sub(ago);
        // A break may have ended by itself since. The block after it stays whole.
        let block = self.session.as_ref().map_or(0, |s| s.block.started_at);
        self.engine.rewind(left.max(block));
        self.trace.rewind(at - self.engine.now());
        self.gone_since = Some(left);
        self.observe(self.engine.now(), Observed::Away);
        self.advance(at);
    }

    /// The last `ms` away in this block were work after all.
    pub fn claim(&mut self, at: Millis, ms: u64) {
        self.advance(at);
        let ms = ms.min(self.block_totals().away_ms);
        self.engine.claim(ms);
        self.trace.claim(ms);
        self.settle();
    }

    /// One-tap correction: relabel the current activity.
    pub fn correct(&mut self, at: Millis, obs: Observed) {
        self.advance(at);
        self.engine.relabel(at, self.mask(obs));
    }

    /// Drift of this session that turned out to be work.
    pub fn forgive(&mut self, drift_ms: u64, d_seconds: f64) {
        let block = self.block_totals();
        let before = drift_ms.saturating_sub(block.drift_ms);
        self.block_base.drift_ms = self.block_base.drift_ms.saturating_sub(before);
        self.block_base.focused_ms += before;
        self.block_base.d_seconds -= (d_seconds - block.d_seconds).max(0.0);
        self.engine.forgive(drift_ms, d_seconds);
    }

    /// During a break nothing counts, whoever is there. Without a session there is
    /// nothing to drift from.
    fn mask(&self, obs: Observed) -> Observed {
        match &self.session {
            Some(s) if s.block.kind == BlockKind::Break => Observed::Break,
            None if obs != Observed::Away => Observed::Neutral,
            _ => obs,
        }
    }

    /// Before what is in front has been judged.
    fn not_judged(&self) -> Observed {
        if self.is_away() {
            Observed::Away
        } else {
            Observed::Unknown
        }
    }

    pub fn start_session(&mut self, at: Millis, intent: impl Into<String>, minutes: Option<u32>) {
        self.advance(at);
        let minutes = minutes.unwrap_or(self.cfg.session.default_minutes).max(1);
        self.engine.restart(at, self.not_judged());
        self.session_base = self.engine.totals();
        self.session = Some(ActiveSession {
            intent: intent.into(),
            started_at: at,
            work_minutes: minutes,
            block: Block::new(BlockKind::Work, at, minutes),
            blocks_done: 0,
        });
        self.trace = Recorder::default();
        self.begin_block();
    }

    fn begin_block(&mut self) {
        self.block_base = self.engine.totals();
        self.offered = None;
        self.last_unsettled = self.engine.now();
    }

    /// A work block counts once it reached its end, or was long enough.
    fn block_counts(&self) -> bool {
        self.session.as_ref().is_some_and(|s| {
            let enough = min_to_ms(self.cfg.session.block_counts_minutes);
            s.block.kind == BlockKind::Work
                && (self.offered.is_some() || self.block_totals().at_screen_ms() >= enough)
        })
    }

    pub fn start_break(&mut self, at: Millis, minutes: Option<u32>) {
        self.advance(at);
        let minutes = minutes.unwrap_or(self.cfg.session.break_minutes).max(1);
        let counts = self.block_counts();
        if let Some(s) = self.session.as_mut() {
            s.blocks_done += u32::from(counts);
            s.block = Block::new(BlockKind::Break, at, minutes);
            self.begin_block();
            self.engine.observe(at, Observed::Break);
        }
    }

    /// Start the next work block now. What is in front is judged afresh.
    pub fn resume_work(&mut self, at: Millis, minutes: Option<u32>) {
        self.advance(at);
        let counts = self.block_counts();
        if let Some(s) = self.session.as_mut() {
            s.blocks_done += u32::from(counts);
            let minutes = minutes.unwrap_or(s.work_minutes).max(1);
            s.work_minutes = minutes;
            s.block = Block::new(BlockKind::Work, at, minutes);
            self.begin_block();
            self.engine.observe(at, self.not_judged());
        }
    }

    /// Move the end of the running block, by minutes. Never into the past.
    pub fn extend(&mut self, at: Millis, minutes: i32) {
        self.advance(at);
        if let Some(s) = self.session.as_mut() {
            let by = min_to_ms(minutes.unsigned_abs());
            let least = (at + min_to_ms(1)).saturating_sub(s.block.started_at + s.block.paused_ms);
            // After the end, "more time" means from now.
            let from = if minutes > 0 {
                s.block.planned_ms.max(least - min_to_ms(1))
            } else {
                s.block.planned_ms
            };
            s.block.planned_ms = if minutes >= 0 {
                from + by
            } else {
                from.saturating_sub(by)
            }
            .max(least);
            self.offered = None;
        }
    }

    /// End the session as of `at`. If that is in the past, nobody has been here
    /// since, and what waited for them does not count as being away.
    pub fn end_session(&mut self, at: Millis) -> Option<SessionSummary> {
        self.advance(at);
        let counts = self.block_counts();
        let mut totals = self.session_totals();
        let s = self.session.take()?;
        self.offered = None;
        let now = self.engine.now();
        let waited = self.engine.away_since().map_or(0, |t| now - t.max(at));
        totals.away_ms = totals.away_ms.saturating_sub(waited);
        self.trace.rewind(now - at);
        let front = self.not_judged();
        self.engine.restart(now, self.mask(front));
        Some(SessionSummary {
            intent: s.intent,
            started_at: s.started_at,
            ended_at: at,
            totals,
            blocks_done: s.blocks_done + u32::from(counts),
            trace: self.trace.take(),
        })
    }

    /// How the session went so far (see `dive`).
    pub fn trace(&self) -> String {
        self.trace.trace()
    }

    /// Advance to `at` and report what happened.
    pub fn tick(&mut self, at: Millis) -> Vec<CoreEvent> {
        self.advance(at);
        if std::mem::take(&mut self.break_taken) {
            return vec![CoreEvent::BreakTaken];
        }
        let cfg = self.cfg.session;
        let totals = self.engine.totals();
        let settled =
            at.saturating_sub(self.last_unsettled) >= (cfg.flow_quiet_s * 1000.0) as Millis;
        let Some(s) = self.session.as_mut() else {
            return Vec::new();
        };
        let end = s.block.ends_at();
        if at < end {
            return Vec::new();
        }
        let event = match (s.block.kind, self.offered) {
            (BlockKind::Work, None) if settled && s.block.extensions < cfg.flow_extension_max => {
                s.block.extensions += 1;
                s.block.planned_ms += min_to_ms(cfg.flow_extension_minutes);
                CoreEvent::FlowExtended {
                    extensions: s.block.extensions,
                }
            }
            (BlockKind::Work, None) => {
                self.offered = Some(totals);
                CoreEvent::BlockEnded {
                    blocks_done: s.blocks_done + 1,
                }
            }
            (BlockKind::Work, Some(then)) if at >= end + min_to_ms(cfg.offer_minutes) => {
                s.blocks_done += 1;
                s.block = Block::new(BlockKind::Work, end, s.work_minutes);
                self.block_base = then;
                self.offered = None;
                self.rolled_at = at;
                CoreEvent::BlockRolled
            }
            (BlockKind::Work, Some(_)) => return Vec::new(),
            (BlockKind::Break, _) => {
                self.resume_work(at, None);
                CoreEvent::BreakEnded
            }
        };
        vec![event]
    }

    /// A finished block is waiting for a break.
    pub fn break_offered(&self) -> bool {
        self.offered.is_some()
    }

    pub fn phase(&self) -> Phase {
        match (&self.session, self.engine.class()) {
            (None, _) => Phase::Idle,
            (_, ActivityClass::Away) => Phase::Away,
            (Some(s), _) if s.block.kind == BlockKind::Break => Phase::Break,
            (Some(_), _) => Phase::Focus,
        }
    }

    /// Totals of the current block only.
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

#[cfg(test)]
#[path = "session_tests.rs"]
mod tests;
