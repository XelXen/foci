use std::path::Path;

use rusqlite::Connection;

use crate::core::{CoreError, Result};

pub mod migrations;

pub fn configure(conn: &Connection) -> Result<()> {
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;")?;
    Ok(())
}

/// Opens (or creates) the local database and brings the schema up to date.
pub fn open(path: &Path) -> Result<Connection> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|err| CoreError::Validation(format!("Cannot create data directory: {err}")))?;
    }
    let mut conn = Connection::open(path)?;
    conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;")?;
    configure(&conn)?;
    migrations::migrate(&mut conn)?;
    Ok(conn)
}

#[cfg(test)]
pub fn open_in_memory() -> Result<Connection> {
    let mut conn = Connection::open_in_memory()?;
    configure(&conn)?;
    migrations::migrate(&mut conn)?;
    Ok(conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::migrations::SCHEMA_VERSION;

    fn user_version(conn: &Connection) -> i64 {
        conn.pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap()
    }

    #[test]
    fn migrates_empty_database_and_is_idempotent() {
        let mut conn = Connection::open_in_memory().unwrap();
        configure(&conn).unwrap();
        migrations::migrate(&mut conn).unwrap();
        assert_eq!(user_version(&conn), SCHEMA_VERSION);

        // Running again must not throw or duplicate seed rows.
        migrations::migrate(&mut conn).unwrap();
        assert_eq!(user_version(&conn), SCHEMA_VERSION);
        let plants: i64 = conn
            .query_row("SELECT COUNT(*) FROM plant_state", [], |row| row.get(0))
            .unwrap();
        assert_eq!(plants, 1);
        let widgets: i64 = conn
            .query_row("SELECT COUNT(*) FROM widget_layout", [], |row| row.get(0))
            .unwrap();
        assert_eq!(widgets, 6);
    }

    #[test]
    fn core_tables_exist_with_foreign_keys() {
        let conn = open_in_memory().unwrap();
        for table in [
            "tasks",
            "focus_sessions",
            "session_events",
            "reminders",
            "daily_stats",
            "reward_ledger",
            "plant_state",
            "widget_layout",
            "settings",
            "session_summaries",
        ] {
            let count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
                    [table],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(count, 1, "missing table {table}");
        }
        let fk: i64 = conn
            .pragma_query_value(None, "foreign_keys", |row| row.get(0))
            .unwrap();
        assert_eq!(fk, 1);
    }
}
