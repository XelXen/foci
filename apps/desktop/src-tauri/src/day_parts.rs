//! A session that runs past midnight is filed in one part per day, so a day
//! counts only the focus that happened on it: its total, goal, streak, quests
//! and stats. Each part is a session row of its own (audit item 20).

use crate::runtime::Runtime;
use foci_core::{Millis, Totals};
use foci_store::SessionRow;

/// The share of the running session that belongs to one day.
#[derive(Debug, Clone)]
pub struct DayPart {
    pub day: String,
    /// When this day's share began (unix ms).
    pub from: i64,
    /// The session's totals and finished blocks at that moment.
    pub base: Totals,
    pub blocks: u32,
}

impl Runtime {
    /// A session that starts at `at` (monotonic) begins its first part there.
    pub(crate) fn begin_day_part(&mut self, at: Millis) {
        let from = self.unix_of(at);
        self.day_part = Some(DayPart {
            day: Self::day_of(from),
            from,
            base: Totals::default(),
            blocks: 0,
        });
    }

    /// Once the date has changed under a running session, file the finished
    /// day's share as a session of its own and start the next part.
    pub(crate) fn roll_day(&mut self) {
        let today = self.today();
        let (Some(s), Some(part)) = (self.tracker.session(), self.day_part.as_ref()) else {
            return;
        };
        if part.day == today {
            return;
        }
        let total = self.tracker.session_totals();
        let blocks = s.blocks_done;
        let now = self.unix_now();
        let t = total.since(&part.base);
        if t.focused_ms > 0 {
            let row = SessionRow {
                id: 0,
                intent: s.intent.clone(),
                day: part.day.clone(),
                started_at: part.from,
                ended_at: now,
                focused_ms: t.focused_ms as i64,
                mean_d: t.mean_d(),
                quality: t.quality(),
                blocks: i64::from(blocks.saturating_sub(part.blocks)),
                summary: None,
            };
            let target = i64::from(self.settings.daily_target_minutes);
            match self.store.insert_session(&row) {
                Ok(_) => {
                    let _ = self.store.refresh_day(&row.day, target, 0, 0.0);
                }
                Err(e) => tracing::warn!("could not save a day's part of a session: {e}"),
            }
        }
        self.day_part = Some(DayPart {
            day: today,
            from: now,
            base: total,
            blocks,
        });
    }

    /// The running session's focus that belongs to today.
    pub(crate) fn live_today(&self) -> Totals {
        let total = self.tracker.session_totals();
        match &self.day_part {
            Some(p) if self.tracker.session().is_some() => total.since(&p.base),
            _ => total,
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::runtime::Runtime;
    use chrono::{Days, Local, NaiveDate, TimeZone};
    use foci_core::{FocusConfig, Observed};
    use foci_store::Store;

    fn ymd(d: NaiveDate) -> String {
        d.format("%Y-%m-%d").to_string()
    }

    #[test]
    fn a_session_past_midnight_is_filed_one_part_per_day() {
        let mut r = Runtime::new(
            Store::in_memory().unwrap_or_else(|e| panic!("{e}")),
            FocusConfig::default(),
        );
        // Two minutes before the midnight that starts the day after tomorrow.
        let today =
            NaiveDate::parse_from_str(&r.today(), "%Y-%m-%d").unwrap_or_else(|e| panic!("{e}"));
        let (day1, day2) = (today + Days::new(1), today + Days::new(2));
        let Some(midnight) = day2
            .and_hms_opt(0, 0, 0)
            .and_then(|t| Local.from_local_datetime(&t).earliest())
        else {
            return; // This time zone skips that midnight.
        };
        r.skipped += (midnight.timestamp_millis() - 120_000 - r.unix_now()) as u64;
        r.start_session("night shift".into(), Some(50), None);
        r.tracker.observe(r.mono(), Observed::OnTask);
        for _ in 0..240 {
            r.skipped += 1000;
            r.tick();
        }
        // While it runs, today already counts only what came after midnight.
        let live = r.state().today.focused_ms;
        assert!((110_000.0..=130_000.0).contains(&live), "{live}");

        assert!(r.end_session().is_some());
        let first = r.store.sessions_on(&ymd(day1)).unwrap_or_default();
        let second = r.store.sessions_on(&ymd(day2)).unwrap_or_default();
        assert_eq!((first.len(), second.len()), (1, 1));
        let (a, b) = (first[0].focused_ms, second[0].focused_ms);
        assert!((115_000..=125_000).contains(&a), "{a}");
        assert!((115_000..=125_000).contains(&b), "{b}");
        // Each day keeps its share once the session has ended.
        assert_eq!(r.state().today.focused_ms as i64, b);
        let d1 = r.store.days(&ymd(day1), &ymd(day1)).unwrap_or_default();
        assert_eq!(d1.first().map(|d| d.focused_ms), Some(a));
    }
}
