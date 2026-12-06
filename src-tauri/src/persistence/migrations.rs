use rusqlite::Connection;

use crate::core::{CoreError, Result};

pub const SCHEMA_VERSION: i64 = 1;

const V1: &str = r#"
CREATE TABLE tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','archived')),
    priority INTEGER NOT NULL DEFAULT 0,
    estimate_minutes INTEGER,
    due_at_ms INTEGER,
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL,
    completed_at_ms INTEGER,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE subtasks (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    is_complete INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE focus_sessions (
    id TEXT PRIMARY KEY,
    task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
    intention TEXT,
    success_criteria TEXT,
    mode TEXT NOT NULL CHECK (mode IN ('countdown','pomodoro','stopwatch')),
    status TEXT NOT NULL CHECK (status IN ('running','paused','completed','abandoned')),
    started_at_ms INTEGER NOT NULL,
    planned_duration_s INTEGER,
    planned_end_at_ms INTEGER,
    paused_at_ms INTEGER,
    total_paused_ms INTEGER NOT NULL DEFAULT 0,
    ended_at_ms INTEGER,
    elapsed_s INTEGER,
    credited_s INTEGER,
    created_at_ms INTEGER NOT NULL
);

CREATE INDEX idx_sessions_started ON focus_sessions (started_at_ms);
CREATE INDEX idx_sessions_status ON focus_sessions (status);

CREATE TABLE session_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES focus_sessions(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    occurred_at_ms INTEGER NOT NULL,
    metadata_json TEXT
);

CREATE TABLE reminders (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    scheduled_at_ms INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','delivered','cancelled')),
    delivered_at_ms INTEGER,
    created_at_ms INTEGER NOT NULL
);

CREATE INDEX idx_reminders_due ON reminders (status, scheduled_at_ms);

CREATE TABLE daily_stats (
    date_key TEXT PRIMARY KEY,
    focused_seconds INTEGER NOT NULL DEFAULT 0,
    sessions_completed INTEGER NOT NULL DEFAULT 0,
    intentions_completed INTEGER NOT NULL DEFAULT 0,
    points_earned INTEGER NOT NULL DEFAULT 0,
    target_seconds INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE reward_ledger (
    id TEXT PRIMARY KEY,
    entry_type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    related_session_id TEXT,
    idempotency_key TEXT NOT NULL UNIQUE,
    occurred_at_ms INTEGER NOT NULL
);

CREATE TABLE plant_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    species TEXT NOT NULL,
    growth_points INTEGER NOT NULL DEFAULT 0,
    vitality INTEGER NOT NULL DEFAULT 100,
    last_updated_at_ms INTEGER NOT NULL,
    strict_mode_enabled INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE widget_layout (
    widget_id TEXT PRIMARY KEY,
    position INTEGER NOT NULL,
    is_visible INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE session_summaries (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES focus_sessions(id) ON DELETE CASCADE,
    summary TEXT NOT NULL,
    next_step TEXT,
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL,
    user_edited INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE activity_context_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_identifier TEXT NOT NULL,
    user_label TEXT,
    rule_type TEXT NOT NULL CHECK (rule_type IN ('relevant','excluded')),
    enabled INTEGER NOT NULL DEFAULT 1
);
"#;

const SEED: &str = r#"
INSERT OR IGNORE INTO plant_state (id, species, growth_points, vitality, last_updated_at_ms, strict_mode_enabled)
VALUES (1, 'fern', 0, 100, CAST(strftime('%s','now') AS INTEGER) * 1000, 0);

INSERT OR IGNORE INTO widget_layout (widget_id, position, is_visible) VALUES
    ('now', 0, 1),
    ('tasks', 1, 1),
    ('timer', 2, 1),
    ('garden', 3, 1),
    ('progress', 4, 1),
    ('ask', 5, 1);

INSERT OR IGNORE INTO settings (key, value) VALUES
    ('edge_enabled', 'true'),
    ('edge_activation_px', '14'),
    ('edge_position', 'right'),
    ('daily_target_minutes', '90'),
    ('reduced_motion', 'system'),
    ('observation_enabled', 'false'),
    ('notifications_enabled', 'true'),
    ('sleep_behavior', 'wall_clock');
"#;

/// Re-applies default rows. Safe to run repeatedly: every insert is idempotent.
pub fn seed(conn: &Connection) -> Result<()> {
    conn.execute_batch(SEED)?;
    Ok(())
}

pub fn migrate(conn: &mut Connection) -> Result<()> {
    let version: i64 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if version > SCHEMA_VERSION {
        return Err(CoreError::Conflict(format!(
            "Database schema v{version} is newer than this build (v{SCHEMA_VERSION})."
        )));
    }
    if version < 1 {
        let tx = conn.transaction()?;
        tx.execute_batch(V1)?;
        tx.execute_batch(SEED)?;
        tx.pragma_update(None, "user_version", 1)?;
        tx.commit()?;
    }
    Ok(())
}
