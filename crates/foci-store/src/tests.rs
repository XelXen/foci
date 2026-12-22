use super::*;

#[test]
fn migrations_go_up_and_down_cleanly() -> Result<()> {
    let mut s = Store::in_memory()?;
    assert_eq!(s.version()?, MIGRATIONS.len());
    s.migrate_to(0)?;
    let tables: i64 = s.conn().query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'",
        [],
        |r| r.get(0),
    )?;
    assert_eq!(tables, 0);
    s.migrate_to(MIGRATIONS.len())?;
    s.migrate_to(1)?;
    s.migrate_to(MIGRATIONS.len())?;
    assert_eq!(s.version()?, MIGRATIONS.len());
    Ok(())
}

#[test]
fn settings_round_trip() -> Result<()> {
    let s = Store::in_memory()?;
    assert_eq!(s.get::<u32>("daily_target")?, None);
    s.set("daily_target", &180u32)?;
    s.set("daily_target", &240u32)?;
    assert_eq!(s.get::<u32>("daily_target")?, Some(240));
    Ok(())
}

#[test]
fn wallet_and_export_and_delete() -> Result<()> {
    let mut s = Store::in_memory()?;
    assert_eq!(s.add_balance("dew", 30)?, 30);
    assert_eq!(s.add_balance("dew", -10)?, 20);
    s.park("check flight prices", 5)?;
    let json = s.export_json()?;
    assert_eq!(json["parking_lot"][0]["text"], "check flight prices");
    assert!(json["corrections"].is_array() && json["creatures"].is_array());
    s.delete_all()?;
    assert_eq!(s.balance("dew")?, 0);
    assert!(s.thoughts()?.is_empty());
    Ok(())
}

#[test]
fn refuses_foreign_databases() {
    let dir = std::env::temp_dir().join(format!("foci-store-foreign-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap_or_else(|e| panic!("{e}"));
    let path = dir.join("other.db");
    {
        let c = rusqlite::Connection::open(&path).unwrap_or_else(|e| panic!("{e}"));
        c.execute_batch("CREATE TABLE x(a); PRAGMA user_version = 4;")
            .unwrap_or_else(|e| panic!("{e}"));
    }
    assert!(matches!(Store::open(&path), Err(StoreError::Foreign)));
    let newer = dir.join("newer.db");
    {
        let c = rusqlite::Connection::open(&newer).unwrap_or_else(|e| panic!("{e}"));
        c.execute_batch(&format!(
            "PRAGMA application_id = {APPLICATION_ID}; PRAGMA user_version = 99;"
        ))
        .unwrap_or_else(|e| panic!("{e}"));
    }
    assert!(matches!(Store::open(&newer), Err(StoreError::Newer(99))));
    let ours = dir.join("ours.db");
    drop(Store::open(&ours).unwrap_or_else(|e| panic!("{e}")));
    assert!(
        Store::open(&ours).is_ok(),
        "reopening our own database works"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn old_rules_become_corrections_for_every_goal() -> Result<()> {
    use foci_core::{Correction, Observed};
    let mut s = Store::in_memory()?;
    s.migrate_to(5)?;
    s.conn().execute_batch(
        r#"INSERT INTO rules VALUES ('chrome.exe|youtube.com', '"offTask"', 1);
           INSERT INTO rules VALUES ('msedge.exe|youtube.com', '"onTask"', 2);
           INSERT INTO rules VALUES ('steam.exe', '"offTask"', 3);
           INSERT INTO rules VALUES ('slack.exe', '"neutral"', 4);
           INSERT INTO sessions(intent, day, started_at, ended_at, focused_ms, mean_d, quality, blocks)
             VALUES ('x', '2026-12-10', 1, 2, 60000, 0.0, 1.0, 0);"#,
    )?;
    s.migrate_to(MIGRATIONS.len())?;
    let always = |place: &str, label| Correction {
        place: place.into(),
        goal: None,
        label,
    };
    assert_eq!(
        s.corrections()?,
        [
            always("youtube.com", Observed::OnTask),
            always("steam", Observed::OffTask),
            always("slack", Observed::Neutral)
        ]
    );
    let old = &s.sessions_between("2026-12-10", "2026-12-10")?[0];
    assert_eq!((old.drift_ms, old.trace.as_str()), (0, ""));
    s.migrate_to(5)?;
    let n: i64 = s
        .conn()
        .query_row("SELECT COUNT(*) FROM rules", [], |r| r.get(0))?;
    assert_eq!(n, 3);
    Ok(())
}
