use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::core::{CoreError, Result};

/// The module registry. Adding a widget requires a row here and a component in
/// the renderer; unknown ids from the UI are rejected rather than persisted.
pub const WIDGETS: [&str; 6] = ["now", "tasks", "timer", "garden", "progress", "ask"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WidgetLayout {
    pub widget_id: String,
    pub position: i64,
    pub is_visible: bool,
}

pub fn load(conn: &Connection) -> Result<Vec<WidgetLayout>> {
    let mut stmt = conn.prepare(
        "SELECT widget_id, position, is_visible FROM widget_layout ORDER BY position ASC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(WidgetLayout {
            widget_id: row.get(0)?,
            position: row.get(1)?,
            is_visible: row.get::<_, i64>(2)? == 1,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn save(conn: &Connection, items: &[WidgetLayout]) -> Result<Vec<WidgetLayout>> {
    for item in items {
        if !WIDGETS.contains(&item.widget_id.as_str()) {
            return Err(CoreError::Validation(format!(
                "Unknown widget: {}",
                item.widget_id
            )));
        }
    }
    let tx = conn.unchecked_transaction()?;
    for (index, item) in items.iter().enumerate() {
        tx.execute(
            "INSERT INTO widget_layout (widget_id, position, is_visible) VALUES (?1, ?2, ?3)
             ON CONFLICT(widget_id) DO UPDATE SET position = excluded.position, is_visible = excluded.is_visible",
            params![item.widget_id, index as i64, i64::from(item.is_visible)],
        )?;
    }
    tx.commit()?;
    load(conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::open_in_memory;

    #[test]
    fn seeded_layout_matches_registry() {
        let conn = open_in_memory().unwrap();
        let layout = load(&conn).unwrap();
        assert_eq!(layout.len(), WIDGETS.len());
        assert_eq!(layout[0].widget_id, "now");
        assert!(layout.iter().all(|item| item.is_visible));
    }

    #[test]
    fn save_persists_order_and_visibility() {
        let conn = open_in_memory().unwrap();
        let saved = save(
            &conn,
            &[
                WidgetLayout {
                    widget_id: "tasks".into(),
                    position: 0,
                    is_visible: true,
                },
                WidgetLayout {
                    widget_id: "now".into(),
                    position: 1,
                    is_visible: false,
                },
            ],
        )
        .unwrap();
        assert_eq!(saved[0].widget_id, "tasks");
        assert!(!saved[1].is_visible);
    }

    #[test]
    fn unknown_widgets_are_rejected() {
        let conn = open_in_memory().unwrap();
        let err = save(
            &conn,
            &[WidgetLayout {
                widget_id: "wallet".into(),
                position: 0,
                is_visible: true,
            }],
        )
        .unwrap_err();
        assert!(matches!(err, CoreError::Validation(_)));
    }
}
