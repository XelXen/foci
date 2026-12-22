//! Typed commands and events. Signatures here become TypeScript via tauri-specta.

use crate::model::*;
use crate::runtime::Runtime;
use crate::shell;
use foci_core::{GlowState, Phase};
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

/// What a message on the pill is about. It decides which answers are offered.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum NoticeKind {
    BlockEnded,
    BreakEnded,
    /// You were away: was that work?
    CameBack,
    /// You walked away from a finished block, so you are on a break.
    BackOnBreak,
    /// The session ended while you were away.
    EndedMeanwhile,
    Reminder,
    Trouble,
}

/// A short message beside the pill.
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct Notice {
    pub kind: NoticeKind,
    pub title: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub debug: bool,
}

/// Send every window the current state, and the AI judge the window in front if it
/// needs one.
pub fn publish(app: &AppHandle, rt: &Shared) {
    let (state, judge) = {
        let mut r = lock(rt);
        (r.state(), r.take_judge_request())
    };
    if let Some(req) = judge {
        crate::ai_service::judge(req);
    }
    crate::tray::update(app, &state);
    let _ = StateUpdated { state }.emit(app);
}

/// [`publish`], and the glow with it: something the user did changed the state.
pub fn broadcast(app: &AppHandle, rt: &Shared) {
    let glow = lock(rt).glow();
    let _ = GlowUpdated { state: glow }.emit(app);
    publish(app, rt);
}

/// Bring the pill out with a message.
pub fn say(app: &AppHandle, kind: NoticeKind, title: impl Into<String>, text: impl Into<String>) {
    if shell::announce(app) {
        let (title, text) = (title.into(), text.into());
        let _ = Notice { kind, title, text }.emit(app);
    }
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
pub fn set_pinned(app: AppHandle, rt: State<'_, Shared>, pinned: bool) {
    lock(&rt).set_pinned(pinned);
    shell::apply_pinned(&app, pinned);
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
pub fn park_thought(app: AppHandle, rt: State<'_, Shared>, text: String) -> Vec<ThoughtView> {
    lock(&rt).park(&text);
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

/// The panel is asked for by a click on the pill, which also closes it.
#[tauri::command]
pub fn show_surface(app: AppHandle, surface: Surface) {
    match surface {
        Surface::Pill => shell::show(&app, surface),
        Surface::Panel => shell::toggle_panel(&app),
    }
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
