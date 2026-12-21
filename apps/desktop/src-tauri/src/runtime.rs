//! The app's single source of truth: engine + classifier + store + settings.
//! Lives behind a mutex; threads (sensor, ticker, AI) call into it and the
//! shell turns the returned outcomes into window effects and events.

use crate::model::*;
use chrono::{Local, NaiveDate, TimeZone};
use foci_core::classify::default_priors;
use foci_core::{
    ActivityKind, Classifier, CoreEvent, FocusConfig, GlowState, Millis, Observed, Phase,
    Signature, Source, Totals, Tracker, Verdict, WindowInfo,
};
use foci_store::{SessionRow, Store};
use std::collections::HashSet;
use std::time::Instant;

/// Ask the AI judge about a window (answered via [`Runtime::on_verdict`]).
#[derive(Debug, Clone)]
pub struct JudgeRequest {
    pub signature: Signature,
    pub window: WindowInfo,
    pub intent: String,
}

/// Things the shell must act on after a call into the runtime.
#[derive(Debug, Clone, PartialEq)]
pub enum Outcome {
    Core(CoreEvent),
    AlarmFired { label: String },
}

pub struct Runtime {
    pub tracker: Tracker,
    pub classifier: Classifier,
    pub store: Store,
    pub settings: Settings,
    epoch: Instant,
    epoch_unix: i64,
    window: Option<WindowInfo>,
    verdict: Option<Verdict>,
    pub pinned: Option<PinnedPill>,
    break_offered: bool,
    pub dev_override: Option<GlowState>,
    pub quiet: bool,
    pub ai_ready: bool,
    last_sample: i64,
    /// The task the running session works on (ADR 0008).
    pub task: Option<i64>,
    /// Start of the work block that already hatched (one egg per block).
    pub hatched_block: Option<Millis>,
    /// A hatch from ending early, for the command to announce.
    pub pending_hatch: Option<crate::model_deep::HatchView>,
    /// The running session's share of the current day (day_parts.rs).
    pub(crate) day_part: Option<crate::day_parts::DayPart>,
    /// Time tests have skipped. An `Instant` cannot be moved back further
    /// than the machine has been up, so the clock moves forward instead.
    #[cfg(test)]
    pub(crate) skipped: Millis,
}

const SETTINGS_KEY: &str = "settings";

impl Runtime {
    pub fn new(store: Store, focus: FocusConfig) -> Self {
        let settings: Settings = store.get(SETTINGS_KEY).ok().flatten().unwrap_or_default();
        let mut classifier = Classifier::new(default_priors());
        match store.rules() {
            Ok(rules) => rules
                .into_iter()
                .for_each(|(scope, label)| classifier.add_rule(scope, label)),
            Err(e) => tracing::warn!("could not load rules: {e}"),
        }
        let pinned = store.get("pinned").ok().flatten();
        Self {
            tracker: Tracker::new(focus, 0),
            classifier,
            store,
            settings,
            epoch: Instant::now(),
            epoch_unix: Local::now().timestamp_millis(),
            window: None,
            verdict: None,
            pinned,
            break_offered: false,
            dev_override: None,
            quiet: false,
            ai_ready: false,
            last_sample: 0,
            task: None,
            hatched_block: None,
            pending_hatch: None,
            day_part: None,
            #[cfg(test)]
            skipped: 0,
        }
    }

    pub fn mono(&self) -> Millis {
        let now = self.epoch.elapsed().as_millis() as Millis;
        #[cfg(test)]
        let now = now + self.skipped;
        now
    }

    pub fn unix_of(&self, mono: Millis) -> i64 {
        self.epoch_unix + mono as i64
    }

    pub fn unix_now(&self) -> i64 {
        self.unix_of(self.mono())
    }

    pub(crate) fn day_of(unix: i64) -> String {
        Local
            .timestamp_millis_opt(unix)
            .single()
            .unwrap_or_else(Local::now)
            .format("%Y-%m-%d")
            .to_string()
    }

    pub fn today(&self) -> String {
        Self::day_of(self.unix_now())
    }

    // ---------- sensing ----------

