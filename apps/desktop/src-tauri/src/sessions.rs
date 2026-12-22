//! Starting, ending and saving sessions.
//!
//! A running session is written to disk every few seconds. After a crash, an update
//! or a restart it goes on where it was; if that was a while ago it is filed as it
//! was left. A session that runs past midnight is filed in one part per day, so a
//! day counts only the focus that happened on it.

use crate::ledger::{Ledger, Spending};
use crate::model::{SessionRecap, Settings};
use crate::model_deep::HatchView;
use crate::runtime::Runtime;
use foci_core::dive::dive;
use foci_core::{BlockKind, Millis, Snapshot, Totals, Tracker};
use foci_store::SessionRow;
use serde::{Deserialize, Serialize};

const RUNNING: &str = "running";
const SAVE_EVERY: Millis = 15_000;
/// A session saved this recently goes on when foci starts again.
const GOES_ON_WITHIN: Millis = 15 * 60_000;
/// Shorter than this was a slip of the finger, not a session.
const WORTH_FILING: Millis = 60_000;

/// The share of the running session that belongs to one day.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DayPart {
    pub day: String,
    /// When this day's share began.
    pub from: Millis,
    /// Totals, finished blocks, time per place and length of the trace at that moment.
    base: Totals,
    blocks: u32,
    places: Spending,
    trace: usize,
}

/// A running session as it is kept on disk.
#[derive(Serialize, Deserialize)]
struct Running {
    tracker: Snapshot,
    part: DayPart,
    ledger: Ledger,
    task: Option<i64>,
    hatched_block: Option<Millis>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Finished {
    pub recap: SessionRecap,
    pub hatch: Option<HatchView>,
}

/// What a session comes to, before it is filed.
struct Share {
    ended_at: Millis,
    totals: Totals,
    blocks: u32,
    trace: String,
}

impl Runtime {
    /// Start a session. One that is running is finished first and returned.
    pub fn start_session(
        &mut self,
        intent: &str,
        minutes: Option<u32>,
        task: Option<i64>,
    ) -> Option<Finished> {
        let before = self.end_session();
        let now = self.here();
        let intent = intent.trim();
        self.recap = None;
        self.left_at = None;
        self.task = task;
        self.note_session_start();
        self.classifier.set_goal(intent);
        let minutes = minutes.unwrap_or(self.settings.work_minutes);
        if minutes != self.settings.work_minutes {
            // The next start offers the same again.
            self.save_settings(Settings {
                work_minutes: minutes,
                ..self.settings.clone()
            });
        }
        self.tracker.start_session(now, intent, Some(minutes));
        self.part = Some(DayPart {
            day: Self::day_of(now),
            from: now,
            base: Totals::default(),
            blocks: 0,
            places: Spending::new(),
            trace: 0,
        });
        self.ledger = Ledger::starting(self.tracker.engine().totals());
        self.judge_front(now);
        self.save_running(now, true);
        before
    }

    pub fn end_session(&mut self) -> Option<Finished> {
        let now = self.catch_up();
        self.end_at(now)
    }

    /// End the session as of `at`; since then nobody was here.
    pub(crate) fn end_at(&mut self, at: Millis) -> Option<Finished> {
        let hatch = self.hatch_partial(at);
        let s = self.tracker.end_session(at)?;
        let whole = Share {
            ended_at: at,
            totals: s.totals,
            blocks: s.blocks_done,
            trace: s.trace,
        };
        let part = self.part.take();
        let id = part.and_then(|p| self.file(&p, &s.intent, &whole));
        let recap = self.recap_of(id, &s.intent, s.started_at, whole);
        self.forget_session();
        if id.is_some() || recap.focused_ms >= WORTH_FILING as f64 {
            self.recap = Some(recap.clone());
        }
        Some(Finished { recap, hatch })
    }

    /// File one day's share of a session: its row, and where the time went.
    fn file(&self, part: &DayPart, intent: &str, whole: &Share) -> Option<i64> {
        let t = whole.totals.since(&part.base);
        let later_part = part.trace > 0;
        if t.at_screen_ms() < WORTH_FILING && !(later_part && t.at_screen_ms() > 0) {
            return None;
        }
        let places = self.classifier.places();
        for p in self.ledger.since(&part.places, places) {
            if let Err(e) = self.store.add_place_time(&part.day, &p) {
                tracing::warn!("could not save time per place: {e}");
            }
        }
        let row = SessionRow {
            intent: intent.to_string(),
            day: part.day.clone(),
            started_at: part.from as i64,
            ended_at: whole.ended_at as i64,
            focused_ms: t.focused_ms as i64,
            drift_ms: t.drift_ms as i64,
            away_ms: t.away_ms as i64,
            mean_d: t.mean_d(),
            quality: t.quality(),
            blocks: i64::from(whole.blocks.saturating_sub(part.blocks)),
            trace: whole.trace.chars().skip(part.trace).collect(),
            ..SessionRow::default()
        };
        let id = self.store.insert_session(&row).map_err(|e| {
            tracing::error!("could not save a session: {e}");
        });
        let target = i64::from(self.settings.daily_target_minutes);
        let _ = self.store.refresh_day(&row.day, target, 0, 0.0);
        id.ok()
    }

