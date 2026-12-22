use super::*;
use std::path::PathBuf;
use std::time::SystemTime;

/// A folder of its own with a database as an older foci (format 5) left it.
fn from_before(name: &str) -> Result<(PathBuf, PathBuf, PathBuf)> {
    let dir = std::env::temp_dir().join(format!("foci-kept-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir)?;
    let db = dir.join("foci-data.db");
    let mut s = Store::open(&db)?;
    s.park("written before", 1)?;
    s.migrate_to(5)?;
    let copy = dir.join("foci-data.v5.db");
    assert!(!copy.exists(), "a new database has nothing to keep");
    Ok((dir, db, copy))
}

#[test]
fn an_update_keeps_the_old_history_for_a_month() -> Result<()> {
    let (dir, db, copy) = from_before("month")?;
    let s = Store::open(&db)?;
    s.park("written after", 2)?;
    assert_eq!(s.version()?, MIGRATIONS.len());
    drop(s);

    let old = Connection::open(&copy)?;
    let ask = |q: &str| old.query_row(q, [], |r| r.get::<_, i64>(0));
    assert_eq!(
        ask("PRAGMA user_version")?,
        5,
        "the format the older foci reads"
    );
    assert_eq!(ask("PRAGMA application_id")?, APPLICATION_ID);
    assert_eq!(ask("SELECT COUNT(*) FROM parking_lot")?, 1);
    drop(old);

    drop(Store::open(&db)?);
    assert!(copy.exists(), "the next start leaves it alone");
    let file = std::fs::File::options().write(true).open(&copy)?;
    file.set_modified(SystemTime::now() - kept::FOR)?;
    drop(file);
    drop(Store::open(&db)?);
    assert!(!copy.exists(), "a month later it goes");
    std::fs::remove_dir_all(dir)?;
    Ok(())
}

#[test]
fn a_second_update_from_the_old_format_keeps_the_newer_history() -> Result<()> {
    let (dir, db, copy) = from_before("twice")?;
    std::fs::write(&copy, "left from the first time")?;
    drop(Store::open(&db)?);
    let n: i64 =
        Connection::open(&copy)?.query_row("SELECT COUNT(*) FROM parking_lot", [], |r| r.get(0))?;
    assert_eq!(n, 1);
    std::fs::remove_dir_all(dir)?;
    Ok(())
}

#[test]
fn deleting_everything_takes_the_old_history_too() -> Result<()> {
    let (dir, db, copy) = from_before("delete")?;
    let mut s = Store::open(&db)?;
    assert!(copy.exists());
    s.delete_all()?;
    assert!(!copy.exists());
    assert!(s.thoughts()?.is_empty());
    drop(s);
    std::fs::remove_dir_all(dir)?;
    Ok(())
}
