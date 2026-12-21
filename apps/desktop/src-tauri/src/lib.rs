//! foci desktop app: wires the crates together. Keep this thin: logic belongs in crates.

mod ai_service;
mod ask;
mod commands;
mod commands_deep;
mod day_parts;
mod deep;
mod deep_families;
mod deep_life;
mod deep_progress;
mod garden;
mod ink;
pub(crate) mod logging;
mod model;
mod model_deep;
pub mod runtime;
mod services;
mod shell;
mod spike;
mod tray;

use commands::Shared;
pub use commands::{GlowUpdated, Notice, StateUpdated, SurfaceChanged};
use foci_core::FocusConfig;
use std::sync::{Arc, Mutex};
use tauri::{Manager, WindowEvent};
use tauri_specta::{Builder, collect_commands, collect_events};

/// The single source of truth for IPC types. `export-bindings` writes it to
/// `ui/src/bridge/bindings.ts`; `just verify` fails if the file is stale.
pub fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::get_state,
            commands::get_glow_state,
            commands::set_drift,
            commands::app_info,
            commands::open_logs,
            commands::open_releases,
            commands::start_session,
            commands::end_session,
            commands::start_break,
            commands::resume_work,
            commands::correct_activity,
            commands::set_pinned,
            commands::get_settings,
            commands::save_settings,
            commands::history,
            commands::ledger,
            commands::drift_trace,
            commands::park_thought,
            commands::list_thoughts,
            commands::delete_thought,
            commands::add_alarm,
            commands::delete_alarm,
            commands::show_surface,
            commands::hide_surface,
            commands::export_data,
            commands::delete_all_data,
            commands::set_ai_key,
            commands::has_ai_key,
            commands::get_tree,
            commands::buy_item,
            commands::equip_item,
            commands::use_rain,
            commands_deep::get_deep,
            commands_deep::ack_hatch,
            commands_deep::claim_quest,
            commands_deep::buy_decor,
            commands_deep::place_decor,
            commands_deep::creature,
            commands_deep::tasks,
            commands_deep::add_task,
            commands_deep::update_task,
            commands_deep::complete_task,
            commands_deep::delete_task,
            commands_deep::reorder_tasks,
            commands_deep::set_mood,
            commands_deep::insights,
            ask::ask,
            ink::get_ink,
        ])
        .events(collect_events![
            GlowUpdated,
            StateUpdated,
            SurfaceChanged,
            Notice,
            commands_deep::Hatched,
            ink::InkChanged
        ])
}

fn focus_config() -> FocusConfig {
    let cfg: FocusConfig = toml::from_str(include_str!("../../../../config/focus.toml"))
        .unwrap_or_else(|e| {
            tracing::info!("config/focus.toml invalid ({e}); using defaults");
            FocusConfig::default()
        });
    if let Err(e) = cfg.validate() {
        tracing::info!("{e}; using defaults");
        return FocusConfig::default();
    }
    cfg
}

/// `foci-data.db` in app data. A file we can't use (corrupt, foreign) is left
/// untouched and the session runs in memory rather than refusing to start.
/// The app data folder; `FOCI_DATA_DIR` overrides it (tests, portable use).
pub fn data_dir(app: &tauri::AppHandle) -> tauri::Result<std::path::PathBuf> {
    match std::env::var_os("FOCI_DATA_DIR") {
        Some(d) if !d.is_empty() => Ok(d.into()),
        _ => app.path().app_data_dir(),
    }
}

fn open_store(dir: &std::path::Path) -> Result<foci_store::Store, Box<dyn std::error::Error>> {
    match foci_store::Store::open(&dir.join("foci-data.db")) {
        Ok(s) => Ok(s),
        Err(e) => {
            tracing::error!("store unavailable ({e}); this session will not be saved");
            Ok(foci_store::Store::in_memory()?)
        }
    }
}

/// Best effort: a hotkey another app already owns is skipped, never fatal.
fn register_hotkeys(app: &tauri::AppHandle) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    for keys in ["CommandOrControl+Alt+F", "CommandOrControl+Alt+Space"] {
        if let Err(e) = app.global_shortcut().register(keys) {
            tracing::info!("hotkey {keys} unavailable: {e}");
        }
    }
}

/// Must match `additionalBrowserArgs` in tauri.conf.json: every webview has to
/// share one WebView2 environment. `--process-per-site` puts all our (same-origin)
/// windows in one renderer (−60 MB); `--disable-gpu` composites in software,
/// which for a few small, mostly static windows costs no extra CPU and saves
/// ~80 MB of GPU-process memory (ADR 0006).
pub const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --process-per-site --disable-background-networking --disable-gpu";