    fn recap_of(
        &self,
        id: Option<i64>,
        intent: &str,
        started_at: Millis,
        s: Share,
    ) -> SessionRecap {
        let d = dive(&s.trace);
        SessionRecap {
            id: id.map(|i| i as f64),
            intent: intent.to_string(),
            started_at: started_at as f64,
            ended_at: s.ended_at as f64,
            focused_ms: s.totals.focused_ms as f64,
            drift_ms: s.totals.drift_ms as f64,
            away_ms: s.totals.away_ms as f64,
            mean_d: s.totals.mean_d(),
            quality: s.totals.quality(),
            blocks: s.blocks,
            depth: crate::views::sampled(&d.depth),
            deep_ms: d.deep_ms as f64,
            pulls: self.pulls(),
        }
    }

    /// Nothing of the session is left in memory or on disk.
    pub(crate) fn forget_session(&mut self) {
        self.classifier.set_goal("");
        self.task = None;
        self.hatched_block = None;
        self.part = None;
        self.was_away = None;
        self.ledger = Ledger::starting(self.tracker.engine().totals());
        self.put(RUNNING, &None::<Running>);
    }

    /// Once the date has changed under a running session, file the finished day's
    /// share as a session of its own and start the next one.
    pub(crate) fn roll_day(&mut self, now: Millis) {
        let today = Self::day_of(now);
        let Some(part) = self.part.take_if(|p| p.day != today) else {
            return;
        };
        let Some(s) = self.tracker.session() else {
            return;
        };
        let (intent, blocks) = (s.intent.clone(), s.blocks_done);
        let whole = Share {
            ended_at: now,
            totals: self.tracker.session_totals(),
            blocks,
            trace: self.tracker.trace(),
        };
        self.file(&part, &intent, &whole);
        self.part = Some(DayPart {
            day: today,
            from: now,
            base: whole.totals,
            blocks,
            places: self.ledger.places.clone(),
            trace: whole.trace.chars().count(),
        });
        self.save_running(now, true);
    }

    /// The running session's focus that belongs to today.
    pub(crate) fn live_today(&self) -> Totals {
        let total = self.tracker.session_totals();
        self.part.as_ref().map_or(total, |p| total.since(&p.base))
    }

    // ---------- keeping it safe ----------

    /// Write the running session to disk, now or if it is time to.
    pub(crate) fn save_running(&mut self, now: Millis, at_once: bool) {
        if !at_once && now < self.saved_at + SAVE_EVERY {
            return;
        }
        let (Some(tracker), Some(part)) = (self.tracker.snapshot(), self.part.clone()) else {
            return;
        };
        self.saved_at = now;
        let running = Running {
            tracker,
            part,
            ledger: self.ledger.redacted(self.classifier.places()),
            task: self.task,
            hatched_block: self.hatched_block,
        };
        self.put(RUNNING, &Some(running));
    }

    /// foci is about to stop.
    pub fn save_now(&mut self) {
        let now = self.catch_up();
        self.save_running(now, true);
    }

    /// The session that ran when foci last stopped: go on with it if that was just
    /// now, else file it as it was left.
    pub(crate) fn pick_up(&mut self) {
        let Some(r) = self.kv::<Option<Running>>(RUNNING) else {
            return;
        };
        let (now, at) = (self.clock.now(), r.tracker.at);
        let goes_on = (at..=at + GOES_ON_WITHIN).contains(&now);
        self.classifier.set_goal(&r.tracker.session.intent);
        self.tracker = Tracker::restore(self.focus, r.tracker, if goes_on { now } else { at });
        self.part = Some(r.part);
        self.ledger = r.ledger;
        self.ledger.reset(self.tracker.engine().totals());
        self.task = r.task;
        self.hatched_block = r.hatched_block;
        if goes_on {
            tracing::info!("going on with the session that was running");
        } else {
            tracing::info!("filing the session that was running when foci stopped");
            self.end_at(at);
            self.recap = None;
            self.tracker = Tracker::new(self.focus, now);
        }
    }

    // ---------- blocks and breaks ----------

    /// A break ends the work block early, so a long enough one hatches.
    /// Returns the hatch for the caller to announce.
    pub fn start_break(&mut self, minutes: Option<u32>) -> Option<HatchView> {
        let now = self.here();
        let kind = self.tracker.session()?.block.kind;
        let hatch = self.hatch_partial(now);
        self.tracker.start_break(now, minutes);
        if kind == BlockKind::Work {
            self.note_break();
        }
        self.save_running(now, true);
        hatch
    }

    /// Breaks count toward the day's quests.
    pub(crate) fn note_break(&mut self) {
        let _ = self.store.bump(&self.today(), "breaks", 1);
        self.was_away = None;
    }

    /// The next work block, as long as the last one unless told otherwise. A long
    /// enough block that is cut short for it hatches.
    pub fn resume_work(&mut self, minutes: Option<u32>) -> Option<HatchView> {
        let now = self.here();
        let hatch = self.hatch_partial(now);
        self.tracker.resume_work(now, minutes);
        self.judge_front(now);
        self.save_running(now, true);
        hatch
    }

    /// Move the end of the running block or break.
    pub fn extend(&mut self, minutes: i32) {
        let now = self.catch_up();
        self.tracker.extend(now, minutes);
        self.save_running(now, true);
    }

    pub fn dismiss_recap(&mut self) {
        self.recap = None;
    }
}

#[cfg(test)]
#[path = "sessions_tests.rs"]
mod tests;
