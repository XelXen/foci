//! The app's single source of truth: engine, classifier, store and settings.
//! Lives behind a mutex; threads (sensor, ticker, AI) call into it and the shell
//! turns what comes back into window effects and events. Sessions are in
//! `sessions.rs`, corrections in `corrections.rs`, what the UI sees in `views.rs`.

use crate::clock::HostClock;
use crate::ledger::Ledger;
use crate::model::*;
use crate::model_deep::HatchView;
use crate::sessions::{DayPart, Finished};
use chrono::{Local, TimeZone};
use foci_core::{
    ActivityKind, BlockKind, Classifier, CoreEvent, FocusConfig, GlowState, Millis, Observed,
    Phase, Place, Signature, Tracker, Verdict, WindowInfo,
};
use foci_store::Store;
use std::sync::Arc;

/// Ask the AI judge about a window (answered via [`Runtime::on_verdict`]).
#[derive(Debug, Clone)]
pub struct JudgeRequest {
    pub signature: Signature,
    pub window: WindowInfo,
    pub goal: String,
}

/// Things the shell must act on after a tick.
#[derive(Debug, Clone, PartialEq)]
pub enum Outcome {
    Core(CoreEvent),
    Hatched(HatchView),
    /// Nobody came back, so the session ended where they left it.
    Ended(Finished),
    /// Somebody is back in a work block after a while.
    CameBack {
        away_ms: Millis,
    },
    /// Somebody is back in the break that began when they left.
    BackOnBreak {
        left_ms: Millis,
    },
    /// Somebody is back after their break ran out.
    BackLate,
    /// Somebody is back, but the session ended meanwhile.
    EndedMeanwhile {
        at: Millis,
    },
    AlarmFired {
        label: String,
    },
}

/// The window in front and what foci makes of it.
#[derive(Debug, Clone)]
pub(crate) struct Front {
    pub window: WindowInfo,
    pub signature: Signature,
    /// Without a name for a private window, so that nothing about it is kept.
    pub place: Place,
    pub private: bool,
    pub verdict: Verdict,
    /// The AI judge has been asked and has not answered yet.
    pub checking: bool,
}

impl Front {
    /// What its time is filed under.
    fn key(&self) -> &str {
        self.place.key.as_deref().unwrap_or("")
    }
}

pub struct Runtime {
    pub tracker: Tracker,
    pub classifier: Classifier,
    pub store: Store,
    pub settings: Settings,
    pub(crate) focus: FocusConfig,
    pub(crate) clock: HostClock,
    pub(crate) front: Option<Front>,
    /// No input for a while, whatever window comes up meanwhile.
    pub(crate) idle: bool,
    pub pinned: bool,
    pub dev_override: Option<GlowState>,
    pub quiet: bool,
    pub ai_ready: bool,
    judge: Option<JudgeRequest>,
    /// The task the running session works on (ADR 0008).
    pub task: Option<i64>,
    /// Start of the work block that already hatched (one egg per block).
    pub hatched_block: Option<Millis>,
    /// The running session's share of the current day.
    pub(crate) part: Option<DayPart>,
    pub(crate) ledger: Ledger,
    /// How long you were away, while you can still say that it was work.
    pub(crate) was_away: Option<Millis>,
    /// When you left, if the session ended because of it and you are not back yet.
    pub(crate) left_at: Option<Millis>,
    /// Outcomes from between two ticks.
    pub(crate) news: Vec<Outcome>,
    /// The last session, until you have looked at it.
    pub(crate) recap: Option<SessionRecap>,
    pub(crate) saved_at: Millis,
}

const SETTINGS_KEY: &str = "settings";

impl Runtime {
    pub fn new(store: Store, focus: FocusConfig) -> Self {
        Self::with_clock(store, focus, HostClock::new())
    }

    pub(crate) fn with_clock(store: Store, focus: FocusConfig, clock: HostClock) -> Self {
        let settings: Settings = store.get(SETTINGS_KEY).ok().flatten().unwrap_or_default();
        // 0.4 kept the face the pill had when it was pinned, or null.
        let pinned = store.get::<serde_json::Value>("pinned").ok().flatten();
        let pinned = pinned.is_some_and(|v| v == true || v.is_object());
        let mut r = Self {
            tracker: Tracker::new(focus, clock.now()),
            classifier: new_classifier(),
            store,
            settings,
            focus,
            clock,
            front: None,
            idle: false,
            pinned,
            dev_override: None,
            quiet: false,
            ai_ready: false,
            judge: None,
            task: None,
            hatched_block: None,
            part: None,
            ledger: Ledger::default(),
            was_away: None,
            left_at: None,
            news: Vec::new(),
            recap: None,
            saved_at: 0,
        };
        r.load_corrections();
        r.pick_up();
        r.apply_settings();
        r
    }

