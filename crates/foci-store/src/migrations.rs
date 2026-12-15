//! Versioned migrations. Each has an `up` and a `down`; `PRAGMA user_version`
//! records the applied version. Never edit a shipped migration: add a new one.

pub struct Migration {
    pub up: &'static str,
    pub down: &'static str,
}

pub const MIGRATIONS: &[Migration] = &[
    // 1: core tables
    Migration {
        up: "
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE rules (scope TEXT PRIMARY KEY, label TEXT NOT NULL, created_at INTEGER NOT NULL);
        CREATE TABLE sessions (
            id INTEGER PRIMARY KEY, intent TEXT NOT NULL, day TEXT NOT NULL,
            started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL,
            focused_ms INTEGER NOT NULL, mean_d REAL NOT NULL, quality REAL NOT NULL,
            blocks INTEGER NOT NULL, summary TEXT);
        CREATE INDEX sessions_day ON sessions(day);
        CREATE TABLE daily_aggregates (
            day TEXT PRIMARY KEY, focused_ms INTEGER NOT NULL, quality REAL NOT NULL,
            sessions INTEGER NOT NULL, target_minutes INTEGER NOT NULL);
        CREATE TABLE drift_samples (at INTEGER PRIMARY KEY, d REAL NOT NULL);
        ",
        down: "
        DROP TABLE drift_samples; DROP TABLE daily_aggregates; DROP INDEX sessions_day;
        DROP TABLE sessions; DROP TABLE rules; DROP TABLE settings;
        ",
    },
    // 2: panel widgets
    Migration {
        up: "
        CREATE TABLE parking_lot (id INTEGER PRIMARY KEY, text TEXT NOT NULL, created_at INTEGER NOT NULL, bucket TEXT);
        CREATE TABLE alarms (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, label TEXT NOT NULL, fired INTEGER NOT NULL DEFAULT 0);
        ",
        down: "DROP TABLE alarms; DROP TABLE parking_lot;",
    },
    // 3: tree, economy, forest
    Migration {
        up: "
        CREATE TABLE wallet (currency TEXT PRIMARY KEY, amount INTEGER NOT NULL);
        CREATE TABLE inventory (item TEXT PRIMARY KEY, equipped INTEGER NOT NULL DEFAULT 0, acquired_at INTEGER NOT NULL);
        CREATE TABLE forest (id INTEGER PRIMARY KEY, seed INTEGER NOT NULL, planted_day TEXT NOT NULL,
            died_day TEXT NOT NULL, lifetime_hours REAL NOT NULL, stage TEXT NOT NULL);
        CREATE TABLE tree_state (id INTEGER PRIMARY KEY CHECK (id = 1), seed INTEGER NOT NULL,
            planted_day TEXT NOT NULL, revived TEXT NOT NULL DEFAULT '[]');
        ",
        down: "DROP TABLE tree_state; DROP TABLE forest; DROP TABLE inventory; DROP TABLE wallet;",
    },
    // 4: The Deep (creatures with genomes), tasks, per-day counters, session mood (ADR 0008)
    Migration {
        up: "
        CREATE TABLE creatures (
            id INTEGER PRIMARY KEY, species TEXT NOT NULL, rarity TEXT NOT NULL,
            genome TEXT NOT NULL, generation INTEGER NOT NULL DEFAULT 0,
            parent_a INTEGER, parent_b INTEGER, founder INTEGER NOT NULL DEFAULT 1,
            born_at INTEGER NOT NULL, day TEXT NOT NULL, quality REAL NOT NULL DEFAULT 0,
            minutes REAL NOT NULL DEFAULT 0, departed_at INTEGER);
        CREATE INDEX creatures_alive ON creatures(departed_at);
        CREATE TABLE tasks (
            id INTEGER PRIMARY KEY, title TEXT NOT NULL, est_blocks INTEGER NOT NULL DEFAULT 1,
            done_blocks INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
            done_at INTEGER, ord REAL NOT NULL);
        CREATE TABLE day_counters (day TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL,
            PRIMARY KEY (day, key));
        ALTER TABLE sessions ADD COLUMN mood INTEGER;
        ",
        down: "
        ALTER TABLE sessions DROP COLUMN mood;
        DROP TABLE day_counters; DROP TABLE tasks; DROP INDEX creatures_alive; DROP TABLE creatures;
        ",
    },
    // 5: the living Deep: families, names, fates, the chronicle and a census per block (ADR 0009)
    Migration {
        up: "
        ALTER TABLE creatures ADD COLUMN family INTEGER;
        ALTER TABLE creatures ADD COLUMN name TEXT;
        ALTER TABLE creatures ADD COLUMN fate TEXT;
        CREATE TABLE chronicle (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, block INTEGER NOT NULL,
            kind TEXT NOT NULL, text TEXT NOT NULL, family INTEGER, creature INTEGER);
        CREATE INDEX chronicle_block ON chronicle(block);
        CREATE TABLE census (block INTEGER NOT NULL, at INTEGER NOT NULL, family INTEGER NOT NULL,
            n INTEGER NOT NULL, PRIMARY KEY (block, family));
        ",
        down: "
        DROP TABLE census; DROP INDEX chronicle_block; DROP TABLE chronicle;
        ALTER TABLE creatures DROP COLUMN fate; ALTER TABLE creatures DROP COLUMN name;
        ALTER TABLE creatures DROP COLUMN family;
        ",
    },
];
