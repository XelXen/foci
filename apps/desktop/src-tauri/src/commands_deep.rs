//! Commands for The Deep and tasks (ADR 0008).

use crate::commands::{Shared, broadcast, lock};
use crate::model_deep::*;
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
        r.set_task_done(id as i64, done);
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
