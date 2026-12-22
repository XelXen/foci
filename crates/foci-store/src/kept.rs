//! The way back. An older foci cannot read a newer format (0.4.0 crashes at start), so the
//! history stays beside the database as the older foci left it: `foci-data.v5.db`.

use crate::{MIGRATIONS, Result};
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// How long it stays.
pub const FOR: Duration = Duration::from_secs(30 * 24 * 60 * 60);

fn copy_of(db: &Path, version: i64) -> PathBuf {
    db.with_extension(format!("v{version}.db"))
}

/// Copy the database as it is, before a migration. `VACUUM INTO` also takes what is still in
/// the write-ahead log, which a copy of the file would miss.
pub fn keep(conn: &Connection, db: &Path, version: i64) -> Result<()> {
    let copy = copy_of(db, version);
    if copy.exists() {
        std::fs::remove_file(&copy)?;
    }
    let made = conn.execute("VACUUM INTO ?1", [copy.to_string_lossy()]);
    if made.is_err() {
        let _ = std::fs::remove_file(&copy); // half a copy is worse than none
    }
    made?;
    Ok(())
}

/// Remove the copies that are at least `age` old.
pub fn remove(db: &Path, age: Duration) -> std::io::Result<()> {
    for copy in (1..MIGRATIONS.len() as i64).map(|v| copy_of(db, v)) {
        let Ok(made) = std::fs::metadata(&copy).and_then(|m| m.modified()) else {
            continue; // there is none
        };
        if made.elapsed().unwrap_or_default() >= age {
            std::fs::remove_file(&copy)?;
        }
    }
    Ok(())
}
