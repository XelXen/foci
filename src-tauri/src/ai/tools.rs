use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::core::session::SessionMode;
use crate::core::{CoreError, Result};
use crate::services::{sessions, tasks};

/// The complete allowlist. There is no SQL, shell, filesystem, or network tool.
pub const TOOLS: [&str; 6] = [
    "get_tasks",
    "create_task",
    "complete_task",
    "start_focus_session",
    "finish_focus_session",
    "get_focus_stats",
];

/// Tools that change state and therefore require explicit user confirmation.
pub const REQUIRES_CONFIRMATION: [&str; 4] = [
    "create_task",
    "complete_task",
    "start_focus_session",
    "finish_focus_session",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolCall {
    pub name: String,
    pub arguments: Value,
    /// Set by the UI only after the user approves the proposal.
    pub confirmed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolResult {
    pub tool: String,
    pub summary: String,
    pub data: Value,
}

pub fn requires_confirmation(name: &str) -> bool {
    REQUIRES_CONFIRMATION.contains(&name)
}

fn string_arg(arguments: &Value, key: &str) -> Result<String> {
    arguments
        .get(key)
        .and_then(Value::as_str)
        .map(|text| text.to_string())
        .ok_or_else(|| CoreError::Validation(format!("Missing text argument '{key}'.")))
}

/// Validates and executes an allowlisted tool. Unknown tools are rejected before
/// any service call, and state-changing tools require confirmation.
pub fn execute(conn: &Connection, call: &ToolCall, now_ms: i64) -> Result<ToolResult> {
    if !TOOLS.contains(&call.name.as_str()) {
        return Err(CoreError::Validation(format!(
            "Tool '{}' is not in the allowlist.",
            call.name
        )));
    }
    if requires_confirmation(&call.name) && !call.confirmed {
        return Err(CoreError::Conflict(
            "This action needs your confirmation before it runs.".into(),
        ));
    }

    match call.name.as_str() {
        "get_tasks" => {
            let open = tasks::list(conn, false)?;
            Ok(ToolResult {
                tool: call.name.clone(),
                summary: format!("{} open task(s).", open.len()),
                data: serde_json::to_value(open)?,
            })
        }
        "create_task" => {
            let title = string_arg(&call.arguments, "title")?;
            let estimate = call
                .arguments
                .get("estimateMinutes")
                .and_then(Value::as_i64);
            let task = tasks::create(conn, &title, estimate, None, now_ms)?;
            Ok(ToolResult {
                tool: call.name.clone(),
                summary: format!("Created \"{}\".", task.title),
                data: serde_json::to_value(task)?,
            })
        }
        "complete_task" => {
            let id = string_arg(&call.arguments, "id")?;
            let task = tasks::set_status(conn, &id, crate::core::task::TaskStatus::Done, now_ms)?;
            Ok(ToolResult {
                tool: call.name.clone(),
                summary: format!("Completed \"{}\".", task.title),
                data: serde_json::to_value(task)?,
            })
        }
        "start_focus_session" => {
            let minutes = call.arguments.get("minutes").and_then(Value::as_i64);
            let mode = match call.arguments.get("mode").and_then(Value::as_str) {
                Some("stopwatch") => SessionMode::Stopwatch,
                Some("pomodoro") => SessionMode::Pomodoro,
                _ => SessionMode::Countdown,
            };
            let intention = call.arguments.get("intention").and_then(Value::as_str);
            let session = sessions::start(conn, mode, minutes, intention, None, now_ms)?;
            Ok(ToolResult {
                tool: call.name.clone(),
                summary: format!(
                    "Started a {} session.",
                    session
                        .planned_duration_s
                        .map(|s| format!("{} minute", s / 60))
                        .unwrap_or_else(|| "open-ended".into())
                ),
                data: serde_json::to_value(session)?,
            })
        }
        "finish_focus_session" => {
            let outcome = sessions::finish(conn, false, now_ms)?;
            Ok(ToolResult {
                tool: call.name.clone(),
                summary: format!(
                    "Finished the session and recorded {} focused minutes.",
                    outcome.credited_seconds / 60
                ),
                data: serde_json::to_value(outcome)?,
            })
        }
        "get_focus_stats" => {
            let today = crate::core::stats::date_key(now_ms);
            let target = crate::services::settings::daily_target_seconds(conn)?;
            let totals = crate::services::stats::period_totals(conn, &today, "week", target)?;
            Ok(ToolResult {
                tool: call.name.clone(),
                summary: format!(
                    "{} focused minutes across {} active day(s) this week.",
                    totals.focused_seconds / 60,
                    totals.active_days
                ),
                data: serde_json::to_value(totals)?,
            })
        }
        other => Err(CoreError::Validation(format!("Unhandled tool: {other}"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::open_in_memory;
    use serde_json::json;

    fn call(name: &str, args: Value, confirmed: bool) -> ToolCall {
        ToolCall {
            name: name.into(),
            arguments: args,
            confirmed,
        }
    }

    #[test]
    fn unknown_tools_are_rejected() {
        let conn = open_in_memory().unwrap();
        let err = execute(&conn, &call("run_shell", json!({}), true), 0).unwrap_err();
        assert!(matches!(err, CoreError::Validation(_)));
    }

    #[test]
    fn destructive_tools_require_confirmation() {
        let conn = open_in_memory().unwrap();
        let err = execute(
            &conn,
            &call("create_task", json!({"title": "draft"}), false),
            0,
        )
        .unwrap_err();
        assert!(matches!(err, CoreError::Conflict(_)));

        let result = execute(
            &conn,
            &call("create_task", json!({"title": "draft"}), true),
            0,
        )
        .unwrap();
        assert_eq!(result.tool, "create_task");
        assert_eq!(tasks::list(&conn, false).unwrap().len(), 1);
    }

    #[test]
    fn missing_arguments_are_rejected_before_side_effects() {
        let conn = open_in_memory().unwrap();
        assert!(execute(&conn, &call("create_task", json!({}), true), 0).is_err());
        assert_eq!(tasks::list(&conn, true).unwrap().len(), 0);
    }

    #[test]
    fn read_tools_work_without_confirmation() {
        let conn = open_in_memory().unwrap();
        let result = execute(&conn, &call("get_tasks", json!({}), false), 0).unwrap();
        assert_eq!(result.tool, "get_tasks");
    }
}
