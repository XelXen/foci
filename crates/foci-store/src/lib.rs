//! foci-store: the local SQLite database (WAL) in the app-data folder.
//! Plain functions over a connection; no ORM. Times are unix ms; days are
//! local `YYYY-MM-DD` strings computed by the host.

mod chronicle;
mod kept;
mod migrations;
mod reef;
mod sessions;

pub use chronicle::{CensusRow, ChronicleRow};
pub use reef::{CreatureRow, TaskRow};
pub use sessions::{DayRow, PlaceRow, SessionRow};

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::path::Path;

pub use migrations::MIGRATIONS;

/// `PRAGMA application_id` stamped on our databases ("foci" in ASCII).
pub const APPLICATION_ID: i64 = 0x666f_6369;

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("sqlite: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("json: {0}")]
    Json(#[from] serde_json::Error),
    #[error("file: {0}")]
    File(#[from] std::io::Error),
    #[error("not a foci database (another app or an older foci wrote it)")]
    Foreign,
    #[error("written by a newer foci (format {0})")]
    Newer(i64),
}

pub type Result<T> = std::result::Result<T, StoreError>;

pub struct Store {
    conn: Connection,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Thought {
    pub id: i64,
    pub text: String,
    pub created_at: i64,
    pub bucket: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AlarmRow {
    pub id: i64,
    pub at: i64,
    pub label: String,
    pub fired: bool,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        let app_id: i64 = conn.query_row("PRAGMA application_id", [], |r| r.get(0))?;
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if app_id != APPLICATION_ID && (app_id != 0 || version != 0) {
            return Err(StoreError::Foreign);
        }
        if version > MIGRATIONS.len() as i64 {
            return Err(StoreError::Newer(version));
        }
        conn.pragma_update(None, "application_id", APPLICATION_ID)?;
        if version == MIGRATIONS.len() as i64 {
            let _ = kept::remove(path, kept::FOR); // it can wait for the next start
        } else if version > 0 {
            // Without a copy there is no way back, but nothing is lost: carry on.
            let _ = kept::keep(&conn, path, version);
        }
        let mut s = Self { conn };
        s.migrate_to(MIGRATIONS.len())?;
        Ok(s)
    }

    pub fn in_memory() -> Result<Self> {
        let mut s = Self {
            conn: Connection::open_in_memory()?,
        };
        s.migrate_to(MIGRATIONS.len())?;
        Ok(s)
    }

    pub fn version(&self) -> Result<usize> {
        Ok(self
            .conn
            .query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? as usize)
    }

    /// Migrate up or down to `target` (each step in its own transaction).
    pub fn migrate_to(&mut self, target: usize) -> Result<()> {
        let mut v = self.version()?;
        while v != target {
            let tx = self.conn.transaction()?;
            if v < target {
                tx.execute_batch(MIGRATIONS[v].up)?;
                v += 1;
            } else {
                tx.execute_batch(MIGRATIONS[v - 1].down)?;
                v -= 1;
            }
            tx.pragma_update(None, "user_version", v as i64)?;
            tx.commit()?;
        }
        Ok(())
    }

    // ---- settings (JSON values) ----
    pub fn get<T: DeserializeOwned>(&self, key: &str) -> Result<Option<T>> {
        let raw: Option<String> = self
            .conn
            .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| {
                r.get(0)
            })
            .optional()?;
        Ok(match raw {
            Some(s) => Some(serde_json::from_str(&s)?),
            None => None,
        })
    }

    pub fn set<T: Serialize>(&self, key: &str, value: &T) -> Result<()> {
        let json = serde_json::to_string(value)?;
        self.conn.execute("INSERT INTO settings(key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2", params![key, json])?;
        Ok(())
    }

    // ---- parking lot ----
    pub fn park(&self, text: &str, now: i64) -> Result<i64> {
        self.conn.execute(
            "INSERT INTO parking_lot(text, created_at) VALUES (?1, ?2)",
            params![text, now],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn thoughts(&self) -> Result<Vec<Thought>> {
        let mut st = self.conn.prepare("SELECT id, text, created_at, bucket FROM parking_lot WHERE bucket IS NULL OR bucket != 'discard' ORDER BY created_at DESC")?;
        let rows = st.query_map([], |r| {
            Ok(Thought {
                id: r.get(0)?,
                text: r.get(1)?,
                created_at: r.get(2)?,
                bucket: r.get(3)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn delete_thought(&self, id: i64) -> Result<()> {
        self.conn
            .execute("DELETE FROM parking_lot WHERE id = ?1", [id])?;
        Ok(())
    }

    // ---- alarms ----
    pub fn add_alarm(&self, at: i64, label: &str) -> Result<i64> {
        self.conn.execute(
            "INSERT INTO alarms(at, label) VALUES (?1, ?2)",
            params![at, label],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn pending_alarms(&self) -> Result<Vec<AlarmRow>> {
        let mut st = self
            .conn
            .prepare("SELECT id, at, label, fired FROM alarms WHERE fired = 0 ORDER BY at")?;
        let rows = st.query_map([], |r| {
            Ok(AlarmRow {
                id: r.get(0)?,
                at: r.get(1)?,
                label: r.get(2)?,
                fired: r.get::<_, i64>(3)? != 0,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn mark_alarm_fired(&self, id: i64) -> Result<()> {
        self.conn
            .execute("UPDATE alarms SET fired = 1 WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn delete_alarm(&self, id: i64) -> Result<()> {
        self.conn
            .execute("DELETE FROM alarms WHERE id = ?1", [id])?;
        Ok(())
    }

    // ---- wallet / inventory ----
    pub fn balance(&self, currency: &str) -> Result<i64> {
        Ok(self
            .conn
            .query_row(
                "SELECT amount FROM wallet WHERE currency = ?1",
                [currency],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(0))
    }

    pub fn add_balance(&self, currency: &str, delta: i64) -> Result<i64> {
        self.conn.execute(
            "INSERT INTO wallet(currency, amount) VALUES (?1, ?2) ON CONFLICT(currency) DO UPDATE SET amount = amount + ?2",
            params![currency, delta],
        )?;
        self.balance(currency)
    }

    pub fn own(&self, item: &str, now: i64) -> Result<()> {
        self.conn.execute(
            "INSERT OR IGNORE INTO inventory(item, acquired_at) VALUES (?1, ?2)",
            params![item, now],
        )?;
        Ok(())
    }

    pub fn inventory(&self) -> Result<Vec<(String, bool)>> {
        let mut st = self
            .conn
            .prepare("SELECT item, equipped FROM inventory ORDER BY acquired_at")?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get::<_, i64>(1)? != 0)))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn equip(&self, item: &str, on: bool) -> Result<()> {
        self.conn.execute(
            "UPDATE inventory SET equipped = ?2 WHERE item = ?1",
            params![item, i64::from(on)],
        )?;
        Ok(())
    }

    // ---- export / delete ----

    /// Every table there is, so that a new one cannot be forgotten.
    fn tables(&self) -> Result<Vec<String>> {
        let mut st = self.conn.prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )?;
        let rows = st.query_map([], |r| r.get(0))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Everything as JSON.
    pub fn export_json(&self) -> Result<serde_json::Value> {
        let mut out = serde_json::Map::new();
        for table in self.tables()? {
            let mut st = self.conn.prepare(&format!("SELECT * FROM {table}"))?;
            let cols: Vec<String> = st.column_names().iter().map(|c| c.to_string()).collect();
            let rows = st.query_map([], |r| {
                let mut obj = serde_json::Map::new();
                for (i, c) in cols.iter().enumerate() {
                    let v = match r.get_ref(i)? {
                        rusqlite::types::ValueRef::Null => serde_json::Value::Null,
                        rusqlite::types::ValueRef::Integer(n) => n.into(),
                        rusqlite::types::ValueRef::Real(f) => f.into(),
                        rusqlite::types::ValueRef::Text(t) => {
                            String::from_utf8_lossy(t).into_owned().into()
                        }
                        rusqlite::types::ValueRef::Blob(_) => serde_json::Value::Null,
                    };
                    obj.insert(c.clone(), v);
                }
                Ok(serde_json::Value::Object(obj))
            })?;
            out.insert(
                table,
                serde_json::Value::Array(rows.collect::<std::result::Result<_, _>>()?),
            );
        }
        Ok(serde_json::Value::Object(out))
    }

    /// Delete all user data: a copy from before an update, then everything in one
    /// transaction, keeping the schema.
    pub fn delete_all(&mut self) -> Result<()> {
        if let Some(db) = self.conn.path() {
            kept::remove(Path::new(db), std::time::Duration::ZERO)?;
        }
        let tables = self.tables()?;
        let tx = self.conn.transaction()?;
        for table in tables {
            tx.execute(&format!("DELETE FROM {table}"), [])?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn conn(&self) -> &Connection {
        &self.conn
    }
}

#[cfg(test)]
mod kept_tests;
#[cfg(test)]
mod tests;
