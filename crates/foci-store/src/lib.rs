//! foci-store: the local SQLite database (WAL) in the app-data folder.
//! Plain functions over a connection; no ORM. Times are unix ms; days are
//! local `YYYY-MM-DD` strings computed by the host.

mod chronicle;
mod migrations;
mod reef;

pub use chronicle::{CensusRow, ChronicleRow};
pub use reef::{CreatureRow, TaskRow};

use foci_core::Observed;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::path::Path;

pub use migrations::MIGRATIONS;

/// `PRAGMA application_id` stamped on our databases ("foci" in ASCII).
/// A tree in the Forest.
#[derive(Debug, Clone, PartialEq)]
pub struct ForestRow {
    pub seed: u64,
    pub planted_day: String,
    pub died_day: String,
    pub lifetime_hours: f64,
    pub stage: String,
}

pub const APPLICATION_ID: i64 = 0x666f_6369;

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("sqlite: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("json: {0}")]
    Json(#[from] serde_json::Error),
    #[error("not a foci database (another app or an older foci wrote it)")]
    Foreign,
}

pub type Result<T> = std::result::Result<T, StoreError>;

pub struct Store {
    conn: Connection,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionRow {
    pub id: i64,
    pub intent: String,
    pub day: String,
    pub started_at: i64,
    pub ended_at: i64,
    pub focused_ms: i64,
    pub mean_d: f64,
    pub quality: f64,
    pub blocks: i64,
    pub summary: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DayRow {
    pub day: String,
    pub focused_ms: i64,
    pub quality: f64,
    pub sessions: i64,
    pub target_minutes: i64,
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
        conn.pragma_update(None, "application_id", APPLICATION_ID)?;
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

    // ---- rules ----
    pub fn put_rule(&self, scope: &str, label: Observed, now: i64) -> Result<()> {
        let label = serde_json::to_string(&label)?;
        self.conn.execute(
            "INSERT OR REPLACE INTO rules(scope, label, created_at) VALUES (?1, ?2, ?3)",
            params![scope, label, now],
        )?;
        Ok(())
    }

    pub fn rules(&self) -> Result<Vec<(String, Observed)>> {
        let mut st = self
            .conn
            .prepare("SELECT scope, label FROM rules ORDER BY scope")?;
        let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        let mut out = Vec::new();
        for row in rows {
            let (scope, label) = row?;
            out.push((scope, serde_json::from_str(&label)?));
        }
        Ok(out)
    }

    // ---- sessions & aggregates ----
    pub fn insert_session(&self, s: &SessionRow) -> Result<i64> {
        self.conn.execute(
            "INSERT INTO sessions(intent, day, started_at, ended_at, focused_ms, mean_d, quality, blocks, summary)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![s.intent, s.day, s.started_at, s.ended_at, s.focused_ms, s.mean_d, s.quality, s.blocks, s.summary],
        )?;
        let id = self.conn.last_insert_rowid();
        Ok(id)
    }

    pub fn set_session_summary(&self, id: i64, summary: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE sessions SET summary = ?2 WHERE id = ?1",
            params![id, summary],
        )?;
        Ok(())
    }

    pub fn sessions_on(&self, day: &str) -> Result<Vec<SessionRow>> {
        let mut st = self.conn.prepare(
            "SELECT id, intent, day, started_at, ended_at, focused_ms, mean_d, quality, blocks, summary
             FROM sessions WHERE day = ?1 ORDER BY started_at",
        )?;
        let rows = st.query_map([day], |r| {
            Ok(SessionRow {
                id: r.get(0)?,
                intent: r.get(1)?,
                day: r.get(2)?,
                started_at: r.get(3)?,
                ended_at: r.get(4)?,
                focused_ms: r.get(5)?,
                mean_d: r.get(6)?,
                quality: r.get(7)?,
                blocks: r.get(8)?,
                summary: r.get(9)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn last_intent(&self) -> Result<Option<String>> {
        Ok(self
            .conn
            .query_row(
                "SELECT intent FROM sessions WHERE intent != '' ORDER BY started_at DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// Recompute one day's aggregate from its sessions plus any live minutes.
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

    /// Downsampled drift (one sample per 10 s is the caller's job).
    pub fn add_drift_sample(&self, at: i64, d: f64) -> Result<()> {
        self.conn.execute(
            "INSERT OR REPLACE INTO drift_samples(at, d) VALUES (?1, ?2)",
            params![at, d],
        )?;
        Ok(())
    }

    pub fn prune_drift_before(&self, at: i64) -> Result<usize> {
        Ok(self
            .conn
            .execute("DELETE FROM drift_samples WHERE at < ?1", [at])?)
    }

    pub fn drift_between(&self, from: i64, to: i64) -> Result<Vec<(i64, f64)>> {
        let mut st = self
            .conn
            .prepare("SELECT at, d FROM drift_samples WHERE at BETWEEN ?1 AND ?2 ORDER BY at")?;
        let rows = st.query_map([from, to], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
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

    // ---- tree / forest ----
    /// (seed, planted_day, revived count).
    pub fn tree_state(&self) -> Result<Option<(u64, String, u32)>> {
        Ok(self
            .conn
            .query_row(
                "SELECT seed, planted_day, revived FROM tree_state WHERE id = 1",
                [],
                |r| {
                    let revived: String = r.get(2)?;
                    Ok((
                        r.get::<_, i64>(0)? as u64,
                        r.get(1)?,
                        revived.trim().parse::<u32>().unwrap_or(0),
                    ))
                },
            )
            .optional()?)
    }

    pub fn plant(&self, seed: u64, day: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO tree_state(id, seed, planted_day, revived) VALUES (1, ?1, ?2, '0')
             ON CONFLICT(id) DO UPDATE SET seed = ?1, planted_day = ?2, revived = '0'",
            params![seed as i64, day],
        )?;
        Ok(())
    }

    pub fn set_revived(&self, n: u32) -> Result<()> {
        self.conn.execute(
            "UPDATE tree_state SET revived = ?1 WHERE id = 1",
            [n.to_string()],
        )?;
        Ok(())
    }

    pub fn bury(
        &self,
        seed: u64,
        planted_day: &str,
        died_day: &str,
        lifetime_hours: f64,
        stage: &str,
    ) -> Result<()> {
        self.conn.execute(
            "INSERT INTO forest(seed, planted_day, died_day, lifetime_hours, stage) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![seed as i64, planted_day, died_day, lifetime_hours, stage],
        )?;
        Ok(())
    }

    /// Past trees, newest first.
    pub fn forest(&self) -> Result<Vec<ForestRow>> {
        let mut st = self.conn.prepare("SELECT seed, planted_day, died_day, lifetime_hours, stage FROM forest ORDER BY id DESC")?;
        let rows = st.query_map([], |r| {
            Ok(ForestRow {
                seed: r.get::<_, i64>(0)? as u64,
                planted_day: r.get(1)?,
                died_day: r.get(2)?,
                lifetime_hours: r.get(3)?,
                stage: r.get(4)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    // ---- export / delete ----
    /// Everything as JSON (PLAN.md §1.14).
    pub fn export_json(&self) -> Result<serde_json::Value> {
        let mut out = serde_json::Map::new();
        for table in [
            "settings",
            "rules",
            "sessions",
            "daily_aggregates",
            "drift_samples",
            "parking_lot",
            "alarms",
            "wallet",
            "inventory",
            "forest",
            "tree_state",
            "creatures",
            "tasks",
            "day_counters",
            "chronicle",
            "census",
        ] {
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
                table.into(),
                serde_json::Value::Array(rows.collect::<std::result::Result<_, _>>()?),
            );
        }
        Ok(serde_json::Value::Object(out))
    }

    /// Delete all user data in one transaction, keeping the schema.
    pub fn delete_all(&mut self) -> Result<()> {
        let tx = self.conn.transaction()?;
        for table in [
            "settings",
            "rules",
            "sessions",
            "daily_aggregates",
            "drift_samples",
            "parking_lot",
            "alarms",
            "wallet",
            "inventory",
            "forest",
            "tree_state",
            "creatures",
            "tasks",
            "day_counters",
            "chronicle",
            "census",
        ] {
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
mod tests;
