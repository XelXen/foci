//! Background threads: the sensor consumer and the 1 Hz ticker.

use crate::commands::{GlowUpdated, NoticeKind, Shared, lock, publish, say};
use crate::runtime::Outcome;
use chrono::{Local, TimeZone};
use foci_core::{CoreEvent, Millis};
use foci_sense::Sensor;
use foci_shell::chime::Chime;
use std::time::{Duration, Instant};
use tauri::AppHandle;
use tauri_specta::Event;

pub fn spawn_sensor(app: AppHandle, rt: Shared) {
    #[cfg(windows)]
    std::thread::Builder::new()
        .name("foci-sense-consumer".into())
        .spawn(move || {
            let config = {
                let r = lock(&rt);
                let places = r.classifier.places();
                foci_sense::windows::WindowsSensorConfig {
                    call_apps: places.call_apps().map(str::to_string).collect(),
                    game_folders: places.game_folders().to_vec(),
                    ..Default::default()
                }
            };
            let rx = foci_sense::windows::WindowsSensor { config }.subscribe();
            for sensed in rx {
                // A new window in front usually means a new background behind the glow.
                crate::ink::mark_dirty();
                lock(&rt).on_activity(sensed.event.kind);
                publish(&app, &rt);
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
                let news = !outcomes.is_empty();
                for o in outcomes {
                    handle(&app, &rt, o);
                }
                if news
                    || changed && last_state.elapsed() > Duration::from_secs(1)
                    || last_state.elapsed() > Duration::from_secs(5)
                {
                    last_state = Instant::now();
                    publish(&app, &rt);
                }
            }
        })
        .map_err(|e| tracing::error!("ticker thread: {e}"))
        .ok();
}

fn handle(app: &AppHandle, rt: &Shared, o: Outcome) {
    match o {
        Outcome::Core(CoreEvent::BlockEnded { .. }) => {
            chime(rt, Chime::Done);
            say(
                app,
                NoticeKind::BlockEnded,
                "Block done",
                "Time for a break?",
            );
        }
        Outcome::Core(CoreEvent::BreakEnded) => {
            chime(rt, Chime::Back);
            say(
                app,
                NoticeKind::BreakEnded,
                "Break's over",
                "The next block has begun.",
            );
        }
        // Nothing you need to know, or nobody there to tell.
        Outcome::Core(
            CoreEvent::FlowExtended { .. } | CoreEvent::BlockRolled | CoreEvent::BreakTaken,
        ) => {}
        Outcome::Hatched(hatch) => crate::commands_deep::emit_hatch(app, Some(hatch)),
        // Nobody is there to see it; the panel shows the recap later.
        Outcome::Ended(ended) => {
            crate::commands_session::announce_end(app, Some(ended));
        }
        Outcome::CameBack { away_ms } => say(
            app,
            NoticeKind::CameBack,
            format!("Away {} min", (away_ms + 30_000) / 60_000),
            "Was that work?",
        ),
        Outcome::BackOnBreak { left_ms } => say(
            app,
            NoticeKind::BackOnBreak,
            format!("Break, {} min left", left_ms.div_ceil(60_000)),
            "It began when you left.",
        ),
        Outcome::BackLate => say(
            app,
            NoticeKind::BreakEnded,
            "Break's over",
            "The next block begins now.",
        ),
        Outcome::EndedMeanwhile { at } => say(
            app,
            NoticeKind::EndedMeanwhile,
            "Your session has ended",
            format!("At {}, when you left.", time_of_day(at)),
        ),
        Outcome::AlarmFired { label } => {
            use tauri_plugin_notification::NotificationExt;
            let toast = app.notification().builder();
            let _ = toast.title("foci").body(&label).show();
            say(app, NoticeKind::Reminder, "Reminder", label);
        }
    }
}

fn chime(rt: &Shared, which: Chime) {
    let r = lock(rt);
    if r.settings.sound && !r.quiet {
        foci_shell::chime::play(which);
    }
}

fn time_of_day(at: Millis) -> String {
    let local = Local.timestamp_millis_opt(at as i64).single();
    local.map_or_else(String::new, |t| t.format("%H:%M").to_string())
}
