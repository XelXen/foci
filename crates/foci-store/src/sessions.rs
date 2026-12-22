//! Finished sessions, daily totals, time per place and corrections.

use crate::{Result, Store};
use foci_core::{Correction, Observed};
use rusqlite::{Row, params};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SessionRow {
    pub id: i64,
    pub intent: String,
    pub day: String,
    pub started_at: i64,
    pub ended_at: i64,
    pub focused_ms: i64,
    pub drift_ms: i64,
    pub away_ms: i64,
    pub mean_d: f64,
    pub quality: f64,
    pub blocks: i64,
    /// How the session went, one character per half minute (`foci_core::dive`).
    pub trace: String,
    pub summary: Option<String>,
    pub mood: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DayRow {
    pub day: String,
    pub focused_ms: i64,
    pub quality: f64,
    pub sessions: i64,
    pub target_minutes: i64,
}

/// Session time at one app or site, by day. An empty place is everything that is
/// not named: private places and pages foci could not identify.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct PlaceRow {
    pub place: String,
    pub on_ms: i64,
    pub off_ms: i64,
}

const SESSION: &str = "id, intent, day, started_at, ended_at, focused_ms, drift_ms, away_ms, mean_d, quality, blocks, trace, summary, mood";

fn session(r: &Row) -> rusqlite::Result<SessionRow> {
    Ok(SessionRow {
        id: r.get(0)?,
        intent: r.get(1)?,
        day: r.get(2)?,
        started_at: r.get(3)?,
        ended_at: r.get(4)?,
        focused_ms: r.get(5)?,
        drift_ms: r.get(6)?,
        away_ms: r.get(7)?,
        mean_d: r.get(8)?,
        quality: r.get(9)?,
        blocks: r.get(10)?,
        trace: r.get(11)?,
        summary: r.get(12)?,
        mood: r.get(13)?,
    })
}

