//! Typed commands and events. Signatures here become TypeScript via tauri-specta.

use crate::model::*;
use crate::runtime::Runtime;
use crate::shell;
use foci_core::{GlowState, Observed, Phase};
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex, MutexGuard};
use tauri::{AppHandle, Manager, State};
use tauri_specta::Event;

pub type Shared = Arc<Mutex<Runtime>>;

pub fn lock(s: &Shared) -> MutexGuard<'_, Runtime> {
    s.lock().unwrap_or_else(|p| p.into_inner())
}

/// Emitted when the glow changes (coalesced in the ticker, ≤ 4 Hz).
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct GlowUpdated {
    pub state: GlowState,
}

/// Emitted when anything the pill/panel render changes.
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct StateUpdated {
    pub state: FociState,
}

/// Shell → UI: animate a surface in or out (windows never animate natively).
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceChanged {
    pub surface: Surface,
    pub visible: bool,
    /// Cursor is near the pinned pill (proximity fade).
    pub near: bool,
}

/// A one-line notice for the pill/panel (block ended, alarm, AI fallback...).
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct Notice {
    pub kind: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub debug: bool,
}

pub fn broadcast(app: &AppHandle, rt: &Shared) {
    let (state, glow) = {
        let r = lock(rt);
        (r.state(), r.glow())
    };
    let _ = GlowUpdated { state: glow }.emit(app);
    let _ = StateUpdated { state }.emit(app);
}

#[tauri::command]
pub fn get_state(rt: State<'_, Shared>) -> FociState {
    lock(&rt).state()
}

#[tauri::command]
pub fn get_glow_state(rt: State<'_, Shared>) -> GlowState {
    lock(&rt).glow()
}

/// Dev only: drive the glow directly (dev player, D slider). `None` returns to the engine.
#[tauri::command]
pub fn set_drift(app: AppHandle, rt: State<'_, Shared>, d: Option<f32>, phase: Phase) -> GlowState {
    let g = {
        let mut r = lock(&rt);
        r.dev_override = d.map(|d| GlowState::new(d, phase));
        r.glow()
    };
    let _ = GlowUpdated { state: g }.emit(&app);
    g
}

/// Show the log folder in Explorer (for bug reports). Logs hold no keys or full titles.
#[tauri::command]
pub fn open_logs(app: AppHandle) -> Result<(), String> {
    let dir = crate::logging::log_dir(&crate::data_dir(&app).map_err(|e| e.to_string())?);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::process::Command::new("explorer")
        .arg(&dir)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Show the newest release in the browser. foci never checks for updates on
/// its own: with AI off it makes no network requests.
#[tauri::command]
pub fn open_releases() -> Result<(), String> {
    std::process::Command::new("explorer")
        .arg("https://github.com/XelXen/foci/releases/latest")
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").into(),
        debug: cfg!(debug_assertions),
    }
}

#[tauri::command]
pub fn start_session(
    app: AppHandle,
    rt: State<'_, Shared>,
    intent: String,
    minutes: Option<u32>,
    task: Option<f64>,
) {
    lock(&rt).start_session(intent, minutes, task.map(|t| t as i64));
    broadcast(&app, &rt);
}

#[tauri::command]
pub fn end_session(app: AppHandle, rt: State<'_, Shared>) -> Option<SessionRecap> {
    let (ended, hatch) = {
        let mut r = lock(&rt);
        let ended = r.end_session();
        (ended, r.pending_hatch.take())
    };
    crate::commands_deep::emit_hatch(&app, hatch);
    if let Some((recap, id)) = &ended {
        crate::ai_service::summarize_session(&app, *id, recap.clone());
    }
    broadcast(&app, &rt);
    ended.map(|(r, _)| r)
}

#[tauri::command]
pub fn start_break(app: AppHandle, rt: State<'_, Shared>, minutes: Option<u32>) {
    let hatch = lock(&rt).start_break(minutes);
    crate::commands_deep::emit_hatch(&app, hatch);
    broadcast(&app, &rt);
}

