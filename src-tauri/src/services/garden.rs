use rusqlite::{params, Connection};

use crate::core::garden::{self, PlantView};
use crate::core::Result;

pub fn current(conn: &Connection, now_ms: i64) -> Result<PlantView> {
    let (species, growth, vitality, last_updated, strict): (String, i64, i64, i64, i64) = conn.query_row(
        "SELECT species, growth_points, vitality, last_updated_at_ms, strict_mode_enabled FROM plant_state WHERE id = 1",
        [],
        |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        },
    )?;

    let decayed = garden::vitality_after(last_updated, now_ms, vitality);
    if decayed != vitality {
        conn.execute(
            "UPDATE plant_state SET vitality = ?1, last_updated_at_ms = ?2 WHERE id = 1",
            params![decayed, now_ms],
        )?;
    }
    Ok(PlantView::build(&species, growth, decayed, strict == 1))
}

/// Appends a ledger entry. The unique idempotency key is the guard against
/// double rewards after a crash or a double-click.
pub fn award_points(
    conn: &Connection,
    amount: i64,
    reason: &str,
    session_id: Option<&str>,
    idempotency_key: &str,
    now_ms: i64,
) -> Result<i64> {
    if amount <= 0 {
        return Ok(0);
    }
    conn.execute(
        "INSERT INTO reward_ledger (id, entry_type, amount, reason, related_session_id, idempotency_key, occurred_at_ms)
         VALUES (?1, 'session_credit', ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(idempotency_key) DO NOTHING",
        params![
            uuid::Uuid::new_v4().to_string(),
            amount,
            reason,
            session_id,
            idempotency_key,
            now_ms
        ],
    )?;
    sync_growth(conn)?;
    ledger_total(conn)
}

fn sync_growth(conn: &Connection) -> Result<()> {
    conn.execute(
        "UPDATE plant_state SET growth_points = (SELECT COALESCE(SUM(amount), 0) FROM reward_ledger) WHERE id = 1",
        [],
    )?;
    Ok(())
}

pub fn refresh_after_session(conn: &Connection, credited_s: i64, now_ms: i64) -> Result<()> {
    let vitality: i64 =
        conn.query_row("SELECT vitality FROM plant_state WHERE id = 1", [], |row| {
            row.get(0)
        })?;
    let next = garden::vitality_after_session(vitality, credited_s);
    conn.execute(
        "UPDATE plant_state SET vitality = ?1, last_updated_at_ms = ?2 WHERE id = 1",
        params![next, now_ms],
    )?;
    Ok(())
}

pub fn ledger_total(conn: &Connection) -> Result<i64> {
    Ok(conn.query_row(
        "SELECT COALESCE(SUM(amount), 0) FROM reward_ledger",
        [],
        |row| row.get(0),
    )?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::open_in_memory;

    #[test]
    fn ledger_is_idempotent_per_key() {
        let conn = open_in_memory().unwrap();
        award_points(&conn, 50, "session", None, "session:a:credit", 1).unwrap();
        award_points(&conn, 50, "session", None, "session:a:credit", 2).unwrap();
        assert_eq!(ledger_total(&conn).unwrap(), 50);
        assert_eq!(current(&conn, 1).unwrap().growth_points, 50);
    }

    #[test]
    fn growth_never_decreases_with_inactivity() {
        let conn = open_in_memory().unwrap();
        award_points(&conn, 200, "session", None, "k1", 0).unwrap();
        let seeded_at: i64 = conn
            .query_row(
                "SELECT last_updated_at_ms FROM plant_state WHERE id = 1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let year = seeded_at + 365 * 24 * 3600 * 1000;
        let view = current(&conn, year).unwrap();
        assert_eq!(view.growth_points, 200);
        assert_eq!(view.vitality, garden::VITALITY_FLOOR);
        assert!(view.dormant);
        assert_eq!(view.stage, "sprout");
    }
}
