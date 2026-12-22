//! Tray icon and menu: the always-available way in and out.

use crate::commands::{Shared, broadcast, lock};
use crate::model::{FociState, Surface};
use crate::shell;
use foci_core::BlockKind;
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

/// What only makes sense while a session runs, and what the tooltip last said.
struct Tray {
    brk: MenuItem<Wry>,
    end: MenuItem<Wry>,
    said: Mutex<String>,
}

/// Keep the tooltip and the menu in step with the session.
pub fn update(app: &AppHandle, s: &FociState) {
    let Some(tray) = app.try_state::<Tray>() else {
        return;
    };
    let tip = tooltip(s);
    let mut said = tray.said.lock().unwrap_or_else(|p| p.into_inner());
    if *said == tip {
        return;
    }
    let at_work = |s: &crate::model::SessionView| s.block.kind == BlockKind::Work;
    let _ = tray
        .brk
        .set_enabled(s.session.as_ref().is_some_and(at_work));
    let _ = tray.end.set_enabled(s.session.is_some());
    if let Some(icon) = app.tray_by_id("foci") {
        let _ = icon.set_tooltip(Some(&tip));
    }
    *said = tip;
}

fn tooltip(s: &FociState) -> String {
    let Some(x) = &s.session else {
        let min = (s.today.focused_ms / 60_000.0) as u32;
        return format!("foci · {min} min focused today");
    };
    let what = match (x.block.kind, x.away_since) {
        (BlockKind::Break, _) => "On a break".into(),
        (BlockKind::Work, Some(_)) => "Waiting for you".into(),
        (BlockKind::Work, None) => format!("{} min focused", (x.focused_ms / 60_000.0) as u32),
    };
    // Windows cuts tooltips off at 127 characters.
    let goal: String = x.intent.chars().take(80).collect();
    match goal.as_str() {
        "" => format!("foci · {what}"),
        goal => format!("foci · {what}\n{goal}"),
    }
}

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open foci", true, Some("CmdOrCtrl+Alt+F"))?;
    let start = MenuItem::with_id(app, "start", "Start focus", true, None::<&str>)?;
    let brk = MenuItem::with_id(app, "break", "Take a break", false, None::<&str>)?;
    let end = MenuItem::with_id(app, "end", "End session", false, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit foci", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &start, &brk, &end, &sep, &quit])?;
    let mut tray = TrayIconBuilder::with_id("foci")
        .tooltip("foci")
        .menu(&menu)
        .show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.on_menu_event(|app, ev| {
        let rt = app.state::<Shared>().inner().clone();
        match ev.id().as_ref() {
            "open" => shell::show(app, Surface::Panel),
            // The panel asks for the goal: it decides what counts as work.
            "start" => shell::show(app, Surface::Panel),
            "break" => {
                let hatch = lock(&rt).start_break(None);
                crate::commands_deep::emit_hatch(app, hatch);
                broadcast(app, &rt);
            }
            "end" => {
                let ended = lock(&rt).end_session();
                let recap = crate::commands_session::announce_end(app, ended);
                broadcast(app, &rt);
                if recap.is_some() {
                    shell::show(app, Surface::Panel);
                }
            }
            // The running session is on disk, so it goes on if foci is back soon.
            "quit" => {
                lock(&rt).save_now();
                app.exit(0)
            }
            _ => {}
        }
    })
    .on_tray_icon_event(|tray, ev| {
        if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } = ev
        {
            shell::toggle_panel(tray.app_handle());
        }
    })
    .build(app)?;
    app.manage(Tray {
        brk,
        end,
        said: Mutex::default(),
    });
    Ok(())
}