#[tauri::command]
pub fn resume_work(app: AppHandle, rt: State<'_, Shared>, minutes: Option<u32>) {
    lock(&rt).resume_work(minutes);
    broadcast(&app, &rt);
}

/// One tap: "that was work" / "not work".
#[tauri::command]
pub fn correct_activity(app: AppHandle, rt: State<'_, Shared>, label: Observed) {
    lock(&rt).correct(label);
    broadcast(&app, &rt);
}

#[tauri::command]
pub fn set_pinned(app: AppHandle, rt: State<'_, Shared>, pinned: Option<PinnedPill>) {
    lock(&rt).set_pinned(pinned.clone());
    shell::apply_pinned(&app, pinned.is_some());
    broadcast(&app, &rt);
}

#[tauri::command]
pub fn get_settings(rt: State<'_, Shared>) -> Settings {
    lock(&rt).settings.clone()
}

#[tauri::command]
pub fn save_settings(app: AppHandle, rt: State<'_, Shared>, settings: Settings) {
    let autostart = settings.autostart;
    lock(&rt).save_settings(settings);
    shell::apply_autostart(&app, autostart);
    crate::ai_service::reconfigure(&app);
    broadcast(&app, &rt);
}

#[tauri::command]
pub fn history(rt: State<'_, Shared>, days: u32) -> Vec<DayView> {
    let r = lock(&rt);
    let today = r.today();
    let from = chrono::NaiveDate::parse_from_str(&today, "%Y-%m-%d")
        .map(|t| {
            (t - chrono::Days::new(u64::from(days)))
                .format("%Y-%m-%d")
                .to_string()
        })
        .unwrap_or_default();
    r.store
        .days(&from, &today)
        .unwrap_or_default()
        .into_iter()
        .map(|d| DayView {
            day: d.day,
            focused_ms: d.focused_ms as f64,
            quality: d.quality,
            target_minutes: d.target_minutes as u32,
        })
        .collect()
}

#[tauri::command]
pub fn ledger(rt: State<'_, Shared>, day: Option<String>) -> Vec<LedgerEntry> {
    let r = lock(&rt);
    let day = day.unwrap_or_else(|| r.today());
    r.store
        .sessions_on(&day)
        .unwrap_or_default()
        .into_iter()
        .map(|s| LedgerEntry {
            id: s.id as f64,
            intent: s.intent,
            started_at: s.started_at as f64,
            ended_at: s.ended_at as f64,
            focused_ms: s.focused_ms as f64,
            mean_d: s.mean_d,
            summary: s.summary,
        })
        .collect()
}

/// Downsampled drift for today's ledger ticks: (unix ms, D).
#[tauri::command]
pub fn drift_trace(rt: State<'_, Shared>, from: f64, to: f64) -> Vec<DriftPoint> {
    lock(&rt)
        .store
        .drift_between(from as i64, to as i64)
        .unwrap_or_default()
        .into_iter()
        .map(|(a, d)| DriftPoint { at: a as f64, d })
        .collect()
}

#[tauri::command]
pub fn park_thought(app: AppHandle, rt: State<'_, Shared>, text: String) -> Vec<ThoughtView> {
    let text = text.trim();
    let r = lock(&rt);
    if !text.is_empty() {
        let _ = r.store.park(text, r.unix_now());
        let _ = r.store.bump(&r.today(), "thoughts", 1);
    }
    drop(r);
    broadcast(&app, &rt);
    list_thoughts(rt)
}

#[tauri::command]
pub fn list_thoughts(rt: State<'_, Shared>) -> Vec<ThoughtView> {
    lock(&rt)
        .store
        .thoughts()
        .unwrap_or_default()
        .into_iter()
        .map(|t| ThoughtView {
            id: t.id as f64,
            text: t.text,
            created_at: t.created_at as f64,
            bucket: t.bucket,
        })
        .collect()
}

