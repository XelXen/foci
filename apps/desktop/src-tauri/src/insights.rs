//! What the Stats tab shows: the last twelve weeks, when you focus, where the time
//! went, and your dives.

use crate::commands::{Shared, lock};
use crate::model_deep::{DayStat, DiveView, InsightsView, PlaceStat};
use crate::runtime::Runtime;
use chrono::{Local, NaiveDate, TimeZone, Timelike};
use foci_core::dive::{BUCKET_MS, dive};
use foci_core::reef;
use foci_store::SessionRow;
use tauri::State;

const DAYS: u64 = 84;
/// "When you focus" looks at the last four weeks: habits change.
const HOURS_FROM_DAYS: u64 = 28;
const RECENT: usize = 12;
const PLACES: usize = 8;

#[tauri::command]
pub fn insights(rt: State<'_, Shared>) -> InsightsView {
    lock(&rt).insights()
}

/// How a session felt, 1 to 4.
#[tauri::command]
pub fn set_mood(rt: State<'_, Shared>, session: f64, mood: u32) {
    let mood = i64::from(mood.clamp(1, 4));
    if let Err(e) = lock(&rt).store.set_mood(session as i64, mood) {
        tracing::warn!("could not save a mood: {e}");
    }
}

impl Runtime {
    pub fn insights(&self) -> InsightsView {
        self.maintain_streak();
        self.refresh_today();
        let today = self.today();
        let date = NaiveDate::parse_from_str(&today, "%Y-%m-%d").unwrap_or_default();
        let ago = |n: u64| (date - chrono::Days::new(n)).format("%Y-%m-%d").to_string();
        let sessions = self.store.sessions_between(&ago(DAYS - 1), &today);
        let sessions = sessions.unwrap_or_default();

        let mut by_hour = [0.0; 24];
        let from = ago(HOURS_FROM_DAYS - 1);
        for s in sessions.iter().filter(|s| s.day >= from) {
            add_by_hour(s, &mut by_hour, |ms| {
                let t = Local.timestamp_millis_opt(ms).single();
                t.map_or(0, |t| t.hour() as usize)
            });
        }
        let mut moods = vec![0u32; 4];
        for m in sessions.iter().filter_map(|s| s.mood) {
            if let Some(n) = moods.get_mut((m.clamp(1, 4) - 1) as usize) {
                *n += 1;
            }
        }
        let focused: f64 = sessions.iter().map(|s| s.focused_ms as f64).sum();
        let clear = |s: &SessionRow| reef::quality_of(s.mean_d) * s.focused_ms as f64;
        let rows = self.store.days(&ago(DAYS - 1), &today).unwrap_or_default();
        let target = self.settings.daily_target_minutes;
        InsightsView {
            days: (0..DAYS)
                .rev()
                .map(|n| {
                    let day = ago(n);
                    let row = rows.iter().find(|r| r.day == day);
                    DayStat {
                        focused_ms: row.map_or(0.0, |r| r.focused_ms as f64),
                        target_minutes: row.map_or(target, |r| r.target_minutes as u32),
                        day,
                    }
                })
                .collect(),
            by_hour: by_hour.to_vec(),
            places: self.place_stats(&ago(6), &today),
            lifetime_hours: self.lifetime_hours(),
            sessions: sessions.len() as u32,
            quality: sessions.iter().map(clear).sum::<f64>() / focused.max(1.0),
            best_day_ms: rows.iter().map(|d| d.focused_ms).max().unwrap_or(0) as f64,
            best_streak: self.best_streak(),
            longest_block_min: self.store.counter_max("longest").unwrap_or(0) as f64,
            moods,
            recent: sessions.iter().rev().take(RECENT).map(dive_view).collect(),
        }
    }

    /// Where the time of these days went, most time first; what has no name last.
    fn place_stats(&self, from: &str, to: &str) -> Vec<PlaceStat> {
        let rows = self.store.places_between(from, to).unwrap_or_default();
        let (named, other): (Vec<_>, Vec<_>) = rows
            .into_iter()
            .enumerate()
            .partition(|(i, r)| *i < PLACES && !r.place.is_empty());
        let stat = |name: String, on: i64, off: i64| PlaceStat {
            name,
            on_ms: on as f64,
            off_ms: off as f64,
        };
        let mut out: Vec<PlaceStat> = named
            .iter()
            .map(|(_, r)| stat(self.place_name(&r.place), r.on_ms, r.off_ms))
            .collect();
        let sum = |f: fn(&foci_store::PlaceRow) -> i64| other.iter().map(|(_, r)| f(r)).sum();
        let (on, off): (i64, i64) = (sum(|r| r.on_ms), sum(|r| r.off_ms));
        if on + off > 0 {
            out.push(stat(self.place_name(""), on, off));
        }
        out
    }
}

fn dive_view(s: &SessionRow) -> DiveView {
    let d = dive(&s.trace);
    DiveView {
        id: s.id as f64,
        intent: s.intent.clone(),
        started_at: s.started_at as f64,
        ended_at: s.ended_at as f64,
        focused_ms: s.focused_ms as f64,
        drift_ms: s.drift_ms as f64,
        quality: reef::quality_of(s.mean_d),
        mood: s.mood.map(|m| m.clamp(1, 4) as u32),
        summary: s.summary.clone(),
        depth: crate::views::sampled(&d.depth),
        deep_ms: d.deep_ms as f64,
    }
}

/// Spread a session's focused minutes over the hours it happened in. Its trace says
/// when that was; older sessions have none and are spread evenly.
fn add_by_hour(s: &SessionRow, hours: &mut [f64; 24], hour_of: impl Fn(i64) -> usize) {
    let even = (s.ended_at - s.started_at).max(0) as u64 / BUCKET_MS + 1;
    let at_work: Vec<u64> = if s.trace.is_empty() {
        (0..even).collect()
    } else {
        let steps = s.trace.chars().enumerate();
        steps
            .filter(|(_, c)| c.is_ascii_digit())
            .map(|(i, _)| i as u64)
            .collect()
    };
    let each = s.focused_ms as f64 / 60_000.0 / at_work.len().max(1) as f64;
    for i in at_work {
        let at = s.started_at + (i * BUCKET_MS) as i64;
        if let Some(h) = hours.get_mut(hour_of(at)) {
            *h += each;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIN: i64 = 60_000;

    fn hours(s: &SessionRow) -> [f64; 24] {
        let mut h = [0.0; 24];
        add_by_hour(s, &mut h, |ms| (ms / (60 * MIN)) as usize % 24);
        h.map(|m: f64| m.round())
    }

    #[test]
    fn a_session_is_spread_over_the_hours_it_covered() {
        // 9:40 to 11:10, an hour of it focused.
        let mut s = SessionRow {
            started_at: 580 * MIN,
            ended_at: 670 * MIN,
            focused_ms: 60 * MIN,
            ..SessionRow::default()
        };
        let h = hours(&s);
        assert_eq!((h[9], h[10], h[11]), (13.0, 40.0, 7.0));
        // The trace knows better: a break from 10:00 to 10:30.
        s.trace = format!("{}{}{}", "0".repeat(40), "b".repeat(60), "1".repeat(80));
        let h = hours(&s);
        assert_eq!((h[9], h[10], h[11]), (20.0, 30.0, 10.0));
    }
}