    fn apply_settings(&mut self) {
        let mut session = self.focus.session;
        session.default_minutes = self.settings.work_minutes;
        session.break_minutes = self.settings.break_minutes;
        if !self.settings.flow {
            session.flow_extension_max = 0;
        }
        self.tracker.configure(session);
    }

    // ---------- time ----------

    pub fn unix_now(&self) -> i64 {
        self.clock.now() as i64
    }

    pub(crate) fn day_of(at: Millis) -> String {
        Local
            .timestamp_millis_opt(at as i64)
            .single()
            .unwrap_or_else(Local::now)
            .format("%Y-%m-%d")
            .to_string()
    }

    pub fn today(&self) -> String {
        Self::day_of(self.clock.now())
    }

    /// The time now, with everything moved up to it. Every change starts here. Time
    /// the PC slept is time away.
    pub(crate) fn catch_up(&mut self) -> Millis {
        if self.tracker.session().is_none() && self.clock.go_back() {
            self.tracker = Tracker::new(self.focus, self.clock.now());
            self.apply_settings();
        }
        let slept = self.clock.sync();
        let now = self.clock.now();
        if let Some(since) = slept {
            self.tracker.observe(since, Observed::Away);
            self.tracker.advance(now);
            if !self.is_gone(now) {
                self.observe_front(now);
            }
        } else {
            self.tracker.advance(now);
        }
        let place = self.front.as_ref().map_or("", Front::key);
        self.ledger.note(place, self.tracker.engine().totals());
        now
    }

    pub fn tick(&mut self) -> Vec<Outcome> {
        let now = self.catch_up();
        let mut out = std::mem::take(&mut self.news);
        for e in self.tracker.tick(now) {
            match &e {
                CoreEvent::BlockEnded { .. } => {
                    out.extend(self.hatch_block(now).map(Outcome::Hatched));
                }
                CoreEvent::BreakEnded => self.judge_front(now),
                CoreEvent::BreakTaken => self.note_break(),
                CoreEvent::BlockRolled => self.was_away = None,
                CoreEvent::FlowExtended { .. } => {}
            }
            out.push(Outcome::Core(e));
        }
        self.roll_day(now);
        out.extend(self.end_if_gone(now).map(Outcome::Ended));
        self.save_running(now, false);
        for a in self.store.pending_alarms().unwrap_or_default() {
            if a.at <= now as i64 {
                let _ = self.store.mark_alarm_fired(a.id);
                out.push(Outcome::AlarmFired { label: a.label });
            }
        }
        out
    }

    // ---------- sensing ----------

    pub fn on_activity(&mut self, kind: ActivityKind) {
        let now = self.catch_up();
        match kind {
            ActivityKind::IdleStart { for_ms } => {
                self.idle = true;
                let counted = self.tracker.engine().totals();
                self.tracker.leave(now, for_ms);
                let left = self.tracker.engine().totals();
                let place = self.front.as_ref().map_or("", Front::key);
                self.ledger.take_back(place, counted.since(&left));
                self.ledger.reset(left);
            }
            ActivityKind::IdleEnd => {
                self.idle = false;
                self.judge_front(now);
            }
            ActivityKind::Foreground { window } | ActivityKind::TitleChanged { window } => {
                if !window.app.is_empty() {
                    self.set_front(window, now);
                }
            }
        }
    }

