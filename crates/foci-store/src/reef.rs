//! Tables for The Deep (creatures), tasks, per-day counters and session moods (migration 4);
//! families, names and fates of creatures (migration 5, see `chronicle.rs`).

use crate::{Result, SessionRow, Store};
use rusqlite::{OptionalExtension, params};

#[derive(Debug, Clone, PartialEq)]
pub struct CreatureRow {
    pub id: i64,
    pub species: String,
    pub rarity: String,
    /// JSON of `foci_core::reef::genes::Genome`.
    pub genome: String,
    pub generation: u32,
    pub parents: Option<(i64, i64)>,
    pub founder: bool,
    pub born_at: i64,
    pub day: String,
    pub quality: f64,
    pub minutes: f64,
    pub departed_at: Option<i64>,
    /// The founder this line descends from (its own id for a founder).
    pub family: Option<i64>,
    pub name: Option<String>,
    /// Why it left: crowded, eaten, starved, retired.
    pub fate: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TaskRow {
    pub id: i64,
    pub title: String,
    pub est_blocks: u32,
    pub done_blocks: u32,
    pub created_at: i64,
    pub done_at: Option<i64>,
    pub ord: f64,
}

const CREATURE_COLS: &str = "id, species, rarity, genome, generation, parent_a, parent_b, founder, born_at, day, quality, minutes, departed_at, family, name, fate";

fn creature(r: &rusqlite::Row<'_>) -> rusqlite::Result<CreatureRow> {
    let a: Option<i64> = r.get(5)?;
    let b: Option<i64> = r.get(6)?;
    Ok(CreatureRow {
        id: r.get(0)?,
        species: r.get(1)?,
        rarity: r.get(2)?,
        genome: r.get(3)?,
        generation: r.get(4)?,
        parents: a.zip(b),
        founder: r.get::<_, i64>(7)? != 0,
        born_at: r.get(8)?,
        day: r.get(9)?,
        quality: r.get(10)?,
        minutes: r.get(11)?,
        departed_at: r.get(12)?,
        family: r.get(13)?,
        name: r.get(14)?,
        fate: r.get(15)?,
    })
}

fn task(r: &rusqlite::Row<'_>) -> rusqlite::Result<TaskRow> {
    Ok(TaskRow {
        id: r.get(0)?,
        title: r.get(1)?,
        est_blocks: r.get(2)?,
        done_blocks: r.get(3)?,
        created_at: r.get(4)?,
        done_at: r.get(5)?,
        ord: r.get(6)?,
    })
}

impl Store {
    // ---- creatures ----
    pub fn add_creature(&self, c: &CreatureRow) -> Result<i64> {
        self.conn.execute(
            "INSERT INTO creatures(species, rarity, genome, generation, parent_a, parent_b, founder, born_at, day, quality, minutes, family, name)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                c.species, c.rarity, c.genome, c.generation, c.parents.map(|p| p.0), c.parents.map(|p| p.1),
                i64::from(c.founder), c.born_at, c.day, c.quality, c.minutes, c.family, c.name
            ],
        )?;
        let id = self.conn.last_insert_rowid();
        // A founder is its own family.
        if c.founder && c.family.is_none() {
            self.conn.execute(
                "UPDATE creatures SET family = ?1 WHERE id = ?1",
                params![id],
            )?;
        }
        Ok(id)
    }

