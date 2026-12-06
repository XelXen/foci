use serde::{Deserialize, Serialize};

use crate::core::{CoreError, Result};

pub const MAX_TITLE_CHARS: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskStatus {
    Open,
    Done,
    Archived,
}

impl TaskStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            TaskStatus::Open => "open",
            TaskStatus::Done => "done",
            TaskStatus::Archived => "archived",
        }
    }

    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "open" => Ok(TaskStatus::Open),
            "done" => Ok(TaskStatus::Done),
            "archived" => Ok(TaskStatus::Archived),
            other => Err(CoreError::Validation(format!(
                "unknown task status: {other}"
            ))),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub notes: Option<String>,
    pub status: TaskStatus,
    pub priority: i64,
    pub estimate_minutes: Option<i64>,
    pub due_at_ms: Option<i64>,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
    pub completed_at_ms: Option<i64>,
    pub sort_order: i64,
}

/// Normalises user text: trims, collapses internal whitespace, rejects empties
/// and over-long titles. Titles are rendered as text, never interpreted as markup.
pub fn validate_title(raw: &str) -> Result<String> {
    let collapsed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return Err(CoreError::Validation("A task needs a title.".into()));
    }
    if collapsed.chars().count() > MAX_TITLE_CHARS {
        return Err(CoreError::Validation(format!(
            "Titles are limited to {MAX_TITLE_CHARS} characters."
        )));
    }
    if collapsed.chars().any(|c| c.is_control()) {
        return Err(CoreError::Validation(
            "Titles cannot contain control characters.".into(),
        ));
    }
    Ok(collapsed)
}

pub fn new_task(
    title: &str,
    estimate_minutes: Option<i64>,
    due_at_ms: Option<i64>,
    sort_order: i64,
    now_ms: i64,
) -> Result<Task> {
    if let Some(estimate) = estimate_minutes {
        if !(1..=24 * 60).contains(&estimate) {
            return Err(CoreError::Validation(
                "Estimates must be between 1 and 1440 minutes.".into(),
            ));
        }
    }
    Ok(Task {
        id: uuid::Uuid::new_v4().to_string(),
        title: validate_title(title)?,
        notes: None,
        status: TaskStatus::Open,
        priority: 0,
        estimate_minutes,
        due_at_ms,
        created_at_ms: now_ms,
        updated_at_ms: now_ms,
        completed_at_ms: None,
        sort_order,
    })
}

/// Applies a status change. Reopening clears the completion timestamp so
/// statistics are rebuilt from a single source of truth.
pub fn apply_status(task: &mut Task, status: TaskStatus, now_ms: i64) {
    task.status = status;
    task.updated_at_ms = now_ms;
    task.completed_at_ms = match status {
        TaskStatus::Done => Some(now_ms),
        _ => None,
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn title_validation_trims_and_collapses() {
        assert_eq!(
            validate_title("  write   the\nreport ").unwrap(),
            "write the report"
        );
    }

    #[test]
    fn title_validation_rejects_blank_and_long() {
        assert!(validate_title("   ").is_err());
        assert!(validate_title(&"x".repeat(MAX_TITLE_CHARS + 1)).is_err());
        assert!(validate_title(&"x".repeat(MAX_TITLE_CHARS)).is_ok());
    }

    #[test]
    fn completion_sets_and_reopen_clears_timestamp() {
        let mut task = new_task("draft", Some(30), None, 0, 1_000).unwrap();
        apply_status(&mut task, TaskStatus::Done, 5_000);
        assert_eq!(task.completed_at_ms, Some(5_000));
        apply_status(&mut task, TaskStatus::Open, 6_000);
        assert_eq!(task.completed_at_ms, None);
    }

    #[test]
    fn estimate_bounds_are_enforced() {
        assert!(new_task("a", Some(0), None, 0, 0).is_err());
        assert!(new_task("a", Some(1441), None, 0, 0).is_err());
        assert!(new_task("a", Some(1440), None, 0, 0).is_ok());
    }
}
