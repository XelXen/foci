//! Background threads: the sensor consumer and the 1 Hz ticker.

use crate::commands::{GlowUpdated, Notice, Shared, StateUpdated, lock};
use crate::model::Surface;
use crate::runtime::Outcome;
use crate::shell;
use foci_core::CoreEvent;
use foci_sense::Sensor;
use std::time::{Duration, Instant};
use tauri::AppHandle;
use tauri_specta::Event;

pub fn spawn_sensor(app: AppHandle, rt: Shared) {
    #[cfg(windows)]
    std::thread::Builder::new()
        .name("foci-sense-consumer".into())
        .spawn(move || {
            let rx = foci_sense::windows::WindowsSensor::default().subscribe();
            for sensed in rx {
                // A new window in front usually means a new background behind the glow.
                crate::ink::mark_dirty();
                let request = lock(&rt).on_activity(sensed.event.kind);
                if let Some(req) = request {
                    crate::ai_service::judge(&app, req);
                }
                let state = lock(&rt).state();
                let _ = StateUpdated { state }.emit(&app);
            }
            tracing::info!("sensor stopped");
        })
        .map_err(|e| tracing::error!("sensor thread: {e}"))
        .ok();
    #[cfg(not(windows))]
    {
        let _ = (app, rt);
        tracing::info!("no sensor on this platform yet: manual sessions only");
    }
}

pub fn spawn_ticker(app: AppHandle, rt: Shared) {
    std::thread::Builder::new()
        .name("foci-tick".into())
        .spawn(move || {
            let mut last_glow = None;
            let mut last_state = Instant::now();
            loop {
                std::thread::sleep(Duration::from_millis(1000));
                let (outcomes, glow) = {
                    let mut r = lock(&rt);
                    (r.tick(), r.glow())
                };
                // Coalesce: only emit when the glow visibly changes.
                let changed = last_glow.is_none_or(|g: foci_core::GlowState| {
                    (g.d - glow.d).abs() > 0.002 || g.phase != glow.phase
                });
                if changed {
                    last_glow = Some(glow);
                    let _ = GlowUpdated { state: glow }.emit(&app);
                }
                for o in &outcomes {
                    handle(&app, &rt, o);
                }
                if !outcomes.is_empty()
                    || changed && last_state.elapsed() > Duration::from_secs(1)
                    || last_state.elapsed() > Duration::from_secs(5)
                {
                    last_state = Instant::now();
                    let state = lock(&rt).state();
                    let _ = StateUpdated { state }.emit(&app);
                }
            }
        })
        .map_err(|e| tracing::error!("ticker thread: {e}"))
        .ok();
}

fn handle(app: &AppHandle, rt: &Shared, o: &Outcome) {
    match o {
        Outcome::Core(CoreEvent::BlockEnded { .. }) => {
            let hatch = lock(rt).hatch_block();
            crate::commands_deep::emit_hatch(app, hatch);
            let _ = Notice {
                kind: "blockEnded".into(),
                text: "Block done. A break is ready when you are.".into(),
            }
            .emit(app);
            shell::show(app, Surface::Pill);
        }
        Outcome::Core(CoreEvent::FlowExtended { .. }) => {}
        Outcome::Core(CoreEvent::BreakEnded) => {
            let _ = Notice {
                kind: "breakEnded".into(),
                text: "Break's over. Welcome back.".into(),
            }
            .emit(app);
        }
        Outcome::AlarmFired { label } => {
            use tauri_plugin_notification::NotificationExt;
            let _ = app
                .notification()
                .builder()
                .title("foci")
                .body(label)
                .show();
            let _ = Notice {
                kind: "alarm".into(),
                text: label.clone(),
            }
            .emit(app);
            shell::show(app, Surface::Pill);
        }
    }
}