    /// Every creature ever (alive first, newest first).
    pub fn creatures(&self) -> Result<Vec<CreatureRow>> {
        let mut st = self.conn.prepare(&format!(
            "SELECT {CREATURE_COLS} FROM creatures ORDER BY departed_at IS NOT NULL, born_at DESC, id DESC"
        ))?;
        let rows = st.query_map([], creature)?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn depart_creature(&self, id: i64, at: i64) -> Result<()> {
        self.conn.execute(
            "UPDATE creatures SET departed_at = ?2 WHERE id = ?1 AND founder = 0 AND departed_at IS NULL",
            params![id, at],
        )?;
        Ok(())
    }

    // ---- tasks ----
    pub fn add_task(&self, title: &str, est_blocks: u32, now: i64) -> Result<i64> {
        let ord: f64 =
            self.conn
                .query_row("SELECT COALESCE(MAX(ord), 0) + 1 FROM tasks", [], |r| {
                    r.get(0)
                })?;
        self.conn.execute(
            "INSERT INTO tasks(title, est_blocks, created_at, ord) VALUES (?1, ?2, ?3, ?4)",
            params![title, est_blocks.max(1), now, ord],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    /// Open tasks in order, then tasks finished since `done_since` (unix ms).
    pub fn tasks(&self, done_since: i64) -> Result<Vec<TaskRow>> {
        let mut st = self.conn.prepare(
            "SELECT id, title, est_blocks, done_blocks, created_at, done_at, ord FROM tasks
             WHERE done_at IS NULL OR done_at >= ?1 ORDER BY done_at IS NOT NULL, ord, id",
        )?;
        let rows = st.query_map([done_since], task)?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn task(&self, id: i64) -> Result<Option<TaskRow>> {
        Ok(self
            .conn
            .query_row(
                "SELECT id, title, est_blocks, done_blocks, created_at, done_at, ord FROM tasks WHERE id = ?1",
                [id],
                task,
            )
            .optional()?)
    }

    pub fn update_task(&self, id: i64, title: &str, est_blocks: u32) -> Result<()> {
        self.conn.execute(
            "UPDATE tasks SET title = ?2, est_blocks = ?3 WHERE id = ?1",
            params![id, title, est_blocks.max(1)],
        )?;
        Ok(())
    }

    pub fn set_task_done(&self, id: i64, done_at: Option<i64>) -> Result<()> {
        self.conn.execute(
            "UPDATE tasks SET done_at = ?2 WHERE id = ?1",
            params![id, done_at],
        )?;
        Ok(())
    }

    pub fn add_task_block(&self, id: i64) -> Result<()> {
        self.conn.execute(
            "UPDATE tasks SET done_blocks = done_blocks + 1 WHERE id = ?1",
            [id],
        )?;
        Ok(())
    }

    pub fn delete_task(&self, id: i64) -> Result<()> {
        self.conn.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn reorder_tasks(&self, ids: &[i64]) -> Result<()> {
        for (i, id) in ids.iter().enumerate() {
            self.conn.execute(
                "UPDATE tasks SET ord = ?2 WHERE id = ?1",
                params![id, i as f64],
            )?;
        }
        Ok(())
    }

    pub fn tasks_done_count(&self) -> Result<u32> {
        Ok(self.conn.query_row(
            "SELECT COUNT(*) FROM tasks WHERE done_at IS NOT NULL",
            [],
            |r| r.get(0),
        )?)
    }

    // ---- per-day counters (blocks, clean blocks, breaks, thoughts, tasks) ----
    pub fn bump(&self, day: &str, key: &str, by: i64) -> Result<()> {
        self.conn.execute(
            "INSERT INTO day_counters(day, key, n) VALUES (?1, ?2, ?3)
             ON CONFLICT(day, key) DO UPDATE SET n = n + excluded.n",
            params![day, key, by],
        )?;
        Ok(())
    }

    pub fn counter(&self, day: &str, key: &str) -> Result<i64> {
        Ok(self
            .conn
            .query_row(
                "SELECT n FROM day_counters WHERE day = ?1 AND key = ?2",
                params![day, key],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(0))
    }

    /// Lifetime total of a counter.
    pub fn counter_total(&self, key: &str) -> Result<i64> {
        Ok(self.conn.query_row(
            "SELECT COALESCE(SUM(n), 0) FROM day_counters WHERE key = ?1",
            [key],
            |r| r.get(0),
        )?)
    }

    /// Max of a counter across days (e.g. the longest block, stored as a per-day max).
    pub fn counter_max(&self, key: &str) -> Result<i64> {
        Ok(self.conn.query_row(
            "SELECT COALESCE(MAX(n), 0) FROM day_counters WHERE key = ?1",
            [key],
            |r| r.get(0),
        )?)
    }

    /// Keep the larger of the stored and given value.
    pub fn raise(&self, day: &str, key: &str, value: i64) -> Result<()> {
        self.conn.execute(
            "INSERT INTO day_counters(day, key, n) VALUES (?1, ?2, ?3)
             ON CONFLICT(day, key) DO UPDATE SET n = MAX(n, excluded.n)",
            params![day, key, value],
        )?;
        Ok(())
    }

    // ---- sessions over a range, moods ----
    pub fn sessions_between(
        &self,
        from_day: &str,
        to_day: &str,
    ) -> Result<Vec<(SessionRow, Option<i64>)>> {
        let mut st = self.conn.prepare(
            "SELECT id, intent, day, started_at, ended_at, focused_ms, mean_d, quality, blocks, summary, mood
             FROM sessions WHERE day >= ?1 AND day <= ?2 ORDER BY started_at",
        )?;
        let rows = st.query_map([from_day, to_day], |r| {
            Ok((
                SessionRow {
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
                },
                r.get(10)?,
            ))
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    pub fn lifetime_focused_ms(&self) -> Result<i64> {
        Ok(self.conn.query_row(
            "SELECT COALESCE(SUM(focused_ms), 0) FROM sessions",
            [],
            |r| r.get(0),
        )?)
    }

    pub fn set_mood(&self, session: i64, mood: i64) -> Result<()> {
        self.conn.execute(
            "UPDATE sessions SET mood = ?2 WHERE id = ?1",
            params![session, mood],
        )?;
        Ok(())
    }

    pub fn latest_session_id(&self) -> Result<Option<i64>> {
        Ok(self
            .conn
            .query_row("SELECT max(id) FROM sessions", [], |r| r.get(0))?)
    }
}

#[cfg(test)]
mod tests {
    use crate::Store;

    #[test]
    fn tasks_creatures_and_counters_round_trip() {
        let s = Store::in_memory().expect("store");
        let a = s.add_task("write", 2, 10).expect("add");
        let b = s.add_task("review", 1, 11).expect("add");
        s.reorder_tasks(&[b, a]).expect("reorder");
        assert_eq!(
            s.tasks(0)
                .expect("tasks")
                .iter()
                .map(|t| t.id)
                .collect::<Vec<_>>(),
            vec![b, a]
        );
        s.add_task_block(a).expect("block");
        s.set_task_done(a, Some(50)).expect("done");
        let t = s.tasks(100).expect("tasks");
        assert_eq!(t.len(), 1, "finished before the cutoff are hidden");
        assert_eq!(s.task(a).expect("task").map(|t| t.done_blocks), Some(1));

        s.bump("2026-12-12", "blocks", 1).expect("bump");
        s.bump("2026-12-12", "blocks", 2).expect("bump");
        s.raise("2026-12-12", "longest", 25).expect("raise");
        s.raise("2026-12-12", "longest", 10).expect("raise");
        assert_eq!(s.counter("2026-12-12", "blocks").expect("n"), 3);
        assert_eq!(s.counter_max("longest").expect("max"), 25);

        let row = super::CreatureRow {
            id: 0,
            species: "ember-clown".into(),
            rarity: "common".into(),
            genome: "{}".into(),
            generation: 0,
            parents: None,
            founder: true,
            born_at: 1,
            day: "2026-12-12".into(),
            quality: 0.9,
            minutes: 25.0,
            departed_at: None,
            family: None,
            name: Some("Pip".into()),
            fate: None,
        };
        let f = s.add_creature(&row).expect("founder");
        let k = s
            .add_creature(&super::CreatureRow {
                founder: false,
                generation: 1,
                parents: Some((f, f)),
                ..row
            })
            .expect("kid");
        s.depart_creature(f, 5).expect("depart");
        s.depart_creature(k, 5).expect("depart");
        let all = s.creatures().expect("all");
        assert_eq!(
            all.iter().find(|c| c.id == f).and_then(|c| c.departed_at),
            None,
            "founders stay"
        );
        assert_eq!(
            all.iter().find(|c| c.id == k).and_then(|c| c.departed_at),
            Some(5)
        );
        assert_eq!(
            all.iter().find(|c| c.id == f).and_then(|c| c.family),
            Some(f),
            "a founder is its own family"
        );
        assert_eq!(
            all.iter()
                .find(|c| c.id == f)
                .and_then(|c| c.name.clone())
                .as_deref(),
            Some("Pip")
        );
    }
}