    /// A sensed event. Returns a judge request when the fast path can't decide.
    pub fn on_activity(&mut self, kind: ActivityKind) -> Option<JudgeRequest> {
        let now = self.mono();
        match kind {
            ActivityKind::IdleStart => self.tracker.observe(now, Observed::Away),
            ActivityKind::IdleEnd => {
                // Resume with whatever is in front.
                let label = self.verdict.map_or(Observed::Unknown, |v| v.label);
                self.tracker.observe(now, label);
            }
            ActivityKind::Foreground { window } | ActivityKind::TitleChanged { window } => {
                if window.app.is_empty() {
                    return None;
                }
                let verdict = self.classifier.classify(&window);
                let request = match verdict {
                    Some(v) => {
                        self.tracker.observe(now, v.label);
                        None
                    }
                    None if self.ai_ready => {
                        self.tracker.observe(now, Observed::Unknown);
                        Some(JudgeRequest {
                            signature: Signature::of(&window),
                            window: window.clone(),
                            intent: self
                                .tracker
                                .session()
                                .map(|s| s.intent.clone())
                                .unwrap_or_default(),
                        })
                    }
                    None => {
                        // No AI: Unknown resolves to OnTask after the judging window anyway.
                        self.tracker.observe(now, Observed::Unknown);
                        None
                    }
                };
                self.verdict = verdict;
                self.window = Some(window);
                return request;
            }
        }
        None
    }

    /// The judge answered (or timed out, in which case the caller passes `None`).
    pub fn on_verdict(&mut self, sig: Signature, verdict: Option<Verdict>) {
        let Some(v) = verdict else { return };
        self.classifier.remember(sig.clone(), v);
        let current = self.window.as_ref().map(Signature::of);
        if current.as_ref() == Some(&sig) {
            self.verdict = Some(v);
            self.tracker.observe(self.mono(), v.label);
        }
    }

    /// One-tap correction: writes a user rule and relabels now.
    pub fn correct(&mut self, label: Observed) {
        let Some(w) = self.window.clone() else { return };
        let scope = Signature::scope(&w);
        if let Err(e) = self.store.put_rule(&scope, label, self.unix_now()) {
            tracing::warn!("could not save rule: {e}");
        }
        self.classifier.add_rule(scope, label);
        self.verdict = Some(Verdict {
            label,
            confidence: 1.0,
            source: Source::Rule,
        });
        self.tracker.correct(self.mono(), label);
    }

    // ---------- time ----------

    pub fn tick(&mut self) -> Vec<Outcome> {
        let now = self.mono();
        let mut out: Vec<Outcome> = self
            .tracker
            .tick(now)
            .into_iter()
            .map(Outcome::Core)
            .collect();
        for o in &out {
            match o {
                Outcome::Core(CoreEvent::BlockEnded { .. }) => self.break_offered = true,
                Outcome::Core(CoreEvent::BreakEnded) => self.break_offered = false,
                _ => {}
            }
        }
        self.roll_day();
        let unix = self.unix_of(now);
        if unix - self.last_sample >= 10_000 {
            self.last_sample = unix;
            let _ = self.store.add_drift_sample(unix, self.tracker.engine().d());
            if unix % 3_600_000 < 10_000 {
                let _ = self.store.prune_drift_before(unix - 14 * 86_400_000);
            }
        }
        if let Ok(alarms) = self.store.pending_alarms() {
            for a in alarms.into_iter().filter(|a| a.at <= unix) {
                let _ = self.store.mark_alarm_fired(a.id);
                out.push(Outcome::AlarmFired { label: a.label });
            }
        }
        out
    }

    // ---------- sessions ----------

    pub fn start_session(&mut self, intent: String, minutes: Option<u32>, task: Option<i64>) {
        let intent = intent.trim().to_string();
        self.task = task;
        self.hatched_block = None;
        self.note_session_start();
        self.classifier.set_intent(&intent);
        let minutes = minutes.or(Some(self.settings.work_minutes));
        let now = self.mono();
        self.tracker.start_session(now, intent, minutes);
        self.begin_day_part(now);
        self.break_offered = false;
        // Re-judge what's in front under the new intent.
        if let Some(w) = self.window.clone() {
            let v = self.classifier.classify_offline(&w);
            self.verdict = Some(v);
            self.tracker.observe(self.mono(), v.label);
        }
    }