#[tauri::command]
pub fn delete_thought(rt: State<'_, Shared>, id: f64) -> Vec<ThoughtView> {
    let _ = lock(&rt).store.delete_thought(id as i64);
    list_thoughts(rt)
}

/// `at` (unix ms) or `in_minutes` from now.
#[tauri::command]
pub fn add_alarm(
    app: AppHandle,
    rt: State<'_, Shared>,
    label: String,
    at: Option<f64>,
    in_minutes: Option<f64>,
) -> bool {
    let ok = {
        let r = lock(&rt);
        let when = at
            .map(|a| a as i64)
            .or_else(|| in_minutes.map(|m| r.unix_now() + (m * 60_000.0) as i64));
        when.is_some_and(|w| r.store.add_alarm(w, label.trim()).is_ok())
    };
    broadcast(&app, &rt);
    ok
}

#[tauri::command]
pub fn delete_alarm(app: AppHandle, rt: State<'_, Shared>, id: f64) {
    let _ = lock(&rt).store.delete_alarm(id as i64);
    broadcast(&app, &rt);
}

#[tauri::command]
pub fn show_surface(app: AppHandle, surface: Surface) {
    shell::show(&app, surface);
}

#[tauri::command]
pub fn hide_surface(app: AppHandle, surface: Surface) {
    shell::hide(&app, surface);
}

/// Export everything as JSON into the user's Documents folder; returns the path.
#[tauri::command]
pub fn export_data(app: AppHandle, rt: State<'_, Shared>) -> Result<String, String> {
    let r = lock(&rt);
    let json = r.store.export_json().map_err(|e| e.to_string())?;
    let dir = app.path().document_dir().map_err(|e| e.to_string())?;
    let path = dir.join(format!("foci-export-{}.json", r.today()));
    std::fs::write(
        &path,
        serde_json::to_vec_pretty(&json).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

#[tauri::command]
pub fn delete_all_data(app: AppHandle, rt: State<'_, Shared>) -> Result<(), String> {
    lock(&rt).delete_all().map_err(|e| e.to_string())?;
    // "Delete everything" includes the AI keys kept outside the database.
    let keys = [AiProvider::Nim, AiProvider::Local, AiProvider::Custom]
        .into_iter()
        .try_for_each(|p| crate::ai_service::set_key(p, ""));
    shell::apply_autostart(&app, false);
    shell::apply_pinned(&app, false);
    crate::ai_service::reconfigure(&app);
    broadcast(&app, &rt);
    keys.map_err(|e| format!("Data deleted, but an AI key could not be removed: {e}"))
}

/// Save (or, with an empty string, forget) the API key in the OS keychain.
#[tauri::command]
pub fn set_ai_key(
    app: AppHandle,
    rt: State<'_, Shared>,
    provider: AiProvider,
    key: String,
) -> Result<(), String> {
    crate::ai_service::set_key(provider, &key)?;
    crate::ai_service::reconfigure(&app);
    broadcast(&app, &rt);
    Ok(())
}

#[tauri::command]
pub fn has_ai_key(provider: AiProvider) -> bool {
    crate::ai_service::has_key(provider)
}

#[tauri::command]
pub fn get_tree(rt: State<'_, Shared>) -> TreeView {
    lock(&rt).tree_view()
}

/// Buy (and equip) a cosmetic. Garden only: refused during focus.
#[tauri::command]
pub fn buy_item(rt: State<'_, Shared>, item: String) -> Result<TreeView, String> {
    let mut r = lock(&rt);
    r.buy(&item)?;
    Ok(r.tree_view())
}

#[tauri::command]
pub fn equip_item(rt: State<'_, Shared>, item: String, on: bool) -> Result<TreeView, String> {
    let mut r = lock(&rt);
    if on {
        r.equip(&item)?
    } else {
        r.unequip(&item)
    }
    Ok(r.tree_view())
}

#[tauri::command]
pub fn use_rain(rt: State<'_, Shared>) -> Result<TreeView, String> {
    let mut r = lock(&rt);
    r.use_rain()?;
    Ok(r.tree_view())
}
