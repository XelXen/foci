//! Commands for The Deep, tasks and insights (ADR 0008).

use crate::commands::{Shared, broadcast, lock};
use crate::deep::creature_view;
use crate::model_deep::*;
use chrono::{Datelike, Local, NaiveDate, TimeZone, Timelike};
use foci_core::reef;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tauri_specta::Event;

/// A block hatched a creature (the panel celebrates; the pill sparkles).
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct Hatched {
    pub hatch: HatchView,
}

pub fn emit_hatch(app: &AppHandle, h: Option<HatchView>) {
    if let Some(hatch) = h {
        let _ = Hatched { hatch }.emit(app);
    }
}

#[tauri::command]
pub fn get_deep(rt: State<'_, Shared>) -> DeepView {
    lock(&rt).deep_view()
}

#[tauri::command]
pub fn ack_hatch(rt: State<'_, Shared>) {
    lock(&rt).ack_hatch();
}

#[tauri::command]
pub fn claim_quest(rt: State<'_, Shared>, slot: u32) -> Result<DeepView, String> {
    let mut r = lock(&rt);
    r.claim_quest(slot)?;
    Ok(r.deep_view())
}

#[tauri::command]
pub fn buy_decor(rt: State<'_, Shared>, id: String) -> Result<DeepView, String> {
    let mut r = lock(&rt);
    r.buy_decor(&id)?;
    Ok(r.deep_view())
}

#[tauri::command]
pub fn place_decor(rt: State<'_, Shared>, id: String, on: bool) -> Result<DeepView, String> {
    let mut r = lock(&rt);
    r.place_decor(&id, on)?;
    Ok(r.deep_view())
}

/// One creature's family: itself, its parents' species and how many descendants it has.
#[tauri::command]
pub fn creature(rt: State<'_, Shared>, id: f64) -> Option<CreatureView> {
    let r = lock(&rt);
    r.store
        .creatures()
        .ok()?
        .iter()
        .find(|c| c.id == id as i64)
        .map(creature_view)
}

// ---------- tasks ----------

fn task_views(r: &crate::runtime::Runtime) -> Vec<TaskView> {
    let since = r.unix_now() - 18 * 3_600_000;
    r.store
        .tasks(since)
        .unwrap_or_default()
        .into_iter()
        .map(|t| TaskView {
            id: t.id as f64,
            active: r.task == Some(t.id) && r.tracker.session().is_some(),
            title: t.title,
            est_blocks: t.est_blocks,
            done_blocks: t.done_blocks,
            done: t.done_at.is_some(),
        })
        .collect()
}

#[tauri::command]
pub fn tasks(rt: State<'_, Shared>) -> Vec<TaskView> {
    task_views(&lock(&rt))
}

#[tauri::command]
pub fn add_task(rt: State<'_, Shared>, title: String, est_blocks: u32) -> Vec<TaskView> {
    let r = lock(&rt);
    let title = title.trim();
    if !title.is_empty() {
        let _ = r.store.add_task(title, est_blocks, r.unix_now());
    }
    task_views(&r)
}

#[tauri::command]
pub fn update_task(
    rt: State<'_, Shared>,
    id: f64,
    title: String,
    est_blocks: u32,
) -> Vec<TaskView> {
    let r = lock(&rt);
    let _ = r.store.update_task(id as i64, title.trim(), est_blocks);
    task_views(&r)
}

#[tauri::command]
pub fn complete_task(app: AppHandle, rt: State<'_, Shared>, id: f64, done: bool) -> Vec<TaskView> {
    let out = {
        let r = lock(&rt);
        let was = r
            .store
            .task(id as i64)
            .ok()
            .flatten()
            .is_some_and(|t| t.done_at.is_some());
        if was != done {
            let _ = r.store.set_task_done(id as i64, done.then(|| r.unix_now()));
            let _ = r.store.bump(&r.today(), "tasks", if done { 1 } else { -1 });
        }
        task_views(&r)
    };
    broadcast(&app, &rt);
    out
}

