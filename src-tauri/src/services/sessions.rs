use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

use crate::core::garden;
use crate::core::session::{Session, SessionMode, SessionStatus};
use crate::core::{CoreError, Result};
use crate::services::{garden as garden_service, settings, stats};

const COLUMNS: &str = "id, task_id, intention, success_criteria, mode, status, started_at_ms, planned_duration_s, planned_end_at_ms, paused_at_ms, total_paused_ms, ended_at_ms, elapsed_s, credited_s, created_at_ms";

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Session> {
    let mode: String = row.get("mode")?;
    let status: String = row.get("status")?;
    Ok(Session {
        id: row.get("id")?,
        task_id: row.get("task_id")?,
        intention: row.get("intention")?,
        success_criteria: row.get("success_criteria")?,
        mode: SessionMode::parse(&mode).unwrap_or(SessionMode::Countdown),
        status: SessionStatus::parse(&status).unwrap_or(SessionStatus::Running),
        started_at_ms: row.get("started_at_ms")?,
        planned_duration_s: row.get("planned_duration_s")?,
        planned_end_at_ms: row.get("planned_end_at_ms")?,
        paused_at_ms: row.get("paused_at_ms")?,
        total_paused_ms: row.get("total_paused_ms")?,
        ended_at_ms: row.get("ended_at_ms")?,
        elapsed_s: row.get("elapsed_s")?,
        credited_s: row.get("credited_s")?,
        created_at_ms: row.get("created_at_ms")?,
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FinishOutcome {
    pub session: Session,
    pub credited_seconds: i64,
    pub points_awarded: i64,
    pub points_capped: bool,
    /// `true` when closing was triggered by recovery rather than the user
    /// pressing finish.
    pub recovered: bool,
}

pub fn active(conn: &Connection) -> Result<Option<Session>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM focus_sessions WHERE status IN ('running','paused') ORDER BY started_at_ms DESC LIMIT 1"
    );
    Ok(conn.query_row(&sql, [], map_row).optional()?)
}

fn require_active(conn: &Connection) -> Result<Session> {
    active(conn)?.ok_or_else(|| CoreError::Conflict("No focus session is running.".into()))
}

pub fn start(
    conn: &Connection,
    mode: SessionMode,
    minutes: Option<i64>,
    intention: Option<&str>,
    task_id: Option<String>,
    now_ms: i64,
) -> Result<Session> {
    if let Some(existing) = active(conn)? {
        return Err(CoreError::Conflict(format!(
            "A session is already running ({}).",
            existing.id
        )));
    }
    if let Some(task_id) = task_id.as_deref() {
        crate::services::tasks::get(conn, task_id)?;
    }
    let duration = Session::duration_or_default(mode, minutes)?;
    let session = Session::new(mode, duration, intention, task_id, now_ms)?;
    conn.execute(
        "INSERT INTO focus_sessions (id, task_id, intention, success_criteria, mode, status, started_at_ms, planned_duration_s, planned_end_at_ms, paused_at_ms, total_paused_ms, ended_at_ms, elapsed_s, credited_s, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL, 0, NULL, NULL, NULL, ?10)",
        params![
            session.id,
            session.task_id,
            session.intention,
            session.success_criteria,
            session.mode.as_str(),
            session.status.as_str(),
            session.started_at_ms,
            session.planned_duration_s,
            session.planned_end_at_ms,
            session.created_at_ms,
        ],
    )?;
    log_event(conn, &session.id, "started", now_ms)?;
    Ok(session)
}

fn log_event(conn: &Connection, session_id: &str, event: &str, now_ms: i64) -> Result<()> {
    conn.execute(
        "INSERT INTO session_events (session_id, event_type, occurred_at_ms) VALUES (?1, ?2, ?3)",
        params![session_id, event, now_ms],
    )?;
    Ok(())
}

pub fn pause(conn: &Connection, now_ms: i64) -> Result<Session> {
    let mut session = require_active(conn)?;
    if session.status != SessionStatus::Running {
        return Ok(session);
    }
    session.status = SessionStatus::Paused;
    session.paused_at_ms = Some(now_ms);
    conn.execute(
        "UPDATE focus_sessions SET status = 'paused', paused_at_ms = ?2 WHERE id = ?1",
        params![session.id, now_ms],
    )?;
    log_event(conn, &session.id, "paused", now_ms)?;
    Ok(session)
}

pub fn resume(conn: &Connection, now_ms: i64) -> Result<Session> {
    let mut session = require_active(conn)?;
    if session.status == SessionStatus::Running {
        return Ok(session);
    }
    let paused_at = session.paused_at_ms.unwrap_or(now_ms);
    let paused_for = (now_ms - paused_at).max(0);
    session.status = SessionStatus::Running;
    session.total_paused_ms += paused_for;
    session.paused_at_ms = None;
    conn.execute(
        "UPDATE focus_sessions SET status = 'running', paused_at_ms = NULL, total_paused_ms = ?2 WHERE id = ?1",
        params![session.id, session.total_paused_ms],
    )?;
    log_event(conn, &session.id, "resumed", now_ms)?;
    Ok(session)
}

/// Extends a live countdown. Deliberate extension is the only way to earn more
/// than the declared duration.
pub fn extend(conn: &Connection, extra_minutes: i64, now_ms: i64) -> Result<Session> {
    if !(1..=240).contains(&extra_minutes) {
        return Err(CoreError::Validation(
            "Extensions must be between 1 and 240 minutes.".into(),
        ));
    }
    let session = require_active(conn)?;
    let Some(planned) = session.planned_duration_s else {
        return Err(CoreError::Validation(
            "Stopwatch sessions have no deadline to extend.".into(),
        ));
    };
    let planned = planned + extra_minutes * 60;
    conn.execute(
        "UPDATE focus_sessions SET planned_duration_s = ?2, planned_end_at_ms = ?3, elapsed_s = NULL WHERE id = ?1",
        params![session.id, planned, session.started_at_ms + planned * 1000 + session.total_paused_ms],
    )?;
    log_event(conn, &session.id, "extended", now_ms)?;
    require_active(conn)
}

fn close_session(
    conn: &Connection,
    session: Session,
    now_ms: i64,
    abandoned: bool,
    intention_completed: bool,
) -> Result<FinishOutcome> {
    let credited = if abandoned {
        0
    } else {
        session.credit_seconds(now_ms)
    };
    let status = if abandoned {
        SessionStatus::Abandoned
    } else {
        SessionStatus::Completed
    };
    let elapsed = session.elapsed_seconds(now_ms);

    conn.execute(
        "UPDATE focus_sessions SET status = ?2, ended_at_ms = ?3, elapsed_s = ?4, credited_s = ?5, paused_at_ms = NULL WHERE id = ?1",
        params![session.id, status.as_str(), now_ms, elapsed, credited],
    )?;
    log_event(
        conn,
        &session.id,
        if abandoned { "abandoned" } else { "completed" },
        now_ms,
    )?;

    let finished = crate::services::sessions::active(conn)?; // no longer live, keeps invariant explicit
    debug_assert!(finished.is_none());

    let mut points_awarded = 0;
    let mut points_capped = false;
    if !abandoned && credited > 0 {
        let date_key = crate::core::stats::date_key(now_ms);
        let target = settings::daily_target_seconds(conn)?;
        let already: i64 = conn
            .query_row(
                "SELECT COALESCE(points_earned, 0) FROM daily_stats WHERE date_key = ?1",
                [&date_key],
                |row| row.get(0),
            )
            .unwrap_or(0);
        let requested = garden::points_for_session(credited, intention_completed);
        let allowed = (garden::DAILY_POINT_CAP - already).max(0);
        points_awarded = requested.min(allowed);
        points_capped = requested > allowed;

        stats::record_session(
            conn,
            &date_key,
            credited,
            intention_completed,
            points_awarded,
            target,
        )?;

        if points_awarded > 0 {
            garden_service::award_points(
                conn,
                points_awarded,
                "focus session",
                Some(&session.id),
                &format!("session:{}:credit", session.id),
                now_ms,
            )?;
        }
        garden_service::refresh_after_session(conn, credited, now_ms)?;
    }

    let mut stored = session;
    stored.status = status;
    stored.ended_at_ms = Some(now_ms);
    stored.elapsed_s = Some(elapsed);
    stored.credited_s = Some(credited);
    stored.paused_at_ms = None;

    Ok(FinishOutcome {
        session: stored,
        credited_seconds: credited,
        points_awarded,
        points_capped,
        recovered: false,
    })
}

pub fn finish(conn: &Connection, intention_completed: bool, now_ms: i64) -> Result<FinishOutcome> {
    let session = require_active(conn)?;
    close_session(conn, session, now_ms, false, intention_completed)
}

pub fn abandon(conn: &Connection, now_ms: i64) -> Result<FinishOutcome> {
    let session = require_active(conn)?;
    close_session(conn, session, now_ms, true, false)
}

/// Restart / sleep recovery: a running countdown whose deadline has passed is
/// closed with the credit it earned. Idempotent in practice — the ledger's
/// unique key stops a second award if recovery runs again before the row update
/// is observed.
pub fn reconcile(conn: &Connection, now_ms: i64) -> Result<Vec<FinishOutcome>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM focus_sessions WHERE status = 'running' AND planned_end_at_ms IS NOT NULL AND planned_end_at_ms <= ?1"
    ))?;
    let overdue = stmt
        .query_map([now_ms], map_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    drop(stmt);

    let mut finished = Vec::new();
    for session in overdue {
        // Credit only up to the deadline, not the extra offline time.
        let deadline = session.planned_end_at_ms.unwrap_or(now_ms);
        let mut outcome = close_session(conn, session, deadline, false, false)?;
        outcome.recovered = true;
        finished.push(outcome);
    }
    Ok(finished)
}

