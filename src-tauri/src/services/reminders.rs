use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::core::task::validate_title;
use crate::core::{CoreError, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    pub id: String,
    pub title: String,
    pub scheduled_at_ms: i64,
    pub status: String,
    pub delivered_at_ms: Option<i64>,
    pub created_at_ms: i64,
}

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Reminder> {
    Ok(Reminder {
        id: row.get("id")?,
        title: row.get("title")?,
        scheduled_at_ms: row.get("scheduled_at_ms")?,
        status: row.get("status")?,
        delivered_at_ms: row.get("delivered_at_ms")?,
        created_at_ms: row.get("created_at_ms")?,
    })
}

const COLUMNS: &str = "id, title, scheduled_at_ms, status, delivered_at_ms, created_at_ms";

pub fn create(conn: &Connection, title: &str, at_ms: i64, now_ms: i64) -> Result<Reminder> {
    let title = validate_title(title)?;
    if at_ms < now_ms - 60_000 {
        return Err(CoreError::Validation(
            "That time is in the past. Pick a future time.".into(),
        ));
    }
    let reminder = Reminder {
        id: uuid::Uuid::new_v4().to_string(),
        title,
        scheduled_at_ms: at_ms,
        status: "scheduled".into(),
        delivered_at_ms: None,
        created_at_ms: now_ms,
    };
    conn.execute(
        "INSERT INTO reminders (id, title, scheduled_at_ms, status, delivered_at_ms, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, NULL, ?5)",
        params![
            reminder.id,
            reminder.title,
            reminder.scheduled_at_ms,
            reminder.status,
            reminder.created_at_ms
        ],
    )?;
    Ok(reminder)
}

pub fn scheduled(conn: &Connection, now_ms: i64, limit: i64) -> Result<Vec<Reminder>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM reminders WHERE status = 'scheduled' AND scheduled_at_ms > ?1 ORDER BY scheduled_at_ms ASC LIMIT ?2"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![now_ms, limit], map_row)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn due(conn: &Connection, now_ms: i64) -> Result<Vec<Reminder>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM reminders WHERE status = 'scheduled' AND scheduled_at_ms <= ?1 ORDER BY scheduled_at_ms ASC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([now_ms], map_row)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

/// Returns true only for the call that actually claimed the reminder, so a
/// restart or a duplicate tick cannot deliver it twice.
pub fn mark_delivered(conn: &Connection, id: &str, now_ms: i64) -> Result<bool> {
    let changed = conn.execute(
        "UPDATE reminders SET status = 'delivered', delivered_at_ms = ?2 WHERE id = ?1 AND status = 'scheduled'",
        params![id, now_ms],
    )?;
    Ok(changed == 1)
}

pub fn cancel(conn: &Connection, id: &str) -> Result<()> {
    let changed = conn.execute(
        "UPDATE reminders SET status = 'cancelled' WHERE id = ?1 AND status = 'scheduled'",
        [id],
    )?;
    if changed == 0 {
        return Err(CoreError::NotFound(format!("scheduled reminder {id}")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::open_in_memory;

    #[test]
    fn due_reminders_deliver_once() {
        let conn = open_in_memory().unwrap();
        let reminder = create(&conn, "stand up", 5_000, 0).unwrap();
        assert!(due(&conn, 1_000).unwrap().is_empty());
        assert_eq!(due(&conn, 6_000).unwrap().len(), 1);

        assert!(mark_delivered(&conn, &reminder.id, 6_000).unwrap());
        assert!(!mark_delivered(&conn, &reminder.id, 6_001).unwrap());
        assert!(due(&conn, 7_000).unwrap().is_empty());
    }

    #[test]
    fn past_times_and_blank_titles_are_rejected() {
        let conn = open_in_memory().unwrap();
        assert!(create(&conn, "late", 0, 10 * 60 * 1000).is_err());
        assert!(create(&conn, "  ", 60_000, 0).is_err());
    }

    #[test]
    fn cancelled_reminders_never_fire() {
        let conn = open_in_memory().unwrap();
        let reminder = create(&conn, "stretch", 5_000, 0).unwrap();
        cancel(&conn, &reminder.id).unwrap();
        assert!(due(&conn, 9_000).unwrap().is_empty());
        assert!(cancel(&conn, &reminder.id).is_err());
    }
}
