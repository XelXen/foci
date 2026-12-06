use rusqlite::{params, Connection, OptionalExtension};

use crate::core::task::{apply_status, new_task, Task, TaskStatus};
use crate::core::{CoreError, Result};

const COLUMNS: &str =
    "id, title, notes, status, priority, estimate_minutes, due_at_ms, created_at_ms, updated_at_ms, completed_at_ms, sort_order";

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    let status: String = row.get("status")?;
    Ok(Task {
        id: row.get("id")?,
        title: row.get("title")?,
        notes: row.get("notes")?,
        status: TaskStatus::parse(&status).unwrap_or(TaskStatus::Open),
        priority: row.get("priority")?,
        estimate_minutes: row.get("estimate_minutes")?,
        due_at_ms: row.get("due_at_ms")?,
        created_at_ms: row.get("created_at_ms")?,
        updated_at_ms: row.get("updated_at_ms")?,
        completed_at_ms: row.get("completed_at_ms")?,
        sort_order: row.get("sort_order")?,
    })
}

pub fn list(conn: &Connection, include_done: bool) -> Result<Vec<Task>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM tasks WHERE status <> 'archived' {} ORDER BY sort_order ASC, created_at_ms ASC",
        if include_done { "" } else { "AND status = 'open'" }
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], map_row)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn get(conn: &Connection, id: &str) -> Result<Task> {
    let sql = format!("SELECT {COLUMNS} FROM tasks WHERE id = ?1");
    conn.query_row(&sql, [id], map_row)
        .optional()?
        .ok_or_else(|| CoreError::NotFound(format!("task {id}")))
}

pub fn create(
    conn: &Connection,
    title: &str,
    estimate_minutes: Option<i64>,
    due_at_ms: Option<i64>,
    now_ms: i64,
) -> Result<Task> {
    let sort_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM tasks WHERE status = 'open'",
        [],
        |row| row.get(0),
    )?;
    let task = new_task(title, estimate_minutes, due_at_ms, sort_order, now_ms)?;
    conn.execute(
        "INSERT INTO tasks (id, title, notes, status, priority, estimate_minutes, due_at_ms, created_at_ms, updated_at_ms, completed_at_ms, sort_order)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL, ?10)",
        params![
            task.id,
            task.title,
            task.notes,
            task.status.as_str(),
            task.priority,
            task.estimate_minutes,
            task.due_at_ms,
            task.created_at_ms,
            task.updated_at_ms,
            task.sort_order,
        ],
    )?;
    Ok(task)
}

pub fn set_status(conn: &Connection, id: &str, status: TaskStatus, now_ms: i64) -> Result<Task> {
    let mut task = get(conn, id)?;
    apply_status(&mut task, status, now_ms);
    conn.execute(
        "UPDATE tasks SET status = ?2, updated_at_ms = ?3, completed_at_ms = ?4 WHERE id = ?1",
        params![
            task.id,
            task.status.as_str(),
            task.updated_at_ms,
            task.completed_at_ms
        ],
    )?;
    Ok(task)
}

pub fn rename(conn: &Connection, id: &str, title: &str, now_ms: i64) -> Result<Task> {
    let cleaned = crate::core::task::validate_title(title)?;
    let mut task = get(conn, id)?;
    task.title = cleaned;
    task.updated_at_ms = now_ms;
    conn.execute(
        "UPDATE tasks SET title = ?2, updated_at_ms = ?3 WHERE id = ?1",
        params![task.id, task.title, task.updated_at_ms],
    )?;
    Ok(task)
}

pub fn delete(conn: &Connection, id: &str) -> Result<()> {
    let changed = conn.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
    if changed == 0 {
        return Err(CoreError::NotFound(format!("task {id}")));
    }
    Ok(())
}

/// Rewrites sort_order from an explicit ordering. Unknown ids are ignored so a
/// stale renderer cannot corrupt the list.
pub fn reorder(conn: &Connection, ids: &[String]) -> Result<()> {
    let tx = conn.unchecked_transaction()?;
    for (position, id) in ids.iter().enumerate() {
        tx.execute(
            "UPDATE tasks SET sort_order = ?2 WHERE id = ?1",
            params![id, position as i64],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn next_open(conn: &Connection) -> Result<Option<Task>> {
    let sql = format!(
        "SELECT {COLUMNS} FROM tasks WHERE status = 'open' ORDER BY sort_order ASC, created_at_ms ASC LIMIT 1"
    );
    Ok(conn.query_row(&sql, [], map_row).optional()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::open_in_memory;

    #[test]
    fn crud_and_ordering() {
        let conn = open_in_memory().unwrap();
        let first = create(&conn, "one", Some(25), None, 1).unwrap();
        let second = create(&conn, "two", None, None, 2).unwrap();
        let third = create(&conn, "three", None, None, 3).unwrap();
        assert_eq!(first.sort_order, 0);
        assert_eq!(third.sort_order, 2);
        assert_eq!(next_open(&conn).unwrap().unwrap().id, first.id);

        reorder(
            &conn,
            &[third.id.clone(), first.id.clone(), second.id.clone()],
        )
        .unwrap();
        assert_eq!(next_open(&conn).unwrap().unwrap().id, third.id);

        set_status(&conn, &third.id, TaskStatus::Done, 10).unwrap();
        assert_eq!(next_open(&conn).unwrap().unwrap().id, first.id);
        assert_eq!(list(&conn, false).unwrap().len(), 2);
        assert_eq!(list(&conn, true).unwrap().len(), 3);

        delete(&conn, &second.id).unwrap();
        assert_eq!(list(&conn, true).unwrap().len(), 2);
        assert!(delete(&conn, &second.id).is_err());
    }

    #[test]
    fn invalid_titles_are_rejected_before_insert() {
        let conn = open_in_memory().unwrap();
        assert!(create(&conn, "   ", None, None, 1).is_err());
        assert_eq!(list(&conn, true).unwrap().len(), 0);
    }
}
