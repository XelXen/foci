use std::sync::MutexGuard;

use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State};

use crate::ai;
use crate::core::focus::{self, Classification, Signals};
use crate::core::garden::PlantView;
use crate::core::session::{Session, SessionMode, SessionStatus};
use crate::core::stats::{ContributionDay, DailyStat, PeriodTotals};
use crate::core::task::Task;
use crate::core::{now_ms, CoreError, Result};
use crate::services::{
    activity, garden as garden_service, layout, reminders, sessions, settings as settings_service,
    stats, tasks,
};
use crate::AppState;

const CONTRIBUTION_DAYS: usize = 182;

fn conn<'a>(state: &'a State<'_, AppState>) -> MutexGuard<'a, Connection> {
    state.conn()
}

fn changed(app: &AppHandle) {
    let _ = app.emit("foci://changed", ());
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionView {
    pub id: String,
    pub mode: SessionMode,
    pub status: SessionStatus,
    pub intention: Option<String>,
    pub task_id: Option<String>,
    pub started_at_ms: i64,
    pub planned_duration_s: Option<i64>,
    pub elapsed_seconds: i64,
    pub remaining_seconds: Option<i64>,
    pub progress: f64,
    pub overdue: bool,
    pub credit_seconds: i64,
}

impl SessionView {
    fn build(session: &Session, now: i64) -> Self {
        SessionView {
            id: session.id.clone(),
            mode: session.mode,
            status: session.status,
            intention: session.intention.clone(),
            task_id: session.task_id.clone(),
            started_at_ms: session.started_at_ms,
            planned_duration_s: session.planned_duration_s,
            elapsed_seconds: session.elapsed_seconds(now),
            remaining_seconds: session.remaining_seconds(now),
            progress: session.progress(now),
            overdue: session.is_overdue(now),
            credit_seconds: session.credit_seconds(now),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub now_ms: i64,
    pub settings: settings_service::Settings,
    pub focus: Classification,
    pub session: Option<SessionView>,
    pub next_task: Option<Task>,
    pub tasks: Vec<Task>,
    pub plant: PlantView,
    pub today: DailyStat,
    pub week: PeriodTotals,
    pub contribution: Vec<ContributionDay>,
    pub layout: Vec<layout::WidgetLayout>,
    pub reminders: Vec<reminders::Reminder>,
    pub history: Vec<Session>,
    pub ai: ai::AiStatus,
    /// Present only while observation is enabled; empty otherwise.
    pub activity: activity::ActivitySnapshot,
    pub points_today: i64,
    /// True when running inside the Tauri shell rather than a plain browser.
    pub native: bool,
    /// Unix ms of the most recent persisted change, used by the renderer to
    /// detect that its optimistic clock should re-sync.
    pub revision_ms: i64,
}

fn build_snapshot(
    conn: &Connection,
    activity: &activity::ActivityWatch,
    now: i64,
) -> Result<Snapshot> {
    let settings = settings_service::load(conn);
    let observed = activity.snapshot();
    let session = sessions::active(conn)?;
    let today_key = crate::core::stats::date_key(now);
    let target = settings.daily_target_minutes * 60;

    let today = stats::day(conn, &today_key)?.unwrap_or(DailyStat {
        date_key: today_key.clone(),
        focused_seconds: 0,
        sessions_completed: 0,
        intentions_completed: 0,
        points_earned: 0,
        target_seconds: target,
    });

    // Only user-declared exclusions, plus the observed foreground process, feed
    // the classifier. Inactivity is passed as ambiguous evidence, never drift.
    let signals = Signals {
        observation_enabled: settings.observation_enabled,
        session_active: session.is_some(),
        paused: session
            .as_ref()
            .map(|s| s.status == SessionStatus::Paused)
            .unwrap_or(false),
        completed: false,
        minutes_elapsed: session
            .as_ref()
            .map(|s| s.elapsed_seconds(now) / 60)
            .unwrap_or(0),
        idle_seconds: observed.idle_seconds,
        foreground_app: if settings.observation_enabled {
            observed.foreground_app.clone()
        } else {
            None
        },
        excluded_apps: settings.excluded_app_list(),
        excluded_app_minutes: observed.excluded_app_seconds / 60,
        relevant_apps: activity.relevant_list(),
        ..Default::default()
    };

    Ok(Snapshot {
        now_ms: now,
        focus: focus::classify(&signals),
        session: session.map(|s| SessionView::build(&s, now)),
        next_task: tasks::next_open(conn)?,
        tasks: tasks::list(conn, false)?,
        plant: garden_service::current(conn, now)?,
        points_today: today.points_earned,
        today,
        week: stats::period_totals(conn, &today_key, "week", target)?,
        contribution: stats::window(conn, &today_key, CONTRIBUTION_DAYS, target)?,
        layout: layout::load(conn)?,
        reminders: reminders::scheduled(conn, now, 5)?,
        history: sessions::history(conn, 12)?,
        ai: ai::status(),
        activity: observed,
        settings,
        native: true,
        revision_ms: now,
    })
}

#[tauri::command]
pub fn bootstrap(state: State<'_, AppState>) -> Result<Snapshot> {
    let db = conn(&state);
    build_snapshot(&db, &state.activity, now_ms())
}

#[tauri::command]
pub fn task_create(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    estimate_minutes: Option<i64>,
    due_at_ms: Option<i64>,
) -> Result<Task> {
    let task = {
        let db = conn(&state);
        tasks::create(&db, &title, estimate_minutes, due_at_ms, now_ms())?
    };
    changed(&app);
    Ok(task)
}

#[tauri::command]
pub fn task_set_status(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    status: String,
) -> Result<Task> {
    let parsed = crate::core::task::TaskStatus::parse(&status)?;
    let task = {
        let db = conn(&state);
        tasks::set_status(&db, &id, parsed, now_ms())?
    };
    changed(&app);
    Ok(task)
}

#[tauri::command]
pub fn task_rename(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    title: String,
) -> Result<Task> {
    let task = {
        let db = conn(&state);
        tasks::rename(&db, &id, &title, now_ms())?
    };
    changed(&app);
    Ok(task)
}

#[tauri::command]
pub fn task_delete(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<()> {
    {
        let db = conn(&state);
        tasks::delete(&db, &id)?;
    }
    changed(&app);
    Ok(())
}

#[tauri::command]
pub fn task_reorder(app: AppHandle, state: State<'_, AppState>, ids: Vec<String>) -> Result<()> {
    {
        let db = conn(&state);
        tasks::reorder(&db, &ids)?;
    }
    changed(&app);
    Ok(())
}

#[tauri::command]
pub fn session_start(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: String,
    minutes: Option<i64>,
    intention: Option<String>,
    task_id: Option<String>,
) -> Result<SessionView> {
    let now = now_ms();
    let view = {
        let db = conn(&state);
        let session = sessions::start(
            &db,
            SessionMode::parse(&mode)?,
            minutes,
            intention.as_deref(),
            task_id,
            now,
        )?;
        SessionView::build(&session, now)
    };
    // Minutes observed before the session must not count as drift inside it.
    state.activity.reset();
    changed(&app);
    Ok(view)
}

#[tauri::command]
pub fn session_pause(app: AppHandle, state: State<'_, AppState>) -> Result<SessionView> {
    let now = now_ms();
    let view = {
        let db = conn(&state);
        SessionView::build(&sessions::pause(&db, now)?, now)
    };
    changed(&app);
    Ok(view)
}

#[tauri::command]
pub fn session_resume(app: AppHandle, state: State<'_, AppState>) -> Result<SessionView> {
    let now = now_ms();
    let view = {
        let db = conn(&state);
        SessionView::build(&sessions::resume(&db, now)?, now)
    };
    changed(&app);
    Ok(view)
}

#[tauri::command]
pub fn session_extend(
    app: AppHandle,
    state: State<'_, AppState>,
    minutes: i64,
) -> Result<SessionView> {
    let now = now_ms();
    let view = {
        let db = conn(&state);
        SessionView::build(&sessions::extend(&db, minutes, now)?, now)
    };
    changed(&app);
    Ok(view)
}

#[tauri::command]
pub fn session_finish(
    app: AppHandle,
    state: State<'_, AppState>,
    intention_completed: bool,
) -> Result<sessions::FinishOutcome> {
    let outcome = {
        let db = conn(&state);
        sessions::finish(&db, intention_completed, now_ms())?
    };
    state.activity.reset();
    changed(&app);
    Ok(outcome)
}

#[tauri::command]
pub fn session_abandon(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<sessions::FinishOutcome> {
    let outcome = {
        let db = conn(&state);
        sessions::abandon(&db, now_ms())?
    };
    state.activity.reset();
    changed(&app);
    Ok(outcome)
}

#[tauri::command]
pub fn reminder_create(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    at_ms: i64,
) -> Result<reminders::Reminder> {
    let reminder = {
        let db = conn(&state);
        reminders::create(&db, &title, at_ms, now_ms())?
    };
    changed(&app);
    Ok(reminder)
}

#[tauri::command]
pub fn reminder_cancel(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<()> {
    {
        let db = conn(&state);
        reminders::cancel(&db, &id)?;
    }
    changed(&app);
    Ok(())
}

#[tauri::command]
pub fn settings_set(
    app: AppHandle,
    state: State<'_, AppState>,
    key: String,
    value: String,
) -> Result<settings_service::Settings> {
    let settings = {
        let db = conn(&state);
        settings_service::set(&db, &key, &value)?
    };
    state
        .edge
        .configure(settings.edge_enabled, settings.edge_activation_px as i32);
    // Observation settings take effect without a restart; disabling clears the
    // sampled state immediately.
    state.activity.configure(
        settings.observation_enabled,
        settings.foreground_titles,
        settings.excluded_app_list(),
    );
    if let Some(edge) = app.get_webview_window("edge") {
        let _ = if settings.edge_enabled {
            edge.show()
        } else {
            edge.hide()
        };
    }
    changed(&app);
    Ok(settings)
}

#[tauri::command]
pub fn layout_save(
    app: AppHandle,
    state: State<'_, AppState>,
    items: Vec<layout::WidgetLayout>,
) -> Result<Vec<layout::WidgetLayout>> {
    let saved = {
        let db = conn(&state);
        layout::save(&db, &items)?
    };
    changed(&app);
    Ok(saved)
}

#[tauri::command]
pub fn edge_configure(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
    activation_px: i64,
) -> Result<settings_service::Settings> {
    let settings = {
        let db = conn(&state);
        settings_service::set(&db, "edge_enabled", if enabled { "true" } else { "false" })?;
        settings_service::set(&db, "edge_activation_px", &activation_px.to_string())?
    };
    state.edge.configure(enabled, activation_px as i32);
    if let Some(edge) = app.get_webview_window("edge") {
        let _ = if enabled { edge.show() } else { edge.hide() };
    }
    changed(&app);
    Ok(settings)
}

/// Focus classification for the current signal set. Kept as a command so the
/// renderer never re-implements the state machine.
#[tauri::command]
pub fn focus_explain(signals: Signals) -> Classification {
    focus::classify(&signals)
}

/// User correction for a drift hint: accept the foreground app as part of this
/// session. Scoped to the running session and never persisted.
#[tauri::command]
pub fn focus_allow_current(app: AppHandle, state: State<'_, AppState>) -> Result<bool> {
    let accepted = state.activity.allow_current();
    changed(&app);
    Ok(accepted)
}

#[tauri::command]
pub fn ai_ask(text: String) -> Result<AskReply> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err(CoreError::Validation("Type a request first.".into()));
    }
    Ok(local_intent(trimmed))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AskReply {
    /// "proposal" when the request maps to a safe local action, otherwise
    /// "unavailable" with an honest explanation.
    pub kind: String,
    pub message: String,
    pub proposal: Option<ai::tools::ToolCall>,
}

/// Deterministic offline intents. No model is needed for the two actions the app
/// can perform with confidence; everything else states that no provider exists.
fn local_intent(text: &str) -> AskReply {
    let lower = text.to_lowercase();
    let words: Vec<&str> = lower.split_whitespace().collect();

    if lower.starts_with("task ") {
        let title = text[5..].trim().to_string();
        if title.is_empty() {
            return AskReply {
                kind: "unavailable".into(),
                message: "Add a title after \"task\".".into(),
                proposal: None,
            };
        }
        return AskReply {
            kind: "proposal".into(),
            message: format!("Create a task called \"{title}\"?"),
            proposal: Some(ai::tools::ToolCall {
                name: "create_task".into(),
                arguments: serde_json::json!({ "title": title }),
                confirmed: false,
            }),
        };
    }

    let mentions_focus = lower.contains("focus")
        || lower.contains("session")
        || lower.contains("timer")
        || words.len() == 1;
    let number = words.iter().find_map(|word| {
        word.trim_matches(|c: char| !c.is_ascii_digit())
            .parse::<i64>()
            .ok()
    });

    if mentions_focus {
        if let Some(minutes) = number.filter(|m| (1..=600).contains(m)) {
            return AskReply {
                kind: "proposal".into(),
                message: format!("Start a {minutes}-minute focus session?"),
                proposal: Some(ai::tools::ToolCall {
                    name: "start_focus_session".into(),
                    arguments: serde_json::json!({ "mode": "countdown", "minutes": minutes }),
                    confirmed: false,
                }),
            };
        }
    }

    AskReply {
        kind: "unavailable".into(),
        message: ai::status().disclosure,
        proposal: None,
    }
}

#[tauri::command]
pub fn ai_tool_execute(
    app: AppHandle,
    state: State<'_, AppState>,
    call: ai::tools::ToolCall,
) -> Result<ai::tools::ToolResult> {
    let result = {
        let db = conn(&state);
        ai::tools::execute(&db, &call, now_ms())?
    };
    changed(&app);
    Ok(result)
}

#[tauri::command]
pub fn data_export(state: State<'_, AppState>) -> Result<String> {
    let db = conn(&state);
    let payload = serde_json::json!({
        "exportedAtMs": now_ms(),
        "schemaVersion": crate::persistence::migrations::SCHEMA_VERSION,
        "tasks": tasks::list(&db, true)?,
        "sessions": sessions::history(&db, 10_000)?,
        "reminders": db
            .prepare("SELECT id, title, scheduled_at_ms, status, delivered_at_ms, created_at_ms FROM reminders")?
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "id": row.get::<_, String>(0)?,
                    "title": row.get::<_, String>(1)?,
                    "scheduledAtMs": row.get::<_, i64>(2)?,
                    "status": row.get::<_, String>(3)?,
                    "deliveredAtMs": row.get::<_, Option<i64>>(4)?,
                    "createdAtMs": row.get::<_, i64>(5)?,
                }))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?,
        "dailyStats": stats::range(&db, "0000-01-01", "9999-12-31")?,
        "plant": garden_service::current(&db, now_ms())?,
        "settings": settings_service::load(&db),
    });
    Ok(serde_json::to_string_pretty(&payload)?)
}

#[tauri::command]
pub fn data_delete_all(state: State<'_, AppState>) -> Result<()> {
    let db = conn(&state);
    db.execute_batch(
        "DELETE FROM session_events;
         DELETE FROM focus_sessions;
         DELETE FROM reminders;
         DELETE FROM subtasks;
         DELETE FROM tasks;
         DELETE FROM daily_stats;
         DELETE FROM reward_ledger;
         DELETE FROM session_summaries;
         DELETE FROM widget_layout;
         DELETE FROM settings;
         UPDATE plant_state SET growth_points = 0, vitality = 100,
             last_updated_at_ms = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE id = 1;",
    )?;
    crate::persistence::migrations::seed(&db)?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Window control. These are plain functions so the tray and global shortcuts can
// reuse them without an IPC round trip.
// ---------------------------------------------------------------------------

fn place_right(app: &AppHandle, label: &str, offset: i32, y_ratio: f64) {
    let Some(window) = app.get_webview_window(label) else {
        return;
    };
    let Some(monitor) = app.primary_monitor().ok().flatten() else {
        return;
    };
    let Ok(outer) = window.outer_size() else {
        return;
    };
    let origin = monitor.position();
    let size = monitor.size();
    let x = origin.x + size.width as i32 - outer.width as i32 - offset;
    let centered = origin.y + (size.height as i32 - outer.height as i32) / 2;
    let y = if (0.0..=1.0).contains(&y_ratio) {
        let target = origin.y + (size.height as f64 * y_ratio) as i32 - outer.height as i32 / 2;
        target.clamp(
            origin.y,
            (origin.y + size.height as i32 - outer.height as i32).max(origin.y),
        )
    } else {
        centered
    };
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

pub fn show_panel(app: &AppHandle) {
    place_right(app, "panel", 0, -1.0);
    if let Some(panel) = app.get_webview_window("panel") {
        let _ = panel.show();
        let _ = panel.set_focus();
    }
    if let Some(peek) = app.get_webview_window("peek") {
        let _ = peek.hide();
    }
}

pub fn toggle_panel(app: &AppHandle) {
    if let Some(panel) = app.get_webview_window("panel") {
        if panel.is_visible().unwrap_or(false) {
            let _ = panel.hide();
        } else {
            show_panel(app);
        }
    }
}

pub fn show_peek(app: &AppHandle, y_ratio: f64) {
    place_right(app, "peek", 0, y_ratio);
    if let Some(peek) = app.get_webview_window("peek") {
        let _ = peek.show();
    }
}

pub fn hide_peek(app: &AppHandle) {
    if let Some(peek) = app.get_webview_window("peek") {
        let _ = peek.hide();
    }
}

#[tauri::command]
pub fn ui_open_panel(app: AppHandle) {
    show_panel(&app);
}

#[tauri::command]
pub fn ui_close_panel(app: AppHandle) {
    if let Some(panel) = app.get_webview_window("panel") {
        let _ = panel.hide();
    }
}

#[tauri::command]
pub fn ui_toggle_panel(app: AppHandle) {
    toggle_panel(&app);
}

#[tauri::command]
pub fn ui_pin(app: AppHandle) {
    place_right(&app, "pinned", 0, 0.5);
    if let Some(pinned) = app.get_webview_window("pinned") {
        let _ = pinned.show();
    }
    hide_peek(&app);
}

#[tauri::command]
pub fn ui_unpin(app: AppHandle) {
    if let Some(pinned) = app.get_webview_window("pinned") {
        let _ = pinned.hide();
    }
}

#[tauri::command]
pub fn ui_show_peek(app: AppHandle) {
    show_peek(&app, 0.5);
}

#[tauri::command]
pub fn ui_hide_peek(app: AppHandle) {
    hide_peek(&app);
}