#[tauri::command]
pub fn delete_task(rt: State<'_, Shared>, id: f64) -> Vec<TaskView> {
    let mut r = lock(&rt);
    let _ = r.store.delete_task(id as i64);
    if r.task == Some(id as i64) {
        r.task = None;
    }
    task_views(&r)
}

#[tauri::command]
pub fn reorder_tasks(rt: State<'_, Shared>, ids: Vec<f64>) -> Vec<TaskView> {
    let r = lock(&rt);
    let ids: Vec<i64> = ids.into_iter().map(|i| i as i64).collect();
    let _ = r.store.reorder_tasks(&ids);
    task_views(&r)
}

#[tauri::command]
/// How the session felt (1–4). `session` None means the one that just ended.
pub fn set_mood(rt: State<'_, Shared>, session: Option<f64>, mood: u32) {
    let r = lock(&rt);
    let id = match session {
        Some(s) => Some(s as i64),
        None => r.store.latest_session_id().ok().flatten(),
    };
    if let Some(id) = id {
        let _ = r.store.set_mood(id, i64::from(mood.clamp(1, 4)));
    }
}

// ---------- insights ----------

#[tauri::command]
pub fn insights(rt: State<'_, Shared>, days: u32) -> InsightsView {
    let r = lock(&rt);
    let today = NaiveDate::parse_from_str(&r.today(), "%Y-%m-%d")
        .unwrap_or_else(|_| Local::now().date_naive());
    let days = days.clamp(14, 400);
    let from = (today - chrono::Days::new(u64::from(days)))
        .format("%Y-%m-%d")
        .to_string();
    let rows = r
        .store
        .sessions_between(&from, &r.today())
        .unwrap_or_default();
    let mut by_hour = vec![0.0; 24];
    let mut by_weekday = vec![0.0; 7];
    let mut week = vec![0.0; 7];
    let mut last_week = vec![0.0; 7];
    let mut moods = vec![0u32; 4];
    let (mut q_sum, mut q_w) = (0.0, 0.0);
    for (s, mood) in &rows {
        let min = s.focused_ms as f64 / 60_000.0;
        if let Some(t) = Local.timestamp_millis_opt(s.started_at).single() {
            if let Some(h) = by_hour.get_mut(t.hour() as usize) {
                *h += min;
            }
            if let Some(w) = by_weekday.get_mut(t.weekday().num_days_from_monday() as usize) {
                *w += min;
            }
        }
        if let Ok(d) = NaiveDate::parse_from_str(&s.day, "%Y-%m-%d") {
            let ago = (today - d).num_days();
            if (0..7).contains(&ago)
                && let Some(x) = week.get_mut(6 - ago as usize)
            {
                *x += min;
            }
            if (7..14).contains(&ago)
                && let Some(x) = last_week.get_mut(13 - ago as usize)
            {
                *x += min;
            }
        }
        if let Some(m) = mood.and_then(|m| moods.get_mut((m.clamp(1, 4) - 1) as usize)) {
            *m += 1;
        }
        q_sum += reef::quality_of(s.mean_d) * min;
        q_w += min;
    }
    let day_rows = r.store.days(&from, &r.today()).unwrap_or_default();
    let dv = r.deep_view();
    InsightsView {
        by_hour,
        by_weekday,
        week,
        last_week,
        lifetime_hours: r.lifetime_hours(),
        sessions: rows.len() as u32,
        quality: if q_w > 0.0 { q_sum / q_w } else { 0.0 },
        best_day_ms: day_rows.iter().map(|d| d.focused_ms).max().unwrap_or(0) as f64,
        best_streak: dv.best_streak,
        longest_block_min: r.store.counter_max("longest").unwrap_or(0) as f64,
        moods,
        recent: rows
            .iter()
            .rev()
            .take(12)
            .map(|(s, mood)| SessionRow2 {
                id: s.id as f64,
                intent: s.intent.clone(),
                started_at: s.started_at as f64,
                focused_ms: s.focused_ms as f64,
                quality: reef::quality_of(s.mean_d),
                mood: mood.map(|m| m.clamp(1, 4) as u32),
                summary: s.summary.clone(),
            })
            .collect(),
    }
}