/// DevTools port for the real-app E2E. Only in test mode: it needs both a
/// throwaway store (`FOCI_DATA_DIR`) and `FOCI_DEVTOOLS_PORT`. The app passes
/// the flag itself because WebView2 does not honour
/// `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` everywhere (it was ignored on CI).
fn devtools_port() -> Option<u16> {
    std::env::var_os("FOCI_DATA_DIR")?;
    std::env::var("FOCI_DEVTOOLS_PORT").ok()?.parse().ok()
}

/// The browser args every webview of this run must share.
pub fn browser_args() -> String {
    with_devtools(devtools_port())
}

fn with_devtools(port: Option<u16>) -> String {
    match port {
        Some(p) => format!("{BROWSER_ARGS} --remote-debugging-port={p}"),
        None => BROWSER_ARGS.to_string(),
    }
}

/// The generated context; in test mode the config windows get the DevTools port.
fn context() -> tauri::Context<tauri::Wry> {
    let mut ctx = tauri::generate_context!();
    if devtools_port().is_some() {
        let args = browser_args();
        for w in ctx.config_mut().app.windows.iter_mut() {
            w.additional_browser_args = Some(args.clone());
        }
    }
    ctx
}

pub fn run() {
    let builder = specta_builder();
    let mut app = tauri::Builder::default();
    // One instance per store. A run with its own FOCI_DATA_DIR (E2E, perf
    // experiments) shares nothing with the user's copy, so it may run beside it.
    if std::env::var_os("FOCI_DATA_DIR").is_none() {
        app = app.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            shell::show(app, model::Surface::Panel);
        }));
    }
    let result = app
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    use tauri_plugin_global_shortcut::{Code, ShortcutState};
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    match shortcut.key {
                        Code::KeyF => shell::toggle_panel(app),
                        Code::Space => shell::show(app, model::Surface::Pill),
                        _ => {}
                    }
                })
                .build(),
        )
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            builder.mount_events(app)?;
            let dir = data_dir(app.handle())?;
            std::fs::create_dir_all(&dir)?;
            logging::init(&dir);
            if cfg!(debug_assertions)
                && let Some(spike) = std::env::var("FOCI_SPIKE")
                    .ok()
                    .and_then(|s| s.strip_prefix("glass:").map(str::to_owned))
            {
                return Ok(spike::glass(app, &spike)?);
            }

            let store = open_store(&dir)?;
            let rt: Shared = Arc::new(Mutex::new(runtime::Runtime::new(store, focus_config())));
            app.manage(rt.clone());
            let handle = app.handle().clone();
            shell::place(&handle)?;
            if let Some(g) = app.get_webview_window("glow") {
                g.show()?;
            }
            shell::restore_pinned(&handle, &rt);
            tray::build(&handle)?;
            services::spawn_sensor(handle.clone(), rt.clone());
            services::spawn_ticker(handle.clone(), rt.clone());
            shell::spawn_edge_thread(handle.clone(), rt.clone());
            shell::spawn_quiet_thread(handle.clone(), rt.clone());
            ink::spawn(handle.clone(), rt.clone());
            register_hotkeys(&handle);
            ai_service::reconfigure(&handle);
            let onboarded = commands::lock(&rt).settings.onboarded;
            if !onboarded {
                shell::show(&handle, model::Surface::Panel);
            }
            if cfg!(debug_assertions) && std::env::var_os("FOCI_DEV").is_some() {
                tauri::WebviewWindowBuilder::new(
                    app,
                    "dev",
                    tauri::WebviewUrl::App("dev.html".into()),
                )
                .title("foci · dev")
                .inner_size(1100.0, 760.0)
                .additional_browser_args(&browser_args())
                .build()?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Click outside the panel dismisses it.
            if window.label() == "panel" && matches!(event, WindowEvent::Focused(false)) {
                shell::hide(window.app_handle(), model::Surface::Panel);
            }
        })
        .run(context());
    if let Err(e) = result {
        tracing::error!("foci exited with an error: {e}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn devtools_flag_only_when_asked() {
        assert_eq!(super::with_devtools(None), super::BROWSER_ARGS);
        assert_eq!(
            super::with_devtools(Some(9333)),
            format!("{} --remote-debugging-port=9333", super::BROWSER_ARGS)
        );
    }

    #[test]
    fn config_windows_share_the_browser_args() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap_or_default();
        let windows = conf["app"]["windows"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        assert!(!windows.is_empty());
        for w in windows {
            assert_eq!(
                w["additionalBrowserArgs"].as_str(),
                Some(super::BROWSER_ARGS),
                "window {}",
                w["label"]
            );
        }
    }
}