    pub fn end_session(&mut self) -> Option<(SessionRecap, i64)> {
        self.pending_hatch = self.hatch_partial();
        self.roll_day();
        let now = self.mono();
        let s = self.tracker.end_session(now)?;
        self.break_offered = false;
        self.task = None;
        // A session that ran past midnight already filed the earlier days'
        // shares (day_parts.rs); this row is the last day's.
        let mut row = SessionRow {
            id: 0,
            intent: s.intent.clone(),
            day: Self::day_of(self.unix_of(s.started_at)),
            started_at: self.unix_of(s.started_at),
            ended_at: self.unix_of(s.ended_at),
            focused_ms: s.focused_ms as i64,
            mean_d: s.mean_d,
            quality: s.quality,
            blocks: i64::from(s.blocks_done),
            summary: None,
        };
        if let Some(p) = self.day_part.take().filter(|p| p.from != row.started_at) {
            let whole = Totals {
                focused_ms: s.focused_ms,
                d_seconds: s.mean_d * s.focused_ms as f64 / 1000.0,
            };
            let t = whole.since(&p.base);
            row.day = p.day;
            row.started_at = p.from;
            row.focused_ms = t.focused_ms as i64;
            row.mean_d = t.mean_d().max(0.0);
            row.quality = t.quality();
            row.blocks = i64::from(s.blocks_done.saturating_sub(p.blocks));
        }
        let id = self.store.insert_session(&row).unwrap_or_else(|e| {
            tracing::warn!("could not save session: {e}");
            0
        });
        let after_ms = self.refresh_today().map_or(0.0, |d| d.focused_ms as f64);
        let before_ms = (after_ms - row.focused_ms as f64).max(0.0);
        self.reward_session(
            s.focused_ms as f64 / 60_000.0,
            s.mean_d,
            before_ms,
            after_ms,
        );
        let recap = SessionRecap {
            intent: s.intent,
            focused_ms: s.focused_ms as f64,
            mean_d: s.mean_d,
            quality: s.quality,
            blocks: s.blocks_done,
        };
        Some((recap, id))
    }

    /// A break ends the work block early, so a long enough one hatches.
    /// Returns the hatch for the caller to announce.
    pub fn start_break(&mut self, minutes: Option<u32>) -> Option<crate::model_deep::HatchView> {
        let hatch = self.hatch_partial();
        self.tracker
            .start_break(self.mono(), minutes.or(Some(self.settings.break_minutes)));
        self.break_offered = false;
        let _ = self.store.bump(&self.today(), "breaks", 1);
        hatch
    }

    pub fn resume_work(&mut self, minutes: Option<u32>) {
        self.tracker
            .resume_work(self.mono(), minutes.or(Some(self.settings.work_minutes)));
    }

    pub fn save_settings(&mut self, s: Settings) {
        if let Err(e) = self.store.set(SETTINGS_KEY, &s) {
            tracing::warn!("could not save settings: {e}");
        }
        self.settings = s;
    }