impl Store {
    pub fn insert_session(&self, s: &SessionRow) -> Result<i64> {
        self.conn.execute(
            "INSERT INTO sessions(intent, day, started_at, ended_at, focused_ms, drift_ms, away_ms, mean_d, quality, blocks, trace, summary)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                s.intent, s.day, s.started_at, s.ended_at, s.focused_ms, s.drift_ms, s.away_ms,
                s.mean_d, s.quality, s.blocks, s.trace, s.summary
            ],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    /// Sessions of the days `from..=to`, oldest first.
    pub fn sessions_between(&self, from: &str, to: &str) -> Result<Vec<SessionRow>> {
        let mut st = self.conn.prepare(&format!(
            "SELECT {SESSION} FROM sessions WHERE day BETWEEN ?1 AND ?2 ORDER BY started_at"
        ))?;
        let rows = st.query_map([from, to], session)?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn set_session_summary(&self, id: i64, summary: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE sessions SET summary = ?2 WHERE id = ?1",
            params![id, summary],
        )?;
        Ok(())
    }

    /// How it felt, 1 to 4.
    pub fn set_mood(&self, session: i64, mood: i64) -> Result<()> {
        self.conn.execute(
            "UPDATE sessions SET mood = ?2 WHERE id = ?1",
            params![session, mood],
        )?;
        Ok(())
    }

    /// The last goals, newest first, each once.
    pub fn recent_goals(&self, n: u32) -> Result<Vec<String>> {
        let mut st = self.conn.prepare(
            "SELECT intent FROM sessions WHERE intent != '' GROUP BY lower(intent)
             ORDER BY MAX(started_at) DESC LIMIT ?1",
        )?;
        let rows = st.query_map([n], |r| r.get(0))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn lifetime_focused_ms(&self) -> Result<i64> {
        Ok(self.conn.query_row(
            "SELECT COALESCE(SUM(focused_ms), 0) FROM sessions",
            [],
            |r| r.get(0),
        )?)
    }

    // ---- daily totals ----

    /// Recompute one day's total from its sessions plus the running one's share.
    pub fn refresh_day(
        &self,
        day: &str,
        target_minutes: i64,
        live_focused_ms: i64,
        live_quality: f64,
    ) -> Result<DayRow> {
        let (ms, q, n): (i64, f64, i64) = self.conn.query_row(
            "SELECT COALESCE(SUM(focused_ms),0), COALESCE(SUM(quality),0), COUNT(*) FROM sessions WHERE day = ?1",
            [day],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let row = DayRow {
            day: day.into(),
            focused_ms: ms + live_focused_ms,
            quality: q + live_quality,
            sessions: n,
            target_minutes,
        };
        // This runs on every state read, so an unchanged day must not be written.
        self.conn.execute(
            "INSERT INTO daily_aggregates(day, focused_ms, quality, sessions, target_minutes) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(day) DO UPDATE SET focused_ms = ?2, quality = ?3, sessions = ?4, target_minutes = ?5
             WHERE focused_ms != ?2 OR quality != ?3 OR sessions != ?4 OR target_minutes != ?5",
            params![row.day, row.focused_ms, row.quality, row.sessions, row.target_minutes],
        )?;
        Ok(row)
    }

    pub fn days(&self, from: &str, to: &str) -> Result<Vec<DayRow>> {
        let mut st = self.conn.prepare("SELECT day, focused_ms, quality, sessions, target_minutes FROM daily_aggregates WHERE day BETWEEN ?1 AND ?2 ORDER BY day")?;
        let rows = st.query_map([from, to], |r| {
            Ok(DayRow {
                day: r.get(0)?,
                focused_ms: r.get(1)?,
                quality: r.get(2)?,
                sessions: r.get(3)?,
                target_minutes: r.get(4)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    // ---- time per place ----

    pub fn add_place_time(&self, day: &str, p: &PlaceRow) -> Result<()> {
        self.conn.execute(
            "INSERT INTO place_time(day, place, on_ms, off_ms) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(day, place) DO UPDATE SET on_ms = on_ms + ?3, off_ms = off_ms + ?4",
            params![day, p.place, p.on_ms, p.off_ms],
        )?;
        Ok(())
    }

    /// Time per place over the days `from..=to`, most time first.
    pub fn places_between(&self, from: &str, to: &str) -> Result<Vec<PlaceRow>> {
        let mut st = self.conn.prepare(
            "SELECT place, SUM(on_ms), SUM(off_ms) FROM place_time WHERE day BETWEEN ?1 AND ?2
             GROUP BY place ORDER BY SUM(on_ms) + SUM(off_ms) DESC, place",
        )?;
        let rows = st.query_map([from, to], |r| {
            Ok(PlaceRow {
                place: r.get(0)?,
                on_ms: r.get(1)?,
                off_ms: r.get(2)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    // ---- corrections ----

    pub fn put_correction(&self, c: &Correction, now: i64) -> Result<()> {
        self.conn.execute(
            "INSERT OR REPLACE INTO corrections(place, goal, label, at) VALUES (?1, ?2, ?3, ?4)",
            params![
                c.place,
                goal_key(&c.goal),
                serde_json::to_string(&c.label)?,
                now
            ],
        )?;
        Ok(())
    }

    pub fn delete_correction(&self, place: &str, goal: Option<&str>) -> Result<()> {
        self.conn.execute(
            "DELETE FROM corrections WHERE place = ?1 AND goal = ?2",
            params![place, goal_key(&goal)],
        )?;
        Ok(())
    }

    /// Oldest first.
    pub fn corrections(&self) -> Result<Vec<Correction>> {
        let mut st = self
            .conn
            .prepare("SELECT place, goal, label FROM corrections ORDER BY at, place, goal")?;
        let rows = st.query_map([], |r| {
            let row: (String, String, String) = (r.get(0)?, r.get(1)?, r.get(2)?);
            Ok(row)
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (place, goal, label) = row?;
            let label: Observed = serde_json::from_str(&label)?;
            let goal = (goal != EVERY_GOAL).then_some(goal);
            out.push(Correction { place, goal, label });
        }
        Ok(out)
    }
}

/// How the table spells "for every goal". A goal is free text, so an empty one is
/// a goal of its own.
const EVERY_GOAL: &str = "*";

fn goal_key<S: AsRef<str>>(goal: &Option<S>) -> &str {
    goal.as_ref().map_or(EVERY_GOAL, AsRef::as_ref)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> Store {
        Store::in_memory().unwrap_or_else(|e| panic!("{e}"))
    }

    #[test]
    fn sessions_round_trip_and_goals_come_back_newest_first() -> Result<()> {
        let s = store();
        let mut row = SessionRow {
            intent: "write".into(),
            day: "2026-12-10".into(),
            started_at: 5,
            ended_at: 9,
            focused_ms: 600_000,
            drift_ms: 60_000,
            away_ms: 30_000,
            mean_d: 0.1,
            quality: 9.0,
            blocks: 1,
            trace: "0012a".into(),
            ..SessionRow::default()
        };
        row.id = s.insert_session(&row)?;
        s.set_mood(row.id, 3)?;
        s.set_session_summary(row.id, "went well")?;
        row.mood = Some(3);
        row.summary = Some("went well".into());
        assert_eq!(
            s.sessions_between("2026-12-10", "2026-12-10")?,
            vec![row.clone()]
        );
        for (at, intent) in [(6, "code"), (7, "Write"), (8, "")] {
            s.insert_session(&SessionRow {
                intent: intent.into(),
                started_at: at,
                ..row.clone()
            })?;
        }
        assert_eq!(s.recent_goals(3)?.len(), 2);
        assert_eq!(s.recent_goals(1)?[0].to_lowercase(), "write");
        Ok(())
    }

    #[test]
    fn a_day_sums_its_sessions_and_the_running_one() -> Result<()> {
        let s = store();
        let row = |q: f64| SessionRow {
            day: "2026-12-10".into(),
            focused_ms: 600_000,
            quality: q,
            ..SessionRow::default()
        };
        s.insert_session(&row(9.0))?;
        s.insert_session(&row(5.0))?;
        let d = s.refresh_day("2026-12-10", 180, 60_000, 1.0)?;
        assert_eq!((d.focused_ms, d.sessions), (1_260_000, 2));
        assert!((d.quality - 15.0).abs() < 1e-9);
        assert_eq!(s.days("2026-12-01", "2026-12-31")?.len(), 1);
        Ok(())
    }

    #[test]
    fn an_unchanged_day_is_not_written_again() -> Result<()> {
        let s = store();
        let writes = || -> Result<i64> {
            Ok(s.conn
                .query_row("SELECT total_changes()", [], |r| r.get(0))?)
        };
        s.refresh_day("2026-12-13", 120, 1_000, 0.0)?;
        let after_first = writes()?;
        s.refresh_day("2026-12-13", 120, 1_000, 0.0)?;
        assert_eq!(writes()?, after_first);
        s.refresh_day("2026-12-13", 120, 2_000, 0.0)?;
        assert_eq!(writes()?, after_first + 1);
        Ok(())
    }

    #[test]
    fn time_per_place_adds_up_over_days() -> Result<()> {
        let s = store();
        let add = |day: &str, place: &str, on_ms, off_ms| {
            let place = place.into();
            s.add_place_time(
                day,
                &PlaceRow {
                    place,
                    on_ms,
                    off_ms,
                },
            )
        };
        add("2026-12-10", "code", 100, 0)?;
        add("2026-12-10", "code", 50, 0)?;
        add("2026-12-11", "youtube.com", 10, 200)?;
        add("2026-12-12", "code", 1, 0)?;
        let week = s.places_between("2026-12-10", "2026-12-11")?;
        let got: Vec<_> = week
            .iter()
            .map(|p| (p.place.as_str(), p.on_ms, p.off_ms))
            .collect();
        assert_eq!(got, [("youtube.com", 10, 200), ("code", 150, 0)]);
        Ok(())
    }

    #[test]
    fn a_correction_is_kept_per_place_and_goal() -> Result<()> {
        let s = store();
        let c = |goal: Option<&str>, label| Correction {
            place: "youtube.com".into(),
            goal: goal.map(Into::into),
            label,
        };
        s.put_correction(&c(None, Observed::OffTask), 1)?;
        s.put_correction(&c(Some("biology"), Observed::OffTask), 2)?;
        s.put_correction(&c(Some("biology"), Observed::OnTask), 3)?;
        s.put_correction(&c(Some(""), Observed::OnTask), 4)?;
        assert_eq!(
            s.corrections()?,
            [
                c(None, Observed::OffTask),
                c(Some("biology"), Observed::OnTask),
                c(Some(""), Observed::OnTask)
            ]
        );
        s.delete_correction("youtube.com", Some("biology"))?;
        s.delete_correction("youtube.com", None)?;
        assert_eq!(s.corrections()?, [c(Some(""), Observed::OnTask)]);
        Ok(())
    }
}