    fn set_front(&mut self, window: WindowInfo, now: Millis) {
        let verdict = self.classifier.classify(&window);
        let signature = Signature::of(&window);
        // A title that counts seconds is not a new window each time.
        let known = (self.front.as_ref())
            .filter(|f| f.signature == signature && f.verdict == verdict)
            .map(|f| (f.private, f.checking));
        let same = known.is_some();
        let places = self.classifier.places();
        let private = places.is_private(&window);
        let place = if private {
            Place::private()
        } else {
            places.place(&window)
        };
        // Asked again only when a window turns out not to be private.
        let mut checking = known.is_some_and(|(was_private, c)| c && !was_private);
        let new = known.is_none_or(|(was_private, _)| was_private);
        if verdict.ask && !private && new && self.ai_ready && self.at_work() {
            checking = true;
            self.judge = Some(JudgeRequest {
                signature: signature.clone(),
                window: window.clone(),
                goal: self.classifier.goal().text().to_string(),
            });
        }
        self.front = Some(Front {
            place,
            private,
            window,
            signature,
            verdict,
            checking,
        });
        if !same || self.tracker.is_away() {
            self.observe_front(now);
        }
    }

    /// Judge the window in front afresh: the goal changed, or work began again.
    pub(crate) fn judge_front(&mut self, now: Millis) {
        match self.front.take() {
            Some(f) => self.set_front(f.window, now),
            None => self.observe_front(now),
        }
    }

    /// Somebody is there and a work block runs.
    fn at_work(&self) -> bool {
        let working = |s: &foci_core::ActiveSession| s.block.kind == BlockKind::Work;
        !self.idle && self.tracker.session().is_some_and(working)
    }

    /// A window whose title the AI should judge, if one came up since the last call.
    pub fn take_judge_request(&mut self) -> Option<JudgeRequest> {
        self.judge.take()
    }

    /// The judge answered, or did not (`None`): then what the words said stands.
    pub fn on_verdict(&mut self, asked: &JudgeRequest, label: Option<Observed>) {
        if let Some(f) = (self.front.as_mut()).filter(|f| f.signature == asked.signature) {
            f.checking = false;
        }
        let Some(label) = label else { return };
        let now = self.catch_up();
        if asked.goal != self.classifier.goal().text() {
            return; // an answer about the last session's goal
        }
        self.classifier
            .remember(asked.signature.clone(), Verdict::judged(label));
        if (self.front.as_ref()).is_some_and(|f| f.signature == asked.signature) {
            self.judge_front(now);
        }
    }

    // ---------- settings and data ----------

    pub fn save_settings(&mut self, s: Settings) {
        if let Err(e) = self.store.set(SETTINGS_KEY, &s) {
            tracing::warn!("could not save settings: {e}");
        }
        self.settings = s;
        self.apply_settings();
    }

    pub fn set_pinned(&mut self, pinned: bool) {
        let _ = self.store.set("pinned", &pinned);
        self.pinned = pinned;
    }

    /// Tick or untick a task. The day's "tasks done" count only changes for
    /// today, so unticking an older task cannot push it below zero.
    pub fn set_task_done(&self, id: i64, done: bool) {
        let done_at = self.store.task(id).ok().flatten().and_then(|t| t.done_at);
        if done_at.is_some() == done {
            return;
        }
        let _ = self.store.set_task_done(id, done.then(|| self.unix_now()));
        if done {
            let _ = self.store.bump(&self.today(), "tasks", 1);
        } else if done_at.is_some_and(|at| Self::day_of(at.max(0) as Millis) == self.today()) {
            let _ = self.store.bump(&self.today(), "tasks", -1);
        }
    }

    /// Note a thought for later. Counts for the day's quests.
    pub fn park(&self, text: &str) -> bool {
        let text = text.trim();
        if text.is_empty() || self.store.park(text, self.unix_now()).is_err() {
            return false;
        }
        let _ = self.store.bump(&self.today(), "thoughts", 1);
        true
    }

    /// "Delete all data": the store, and everything still held in memory, so
    /// old settings, corrections or the running session are not written back.
    pub fn delete_all(&mut self) -> foci_store::Result<()> {
        self.store.delete_all()?;
        self.tracker = Tracker::new(self.focus, self.clock.now());
        self.classifier = new_classifier();
        self.settings = Settings::default();
        self.apply_settings();
        self.pinned = false;
        self.front = None;
        self.judge = None;
        self.recap = None;
        self.forget_session();
        Ok(())
    }

    pub fn phase(&self) -> Phase {
        self.tracker.phase()
    }
}

fn new_classifier() -> Classifier {
    Classifier::new(
        Arc::new(crate::config::places()),
        Arc::new(crate::config::goals()),
    )
}

#[cfg(test)]
#[path = "runtime_tests.rs"]
mod tests;
