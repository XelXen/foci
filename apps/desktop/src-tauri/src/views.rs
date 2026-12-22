//! What the windows show: the state sent to every webview, and the numbers in it.

use crate::model::*;
use crate::runtime::Runtime;
use chrono::NaiveDate;
use foci_core::dive::dive;
use foci_core::{GlowState, Observed};
use std::collections::HashSet;

/// Off-task time at a place that is worth showing.
const WORTH_SHOWING_MS: u64 = 20_000;

impl Runtime {
    pub fn glow(&self) -> GlowState {
        self.dev_override.unwrap_or_else(|| self.tracker.glow())
    }

    pub fn state(&self) -> FociState {
        let day = self.refresh_today();
        let alarms = self.store.pending_alarms().unwrap_or_default();
        FociState {
            glow: self.glow(),
            session: self.session_view(),
            activity: self.activity_view(),
            today: TodayView {
                day: self.today(),
                focused_ms: day.as_ref().map_or(0.0, |d| d.focused_ms as f64),
                quality: day.as_ref().map_or(0.0, |d| d.quality),
                target_minutes: self.settings.daily_target_minutes,
                sessions: day.as_ref().map_or(0, |d| d.sessions as u32),
                streak_days: self.streak(),
            },
            pinned: self.pinned,
            alarms: alarms
                .into_iter()
                .map(|a| AlarmView {
                    id: a.id as f64,
                    at: a.at as f64,
                    label: a.label,
                })
                .collect(),
            ai_ready: self.ai_ready,
            quiet: self.quiet,
            recent_goals: self.store.recent_goals(4).unwrap_or_default(),
            work_minutes: self.settings.work_minutes,
            recap: self.recap.clone(),
        }
    }

    fn session_view(&self) -> Option<SessionView> {
        let s = self.tracker.session()?;
        let t = self.tracker.session_totals();
        let engine = self.tracker.engine();
        // The absence under way is `away_since`; the pauses are the ones before it.
        let away_since = engine.away_since();
        let away_now = away_since.map_or(0, |at| engine.now() - at);
        Some(SessionView {
            intent: s.intent.clone(),
            started_at: s.started_at as f64,
            block: BlockView {
                kind: s.block.kind,
                started_at: s.block.started_at as f64,
                planned_ms: s.block.planned_ms as f64,
                paused_ms: s.block.paused_ms.saturating_sub(away_now) as f64,
                extensions: s.block.extensions,
            },
            blocks_done: s.blocks_done,
            focused_ms: t.focused_ms as f64,
            drift_ms: t.drift_ms as f64,
            mean_d: t.mean_d(),
            break_offered: self.tracker.break_offered(),
            away_since: away_since.map(|ms| ms as f64),
            was_away_ms: self.was_away.map(|ms| ms as f64),
            depth: sampled(&dive(&self.tracker.trace()).depth),
        })
    }

    fn activity_view(&self) -> Option<ActivityView> {
        let f = self.front.as_ref()?;
        let kind = self.classifier.places().kind_of(&f.place);
        let title = if self.settings.redact_titles || f.private {
            String::new()
        } else {
            f.window.title.chars().take(120).collect()
        };
        let engine = self.tracker.engine();
        Some(ActivityView {
            place: f.place.name.clone(),
            place_key: f.place.key.clone(),
            kind: kind.map(|k| k.name.clone()),
            title,
            label: f.verdict.label,
            class: engine.class(),
            why: f.verdict.why.clone(),
            checking: f.checking,
            free_ms: (f.verdict.label == Observed::Beside).then(|| engine.beside_left()),
        })
    }

    /// What pulled you away this session, the longest first.
    pub(crate) fn pulls(&self) -> Vec<PullView> {
        let places = self.classifier.places();
        let mut all: Vec<PullView> = self
            .ledger
            .since(&Default::default(), places)
            .into_iter()
            .filter(|p| p.off_ms as u64 >= WORTH_SHOWING_MS)
            .map(|p| PullView {
                name: self.place_name(&p.place),
                ms: p.off_ms as f64,
            })
            .collect();
        all.sort_by(|a, b| b.ms.total_cmp(&a.ms));
        all.truncate(3);
        all
    }

    pub(crate) fn place_name(&self, key: &str) -> String {
        match key {
            "" => "Something else".into(),
            key => self.classifier.places().name_of(key),
        }
    }

    /// What a goal means to foci, for the line under the goal field.
    pub fn read_goal(&self, text: &str) -> GoalView {
        let goals = self.classifier.goals();
        let goal = goals.read(text);
        GoalView {
            kinds: goals.work_names(&goal),
            about: goal.about().map(str::to_string).collect(),
        }
    }

    pub(crate) fn refresh_today(&self) -> Option<foci_store::DayRow> {
        let live = self.live_today();
        let target = i64::from(self.settings.daily_target_minutes);
        self.store
            .refresh_day(
                &self.today(),
                target,
                live.focused_ms as i64,
                live.quality(),
            )
            .ok()
    }

    /// Consecutive days with at least half the target, ending today (if met) or
    /// yesterday.
    pub fn streak(&self) -> u32 {
        let today = self.today();
        let Ok(t) = NaiveDate::parse_from_str(&today, "%Y-%m-%d") else {
            return 0;
        };
        let from = (t - chrono::Days::new(400)).format("%Y-%m-%d").to_string();
        let days = self.store.days(&from, &today).unwrap_or_default();
        // Days bridged by a streak shield count as met (ADR 0008).
        let shielded: Vec<String> = self.kv(crate::deep::SHIELDED);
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
}

/// A depth profile thinned out to what a small chart can show.
pub(crate) fn sampled(depth: &[f64]) -> Vec<f64> {
    const MOST: usize = 120;
    let step = depth.len().div_ceil(MOST).max(1);
    let round = |d: &f64| (d * 1000.0).round() / 1000.0;
    depth
        .chunks(step)
        .filter_map(|c| c.last())
        .map(round)
        .collect()
}