    pub fn set_pinned(&mut self, p: Option<PinnedPill>) {
        let _ = self.store.set("pinned", &p);
        self.pinned = p;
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
        } else if done_at.is_some_and(|at| Self::day_of(at) == self.today()) {
            let _ = self.store.bump(&self.today(), "tasks", -1);
        }
    }

    /// "Delete all data": the store, and everything still held in memory, so
    /// old settings, corrections or the running session are not written back.
    pub fn delete_all(&mut self) -> foci_store::Result<()> {
        self.store.delete_all()?;
        let _ = self.tracker.end_session(self.mono());
        self.classifier = Classifier::new(default_priors());
        self.settings = Settings::default();
        self.pinned = None;
        self.verdict = None;
        self.break_offered = false;
        self.task = None;
        self.hatched_block = None;
        self.pending_hatch = None;
        self.day_part = None;
        Ok(())
    }

    // ---------- views ----------

    fn refresh_today(&self) -> Option<foci_store::DayRow> {
        let live = self.live_today();
        self.store
            .refresh_day(
                &self.today(),
                i64::from(self.settings.daily_target_minutes),
                live.focused_ms as i64,
                live.quality(),
            )
            .ok()
    }

    /// Consecutive days meeting ≥ 50% of the target, ending today (if met) or yesterday.
    pub fn streak(&self) -> u32 {
        let today = self.today();
        let Ok(t) = NaiveDate::parse_from_str(&today, "%Y-%m-%d") else {
            return 0;
        };
        let from = (t - chrono::Days::new(400)).format("%Y-%m-%d").to_string();
        let days = self.store.days(&from, &today).unwrap_or_default();
        // Days bridged by a streak shield count as met (ADR 0008).
        let shielded: Vec<String> = self
            .store
            .get(crate::deep::SHIELDED)
            .ok()
            .flatten()
            .unwrap_or_default();
        let hit: HashSet<&str> = days
            .iter()
            .filter(|r| r.focused_ms as f64 >= r.target_minutes as f64 * 60_000.0 * 0.5)
            .map(|r| r.day.as_str())
            .chain(shielded.iter().map(String::as_str))
            .collect();
        let met = |d: &NaiveDate| hit.contains(d.format("%Y-%m-%d").to_string().as_str());
        let mut day = if met(&t) { t } else { t - chrono::Days::new(1) };
        let mut n = 0;
        while met(&day) {
            n += 1;
            day = day - chrono::Days::new(1);
        }
        n
    }

    pub fn glow(&self) -> GlowState {
        if let Some(g) = self.dev_override {
            return g;
        }
        self.tracker.glow()
    }

    pub fn state(&self) -> FociState {
        let day = self.refresh_today();
        let session = self.tracker.session().map(|s| {
            let t = self.tracker.session_totals();
            SessionView {
                intent: s.intent.clone(),
                started_at: self.unix_of(s.started_at) as f64,
                block: BlockView {
                    kind: s.block.kind,
                    started_at: self.unix_of(s.block.started_at) as f64,
                    planned_ms: s.block.planned_ms as f64,
                    extensions: s.block.extensions,
                },
                blocks_done: s.blocks_done,
                focused_ms: t.focused_ms as f64,
                mean_d: t.mean_d(),
                break_offered: self.break_offered,
            }
        });
        let activity = match (&self.window, self.tracker.engine().class()) {
            (Some(w), _) => Some(ActivityView {
                app: w.app.clone(),
                domain: w.domain.clone(),
                title: if self.settings.redact_titles {
                    String::new()
                } else {
                    w.title.chars().take(120).collect()
                },
                label: self.verdict.map_or(Observed::Unknown, |v| v.label),
                source: self.verdict.map_or(Source::Fallback, |v| v.source),
            }),
            _ => None,
        };
        let alarms = self
            .store
            .pending_alarms()
            .unwrap_or_default()
            .into_iter()
            .map(|a| AlarmView {
                id: a.id as f64,
                at: a.at as f64,
                label: a.label,
            })
            .collect();
        FociState {
            glow: self.glow(),
            session,
            activity,
            today: TodayView {
                day: self.today(),
                focused_ms: day.as_ref().map_or(0.0, |d| d.focused_ms as f64),
                quality: day.as_ref().map_or(0.0, |d| d.quality),
                target_minutes: self.settings.daily_target_minutes,
                sessions: day.as_ref().map_or(0, |d| d.sessions as u32),
                streak_days: self.streak(),
            },
            pinned: self.pinned.clone(),
            alarms,
            ai_ready: self.ai_ready,
            quiet: self.quiet,
            suggested_intent: self.store.last_intent().ok().flatten(),
        }
    }

    pub fn phase(&self) -> Phase {
        self.tracker.phase()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rt() -> Runtime {
        Runtime::new(
            Store::in_memory().unwrap_or_else(|e| panic!("{e}")),
            FocusConfig::default(),
        )
    }

    fn fg(app: &str, domain: Option<&str>) -> ActivityKind {
        ActivityKind::Foreground {
            window: WindowInfo {
                app: app.into(),
                title: "t".into(),
                domain: domain.map(Into::into),
            },
        }
    }

    #[test]
    fn priors_drive_the_engine_without_ai() {
        let mut r = rt();
        r.start_session("ship it".into(), None, None);
        assert!(
            r.on_activity(fg("chrome.exe", Some("reddit.com")))
                .is_none()
        );
        assert_eq!(
            r.tracker.engine().class(),
            foci_core::ActivityClass::OffTask
        );
        assert!(r.on_activity(fg("mystery.exe", None)).is_none());
        assert_eq!(
            r.tracker.engine().class(),
            foci_core::ActivityClass::Neutral
        );
    }

    #[test]
    fn unknown_windows_go_to_the_judge_when_ai_is_ready() {
        let mut r = rt();
        r.ai_ready = true;
        let req = r.on_activity(fg("mystery.exe", None));
        let req = req.unwrap_or_else(|| panic!("expected a judge request"));
        r.on_verdict(
            req.signature,
            Some(Verdict {
                label: Observed::OffTask,
                confidence: 0.9,
                source: Source::Judge,
            }),
        );
        assert_eq!(
            r.tracker.engine().class(),
            foci_core::ActivityClass::OffTask
        );
    }

    #[test]
    fn corrections_persist_as_rules() {
        let mut r = rt();
        r.on_activity(fg("chrome.exe", Some("youtube.com")));
        r.correct(Observed::OnTask);
        assert_eq!(r.store.rules().unwrap_or_default().len(), 1);
        let v = r.classifier.classify(&WindowInfo {
            app: "chrome.exe".into(),
            title: "other".into(),
            domain: Some("youtube.com".into()),
        });
        assert_eq!(v.map(|v| v.source), Some(Source::Rule));
    }

    #[test]
    fn unticking_an_old_task_leaves_todays_count_alone() {
        let r = rt();
        let count = || r.store.counter(&r.today(), "tasks").unwrap_or(-1);
        let old = r.store.add_task("last week", 1, 0).unwrap_or(0);
        let _ = r.store.set_task_done(old, Some(1));
        r.set_task_done(old, false);
        assert_eq!(count(), 0);
        r.set_task_done(old, true);
        r.set_task_done(old, true);
        assert_eq!(count(), 1);
        r.set_task_done(old, false);
        assert_eq!(count(), 0);
    }

    #[test]
    fn viewing_the_deep_twice_writes_nothing_new() {
        let r = rt();
        let writes = || -> i64 {
            r.store
                .conn()
                .query_row("SELECT total_changes()", [], |x| x.get(0))
                .unwrap_or(-1)
        };
        r.deep_view();
        let before = writes();
        r.deep_view();
        assert_eq!(writes(), before);
    }

    #[test]
    fn a_long_enough_block_hatches_when_a_break_cuts_it_short() {
        let mut r = rt();
        r.start_session("write".into(), Some(50), None);
        assert!(r.start_break(None).is_none(), "too short for an egg");
        r.resume_work(Some(50));
        // Move the clock 20 minutes on.
        r.skipped += 20 * 60_000;
        assert!(r.start_break(None).is_some());
        assert!(r.start_break(None).is_none(), "a break never hatches");
    }

    #[test]
    fn delete_all_forgets_what_memory_holds() {
        let mut r = rt();
        r.on_activity(fg("chrome.exe", Some("youtube.com")));
        r.correct(Observed::OnTask);
        let mut s = r.settings.clone();
        s.daily_target_minutes = 300;
        r.save_settings(s);
        r.start_session("secret".into(), None, None);
        r.delete_all().unwrap_or_else(|e| panic!("{e}"));
        assert_eq!(r.settings, Settings::default());
        assert_eq!(r.classifier.rules().count(), 0);
        assert!(r.tracker.session().is_none());
        assert_eq!(r.store.sessions_on(&r.today()).unwrap_or_default().len(), 0);
    }

    #[test]
    fn a_streak_counts_consecutive_days_at_half_target() {
        let r = rt();
        let today =
            NaiveDate::parse_from_str(&r.today(), "%Y-%m-%d").unwrap_or_else(|e| panic!("{e}"));
        // Yesterday and the day before are met, three days ago is just short.
        for (ago, minutes) in [(1_u64, 60_u32), (2, 90), (3, 59)] {
            let day = (today - chrono::Days::new(ago)).format("%Y-%m-%d");
            r.store
                .refresh_day(&day.to_string(), 120, i64::from(minutes) * 60_000, 0.0)
                .unwrap_or_else(|e| panic!("{e}"));
        }
        assert_eq!(r.streak(), 2);
    }

    #[test]
    fn ending_a_session_saves_it() {
        let mut r = rt();
        r.start_session("write".into(), Some(25), None);
        let (recap, id) = r.end_session().unwrap_or_else(|| panic!("no session"));
        assert!(id > 0);
        assert_eq!(recap.intent, "write");
        assert_eq!(r.store.sessions_on(&r.today()).unwrap_or_default().len(), 1);
    }

    #[test]
    fn a_new_user_gets_a_seed_and_an_open_garden() {
        let mut r = rt();
        let t = r.tree_view();
        assert_eq!(t.stage, foci_core::Stage::Seed);
        assert!(t.garden_open && t.dew == 0.0);
        assert!(r.buy("species.cherry").is_err(), "no dew yet");
        r.start_session("x".into(), None, None);
        assert!(!r.tree_view().garden_open);
        assert_eq!(r.use_rain(), Err("The garden opens on breaks.".into()));
    }
}
