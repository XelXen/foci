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
fn rules_persist_labels() -> Result<()> {
    let s = Store::in_memory()?;
    s.put_rule("chrome.exe|youtube.com", Observed::OffTask, 1)?;
    s.put_rule("chrome.exe|youtube.com", Observed::OnTask, 2)?;
    assert_eq!(
        s.rules()?,
        vec![("chrome.exe|youtube.com".to_string(), Observed::OnTask)]
    );
    Ok(())
}

#[test]
fn daily_aggregate_sums_sessions_and_live_time() -> Result<()> {
    let s = Store::in_memory()?;
    let row = |q: f64| SessionRow {
        id: 0,
        intent: "x".into(),
        day: "2026-12-10".into(),
        started_at: 0,
        ended_at: 1,
        focused_ms: 600_000,
        mean_d: 0.1,
        quality: q,
        blocks: 1,
        summary: None,
    };
    s.insert_session(&row(9.0))?;
    s.insert_session(&row(5.0))?;
    let d = s.refresh_day("2026-12-10", 180, 60_000, 1.0)?;
    assert_eq!((d.focused_ms, d.sessions), (1_260_000, 2));
    assert!((d.quality - 15.0).abs() < 1e-9);
    assert_eq!(s.days("2026-12-01", "2026-12-31")?.len(), 1);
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
    let ours = dir.join("ours.db");
    drop(Store::open(&ours).unwrap_or_else(|e| panic!("{e}")));
    assert!(
        Store::open(&ours).is_ok(),
        "reopening our own database works"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn tree_and_forest_round_trip() -> Result<()> {
    let s = Store::in_memory()?;
    assert_eq!(s.tree_state()?, None);
    s.plant(u64::MAX - 3, "2026-12-01")?;
    s.set_revived(2)?;
    assert_eq!(
        s.tree_state()?,
        Some((u64::MAX - 3, "2026-12-01".into(), 2))
    );
    s.bury(9, "2026-01-01", "2026-03-01", 120.5, "tree")?;
    assert_eq!(s.forest()?.len(), 1);
    Ok(())
}

#[test]
fn an_unchanged_day_is_not_written_again() {
    let s = Store::in_memory().unwrap_or_else(|e| panic!("{e}"));
    let writes = || -> i64 {
        s.conn()
            .query_row("SELECT total_changes()", [], |r| r.get(0))
            .unwrap_or_else(|e| panic!("{e}"))
    };
    let refresh = |ms| {
        s.refresh_day("2026-12-13", 120, ms, 0.0)
            .unwrap_or_else(|e| panic!("{e}"))
    };
    refresh(1_000);
    let after_first = writes();
    refresh(1_000);
    assert_eq!(writes(), after_first);
    refresh(2_000);
    assert_eq!(writes(), after_first + 1);
}

#[test]
fn export_holds_the_drift_readings() {
    let s = Store::in_memory().unwrap_or_else(|e| panic!("{e}"));
    s.add_drift_sample(10, 0.5)
        .unwrap_or_else(|e| panic!("{e}"));
    let out = s.export_json().unwrap_or_else(|e| panic!("{e}"));
    assert_eq!(out["drift_samples"].as_array().map(Vec::len), Some(1));
}