pub fn history(conn: &Connection, limit: i64) -> Result<Vec<Session>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM focus_sessions WHERE status IN ('completed','abandoned') ORDER BY started_at_ms DESC LIMIT ?1"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([limit], map_row)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::open_in_memory;

    #[test]
    fn start_rejects_a_second_live_session() {
        let conn = open_in_memory().unwrap();
        start(
            &conn,
            SessionMode::Pomodoro,
            Some(25),
            Some("write"),
            None,
            0,
        )
        .unwrap();
        let err = start(&conn, SessionMode::Pomodoro, Some(25), None, None, 0).unwrap_err();
        assert!(matches!(err, CoreError::Conflict(_)));
    }

    #[test]
    fn pause_resume_and_finish_credit_elapsed_focus_only() {
        let conn = open_in_memory().unwrap();
        start(
            &conn,
            SessionMode::Countdown,
            Some(25),
            Some("write"),
            None,
            0,
        )
        .unwrap();
        pause(&conn, 600_000).unwrap(); // pause at 10 min
        resume(&conn, 1_200_000).unwrap(); // paused 10 min
        let outcome = finish(&conn, false, 1_500_000).unwrap(); // +5 min focus
        assert_eq!(outcome.credited_seconds, 900);
        assert_eq!(outcome.session.status, SessionStatus::Completed);
        assert_eq!(outcome.points_awarded, 30); // 15 min * 2
        assert!(active(&conn).unwrap().is_none());
    }

    #[test]
    fn finishing_twice_cannot_award_twice() {
        let conn = open_in_memory().unwrap();
        start(&conn, SessionMode::Countdown, Some(25), None, None, 0).unwrap();
        finish(&conn, false, 1_500_000).unwrap();
        assert!(finish(&conn, false, 1_600_000).is_err());
        let growth: i64 = conn
            .query_row(
                "SELECT growth_points FROM plant_state WHERE id = 1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(growth, 50);
    }

    #[test]
    fn abandon_does_not_credit_or_award() {
        let conn = open_in_memory().unwrap();
        start(&conn, SessionMode::Countdown, Some(25), None, None, 0).unwrap();
        let outcome = abandon(&conn, 900_000).unwrap();
        assert_eq!(outcome.credited_seconds, 0);
        assert_eq!(outcome.points_awarded, 0);
        let growth: i64 = conn
            .query_row(
                "SELECT growth_points FROM plant_state WHERE id = 1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(growth, 0);
    }

    #[test]
    fn recovery_closes_overdue_session_once_and_caps_offline_credit() {
        let conn = open_in_memory().unwrap();
        start(&conn, SessionMode::Countdown, Some(25), None, None, 0).unwrap();
        // App was closed for a week; deadline was 25 minutes in.
        let week = 7 * 24 * 3600 * 1000;
        let recovered = reconcile(&conn, week).unwrap();
        assert_eq!(recovered.len(), 1);
        assert_eq!(recovered[0].credited_seconds, 1500);
        assert!(recovered[0].recovered);

        let again = reconcile(&conn, week + 1000).unwrap();
        assert!(again.is_empty());

        let growth: i64 = conn
            .query_row(
                "SELECT growth_points FROM plant_state WHERE id = 1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(growth, 50);

        let day = crate::core::stats::date_key(1500 * 1000);
        let focused: i64 = conn
            .query_row(
                "SELECT focused_seconds FROM daily_stats WHERE date_key = ?1",
                [day],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(focused, 1500);
    }

    #[test]
    fn paused_sessions_are_not_recovered_as_finished() {
        let conn = open_in_memory().unwrap();
        start(&conn, SessionMode::Countdown, Some(1), None, None, 0).unwrap();
        pause(&conn, 10_000).unwrap();
        assert!(reconcile(&conn, 10_000_000).unwrap().is_empty());
        assert!(active(&conn).unwrap().is_some());
    }

    #[test]
    fn extension_moves_the_deadline() {
        let conn = open_in_memory().unwrap();
        start(&conn, SessionMode::Countdown, Some(25), None, None, 0).unwrap();
        let extended = extend(&conn, 5, 1000).unwrap();
        assert_eq!(extended.planned_duration_s, Some(1800));
        assert_eq!(extended.planned_end_at_ms, Some(1_800_000));
    }

    #[test]
    fn history_lists_finished_sessions() {
        let conn = open_in_memory().unwrap();
        start(&conn, SessionMode::Countdown, Some(1), None, None, 0).unwrap();
        finish(&conn, false, 60_000).unwrap();
        assert_eq!(history(&conn, 10).unwrap().len(), 1);
    }
}
