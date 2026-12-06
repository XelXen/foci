use rusqlite::{params, Connection};

use crate::core::stats::{self, ContributionDay, DailyStat, PeriodTotals};
use crate::core::Result;

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<DailyStat> {
    Ok(DailyStat {
        date_key: row.get("date_key")?,
        focused_seconds: row.get("focused_seconds")?,
        sessions_completed: row.get("sessions_completed")?,
        intentions_completed: row.get("intentions_completed")?,
        points_earned: row.get("points_earned")?,
        target_seconds: row.get("target_seconds")?,
    })
}

/// Append to the day aggregate. `target_seconds` is recorded with the day so a
/// later change of goal does not rewrite history.
pub fn record_session(
    conn: &Connection,
    date_key: &str,
    focused_seconds: i64,
    intention_completed: bool,
    points: i64,
    target_seconds: i64,
) -> Result<()> {
    conn.execute(
        "INSERT INTO daily_stats (date_key, focused_seconds, sessions_completed, intentions_completed, points_earned, target_seconds)
         VALUES (?1, ?2, 1, ?3, ?4, ?5)
         ON CONFLICT(date_key) DO UPDATE SET
             focused_seconds = focused_seconds + excluded.focused_seconds,
             sessions_completed = sessions_completed + 1,
             intentions_completed = intentions_completed + excluded.intentions_completed,
             points_earned = points_earned + excluded.points_earned,
             target_seconds = excluded.target_seconds",
        params![
            date_key,
            focused_seconds,
            i64::from(intention_completed),
            points,
            target_seconds
        ],
    )?;
    Ok(())
}

pub fn day(conn: &Connection, date_key: &str) -> Result<Option<DailyStat>> {
    let mut stmt = conn.prepare(
        "SELECT date_key, focused_seconds, sessions_completed, intentions_completed, points_earned, target_seconds FROM daily_stats WHERE date_key = ?1",
    )?;
    let mut rows = stmt.query_map([date_key], map_row)?;
    match rows.next() {
        Some(row) => Ok(Some(row?)),
        None => Ok(None),
    }
}

pub fn range(conn: &Connection, start_key: &str, end_key: &str) -> Result<Vec<DailyStat>> {
    let mut stmt = conn.prepare(
        "SELECT date_key, focused_seconds, sessions_completed, intentions_completed, points_earned, target_seconds
         FROM daily_stats WHERE date_key >= ?1 AND date_key <= ?2 ORDER BY date_key ASC",
    )?;
    let rows = stmt.query_map([start_key, end_key], map_row)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn window(
    conn: &Connection,
    today_key: &str,
    days: usize,
    default_target_seconds: i64,
) -> Result<Vec<ContributionDay>> {
    let Some(today_ms) = stats::date_key_to_ms(today_key) else {
        return Ok(Vec::new());
    };
    let start_key = stats::date_key(today_ms - (days as i64 - 1) * 24 * 60 * 60 * 1000);
    let rows = range(conn, &start_key, today_key)?;
    Ok(stats::contribution_window(
        &rows,
        today_key,
        days,
        default_target_seconds,
    ))
}

/// Day / week / month / year totals computed from the dense window so empty
/// days count toward the period length but not the active-day average.
pub fn period_totals(
    conn: &Connection,
    today_key: &str,
    period: &str,
    default_target_seconds: i64,
) -> Result<PeriodTotals> {
    let days = match period {
        "day" => 1,
        "week" => 7,
        "month" => 30,
        "year" => 365,
        other => {
            return Err(crate::core::CoreError::Validation(format!(
                "Unknown period: {other}"
            )))
        }
    };
    let window = window(conn, today_key, days, default_target_seconds)?;
    let daily: Vec<DailyStat> = window
        .into_iter()
        .map(|day| DailyStat {
            date_key: day.date_key,
            focused_seconds: day.focused_seconds,
            sessions_completed: 0,
            intentions_completed: 0,
            points_earned: 0,
            target_seconds: day.target_seconds,
        })
        .collect();
    Ok(stats::totals(&daily))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::open_in_memory;

    #[test]
    fn same_day_sessions_accumulate() {
        let conn = open_in_memory().unwrap();
        record_session(&conn, "2026-12-05", 1500, false, 50, 5400).unwrap();
        record_session(&conn, "2026-12-05", 900, true, 42, 5400).unwrap();
        let day = day(&conn, "2026-12-05").unwrap().unwrap();
        assert_eq!(day.focused_seconds, 2400);
        assert_eq!(day.sessions_completed, 2);
        assert_eq!(day.intentions_completed, 1);
        assert_eq!(day.points_earned, 92);
    }

    #[test]
    fn window_fills_missing_days() {
        let conn = open_in_memory().unwrap();
        record_session(&conn, "2026-12-05", 5400, false, 100, 5400).unwrap();
        let window = window(&conn, "2026-12-05", 14, 5400).unwrap();
        assert_eq!(window.len(), 14);
        assert_eq!(window[13].level, 4);
        assert_eq!(window[12].level, 0);
    }

    #[test]
    fn period_totals_reject_unknown_periods() {
        let conn = open_in_memory().unwrap();
        assert!(period_totals(&conn, "2026-12-05", "decade", 5400).is_err());
        let totals = period_totals(&conn, "2026-12-05", "week", 5400).unwrap();
        assert_eq!(totals.days_in_period, 7);
    }
}
