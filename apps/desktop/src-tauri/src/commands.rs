//! Typed commands and events. Signatures here become TypeScript via tauri-specta.

use foci_core::{GlowState, Phase};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::State;
use tauri_specta::Event;

#[derive(Default)]
pub struct AppState {
    pub glow: Mutex<GlowState>,
}

/// Emitted to every window when the glow state changes (coalesced, ≤ 4 Hz).
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct GlowUpdated {
    pub state: GlowState,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub debug: bool,
}

#[tauri::command]
pub fn get_glow_state(state: State<'_, AppState>) -> GlowState {
    state.glow.lock().map(|g| *g).unwrap_or_default()
}

/// Dev-only: drive the drift level directly (dev player, D slider).
#[tauri::command]
pub fn set_drift(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    d: f32,
    phase: Phase,
) -> GlowState {
    let next = GlowState::new(d, phase);
    if let Ok(mut g) = state.glow.lock() {
        *g = next;
    }
    if let Err(e) = (GlowUpdated { state: next }).emit(&app) {
        tracing::warn!("failed to emit glow update: {e}");
    }
    next
}

#[tauri::command]
pub fn app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").into(),
        debug: cfg!(debug_assertions),
    }
}
