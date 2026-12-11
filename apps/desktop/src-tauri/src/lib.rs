//! foci desktop app: wires the crates together. Keep this thin: logic belongs in crates.

mod commands;
mod windows;

pub use commands::{AppState, GlowUpdated};
use tauri_specta::{Builder, collect_commands, collect_events};

/// The single source of truth for IPC types. `export-bindings` writes it to
/// `ui/src/bridge/bindings.ts`; `just verify` fails if the file is stale.
pub fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::get_glow_state,
            commands::set_drift,
            commands::app_info,
        ])
        .events(collect_events![GlowUpdated])
}

pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_env("FOCI_LOG")
                .unwrap_or_else(|_| "info".into()),
        )
        .init();

    let builder = specta_builder();
    let result = tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            builder.mount_events(app)?;
            windows::setup(app)?;
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(e) = result {
        tracing::error!("foci exited with an error: {e}");
        std::process::exit(1);
    }
}
